"""Temperature-specific RF evidence, independent of MQTT publication frequency."""

FIELDS = ('temperature_sequence', 'temperature_sample_tick', 'temperature_age_seconds')


def observe(device, payload, now, retain, old_temperature, measured):
    """Consume RAM-only markers; retained/repeated payloads never create evidence."""
    marked = any(key in payload for key in FIELDS)
    if marked:
        device['_thermal_marked'] = True
    if not device.get('_thermal_marked'):
        # Older firmware cannot prove equal-valued independent measurements.
        if retain:
            device.pop('_thermal_temperature_at', None)
        elif measured is not None and (measured != old_temperature or
                                      device.get('_thermal_temperature_at') is None):
            device['_thermal_temperature_at'] = now
        return

    values = tuple(payload.get(key) for key in FIELDS)
    valid = (measured is not None and all(type(value) is int and
             0 <= value <= 0xffffffff for value in values) and values[0] > 0)
    if not valid:
        device.pop('_thermal_temperature_at', None)
        return
    sequence, tick, age = values
    token = (sequence, tick)
    previous = device.get('_thermal_measurement_token')
    device['_thermal_measurement_token'] = token
    if retain:
        device.pop('_thermal_temperature_at', None)
        return
    if previous == token:
        # Never move a timestamp forward because a cached state was republished.
        return
    if previous and (sequence < previous[0] or tick < previous[1]):
        # Reboot/wrap: valid new data, but do not bridge a live learning segment.
        device['_thermal_generation'] = device.get('_thermal_generation', 0) + 1
    device['_thermal_temperature_at'] = now - age
