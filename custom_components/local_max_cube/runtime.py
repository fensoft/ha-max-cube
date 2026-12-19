"""MQTT-only runtime, bounded telemetry and explicit administrative actions."""
import asyncio
from contextlib import suppress
from copy import deepcopy
import json
import re
from time import time

from .const import DOMAIN
from .runtime_models import COMMANDS, CommandJournal, finite
from .decision import Decision, RoomDemand, migrate_heating
from .thermal import ThermalProfiles
from .thermal_measurements import observe as observe_temperature

ADDRESS = re.compile(r'[0-9A-F]{6}')
MAC = re.compile(r'(?:[0-9A-F]{2}:){5}[0-9A-F]{2}')
DAYS = {'saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'}
CUBE_FIELDS = {'mac_address', 'serial_number', 'max_radio_address', 'max_radio_address_source',
               'identity_valid', 'identity_conflict', 'identity_scan_pending', 'firmware', 'uptime',
               'known_devices', 'online_devices', 'radio_queue', 'radio_queue_capacity',
               'radio_queue_items', 'radio_credit_checks', 'clock_synchronized', 'clock_source',
               'clock_sync_age_seconds', 'utc_unix'}
ATTR_FIELDS = {'name', 'group_id', 'group_source', 'last_seen_unix', 'age_seconds', 'serial_number',
               'device_type', 'firmware', 'config_temperatures', 'config_valve', 'comfort_temp',
               'eco_temp', 'min_temp', 'max_temp', 'measurement_offset', 'window_open_temp',
               'window_open_duration', 'boost_duration', 'boost_valve_position', 'decalc_day',
               'decalc_hour', 'max_valve_setting', 'valve_offset', 'display_mode', 'automatic_dst',
               'command', 'command_sequence', 'command_status', 'command_confirmation'}
STATE_FIELDS = {'mode', 'temperature', 'target_temperature', 'current_temperature', 'valve_position',
                'battery', 'rf_error', 'rssi', 'window', 'preset_mode',
                'temperature_sequence', 'temperature_sample_tick', 'temperature_age_seconds'}
FAILURES = {'rejected', 'timeout', 'queue_full', 'invalid', 'configuration_unknown', 'busy',
            'clock_unset', 'identity_unavailable', 'queue_expired'}


def _scalar(value):
    return value is None or isinstance(value, (bool, int, float)) and (
        not isinstance(value, float) or finite(value, -1e20, 1e20) is not None) or isinstance(value, str) and len(value) <= 256


def _select(value, keys):
    return {key: item for key, item in value.items() if key in keys and _scalar(item)} if isinstance(value, dict) else {}


def _address(value):
    return isinstance(value, str) and ADDRESS.fullmatch(value) and value not in ('000000', 'FFFFFF')


