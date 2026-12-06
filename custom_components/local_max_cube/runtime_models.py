"""Bounded, side-effect-free command history and room demand rules."""
from copy import deepcopy
import math
import re

DEMAND_DEFAULTS = {'on_threshold': 10, 'off_threshold': 5,
                   'delay_seconds': 120, 'stale_seconds': 900,
                   'temperature_on_delta': .2, 'temperature_off_delta': 0}
DECISION_DEFAULTS = {'enabled': False, 'entity_id': '', 'rooms': []}


def decision_settings(value=None):
    if value is not None and (not isinstance(value, dict) or set(value) - set(DECISION_DEFAULTS)):
        raise ValueError('Invalid decision settings')
    result = {**DECISION_DEFAULTS, **(value or {})}
    if type(result['enabled']) is not bool:
        raise ValueError('Invalid decision setting')
    entity = result['entity_id']
    if not isinstance(entity, str) or entity and not re.fullmatch(r'input_boolean\.[a-z0-9_]{1,120}', entity):
        raise ValueError('Choose an input_boolean entity')
    if result['enabled'] and not entity:
        raise ValueError('Choose an input_boolean entity')
    rooms = result['rooms']
    if (not isinstance(rooms, list) or len(rooms) > 64
            or any(not isinstance(key, str) or not key or len(key) > 128
                   or any(ord(char) < 32 for char in key) for key in rooms)
            or len(set(rooms)) != len(rooms)):
        raise ValueError('Invalid decision rooms')
    result['rooms'] = list(rooms)
    return result


class Decision:
    """Three-valued OR over selected rooms; unknown never implies OFF."""

    def __init__(self, settings=None):
        self.settings = decision_settings(settings)

    def configure(self, value):
        if not isinstance(value, dict):
            raise ValueError('Invalid decision settings')
        self.settings = decision_settings({**self.settings, **value})

    def evaluate(self, rooms, target_state, *, available=True):
        selected = self.settings['rooms']
        current = {room['key']: room for room in rooms}
        rows = [current.get(key, {'demand': None}) for key in selected] if selected else list(rooms)
        values = [room.get('demand') if type(room.get('demand')) is bool else None for room in rows]
        demand = True if True in values else False if values and all(value is False for value in values) else None
        if not available:
            demand = None
        action = None
        if not self.settings['enabled']:
            status, reason = 'disabled', 'Output disabled'
        elif not available:
            status, reason = 'unknown', 'Cube unavailable'
        elif target_state not in ('on', 'off'):
            status, reason = 'unavailable', 'Boolean unavailable'
        elif demand is None:
            status, reason = 'unknown', 'Waiting for data' if rows else 'No rooms'
        else:
            desired = 'on' if demand else 'off'
            action = 'turn_' + desired if desired != target_state else None
            status = 'pending' if action else desired
            reason = 'Heat requested' if demand else 'Rooms idle'
        return {'settings': deepcopy(self.settings), 'demand': demand, 'status': status,
                'reason': reason, 'target_state': target_state if target_state in ('on', 'off') else None,
                'known': sum(value is not None for value in values), 'total': len(values), 'action': action}
COMMANDS = {
    'set_temperature', 'rename', 'set_group', 'remove_group', 'add_link', 'remove_link',
    'config_temperatures', 'config_valve', 'display_mode', 'week_profile', 'vacation',
    'sync_clock', 'time', 'group_id', 'add_link_partner', 'remove_link_partner',
    'reset', 'forget', 'temperature_configuration', 'valve_configuration',
    'factory_reset', 'time_sync', 'link', 'unlink', 'eco_temp', 'comfort_temp',
    'measurement_offset', 'window_open_temp', 'window_open_duration', 'min_temp',
    'max_temp', 'boost_duration', 'boost_valve_position', 'decalc_day', 'decalc_hour',
    'max_valve_setting', 'valve_offset', 'automatic_dst',
}
STATUSES = {'idle', 'requested', 'pending', 'queued', 'sent', 'acknowledged', 'confirmed',
            'rejected', 'timeout', 'queue_full', 'invalid', 'configuration_unknown',
            'busy', 'saved', 'clock_unset', 'identity_unavailable', 'waiting_credits',
            'queue_expired'}


def finite(value, low=0, high=100):
    """Never interpret null, empty strings or booleans as a numeric reading."""
    if isinstance(value, bool) or value is None or value == '':
        return None
    try:
        number = float(value)
    except (ValueError, TypeError, OverflowError):
        return None
    return number if math.isfinite(number) and low <= number <= high else None


