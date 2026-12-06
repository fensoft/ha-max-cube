"""Bounded, versioned configuration snapshots and explicit, one-use restoration.

No constructor, load, import, preview or HA backup hook sends configuration.
Only a consumed preview token can start a job. Firmware registry records are
decoded as *retained configuration*, never promoted to fresh RF confirmation.
"""
import asyncio
import binascii
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import hmac
import json
import math
import re
import secrets
import time

FORMAT = 'max_cube_configuration'
VERSION = 1
MAX_SNAPSHOTS = 5
MAX_BYTES = 512 * 1024
MAX_TOTAL_BYTES = MAX_BYTES * MAX_SNAPSHOTS
MAX_DEVICES = 64
TOKEN_SECONDS = 300
DOMAIN = 'local_max_cube'
DAYS = ('saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday')
TEMPERATURES = ('comfort_temp', 'eco_temp', 'max_temp', 'min_temp',
                'measurement_offset', 'window_open_temp', 'window_open_duration')
VALVE = ('boost_duration', 'boost_valve_position', 'decalc_day', 'decalc_hour',
         'max_valve_setting', 'valve_offset')
CUBE_FIELDS = ('max_radio_address', 'serial_number', 'mac', 'mac_address',
               'identity_valid', 'identity_conflict', 'identity_scan_pending',
               'firmware', 'firmware_protocol', 'firmware_version')
ATTRIBUTE_FIELDS = TEMPERATURES + VALVE + (
    'device_type', 'serial_number', 'group_id', 'group_source', 'display_mode',
    'config_temperatures', 'config_valve', 'partners', 'week_profile_status',
    'command', 'command_status', 'command_sequence', 'command_confirmation',
    'config_source', 'temperature_config_source', 'valve_config_source',
    'available', 'last_seen_unix', 'name', 'room')
PROVENANCE_FIELDS = ('source', 'status', 'known', 'confirmed', 'retained',
                     'updated_at', 'received_at', 'group', 'temperatures', 'valve',
                     'week_profiles', 'partners', 'registry')


def _json(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False,
                      separators=(',', ':'), allow_nan=False).encode('utf-8')


def _bounded(value, depth=0):
    """Strict JSON bounds, before persistence or processing user input."""
    if depth > 8:
        raise ValueError('Backup nesting exceeds limit')
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        if not math.isfinite(value) or abs(value) > 10**15:
            raise ValueError('Invalid backup number')
        return value
    if isinstance(value, str):
        if len(value.encode('utf-8')) > 4096:
            raise ValueError('Backup string exceeds limit')
        return value
    if isinstance(value, list):
        if len(value) > 256:
            raise ValueError('Backup list exceeds limit')
        return [_bounded(item, depth + 1) for item in value]
    if isinstance(value, dict):
        if len(value) > 128 or any(not isinstance(key, str) or len(key) > 64 for key in value):
            raise ValueError('Invalid backup object')
        return {key: _bounded(item, depth + 1) for key, item in value.items()}
    raise ValueError('Backup must contain JSON values only')


def _select(value, fields):
    if not isinstance(value, dict):
        return {}
    return {key: _bounded(value[key]) for key in fields if key in value}


def _radio(value):
    return (isinstance(value, str) and re.fullmatch('[0-9A-F]{6}', value) is not None
            and value not in ('000000', 'FFFFFF'))


def _known(value):
    return value is not None and value not in ('', 'unknown', 'unavailable')


def _serial(value):
    return isinstance(value, str) and re.fullmatch('[A-Z0-9]{10}', value) is not None


def _numeric(value, low, high, step=1):
    if (isinstance(value, bool) or not isinstance(value, (int, float))
            or not math.isfinite(value) or not low <= value <= high
            or abs(value / step - round(value / step)) > 1e-7):
        raise ValueError('Invalid configuration value')
    return value


def _csv(values):
    return ','.join(format(value, 'g') if isinstance(value, (int, float))
                    else value for value in values)