class Coordinator:
    def __init__(self, hass, *, clock=time):
        self.hass = hass
        self.clock = clock
        self.info = {}
        self.devices = {}
        self.journal = CommandJournal()
        self.demand = RoomDemand()
        self.decision = Decision()
        self.thermal = ThermalProfiles()
        self._thermal_sources_unsub = None
        self._decision_generation = 0
        self._decision_task = None
        self._decision_retry_at = 0
        self._decision_last_attempt = None
        self._decision_output_unsub = None
        self._setup_complete = False
        self.rooms = []
        self.backups = None
        self._mqtt = None
        self._store = None
        self._online = False
        self._info_at = 0
        self._info_live = False
        self._pin_mac = None
        self._conflict = False
        self._boot = 0
        self._last_clock_send = -100000
        self._clock_task = None
        self._listeners = set()
        self._unsubscribers = []
        self._backup_discovery_stop = None
        self._tasks = set()
        self._event = asyncio.Event()
        self._stopped = False
        self._message_serial = 0
        self._restore_watch = None

    @property
    def available(self):
        return (not self._stopped and self._online and self._info_live and not self._conflict
                and 0 <= self.clock() - self._info_at < 90 and self.info.get('identity_valid') is True
                and not self.info.get('identity_conflict') and not self.info.get('identity_scan_pending'))

    def listen(self, callback):
        self._listeners.add(callback)
        return lambda: self._listeners.discard(callback)

    def _spawn(self, coroutine):
        task = asyncio.create_task(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return task

    def _changed(self):
        self.refresh_rooms()
        self._sample_thermal()
        self._schedule_decision()
        self._event.set()
        for callback in list(self._listeners):
            callback()
        if self._store:
            self._store.async_delay_save(self._stored_state, 30)

    def _stored_state(self):
        return {'heating_schema': 2, 'devices': deepcopy(list(self.devices.values())), 'cube': deepcopy(self.info),
                'demand_settings': self.demand.settings, 'decision_settings': deepcopy(self.decision.settings),
                'thermal': self.thermal.dump(),
                'journal': self.journal.public_entries()}

    async def async_setup(self):
        from homeassistant.components import mqtt
        from homeassistant.helpers.storage import Store
        from homeassistant.helpers.event import async_track_time_interval
        from datetime import timedelta
        self._mqtt = mqtt
        self._store = Store(self.hass, 1, DOMAIN + '.runtime', atomic_writes=True)
        cached = await self._store.async_load()
        if isinstance(cached, dict):
            self.info = _select(cached.get('cube'), CUBE_FIELDS)
            saved_mac = self.info.get('mac_address', '')
            if isinstance(saved_mac, str) and MAC.fullmatch(saved_mac):
                self._pin_mac = saved_mac
            for record in cached.get('devices', [])[:64]:
                if isinstance(record, dict) and _address(record.get('address')):
                    # Loaded configuration is a cache, never a new radio report.
                    safe = {'address': record['address'], 'attributes': _select(record.get('attributes'), ATTR_FIELDS),
                            'state': {}, 'week_profiles': {}, 'available': False, 'report_at': None}
                    safe['_config_source'] = 'cached'
                    for key in ('name', 'room', 'serial_number', 'registry'):
                        if isinstance(record.get(key), str) and len(record[key]) <= 2400:
                            safe[key] = record[key]
                    if safe.get('registry'):
                        from .backup_store import decode_registry
                        try:
                            decode_registry(safe['registry'], record['address'])
                        except (ValueError, UnicodeError):
                            safe.pop('registry', None)
                    profiles = record.get('week_profiles')
                    if isinstance(profiles, dict):
                        safe['week_profiles'] = {day: value for day, value in profiles.items()
                                                 if day in DAYS and isinstance(value, str) and len(value) < 400}
                    if isinstance(record.get('backup'), dict):
                        from .backup_store import normalize_device
                        with suppress(ValueError, UnicodeError):
                            safe['backup'] = normalize_device({'address': record['address'], 'backup': record['backup']})['backup']
                    self.devices[record['address']] = safe
            with suppress(ValueError):
                shared, output = migrate_heating(cached.get('demand_settings', {}),
                    cached.get('decision_settings', {}), schema=cached.get('heating_schema', 1))
                demand, decision = RoomDemand(shared), Decision(output)
                self.demand, self.decision = demand, decision
            self.thermal.load(cached.get('thermal'))
            for row in cached.get('journal', [])[:200]:
                if isinstance(row, dict) and _address(row.get('address')):
                    # History is display-only, and never rebound to a new boot.
                    clean = _select(row, {'id', 'address', 'command', 'label', 'status', 'created_at',
                                          'updated_at', 'sequence', 'source'})
                    clean.update(requested_value=None, _boot=-1)
                    if clean.get('command') in COMMANDS:
                        clean['label'] = clean['command'].replace('_', ' ').capitalize()
                        clean['source'] = clean.get('source') if clean.get('source') in ('mqtt', 'device') else 'device'
                        self.journal.entries.append(clean)
        from .backup_store import BackupManager
        self.backups = BackupManager(self.hass, self)
        await self.backups.async_setup()
        await mqtt.async_wait_for_mqtt_client(self.hass)
        from .backup_discovery import async_track
        self._backup_discovery_stop = await async_track(self.hass)

        async def message(msg):
            self.ingest(msg.topic, msg.payload, retain=bool(msg.retain))

        async def refresh(_):
            # HA dispatches undecorated synchronous listeners to an executor.
            # Entity/registry updates must remain on the event loop.
            self._changed()

        self._unsubscribers.append(await mqtt.async_subscribe(self.hass, 'max/#', message, 0))
        self._unsubscribers.append(async_track_time_interval(self.hass, refresh, timedelta(seconds=15)))
        if getattr(self.hass, 'bus', None):
            for event in ('device_registry_updated', 'area_registry_updated'):
                self._unsubscribers.append(self.hass.bus.async_listen(event, refresh))
        self._setup_complete = True
        self._track_decision_output()
        self._track_thermal_sources()

    def _track_thermal_sources(self):
        if self._thermal_sources_unsub:
            self._thermal_sources_unsub()
            self._thermal_sources_unsub = None
        if not self._setup_complete:
            return
        settings = self.thermal.settings
        entities = {settings[key] for key in ('activity_entity', 'return_entity', 'outdoor_entity')}
        entities.update(settings['temperature_entities'].values())
        entities.discard('')
        if not entities:
            return
        from homeassistant.helpers.event import async_track_state_change_event
        async def changed(_):
            self._changed()
        self._thermal_sources_unsub = async_track_state_change_event(self.hass, sorted(entities), changed)

    def configure_thermal(self, settings):
        self.thermal.configure(settings)
        self._track_thermal_sources()
        self._changed()
        return self.thermal.public_state()

    def _sample_thermal(self):
        from .thermal_runtime import collect
        observation = collect(self, self.thermal.settings)
        value = observation.pop('activity_value')
        if not self.available:
            value = None
        activity = self.thermal.activity(value, self.clock())
        self.thermal.sample(self.clock(), activity=activity, **observation)

    def _track_decision_output(self):
        if self._decision_output_unsub:
            self._decision_output_unsub()
            self._decision_output_unsub = None
        if not self._setup_complete or not self.decision.settings['entity_id']:
            return
        from homeassistant.helpers.event import async_track_state_change_event
        async def changed(_):
            self._changed()
        self._decision_output_unsub = async_track_state_change_event(
            self.hass, [self.decision.settings['entity_id']], changed)

    def configure_demand(self, settings):
        candidate = RoomDemand(self.demand.settings)
        candidate.configure(settings)
        if candidate.settings == self.demand.settings:
            return deepcopy(self.demand.settings)
        self.demand = candidate
        # A shared rule change affects both HA room values and global output.
        # Invalidate queued commands and never keep active old-rule control armed.
        self.decision.configure({'mode': 'simulation'} if self.decision.settings['enabled'] else {})
        self._decision_generation += 1
        self._decision_retry_at = 0
        self._decision_last_attempt = None
        self._changed()
        return deepcopy(self.demand.settings)

    def configure_decision(self, settings):
        if not isinstance(settings, dict):
            raise ValueError('Invalid decision settings')
        merged = {**self.decision.settings, **settings}
        if 'enabled' in settings and 'mode' not in settings:
            merged['mode'] = 'active' if settings['enabled'] else 'disabled'
        candidate = Decision(merged)
        if candidate.settings == self.decision.settings:
            return self._decision_view()
        if candidate.settings['entity_id']:
            states = getattr(self.hass, 'states', {})
            target = states.get(candidate.settings['entity_id'])
            if target is None:
                raise ValueError('Choose a relay or helper')
        # Saving never arms output. Active output survives only a genuine no-op save.
        if candidate.settings != self.decision.settings and candidate.settings['mode'] != 'disabled':
            candidate.configure({'mode': 'simulation'})
        self.decision = candidate
        self._decision_generation += 1
        self._decision_retry_at = 0
        self._decision_last_attempt = None
        self._track_decision_output()
        self._changed()
        return self._decision_view()

    def activate_decision(self, entity_id, generation=None):
        if (not entity_id or entity_id != self.decision.settings['entity_id']
                or generation is not None and generation != self._decision_generation):
            raise ValueError('Decision configuration changed')
        target = getattr(self.hass, 'states', {}).get(entity_id)
        if target is None or target.state not in ('on', 'off'):
            raise ValueError('Choose an available relay or helper')
        self.decision.configure({'mode': 'active'})
        self._decision_generation += 1
        self._decision_retry_at = 0
        self._decision_last_attempt = None
        self._changed()
        return self._decision_view()

    def _decision_view(self):
        target = getattr(self.hass, 'states', {}).get(self.decision.settings['entity_id'])
        result = self.decision.evaluate(self.rooms,
                                        getattr(target, 'state', None), available=bool(self.available), now=self.clock())
        result['generation'] = self._decision_generation
        if result['action'] and self._decision_backoff(result['action']):
            result.update(status='error', reason='Operation failed')
        return result

    def _decision_backoff(self, action):
        # A failed ON must never delay a subsequent uncertainty-triggered OFF.
        return (self.clock() < self._decision_retry_at and self._decision_last_attempt is not None
                and self._decision_last_attempt[0][2] == action)

    def _schedule_decision(self):
        if self._stopped or self._decision_task and not self._decision_task.done():
            return
        result = self._decision_view()
        if not result['action'] or self._decision_backoff(result['action']):
            return
        key = (self._decision_generation, self.decision.settings['entity_id'], result['action'])
        if self._decision_last_attempt and self._decision_last_attempt[0] == key and self.clock() - self._decision_last_attempt[1] < 15:
            return
        self._decision_task = self._spawn(self._async_apply_decision(self._decision_generation))

    async def _async_apply_decision(self, generation):
        try:
            result = self._decision_view()
            if generation != self._decision_generation or not result['action'] or self._stopped:
                return
            entity = self.decision.settings['entity_id']
            self._decision_last_attempt = ((generation, entity, result['action']), self.clock())
            await asyncio.wait_for(self.hass.services.async_call(entity.split('.')[0], result['action'],
                {'entity_id': entity}, blocking=True), 10)
            self._decision_retry_at = 0
        except asyncio.CancelledError:
            raise
        except Exception:
            self._decision_retry_at = self.clock() + 60
        finally:
            self._decision_task = None
            if not self._stopped:
                self._changed()

    async def async_stop(self):
        self._stopped = True
        self._setup_complete = False
        if self._backup_discovery_stop:
            await self._backup_discovery_stop()
            self._backup_discovery_stop = None
        if self._thermal_sources_unsub:
            self._thermal_sources_unsub()
            self._thermal_sources_unsub = None
        if self._decision_output_unsub:
            self._decision_output_unsub()
            self._decision_output_unsub = None
        for unsubscribe in self._unsubscribers:
            unsubscribe()
        self._unsubscribers.clear()
        if self.backups:
            await self.backups.async_close()
        for task in list(self._tasks):
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        if self._store:
            await self._store.async_save(self._stored_state())
        self._listeners.clear()

    def ingest(self, topic, payload, *, retain=False):
        if self._stopped or not isinstance(topic, str) or not isinstance(payload, str) or len(payload) > 65536:
            return
        now = self.clock()
        self._message_serial += 1
        if topic == 'max/bridge/status':
            if payload not in ('online', 'offline'):
                return
            changed = not self._online and payload == 'online'
            self._online = payload == 'online'
            if not self._online:
                self._info_live = False
            if self._online and (changed or retain):
                self._request_clock()
            self._changed()
            return
        if topic == 'max/bridge/info':
            try:
                value = json.loads(payload)
            except (ValueError, TypeError):
                return
            if not isinstance(value, dict):
                return
            mac = value.get('mac_address', '')
            if not isinstance(mac, str) or not MAC.fullmatch(mac.upper()) or not _address(value.get('max_radio_address')):
                return
            mac = mac.upper()
            if self._pin_mac and mac != self._pin_mac:
                self._conflict = True
                self._changed()
                return
            self._pin_mac = mac
            before = finite(self.info.get('uptime'), 0, 0xffffffff)
            uptime = finite(value.get('uptime'), 0, 0xffffffff)
            booted = before is not None and uptime is not None and uptime < before
            if booted:
                self._boot += 1
                self.journal.new_boot()
                for device in self.devices.values():
                    device.update(available=False, report_at=None)
                    device.pop('_thermal_temperature_at', None)
                    device.pop('_thermal_state_live', None)
            self.info = _select(value, CUBE_FIELDS)
            self.info['mac_address'] = mac
            queue = value.get('radio_queue_items')
            if isinstance(queue, list) and len(queue) <= 8:
                self.info['radio_queue_items'] = [_select(row, {'address', 'command', 'sequence', 'age_seconds', 'attempts', 'wait_reason'})
                                                 for row in queue if isinstance(row, dict)]
            self._info_at = now
            self._info_live = not retain
            if booted or retain or self.info.get('clock_synchronized') is not True:
                self._request_clock(force=booted)
            self._changed()
            return
        imported = re.fullmatch(r'max/backup/([0-9A-F]{6})/([0-9A-F]{6})', topic)
        if imported:
            cube, address = imported.groups()
            if self.info.get('max_radio_address') not in (None, cube) or not _address(address):
                return
            if address not in self.devices and len(self.devices) >= 64:
                return
            if not payload:
                if address in self.devices:
                    self.devices[address].pop('backup', None)
                self._changed()
                return
            try:
                from .backup_store import normalize_device
                value = json.loads(payload)
                if not isinstance(value, dict) or value.get('cube_radio_address') != cube or value.get('address') != address:
                    return
                backup = normalize_device({'address': address, 'backup': value})['backup']
            except (ValueError, KeyError, UnicodeError):
                return
            record = self.devices.setdefault(address, {'address': address, 'attributes': {}, 'state': {},
                                                       'week_profiles': {}, 'available': False, 'report_at': None})
            record['backup'] = backup
            self._changed()
            return
        registry = re.fullmatch(r'max/bridge/devices/([0-9A-F]{6})', topic)
        match = re.fullmatch(r'max/([0-9A-F]{6})/(.+)', topic)
        if not registry and not match:
            return
        address = (registry or match)[1]
        if not _address(address) or address not in self.devices and len(self.devices) >= 64:
            return
        suffix = 'registry' if registry else match[2]
        if suffix not in ('registry', 'attributes', 'state', 'availability', 'room') and not suffix.startswith('week_profile/') and address not in self.devices:
            return
        device = self.devices.setdefault(address, {'address': address, 'attributes': {}, 'state': {},
                                                  'week_profiles': {}, 'available': False, 'report_at': None})
        if suffix == 'registry':
            if not payload:
                self.devices.pop(address, None)
            elif len(payload) <= 2400 and len(payload) % 2 == 0 and re.fullmatch('[0-9A-Fa-f]+', payload):
                from .backup_store import decode_registry
                try:
                    decode_registry(payload, address)
                except (ValueError, UnicodeError):
                    return
                device['registry'] = payload
        elif suffix == 'availability':
            if payload in ('online', 'offline'):
                device['available'] = payload == 'online'
        elif suffix in ('attributes', 'state'):
            try:
                value = json.loads(payload)
            except (ValueError, TypeError):
                return
            if not isinstance(value, dict):
                return
            if suffix == 'attributes':
                attrs = _select(value, ATTR_FIELDS)
                peers = value.get('partners')
                if isinstance(peers, list) and len(peers) <= 64:
                    attrs['partners'] = [_select(peer, {'address', 'type', 'same_group', 'observed', 'configured',
                                                       'requested', 'remove_requested', 'acknowledged', 'last_seen_unix'})
                                         for peer in peers if isinstance(peer, dict)]
                device['attributes'] = attrs
                device['_config_source'] = 'retained' if retain else 'reported'
                for key in ('name', 'serial_number'):
                    if isinstance(attrs.get(key), str):
                        device[key] = attrs[key]
                age = finite(attrs.get('age_seconds'), 0, 0xffffffff)
                stamp = finite(attrs.get('last_seen_unix'), 0, now + 5)
                if not retain and age is not None:
                    device['report_at'] = now - age
                elif retain and stamp is not None:
                    device['report_at'] = stamp
                device['_attributes_at'] = now if not retain else 0
                device['_attributes_message'] = self._message_serial if not retain else 0
                self.journal.observe(address, attrs, now, live=not retain)
            else:
                old_temperature = device.get('state', {}).get('current_temperature')
                device['state'] = _select(value, STATE_FIELDS)
                measured = finite(device['state'].get('current_temperature'), -30, 60)
                device['_thermal_state_live'] = not retain
                observe_temperature(device, value, now, retain, old_temperature, measured)
                if 'temperature' in device['state']:
                    device['state']['target_temperature'] = device['state'].pop('temperature')
        elif suffix == 'room':
            if len(payload) <= 100 and not any(ord(c) < 32 for c in payload):
                device['room'] = payload
        elif suffix.startswith('week_profile/') and suffix.split('/')[-1] in DAYS:
            if len(payload) <= 400:
                device['week_profiles'][suffix.split('/')[-1]] = payload
        elif not retain:
            watch = self._restore_watch
            if watch and watch['address'] == address and (suffix == 'set' or suffix.endswith('/set')):
                if topic == watch['topic'] and payload == watch['payload'] and not watch['echo']:
                    watch['echo'] = self._message_serial
                else:
                    watch['conflict'] = True
            self.journal.requested(address, suffix, payload, now)
        self._changed()

    def _request_clock(self, force=False):
        if not self._clock_allowed() or self._clock_task and not self._clock_task.done():
            return
        if not force and self.clock() - self._last_clock_send < 60:
            return
        self._clock_task = self._spawn(self.async_sync_clock())

    async def async_sync_clock(self):
        if not self._clock_allowed():
            return
        self._last_clock_send = self.clock()
        try:
            await self._mqtt.async_publish(self.hass, 'max/bridge/time/set', str(int(self.clock())), 1, False)
        except Exception:
            # A bounded subsequent online/info event can retry. No configuration replay.
            return

    def _clock_allowed(self):
        return (not self._stopped and self._online and not self._conflict
                and self.info.get('identity_valid') is True
                and not self.info.get('identity_conflict') and not self.info.get('identity_scan_pending'))

    def _room(self, device):
        try:
            from homeassistant.helpers import device_registry as dr, area_registry as ar
            entry = dr.async_get(self.hass).async_get_device(identifiers={('mqtt', 'max_' + device['address'])})
            area = ar.async_get(self.hass).async_get_area(entry.area_id) if entry and entry.area_id else None
            if area:
                return area.id, area.name
        except ImportError:
            pass
        name = device.get('room') or ''
        return 'room:' + name if name else 'unassigned', name or 'No area'

    def refresh_rooms(self):
        from .thermal_runtime import _device_type
        rows = []
        for device in self.devices.values():
            state = device.get('state', {})
            kind = _device_type(device)
            radiator = kind in (1, 2)
            if not radiator and kind != 3:
                continue
            key, name = self._room(device)
            rows.append({'address': device['address'], 'room_id': key, 'room_name': name,
                         'role': 'radiator' if radiator else 'wall',
                         'current_temperature': state.get('current_temperature'),
                         'target_temperature': state.get('target_temperature'), 'mode': state.get('mode'),
                         'valve_position': state.get('valve_position'), 'report_at': device.get('report_at'),
                         'available': self.available and device.get('available', False)
                                      and device.get('_thermal_state_live') is True})
            if device.get('_thermal_marked'):
                rows[-1]['temperature_at'] = device.get('_thermal_temperature_at')
        self.rooms = self.demand.update(rows, self.clock())

    def backup_state(self):
        devices = []
        for device in self.devices.values():
            row = deepcopy(device)
            if row.get('backup', {}).get('cube_radio_address') not in (None, self.info.get('max_radio_address')):
                row.pop('backup', None)
            try:
                from homeassistant.helpers import device_registry as dr, area_registry as ar
                entry = dr.async_get(self.hass).async_get_device(identifiers={('mqtt', 'max_' + device['address'])})
                if entry:
                    row['ha_name'] = entry.name_by_user
                    if not entry.area_id:
                        row['room'] = ''
                    else:
                        area = ar.async_get(self.hass).async_get_area(entry.area_id)
                        if area:
                            row['room'] = area.name
            except ImportError:
                pass
            row['provenance'] = {'source': device.get('_config_source', 'unknown'),
                                 'registry': 'retained' if row.get('registry') else 'unknown'}
            devices.append(row)
        return {'cube': deepcopy(self.info), 'devices': devices}

    def public_state(self):
        self.refresh_rooms()
        return {'available': bool(self.available), 'cube': deepcopy(self.info),
                'queue': deepcopy(self.info.get('radio_queue_items', [])),
                'journal': self.journal.public_entries(), 'rooms': deepcopy(self.rooms),
                'demand_settings': dict(self.demand.settings),
                'decision': self._decision_view(),
                'thermal': self.thermal.public_state(),
                'restore': self.backups.restore_status if self.backups else None}

    def notify_restore_cancelled(self):
        self._event.set()

    def _restore_cancelled(self):
        return self.backups is not None and getattr(self.backups, 'cancel_requested', False) is True

    async def async_restore_operation(self, operation, pin):
        from .backup_store import check_pin
        check_pin(pin, self.backup_state())
        if not self.available:
            raise ValueError('One connected verified Cube is required')
        if self._restore_cancelled():
            return {'status': 'cancelled'}
        address = operation['address']
        if not _address(address) or address not in self.devices:
            raise ValueError('Unknown restore device')
        if operation['topic'] in ('ha/device/room', 'ha/device/name'):
            from homeassistant.helpers import device_registry as dr, area_registry as ar
            registry = dr.async_get(self.hass)
            device = registry.async_get_device(identifiers={('mqtt', 'max_' + address)})
            if not device:
                raise ValueError('Device registry identity unavailable')
            name = operation['payload']
            if operation['topic'] == 'ha/device/name':
                registry.async_update_device(device.id, name_by_user=name)
                return {'status': 'saved'}
            area = ar.async_get(self.hass).async_get_or_create(name=name) if name else None
            await self._mqtt.async_publish(self.hass, f'max/{address}/room', name, 1, True)
            registry.async_update_device(device.id, area_id=area.id if area else None)
            return {'status': 'saved'}
        if not operation['topic'].startswith('max/' + address + '/') or not operation['topic'].endswith('/set'):
            raise ValueError('Unsupported restore operation')
        boot = self._boot
        deadline = asyncio.get_running_loop().time() + 60
        while finite(self.info.get('radio_queue'), 0, 8) is None or self.info['radio_queue'] >= 6:
            if self._restore_cancelled():
                return {'status': 'cancelled'}
            if asyncio.get_running_loop().time() >= deadline or not self.available:
                raise ValueError('Radio queue unavailable; restore stopped')
            self._event.clear()
            await asyncio.wait_for(self._event.wait(), 30)
            check_pin(pin, self.backup_state())
        before = self.devices[address].get('attributes', {}).get('command_sequence', 0)
        started = self.clock()
        check_pin(pin, self.backup_state())
        if self._boot != boot or not self.available:
            raise ValueError('Cube restarted or became unavailable; restore stopped')
        if self._restore_cancelled():
            return {'status': 'cancelled'}
        if (isinstance(before, bool) or not isinstance(before, int)
                or not self.devices[address].get('_attributes_message')):
            raise ValueError('A fresh device command sequence is required before restore')
        if self._restore_watch is not None:
            raise ValueError('Another restore operation is already active')
        watch = {'address': address, 'topic': operation['topic'], 'payload': operation['payload'], 'echo': 0, 'conflict': False}
        self._restore_watch = watch
        try:
            await self._mqtt.async_publish(self.hass, operation['topic'], operation['payload'], 1, False)
            return await self._await_restore_result(operation, pin, boot, deadline, before, started, watch)
        finally:
            self._restore_watch = None

    async def _await_restore_result(self, operation, pin, boot, deadline, before, started, watch):
        from .backup_store import check_pin
        address = operation['address']
        while True:
            self._event.clear()
            check_pin(pin, self.backup_state())
            if self._boot != boot or not self.available:
                raise ValueError('Cube restarted or became unavailable; restore stopped')
            if watch['conflict']:
                raise ValueError('Device command changed; restore stopped')
            device = self.devices[address]
            attrs = device.get('attributes', {})
            sequence = attrs.get('command_sequence')
            newer = isinstance(sequence, int) and not isinstance(sequence, bool) and isinstance(before, int) and 0 < (sequence - before) % 65536 < 32768
            if newer and device.get('_attributes_at', 0) >= started:
                if sequence != (before + 1) % 65536 or attrs.get('command') != operation.get('command'):
                    raise ValueError('Device command changed; restore stopped')
                status = attrs.get('command_status')
                after_echo = watch['echo'] and device.get('_attributes_message', 0) > watch['echo']
                if status in FAILURES and after_echo:
                    return {'status': status}
                if status in ('saved', 'acknowledged', 'confirmed') and after_echo:
                    if status == 'confirmed' and attrs.get('command_confirmation') != 'radio_value':
                        status = 'acknowledged'
                    return {'status': status}
            remaining = deadline - asyncio.get_running_loop().time()
            if remaining <= 0:
                raise ValueError('Restore acknowledgement timed out; command may still complete')
            await asyncio.wait_for(self._event.wait(), min(remaining, 30))


async def async_start_runtime(hass, entry, runtime):
    coordinator = Coordinator(hass)
    try:
        await coordinator.async_setup()
        runtime['coordinator'] = coordinator
        async_register_runtime(hass, runtime)
    except Exception:
        with suppress(Exception):
            await coordinator.async_stop()
        runtime.pop('coordinator', None)
        raise
    return coordinator


def async_register_runtime(hass, runtime):
    if runtime.get('runtime_registered'):
        return
    from homeassistant.components import websocket_api
    import voluptuous as vol
    commands = {
        'runtime/state': {}, 'demand/configure': {vol.Required('settings'): dict},
        'decision/configure': {vol.Required('settings'): dict},
        'decision/activate': {vol.Required('entity_id'): str, vol.Required('generation'): int},
        'thermal/configure': {vol.Required('settings'): dict},
        'backup/list': {}, 'backup/create': {}, 'backup/get': {vol.Required('backup_id'): str},
        'backup/preview': {vol.Required('snapshot'): dict},
        'backup/restore': {vol.Required('token'): str, vol.Required('confirm'): bool}, 'backup/cancel': {},
    }
    for action, schema in commands.items():
        async def handler(hass, connection, msg, action=action):
            if not connection.user.is_admin:
                connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
                return
            coordinator = runtime.get('coordinator')
            if coordinator is None or coordinator._stopped:
                connection.send_error(msg['id'], 'unavailable', 'MAX! Cube integration unavailable')
                return
            try:
                if action == 'runtime/state':
                    result = coordinator.public_state()
                elif action == 'demand/configure':
                    result = coordinator.configure_demand(msg['settings'])
                elif action == 'decision/configure':
                    result = coordinator.configure_decision(msg['settings'])
                elif action == 'decision/activate':
                    result = coordinator.activate_decision(msg['entity_id'], msg['generation'])
                elif action == 'thermal/configure':
                    result = coordinator.configure_thermal(msg['settings'])
                elif action == 'backup/restore':
                    if msg.get('confirm') is not True:
                        raise ValueError('Explicit restore confirmation required')
                    result = await coordinator.backups.async_restore(msg['token'])
                elif action == 'backup/get':
                    result = {'snapshot': await coordinator.backups.async_get(msg['backup_id'])}
                elif action == 'backup/preview':
                    result = await coordinator.backups.async_preview(msg['snapshot'])
                else:
                    method = {'backup/list': 'async_list', 'backup/create': 'async_create', 'backup/cancel': 'async_cancel'}[action]
                    result = await getattr(coordinator.backups, method)()
                    if action == 'backup/list':
                        result = {'backups': result}
                connection.send_result(msg['id'], result)
            except (ValueError, TimeoutError, KeyError) as error:
                connection.send_error(msg['id'], 'runtime_error', str(error))
        wrapped = websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/' + action, **schema})(websocket_api.async_response(handler))
        websocket_api.async_register_command(hass, wrapped)
    runtime['runtime_registered'] = True
