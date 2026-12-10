"""Read-only HA/MQTT observations for empirical thermal profiles."""
from datetime import datetime
from hashlib import sha256
from statistics import median

from .runtime_models import finite


def _device_type(device):
    """Radio reports may omit pairing metadata; use the validated registry."""
    kind = device.get('attributes', {}).get('device_type')
    if type(kind) is int and kind in (1, 2, 3, 4, 5):
        return kind
    if device.get('registry'):
        from .backup_store import decode_registry
        try:
            record = decode_registry(device['registry'], device['address'])
            kind = record.get('device_type')
            if type(kind) is int and kind in (1, 2, 3, 4, 5):
                return kind
            return {1: 1, 2: 3, 3: 4, 4: 5}.get(record['kind'])
        except (ValueError, KeyError, UnicodeError):
            pass
    if finite(device.get('state', {}).get('valve_position')) is not None:
        return 1
    return None


def _entity(hass, entity_id):
    state = getattr(hass, 'states', {}).get(entity_id)
    if state is None or state.state in ('unknown', 'unavailable') or getattr(state, 'attributes', {}).get('restored'):
        return None
    return state


def _temperature(hass, entity_id, now, stale, *, allow_weather=False):
    state = _entity(hass, entity_id)
    if state is None:
        return None, None
    attrs = getattr(state, 'attributes', {})
    weather = allow_weather and entity_id.startswith('weather.')
    value = finite(attrs.get('temperature') if weather else state.state, -1000, 1000)
    unit = attrs.get('temperature_unit' if weather else 'unit_of_measurement')
    if value is None or unit not in ('°C', '°F', 'C', 'F', 'K'):
        return None, None
    stamp = getattr(state, 'last_reported', None) or getattr(state, 'last_updated', None)
    stamp = stamp.timestamp() if isinstance(stamp, datetime) else None
    if stamp is None or not 0 <= now-stamp <= stale:
        return None, None
    value = (value-32)*5/9 if unit in ('°F', 'F') else value-273.15 if unit == 'K' else value
    return (value, stamp) if -80 <= value <= 150 else (None, None)


def collect(coordinator, settings):
    """No services, publications, registry writes or fallback between source modes."""
    hass, now = coordinator.hass, coordinator.clock()
    stale = settings['stale_seconds']
    water, _ = _temperature(hass, settings['return_entity'], now, stale)
    outdoor, _ = _temperature(hass, settings['outdoor_entity'], now, stale, allow_weather=True)
    activity = _entity(hass, settings['activity_entity'])
    value = None
    if settings['activity_mode'] == 'return_temperature':
        value = water
    elif activity is not None:
        attribute = settings['activity_attribute'] if settings['activity_mode'] == 'entity' else ''
        candidate = activity.attributes.get(attribute) if attribute else activity.state
        if isinstance(candidate, (str, bool, int, float)):
            value = str(candidate).lower() if isinstance(candidate, bool) else str(candidate)
    grouped = {}
    for device in coordinator.devices.values():
        key, _ = coordinator._room(device)
        grouped.setdefault(key, []).append(device)
    # Include every known radiator, including unassigned rooms. Never interpret
    # missing/retained valve telemetry as closed, or room maxima as total load.
    network = []
    for key, devices in grouped.items():
        for device in devices:
            if _device_type(device) not in (1, 2):
                continue
            opening = finite(device.get('state', {}).get('valve_position'), 0, 100)
            stamp = finite(device.get('report_at'), max(0, now-stale), now)
            fresh = bool(coordinator.available and device.get('available') and
                         device.get('_thermal_state_live') and stamp is not None and opening is not None)
            network.append((key, device['address'], opening if fresh else None))
    topology = sha256(repr(sorted((key, address) for key, address, _ in network)).encode()).hexdigest()
    network_valid = (0 < len(network) <= 256 and all(value is not None for _, _, value in network)
        and not any(_device_type(device) is None for device in coordinator.devices.values())
        and sum(room.get('total', 0) for room in coordinator.rooms) <= len(network))
    rooms = []
    for room in coordinator.rooms[:64]:
        key = room['key']
        members = grouped.get(key, [])
        temperature, stamp, source = None, None, ''
        identity = ''
        override = settings['temperature_entities'].get(key)
        if override:
            source = override
            identity = override
            temperature, stamp = _temperature(hass, override, now, stale)
        else:
            walls = [d for d in members if _device_type(d) == 3]
            candidates = walls or [d for d in members if _device_type(d) in (1, 2)]
            readings = []
            for device in candidates:
                reading = finite(device.get('state', {}).get('current_temperature'), -30, 60)
                measured = finite(device.get('_thermal_temperature_at'), 0, now)
                report = finite(device.get('report_at'), 0, now)
                if (reading is not None and measured is not None and report is not None
                        and device.get('available') and now-measured <= stale and now-report <= stale):
                    readings.append((reading, measured,
                                     device['address'] + ':' + str(device.get('_thermal_generation', 0))))
            source = 'MAX wall thermostat' if walls else 'MAX radiator temperature'
            identity = ','.join(sorted(address for _, _, address in readings))
            if readings:
                temperature, stamp = median(v for v, _, _ in readings), min(t for _, t, _ in readings)
        contacts = [d for d in members if _device_type(d) == 4]
        windows = []
        for contact in contacts:
            report = finite(contact.get('report_at'), 0, now)
            window = contact.get('state', {}).get('window')
            windows.append(window == 'open' if contact.get('available') and contact.get('_thermal_state_live')
                           and report is not None
                           and now-report <= stale and window in ('open', 'closed') else None)
        window_open = True if True in windows else None if None in windows else False
        complete = room.get('total', 0) > 0 and room.get('known') == room.get('total')
        radiators = [d for d in members if _device_type(d) in (1, 2)]
        complete = complete and all(d.get('available') and
            finite(d.get('report_at'), max(0, now-stale), now) is not None for d in radiators)
        own = [value for member, _, value in network if member == key]
        other = [value for member, _, value in network if member != key]
        network_context = (dict(topology=topology, own_total=len(own),
            own_open=sum(value > 0 for value in own), own_opening=sum(own)/len(own),
            other_total=len(other), other_open=sum(value > 0 for value in other),
            other_opening=sum(other)) if network_valid and own else None)
        rooms.append({'key': key, 'name': room['name'], 'temperature': temperature,
            'temperature_at': stamp, 'temperature_source': source,
            'temperature_identity': identity,
            'invalid_reason': 'cube_unavailable' if not coordinator.available else
                              'incomplete_coverage' if not complete else 'unknown_temperature' if temperature is None else None,
            'valve_opening': room.get('valve_opening'), 'window_open': window_open,
            'network_context': network_context,
            'valid': bool(coordinator.available and complete and temperature is not None)})
    return {'rooms': rooms, 'activity_value': value, 'return_temperature': water,
            'outdoor_temperature': outdoor}