def _temperature(values):
    result = []
    for index, key in enumerate(TEMPERATURES):
        value = values[key]
        result.append(_numeric(value, -3.5, 3.5, .5) if index == 4 else
                      _numeric(value, 0, 255, 5) if index == 6 else
                      _numeric(value, 4.5, 30.5, .5))
    if result[3] > result[2] or any(not result[3] <= result[i] <= result[2] for i in (0, 1, 5)):
        raise ValueError('Invalid temperature limits')
    return _csv(result)


def _valve(values):
    result = [values[key] for key in VALVE]
    if result[0] not in (0, 5, 10, 15, 20, 25, 30, 60) or isinstance(result[0], bool):
        raise ValueError('Invalid boost duration')
    _numeric(result[1], 0, 100, 5)
    if result[2] not in DAYS:
        raise ValueError('Invalid decalcification day')
    _numeric(result[3], 0, 23)
    _numeric(result[4], 0, 100)
    _numeric(result[5], 0, 100)
    return _csv(result)


def _profile(value):
    if not isinstance(value, str) or len(value) > 255:
        raise ValueError('Invalid schedule')
    parts = value.split(',')
    if len(parts) % 2 != 1 or len(parts) > 25:
        raise ValueError('Invalid schedule')
    result, previous = [], 0
    for index in range(0, len(parts), 2):
        if not re.fullmatch(r'\d+(?:\.\d+)?', parts[index].strip()):
            raise ValueError('Invalid schedule temperature')
        result.append(_numeric(float(parts[index]), 4.5, 30.5, .5))
        if index + 1 < len(parts):
            stamp = parts[index + 1].strip()
            if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', stamp):
                raise ValueError('Invalid schedule time')
            hour, minute = map(int, stamp.split(':'))
            until = hour * 60 + minute
            if until <= previous or until % 5:
                raise ValueError('Invalid schedule order')
            previous = until
            result.append(stamp)
    return _csv(result)