def demand_settings(value=None):
    if value is not None and (not isinstance(value, dict) or set(value) - set(DEMAND_DEFAULTS)):
        raise ValueError('Invalid demand settings')
    result = {**DEMAND_DEFAULTS, **(value or {})}
    for key, maximum in [('on_threshold', 100), ('off_threshold', 100),
                         ('delay_seconds', 3600), ('stale_seconds', 86400),
                         ('temperature_on_delta', 5), ('temperature_off_delta', 5)]:
        number = finite(result[key], 0, maximum)
        if number is None or not isinstance(result[key], (int, float)):
            raise ValueError('Invalid demand settings')
        result[key] = number
    if result['off_threshold'] >= result['on_threshold'] or result['stale_seconds'] < 30:
        raise ValueError('Invalid demand settings')
    if result['temperature_off_delta'] >= result['temperature_on_delta']:
        raise ValueError('Invalid thermostat hysteresis')
    return result


class HeatingDemand:
    """Fresh wall priority, then conservative three-valued radiator demand."""

    def __init__(self, settings=None):
        self.settings = demand_settings(settings)
        self._states = {}

    def configure(self, settings):
        if not isinstance(settings, dict):
            raise ValueError('Invalid demand settings')
        self.settings = demand_settings({**self.settings, **settings})
        self._states.clear()

    def update(self, devices, now):
        groups = {}
        for device in devices:
            key = str(device.get('room_id') or 'unassigned')[:128]
            groups.setdefault(key, []).append(device)
        output = []
        for key, members in sorted(groups.items()):
            state = self._states.setdefault(key, {'value': None, 'target': None, 'since': now, 'source': None})
            radiators = [d for d in members if d.get('role') != 'wall']
            readings, reasons = [], []
            for device in radiators:
                valve = finite(device.get('valve_position'))
                report = finite(device.get('report_at'), 0, now + 5)
                if not device.get('available'):
                    reasons.append('Device unavailable')
                elif valve is None or report is None:
                    reasons.append('Unknown valve')
                elif not 0 <= now - report <= self.settings['stale_seconds']:
                    reasons.append('Stale data')
                else:
                    readings.append(valve)
            value = max(readings) if readings else None
            walls = []
            for device in members:
                if device.get('role') != 'wall' or not device.get('available'):
                    continue
                report = finite(device.get('report_at'), 0, now + 5)
                current = finite(device.get('current_temperature'), -30, 60)
                setpoint = finite(device.get('target_temperature'), 4.5, 30.5)
                if (report is not None and 0 <= now-report <= self.settings['stale_seconds']
                        and current is not None and setpoint is not None):
                    walls.append((device, current, setpoint))
            wall = min(walls, key=lambda row: row[0]['address']) if walls else None
            source = 'wall_thermostat' if wall else 'valves'
            source_key = (source, wall[0]['address'] if wall else None)
            if source_key != state['source'] or now < state['since']:
                state.update(value=None, target=None, since=now, source=source_key)
            if not wall and len(readings) != len(radiators) and state['value'] is False:
                # Partial coverage cannot keep an earlier OFF during ON debounce.
                state.update(value=None, target=None, since=now)
            previous = state['value']
            if wall:
                gap = round(wall[2]-wall[1], 6)
                target = False if wall[0].get('mode') == 'off' else (
                    gap > self.settings['temperature_off_delta'] if previous else
                    gap >= self.settings['temperature_on_delta'])
            elif readings and len(readings) == len(radiators):
                target = value > self.settings['off_threshold'] if previous else value >= self.settings['on_threshold']
            else:
                target = True if value is not None and value >= self.settings['on_threshold'] else None
            pending = False
            if target is None:
                state.update(value=None, target=None, since=now)
            else:
                if target == previous:
                    state.update(target=None, since=now)
                else:
                    if state['target'] != target or now < state['since']:
                        state.update(target=target, since=now)
                    if now - state['since'] >= self.settings['delay_seconds']:
                        state.update(value=target, target=None, since=now)
                    else:
                        pending = True
            output.append({'key': key, 'name': str(members[0].get('room_name') or 'No area')[:100],
                           'demand': state['value'], 'valve_opening': value,
                           'known': len(readings), 'total': len(radiators),
                           'source': source, 'source_address': wall[0]['address'] if wall else None,
                           'current_temperature': wall[1] if wall else None,
                           'target_temperature': wall[2] if wall else None,
                           'warnings': list(dict.fromkeys(reasons)),
                           'reason': 'Pending' if pending else 'Current' if target is not None else reasons[0] if reasons else 'Unknown valve',
                           'pending': pending})
        self._states = {key: value for key, value in self._states.items() if key in groups}
        return output