def decode_registry(raw, address):
    """Validate firmware registry v1/2/3, including CRC and known-field masks."""
    if not isinstance(raw, str) or len(raw) not in (542, 580, 582) or not re.fullmatch('[0-9A-Fa-f]+', raw):
        raise ValueError('Invalid retained registry length')
    data = bytes.fromhex(raw)
    if ((data[0], len(data)) not in ((1, 271), (2, 290), (3, 291))
            or binascii.crc_hqx(data[:-2], 0xffff) != int.from_bytes(data[-2:], 'big')
            or data[1:4].hex().upper() != address or not _radio(address)
            or data[4] not in (1, 2, 3, 4) or b'\0' not in data[6:38]):
        raise ValueError('Invalid retained registry identity or checksum')
    name = data[6:38].split(b'\0')[0].decode('utf-8')
    if any(ord(char) < 32 for char in name) or data[38] > 1 or data[46] > 127:
        raise ValueError('Invalid retained registry fields')
    result = {'name': name, 'kind': data[4], 'group_id': data[5],
              'group_source': (data[288] if data[0] == 3 else 3 if data[5] else 0),
              'week_profiles': {}, 'partners': [], 'provenance': 'retained_registry'}
    if result['group_source'] > 3:
        raise ValueError('Invalid retained group provenance')
    if data[38]:
        values = [byte / 2 for byte in data[39:46]]
        values[4] = (data[43] - 7) / 2
        values[6] = data[45] * 5
        result.update(zip(TEMPERATURES, values))
        _temperature(result)
    for day, offset in zip(DAYS, range(47, 229, 26)):
        if not data[46] & (1 << DAYS.index(day)):
            continue
        parts, previous, ended = [], 0, False
        for index in range(offset, offset + 26, 2):
            word = int.from_bytes(data[index:index + 2], 'big')
            temp, until = word >> 9, word & 511
            if not 9 <= temp <= 61 or not 1 <= until <= 288 or until < previous or (until == previous and until != 288):
                raise ValueError('Invalid retained schedule')
            if not ended:
                parts.append(temp / 2)
                if until != 288:
                    minutes = until * 5
                    parts.append(f'{minutes // 60:02d}:{minutes % 60:02d}')
                else:
                    ended = True
            previous = until
        if previous != 288:
            raise ValueError('Incomplete retained schedule')
        result['week_profiles'][day] = _profile(_csv(parts))
    for offset in range(229, 265, 9):
        peer = data[offset:offset + 9]
        flags, kind = peer[3:5]
        peer_address = peer[:3].hex().upper()
        if flags > 31 or kind > 5 or (flags & 2 and (not _radio(peer_address) or not kind)):
            raise ValueError('Invalid retained partner')
        if _radio(peer_address):
            result['partners'].append({'address': peer_address, 'observed': bool(flags & 1),
                'configured': bool(flags & 2), 'remove_requested': bool(flags & 8),
                'acknowledged': bool(flags & 16), 'type': kind,
                'last_seen_unix': int.from_bytes(peer[5:], 'big')})
    if data[0] >= 2:
        valve = data[269:273]
        if data[273] > 1 or data[274] > 2 or data[275] > 5 or b'\0' not in data[277:288]:
            raise ValueError('Invalid retained advanced fields')
        serial = data[277:288].split(b'\0')[0].decode('ascii')
        if serial and not _serial(serial):
            raise ValueError('Invalid retained serial number')
        result.update(serial_number=serial, device_type=data[275],
                      display_mode={0: None, 1: 'Setpoint', 2: 'Actual'}[data[274]])
        if data[273]:
            if valve[0] & 31 > 20 or valve[1] >> 5 > 6 or valve[1] & 31 > 23:
                raise ValueError('Invalid retained valve configuration')
            values = [(0, 5, 10, 15, 20, 25, 30, 60)[valve[0] >> 5],
                      (valve[0] & 31) * 5, DAYS[valve[1] >> 5], valve[1] & 31,
                      (valve[2] * 100 + 127) // 255, (valve[3] * 100 + 127) // 255]
            result.update(zip(VALVE, values))
            _valve(result)
    return result


def _device(value):
    if not isinstance(value, dict):
        raise ValueError('Invalid backup device')
    for key in ('attributes', 'state', 'week_profiles', 'backup', 'provenance'):
        if key in value and value[key] is not None and not isinstance(value[key], dict):
            raise ValueError('Invalid backup configuration block')
    result = _select(value, ('address', 'name', 'ha_name', 'room', 'serial_number', 'registry'))
    if 'ha_name' in result and result['ha_name'] is not None and (
            not isinstance(result['ha_name'], str) or len(result['ha_name']) > 100
            or any(ord(char) < 32 for char in result['ha_name'])):
        raise ValueError('Invalid Home Assistant name override')
    result['attributes'] = _select(value.get('attributes'), ATTRIBUTE_FIELDS)
    # Partner metadata has its own allowlist: never persist arbitrary nested data.
    if 'partners' in result['attributes']:
        peers = result['attributes']['partners']
        if not isinstance(peers, list) or len(peers) > 64:
            raise ValueError('Invalid backup partners')
        result['attributes']['partners'] = [_select(peer, (
            'address', 'type', 'same_group', 'observed', 'configured', 'requested',
            'remove_requested', 'acknowledged', 'last_seen_unix')) for peer in peers]
    result['state'] = _select(value.get('state'), ('mode', 'hvac_mode', 'target_temperature', 'preset_mode'))
    result['week_profiles'] = _select(value.get('week_profiles'), DAYS)
    result['provenance'] = _select(value.get('provenance'), PROVENANCE_FIELDS)
    backup = value.get('backup')
    if isinstance(backup, dict):
        result['backup'] = _select(backup, ('schema', 'source', 'state', 'cube_radio_address',
                                            'address', 'serial', 'kind'))
        settings = backup.get('settings', {})
        if not isinstance(settings, dict):
            raise ValueError('Invalid imported backup settings')
        for key in ('temperatures', 'valve', 'week_profiles'):
            if key in settings and not isinstance(settings[key], dict):
                raise ValueError('Invalid imported backup settings block')
        result['backup']['settings'] = {
            'temperatures': _select(settings.get('temperatures'), TEMPERATURES),
            'valve': _select(settings.get('valve'), VALVE),
            'week_profiles': _select(settings.get('week_profiles'), DAYS)}
    return result


def normalize_device(record):
    """Allowlist a cached device/import without requiring live Cube telemetry.

    Topic/Cube ownership is a separate coordinator check. This validates every
    imported supported value, including partial blocks, and strips unknown keys
    before the record can reach HA storage. No transport action is performed.
    """
    result = _device(_bounded(record))
    if not _radio(result.get('address')):
        raise ValueError('Invalid backup device address')
    backup = result.get('backup')
    if backup is None:
        return result
    if (type(backup.get('schema')) is not int or backup['schema'] != 1
            or backup.get('source') != 'max_backup' or backup.get('state') != 'Imported backup'
            or not _radio(backup.get('cube_radio_address'))
            or backup.get('address') != result['address'] or not _serial(backup.get('serial'))
            or type(backup.get('kind')) is not int or backup['kind'] not in (1, 2, 3)):
        raise ValueError('Invalid imported backup identity')
    settings = backup['settings']
    temperatures = settings['temperatures']
    for key, value in temperatures.items():
        if key == 'measurement_offset':
            _numeric(value, -3.5, 3.5, .5)
        elif key == 'window_open_duration':
            _numeric(value, 0, 255, 5)
        else:
            _numeric(value, 4.5, 30.5, .5)
    low, high = temperatures.get('min_temp'), temperatures.get('max_temp')
    if low is not None and high is not None and low > high:
        raise ValueError('Invalid imported temperature limits')
    for key in ('comfort_temp', 'eco_temp', 'window_open_temp'):
        value = temperatures.get(key)
        if value is not None and (low is not None and value < low or high is not None and value > high):
            raise ValueError('Invalid imported temperature limits')
    for key, value in settings['valve'].items():
        if key == 'boost_duration':
            if isinstance(value, bool) or value not in (0, 5, 10, 15, 20, 25, 30, 60):
                raise ValueError('Invalid imported boost duration')
        elif key == 'decalc_day':
            if value not in DAYS:
                raise ValueError('Invalid imported decalcification day')
        else:
            _numeric(value, 0, 23 if key == 'decalc_hour' else 100,
                     5 if key == 'boost_valve_position' else 1)
    settings['week_profiles'] = {day: _profile(profile) for day, profile in settings['week_profiles'].items()}
    return result


def create_snapshot(state, reason='manual'):
    if not isinstance(state, dict) or not isinstance(state.get('devices'), list) or len(state['devices']) > MAX_DEVICES:
        raise ValueError('Invalid backup device list')
    if reason not in ('manual', 'ha_backup'):
        raise ValueError('Invalid backup reason')
    result = {'format': FORMAT, 'version': VERSION, 'id': secrets.token_hex(12),
        'created_at': datetime.now(timezone.utc).isoformat(), 'reason': reason,
        'cube': _select(state.get('cube'), CUBE_FIELDS),
        'devices': [_device(device) for device in state['devices']]}
    result['sha256'] = hashlib.sha256(_json(result)).hexdigest()
    validate_snapshot(result)
    return result


def validate_snapshot(snapshot):
    _bounded(snapshot)
    if not isinstance(snapshot, dict) or len(_json(snapshot)) > MAX_BYTES:
        raise ValueError('Backup exceeds size limit')
    if snapshot.get('format') != FORMAT or snapshot.get('version') != VERSION:
        raise ValueError('Unsupported backup format or version')
    unsigned = {key: value for key, value in snapshot.items() if key != 'sha256'}
    digest = snapshot.get('sha256')
    if (not isinstance(digest, str) or not re.fullmatch('[0-9a-f]{64}', digest)
            or not hmac.compare_digest(digest, hashlib.sha256(_json(unsigned)).hexdigest())):
        raise ValueError('Backup checksum mismatch')
    if (not isinstance(snapshot.get('id'), str) or not re.fullmatch('[0-9a-f]{24}', snapshot['id'])
            or not isinstance(snapshot.get('created_at'), str)
            or snapshot.get('reason') not in ('manual', 'ha_backup')
            or not isinstance(snapshot.get('cube'), dict)
            or not isinstance(snapshot.get('devices'), list)
            or len(snapshot['devices']) > MAX_DEVICES):
        raise ValueError('Invalid backup structure')
    addresses = set()
    for device in snapshot['devices']:
        if not isinstance(device, dict) or not _radio(device.get('address')) or device['address'] in addresses:
            raise ValueError('Invalid or duplicate backup device address')
        addresses.add(device['address'])
        if device != _device(device):
            raise ValueError('Unsupported backup device fields')
        if device.get('registry'):
            decode_registry(device['registry'], device['address'])
    if set(snapshot['cube']) - set(CUBE_FIELDS) or set(snapshot) - {'format', 'version', 'id', 'created_at', 'reason', 'cube', 'devices', 'sha256'}:
        raise ValueError('Unsupported backup fields')
    return deepcopy(snapshot)


def _configuration(device, cube_radio=None):
    result = decode_registry(device['registry'], device['address']) if device.get('registry') else {}
    attrs = device.get('attributes', {})
    backup = device.get('backup', {})
    serial = device.get('serial_number') or attrs.get('serial_number') or result.get('serial_number')
    kind = attrs.get('device_type') or result.get('device_type')
    if (backup.get('schema') == 1 and backup.get('source') == 'max_backup'
            and backup.get('state') == 'Imported backup'
            and backup.get('cube_radio_address') == cube_radio and _radio(cube_radio)
            and backup.get('address') == device['address'] and _serial(serial)
            and backup.get('serial') == serial and backup.get('kind') == kind
            and kind in (1, 2, 3)):
        settings = backup.get('settings', {})
        imported = {**settings.get('temperatures', {}), **settings.get('valve', {}),
                    'week_profiles': settings.get('week_profiles', {}),
                    'imported_provenance': True}
        imported.update(result)
        imported['week_profiles'] = {**settings.get('week_profiles', {}), **result.get('week_profiles', {})}
        result = imported
    # Retained registry fills fields hidden by visibility preferences; explicit
    # values override only when actually known, never with null/unknown defaults.
    for key in ('serial_number', 'device_type'):
        if (_known(attrs.get(key)) and _known(result.get(key)) and result[key] != attrs[key]):
            raise ValueError('Conflicting device identity in retained registry')
    result.update({key: value for key, value in attrs.items() if _known(value)})
    for key in ('name', 'room', 'serial_number'):
        if _known(device.get(key)) or key in ('name', 'room') and isinstance(device.get(key), str):
            if key == 'serial_number' and _known(result.get(key)) and result[key] != device[key]:
                raise ValueError('Conflicting device serial numbers')
            result[key] = device[key]
    if 'ha_name' in device:
        # Null is a known, explicit absence of an HA override, not an unknown
        # firmware name. An omitted key leaves the current override untouched.
        result['ha_name'] = device['ha_name']
    result['week_profiles'] = {**result.get('week_profiles', {}), **device.get('week_profiles', {})}
    return result


def identity_pin(state):
    cube = state.get('cube', {})
    if (cube.get('identity_valid') is not True or cube.get('identity_conflict')
            or cube.get('identity_scan_pending') or not _radio(cube.get('max_radio_address'))
            or not _serial(cube.get('serial_number'))):
        raise ValueError('Original Cube identity must be verified')
    return {key: cube[key] for key in ('max_radio_address', 'serial_number', 'mac', 'mac_address')
            if _known(cube.get(key))}


def check_pin(pin, state):
    current = identity_pin(state)
    if any(current.get(key) != value for key, value in pin.items() if key != 'devices'):
        raise ValueError('Cube identity changed')
    devices = {device['address']: _configuration(device, current['max_radio_address']) for device in state.get('devices', [])}
    for address, expected in pin.get('devices', {}).items():
        if address not in devices or any(devices[address].get(key) != value for key, value in expected.items()):
            raise ValueError('Device identity changed')


def preview_snapshot(snapshot, current):
    snapshot = validate_snapshot(snapshot)
    pin = identity_pin(current)
    saved_cube = snapshot['cube']
    if (not _radio(saved_cube.get('max_radio_address')) or not _serial(saved_cube.get('serial_number'))
            or any(saved_cube.get(key) != value for key, value in pin.items() if key in saved_cube)
            or saved_cube['max_radio_address'] != pin['max_radio_address']
            or saved_cube['serial_number'] != pin['serial_number']):
        raise ValueError('Backup belongs to a different Cube')
    devices = {device['address']: _configuration(device, pin['max_radio_address']) for device in current.get('devices', [])}
    pin['devices'], operations = {}, []
    warnings = ['Retained and imported values are not fresh radio-confirmed configuration.',
                'Only known supported fields are restored; missing values remain unknown.']
    saved_devices = {device['address']: _configuration(device, saved_cube['max_radio_address']) for device in snapshot['devices']}
    for address, saved in saved_devices.items():
        live = devices.get(address)
        if live is None:
            warnings.append(f'{address}: device is not currently registered; skipped (no automatic pairing).')
            continue
        if not _serial(saved.get('serial_number')) or not _serial(live.get('serial_number')):
            warnings.append(f'{address}: verified device serial number is missing; skipped.')
            continue
        if saved['serial_number'] != live['serial_number'] or (_known(saved.get('device_type')) and _known(live.get('device_type')) and saved['device_type'] != live['device_type']):
            raise ValueError('Backup device identity conflicts with the registered device')
        pin['devices'][address] = {'serial_number': live['serial_number']}
        if _known(live.get('device_type')):
            pin['devices'][address]['device_type'] = live['device_type']
        if saved.get('imported_provenance'):
            warnings.append(f'{address}: includes imported backup values, not radio-confirmed.')

        def add(key, payload, before, after=None, expected=None):
            if after is None:
                after = payload
            if before == after:
                return
            op = {'address': address, 'label': key, 'topic': f'max/{address}/{key}/set',
                  'command': 'rename' if key == 'name' else key.split('/')[0],
                  'payload': str(payload), 'before': before, 'after': after}
            if expected:
                op['expected'] = expected
            operations.append(op)

        for key in ('name', 'room'):
            if key not in saved:
                continue
            value = saved[key]
            if not isinstance(value, str) or len(value.encode('utf-8')) > (31 if key == 'name' else 128) or any(ord(char) < 32 for char in value):
                raise ValueError('Invalid device name or room')
            add(key, value, live.get(key), expected='saved')
            if key == 'room' and operations and operations[-1]['label'] == 'room':
                operations[-1]['topic'] = 'ha/device/room'
        if 'ha_name' in saved and saved['ha_name'] != live.get('ha_name'):
            operations.append({'address': address, 'label': 'ha_name', 'command': 'ha_name',
                'topic': 'ha/device/name', 'payload': saved['ha_name'],
                'before': live.get('ha_name'), 'after': saved['ha_name'], 'expected': 'saved'})
        if _known(saved.get('group_id')):
            if saved.get('group_source') in (0, 'unknown'):
                warnings.append(f'{address}: unknown group provenance; group skipped.')
            else:
                group = _numeric(saved['group_id'], 0, 255)
                add('group_id', group, live.get('group_id'), group)
        device_type = saved.get('device_type')
        for keys, label, validator, supported in (
            (TEMPERATURES, 'config_temperatures', _temperature, device_type in (1, 2, 3)),
            (VALVE, 'config_valve', _valve, device_type in (1, 2))):
            if not supported:
                continue
            if all(_known(saved.get(key)) for key in keys):
                payload = validator(saved)
                before = validator(live) if all(_known(live.get(key)) for key in keys) else None
                add(label, payload, before)
            elif any(_known(saved.get(key)) for key in keys):
                warnings.append(f'{address}: incomplete {label}; skipped without defaults.')
        if device_type in (1, 2, 3):
            for day, profile in saved.get('week_profiles', {}).items():
                if day not in DAYS or not _known(profile):
                    continue
                value = _profile(profile)
                before = live.get('week_profiles', {}).get(day)
                add(f'week_profile/{day}', value, before)
        if saved.get('display_mode') in ('Actual', 'Setpoint') and device_type == 3:
            add('display_mode', saved['display_mode'], live.get('display_mode'))
        live_peers = live.get('partners')
        occupied = {peer.get('address') for peer in live_peers or []
                    if any(peer.get(key) for key in ('observed', 'configured', 'requested'))}
        for peer in saved.get('partners', []):
            if peer.get('configured') is not True or peer.get('remove_requested'):
                continue
            target = peer.get('address')
            target_saved, target_live = saved_devices.get(target, {}), devices.get(target, {})
            if (_serial(target_saved.get('serial_number')) and _serial(target_live.get('serial_number'))
                    and target_saved['serial_number'] != target_live['serial_number']):
                raise ValueError('Backup partner identity conflicts with the registered device')
            if (not _radio(target) or target == address or not _serial(target_saved.get('serial_number'))
                    or target_saved.get('serial_number') != target_live.get('serial_number')
                    or peer.get('type') not in (1, 2, 3, 4, 5)
                    or peer['type'] != target_live.get('device_type')):
                warnings.append(f'{address}: partner identity unavailable or conflicting; link skipped.')
                continue
            existing = next((p for p in live.get('partners', []) if p.get('address') == target), {})
            if existing.get('configured') is True and not existing.get('remove_requested'):
                continue
            if live_peers is None or target not in occupied and len(occupied) >= 4:
                warnings.append(f'{address}: no confirmed free partner slot; link skipped.')
                continue
            pin['devices'][target] = {'serial_number': target_live['serial_number'], 'device_type': target_live['device_type']}
            add('link', f'{target}:{peer["type"]}', None)
            occupied.add(target)
    return {'operations': operations, 'warnings': warnings[:256], 'count': len(operations), 'pin': pin}


class BackupManager:
    """Home Assistant Store boundary; storage restores never replay commands."""

    def __init__(self, hass, coordinator, *, store=None):
        self.hass, self.coordinator, self._store = hass, coordinator, store
        self._snapshots, self._previews = [], {}
        self._lock = asyncio.Lock()
        self._task = None
        self._cancel = False
        self._status = {'status': 'idle', 'total': 0, 'completed': 0, 'current': None, 'results': []}

    async def async_setup(self):
        if self._store is None:
            from homeassistant.helpers.storage import Store
            self._store = Store(self.hass, VERSION, f'{DOMAIN}.configuration_backups', atomic_writes=True)
        loaded = await self._store.async_load()
        if isinstance(loaded, dict) and isinstance(loaded.get('snapshots'), list):
            for snapshot in loaded['snapshots'][-MAX_SNAPSHOTS:]:
                try:
                    self._snapshots.append(validate_snapshot(snapshot))
                except (ValueError, TypeError, UnicodeError, KeyError):
                    continue
        managers = self.hass.data.setdefault(DOMAIN, {}).setdefault('backup_managers', [])
        if self not in managers:
            managers.append(self)

    async def async_create(self, reason='manual'):
        async with self._lock:
            snapshot = create_snapshot(self.coordinator.backup_state(), reason)
            snapshots = (self._snapshots + [snapshot])[-MAX_SNAPSHOTS:]
            while len(_json({'snapshots': snapshots})) > MAX_TOTAL_BYTES:
                snapshots.pop(0)
            await self._store.async_save({'snapshots': snapshots})
            self._snapshots = snapshots
            return {'id': snapshot['id'], 'snapshot': deepcopy(snapshot)}

    async def async_list(self):
        return [{key: snapshot[key] for key in ('id', 'created_at', 'reason')} |
                {'count': len(snapshot['devices'])} for snapshot in reversed(self._snapshots)]

    async def async_get(self, backup_id):
        for snapshot in self._snapshots:
            if snapshot['id'] == backup_id:
                return deepcopy(snapshot)
        raise ValueError('Backup not found')

    async def async_preview(self, snapshot):
        preview = preview_snapshot(snapshot, self.coordinator.backup_state())
        now = time.monotonic()
        self._previews = {token: item for token, item in self._previews.items() if item['expires'] > now}
        if len(self._previews) >= 5:
            del self._previews[next(iter(self._previews))]
        token = secrets.token_urlsafe(32)
        self._previews[token] = {'expires': now + TOKEN_SECONDS, 'preview': preview}
        return {key: deepcopy(value) for key, value in preview.items() if key != 'pin'} | {
            'token': token, 'expires_at': time.time() + TOKEN_SECONDS}

    @property
    def restore_status(self):
        return deepcopy(self._status)

    @property
    def cancel_requested(self):
        """Whether the coordinator must stop an operation not yet published."""
        return self._cancel

    async def async_restore(self, token):
        if self._task is not None and not self._task.done():
            raise ValueError('A restore is already running')
        item = self._previews.pop(token, None) if isinstance(token, str) else None
        if item is None or item['expires'] <= time.monotonic():
            raise ValueError('Restore confirmation is expired or already used')
        preview = item['preview']
        check_pin(preview['pin'], self.coordinator.backup_state())
        self._cancel = False
        self._status = {'id': secrets.token_hex(12), 'status': 'running',
                        'total': len(preview['operations']), 'completed': 0,
                        'current': None, 'results': []}
        create_task = getattr(self.hass, 'async_create_background_task', None)
        if create_task:
            self._task = create_task(self._run(preview), 'MAX Cube explicit restore')
        else:
            create_task = getattr(self.hass, 'async_create_task', asyncio.create_task)
            self._task = create_task(self._run(preview))
        return self.restore_status

    async def _run(self, preview):
        try:
            for operation in preview['operations']:
                if self._cancel:
                    break
                check_pin(preview['pin'], self.coordinator.backup_state())
                self._status['current'] = {key: operation[key] for key in ('address', 'label')}
                outcome = await self.coordinator.async_restore_operation(deepcopy(operation), deepcopy(preview['pin']))
                status = outcome.get('status') if isinstance(outcome, dict) else outcome
                if status == 'cancelled' and self._cancel:
                    self._status['results'].append({**self._status['current'], 'status': 'cancelled'})
                    self._status['status'] = 'cancelled'
                    return
                if status not in ('acknowledged', 'saved', 'confirmed', 'device-confirmed'):
                    safe_status = status if status in ('rejected', 'failed', 'timeout',
                        'cancelled', 'queue_full', 'unsupported', 'unconfirmed',
                        'invalid', 'configuration_unknown', 'busy', 'clock_unset',
                        'identity_unavailable', 'queue_expired') else 'unconfirmed'
                    self._status['results'].append({**self._status['current'], 'status': safe_status})
                    self._status.update(status='failed', error='Restore stopped after an unsuccessful operation. No automatic retry.')
                    return
                self._status['results'].append({**self._status['current'], 'status': status})
                self._status['completed'] += 1
            self._status['status'] = 'cancelled' if self._cancel else 'completed'
        except asyncio.CancelledError:
            self._status['status'] = 'cancelled'
            raise
        except Exception:
            # Do not expose arbitrary transport exception strings/payloads.
            self._status.update(status='failed', error='Restore stopped; the current operation may be unconfirmed. No automatic retry.')
            if self._status['current']:
                self._status['results'].append({**self._status['current'], 'status': 'unconfirmed'})
        finally:
            self._status['current'] = None

    async def async_cancel(self):
        self._cancel = True
        notify = getattr(self.coordinator, 'notify_restore_cancelled', None)
        if callable(notify):
            notify()
        return self.restore_status

    async def async_close(self):
        """Stop new scheduling on unload; do not interrupt a radio operation."""
        await self.async_cancel()
        self._previews.clear()
        managers = self.hass.data.get(DOMAIN, {}).get('backup_managers', [])
        if self in managers:
            managers.remove(self)