def requested_command(suffix, payload):
    """Allowlist values for the journal; never log arbitrary MQTT payloads."""
    if suffix == 'set':
        number = finite(payload, 4.5, 30.5)
        if number is not None and number * 2 == int(number * 2):
            return 'set_temperature', number
    elif suffix == 'mode/set' and payload in ('auto', 'heat', 'off'):
        return 'set_temperature', payload
    elif suffix == 'preset/set' and payload in ('eco', 'comfort', 'boost', 'none', 'On', 'Window Open'):
        return 'set_temperature', payload
    elif suffix in ('name/set', 'config_temperatures/set', 'config_valve/set', 'display_mode/set',
                    'group/set', 'group_id/set', 'remove_group/set', 'time/set', 'vacation/set',
                    'vacation_until/set', 'link/set', 'unlink/set', 'reset/set', 'forget/set'):
        command = {'name/set': 'rename', 'group/set': 'group_id',
                   'group_id/set': 'group_id', 'time/set': 'time_sync',
                   'reset/set': 'factory_reset', 'vacation_until/set': 'vacation'}.get(suffix, suffix.split('/')[0])
        return command, None
    elif re.fullmatch(r'week_profile/(saturday|sunday|monday|tuesday|wednesday|thursday|friday)/set', suffix):
        return 'week_profile', None
    elif suffix.endswith('/set') and suffix[:-4] in COMMANDS:
        return suffix[:-4], None
    return None


class CommandJournal:
    """A bounded history; received ACKs never imply confirmed device values."""

    def __init__(self, limit=200):
        self.limit = min(500, max(1, limit))
        self.entries = []
        self._seen = {}
        self._serial = 0
        self._boot = 0

    def new_boot(self):
        self._boot += 1
        self._seen.clear()

    def requested(self, address, suffix, payload, now):
        request = requested_command(suffix, payload)
        if not request or not re.fullmatch('[0-9A-F]{6}', address):
            return
        command, value = request
        self._serial += 1
        self.entries.insert(0, {'id': f'{now}:{self._serial}', 'address': address,
                               'command': command, 'label': command.replace('_', ' ').capitalize(),
                               'requested_value': value, 'status': 'requested', 'created_at': now,
                               'updated_at': now, 'sequence': None, 'source': 'mqtt', '_boot': self._boot})
        del self.entries[self.limit:]

    def observe(self, address, attributes, now, live=True):
        sequence = attributes.get('command_sequence')
        command = attributes.get('command')
        status = attributes.get('command_status')
        if (not re.fullmatch('[0-9A-F]{6}', address) or command not in COMMANDS or status not in STATUSES
                or isinstance(sequence, bool) or not isinstance(sequence, int) or not 0 <= sequence <= 65535):
            return
        if status == 'confirmed' and attributes.get('command_confirmation') != 'radio_value':
            status = 'acknowledged'
        previous = self._seen.get(address)
        self._seen[address] = (sequence, status)
        if not live:
            return  # Retained history cannot complete a current user request.
        entry = next((row for row in self.entries if row['address'] == address
                      and row.get('_boot') == self._boot and row['sequence'] == sequence), None)
        if not entry:
            entry = next((row for row in self.entries if row['address'] == address
                          and row.get('_boot') == self._boot and row['sequence'] is None
                          and row['command'] == command and now - row['created_at'] < 60), None)
        if not entry:
            if not live or previous is None or previous == (sequence, status) or status == 'idle':
                return
            self._serial += 1
            entry = {'id': f'{now}:{self._serial}', 'address': address, 'command': command,
                     'label': command.replace('_', ' ').capitalize(), 'requested_value': None,
                     'created_at': now, 'source': 'device', '_boot': self._boot}
            self.entries.insert(0, entry)
        entry.update(sequence=sequence, status=status, updated_at=now)
        del self.entries[self.limit:]

    def public_entries(self):
        return [{key: value for key, value in row.items() if not key.startswith('_')}
                for row in deepcopy(self.entries)]
