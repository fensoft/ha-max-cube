"""Passive, bounded empirical temperature observations; no control or power model."""
from copy import deepcopy
import math
import re
from statistics import median, quantiles

DEFAULTS = {
    'enabled': False, 'activity_mode': 'switch', 'activity_entity': '',
    'activity_attribute': '', 'active_values': ['on'], 'inactive_values': ['off'],
    'return_entity': '', 'outdoor_entity': '', 'temperature_entities': {},
    'return_on': 35, 'return_off': 30, 'activity_delay': 180, 'stale_seconds': 900,
}
METRICS = ('heating_rate', 'cooling_rate', 'reaction_minutes', 'residual_rise')
LIMIT = 128


def _network_valid(value):
    if not isinstance(value, dict) or set(value) != {'topology', 'own_total', 'own_open',
            'own_opening_band', 'other_total', 'other_open', 'other_opening_band', 'return_band'}:
        return False
    if not isinstance(value['topology'], str) or not re.fullmatch('[0-9a-f]{64}', value['topology']):
        return False
    for prefix in ('own', 'other'):
        total, opened = value[prefix+'_total'], value[prefix+'_open']
        if (type(total) is not int or type(opened) is not int or
                not (1 if prefix == 'own' else 0) <= total <= 256 or not 0 <= opened <= total):
            return False
    own, other, water = (value[key] for key in ('own_opening_band', 'other_opening_band', 'return_band'))
    return (value['own_total'] + value['other_total'] <= 256 and
            type(own) is int and own in (0, 25, 50, 75, 100) and
            own <= 100*value['own_open']/value['own_total'] and
            type(other) is int and 0 <= other <= value['other_open']*100 and other % 100 == 0 and
            (water is None or type(water) is int and -50 <= water <= 150 and water % 10 == 0))


def _network_context(source, water, require_water):
    raw = source.get('network_context')
    if not isinstance(raw, dict) or require_water and water is None:
        return None
    try:
        own, other = raw['own_opening'], raw['other_opening']
        if (not _number(own, 0, 100) or not _number(other, 0, raw['other_total']*100)
                or not _number(raw['own_total'], 1, 256)
                or own > 100*raw['own_open']/raw['own_total'] or other > 100*raw['other_open']
                or (raw['own_open'] == 0) != (own == 0) or (raw['other_open'] == 0) != (other == 0)):
            return None
        result = {key: raw[key] for key in ('topology', 'own_total', 'own_open', 'other_total', 'other_open')}
        result.update(own_opening_band=int(own//25)*25, other_opening_band=int(other//100)*100,
                      return_band=int(water//10)*10 if water is not None else None)
        return result if _network_valid(result) else None
    except (KeyError, TypeError, ValueError, OverflowError):
        return None


def _band(delta):
    if not _number(delta):
        return None
    # Celsius decimal measurements can subtract to 9.999999999999998 instead of
    # 10. Only snap machine-scale error, never a meaningful temperature gap.
    boundary = round(delta / 5) * 5
    if math.isclose(delta, boundary, rel_tol=0, abs_tol=1e-10):
        delta = boundary
    return math.floor(delta / 5) * 5


def _summary(evidence):
    """Summarize only the supplied cohort, including each metric's own context."""
    result, ranges = {}, {}
    for metric, records in evidence.items():
        values = [record['value'] if isinstance(record, dict) else record for record in records]
        result[metric] = median(values) if values else None
        contexts = [record for record in records if isinstance(record, dict)]
        ranges[metric] = ({key: ([min(pair[0] for pair in pairs), max(pair[1] for pair in pairs)]
                               if (pairs := [record[key] for record in contexts
                                              if record[key] is not None]) else None)
                           for key in ('indoor', 'outdoor', 'delta')} if contexts else None)
        if contexts:
            durations = [record['duration_seconds'] for record in contexts]
            ranges[metric]['duration_seconds'] = [min(durations), max(durations)]
    result['sample_counts'] = {metric: len(records) for metric, records in evidence.items()}
    count = min(result['sample_counts']['heating_rate'], result['sample_counts']['cooling_rate'])
    result['confidence'] = ('high' if count >= 10 else 'medium' if count >= 3 else
                            'low' if any(evidence.values()) else 'insufficient')
    result['ranges'] = ranges
    return result


def _report_metric(records, total, scope):
    values = sorted(record['value'] if isinstance(record, dict) else record for record in records)
    count = len(values)
    lower, upper = ((quantiles(values, n=4, method='inclusive')[0], quantiles(values, n=4, method='inclusive')[2])
                    if count >= 4 else (values[0], values[-1]) if count else (None, None))
    return dict(value=median(values) if count else None, count=count, total_count=total,
                lower=lower, upper=upper,
                scope=scope if count else 'none',
                confidence='high' if count >= 10 else 'medium' if count >= 3 else 'low' if count else 'insufficient')


def _comparable(record, delta, network):
    """Nearby observed conditions, not an extrapolation into current conditions."""
    if not isinstance(record, dict) or record.get('delta') is None or delta is None or network is None:
        return False
    old = record.get('network')
    if old is None or any(old[key] != network[key] for key in ('topology', 'own_total', 'other_total', 'own_open')):
        return False
    if abs(_band(record['delta'][0]) - _band(delta)) > 5:
        return False
    for key, distance in (('own_opening_band', 25), ('other_open', 1), ('other_opening_band', 100), ('return_band', 10)):
        a, b = old[key], network[key]
        if a is None or b is None:
            if a != b:
                return False
        elif abs(a-b) > distance:
            return False
    return True


def _influence(records, factor, metric):
    """Disjoint matched historical strata; associations only, never causal fits."""
    result = dict(factor=factor, metric=metric, status='undetermined', change=None,
                  low_count=0, high_count=0, strata=0, lower=None, upper=None)
    strata = {}
    for record in records:
        if not isinstance(record, dict) or not record.get('network') or record.get('delta') is None:
            continue
        network = record['network']
        if network['return_band'] is None or any(record[key][1]-record[key][0] > 2 for key in ('indoor', 'delta')):
            continue
        excluded = {'own_opening_band'} if factor == 'own_valves' else {'other_open', 'other_opening_band'} if factor == 'other_radiators' else {'return_band'} if factor == 'return_temperature' else set()
        indoor = math.floor(sum(record['indoor']) / 4)
        delta = _band(sum(record['delta']) / 2)
        controls = tuple((key, value) for key, value in sorted(network.items()) if key not in excluded)
        key = (indoor, None if factor == 'outdoor_gap' else delta, controls)
        level = (network['own_opening_band'] if factor == 'own_valves' else
                 (network['other_open'], network['other_opening_band']) if factor == 'other_radiators' else
                 network['return_band'] if factor == 'return_temperature' else delta)
        strata.setdefault(key, {}).setdefault(level, []).append(record['value'])
    effects, lows, highs, low_count, high_count = [], [], [], 0, 0
    for levels in strata.values():
        supported = sorted(level for level, values in levels.items() if len(values) >= 3)
        if len(supported) < 2:
            continue
        low, high = supported[0], supported[-1]
        if factor == 'other_radiators' and (high[0] <= low[0] or high[1] < low[1]):
            continue
        effects.append(median(levels[high])-median(levels[low]))
        low_count += len(levels[low])
        high_count += len(levels[high])
        lows.append(low[0] if isinstance(low, tuple) else low)
        highs.append(high[0] if isinstance(high, tuple) else high)
    if len(effects) < 2:
        return result
    change = median(effects)
    agreement = sum(effect*change > 0 for effect in effects) / len(effects)
    if abs(change) < .05 or agreement < .75:
        return result
    result.update(status='observed', change=round(change, 4), low_count=low_count,
                  high_count=high_count, strata=len(effects), lower=min(lows), upper=max(highs))
    return result


def thermal_synthesis(evidence, delta, network, network_required):
    """Bounded reporting derived from completed observations; persistence untouched."""
    metrics = {}
    for metric, records in evidence.items():
        comparable = ([] if network_required and network is None else
                      [record for record in records if _comparable(record, delta, network)])
        selected = comparable if len(comparable) >= 3 else records
        metrics[metric] = _report_metric(selected, len(records), 'comparable' if len(comparable) >= 3 else 'global')
    influences = [_influence(evidence[metric], factor, metric) for factor, metric in (
        ('own_valves', 'heating_rate'), ('other_radiators', 'heating_rate'),
        ('return_temperature', 'heating_rate'), ('outdoor_gap', 'cooling_rate'))]
    return dict(metrics=metrics, influences=influences)


def _valid_observation(record, metric, version):
    low, high = ((-1800, 0) if metric == 'cooling_rate' else
                 (0, 1440) if metric == 'reaction_minutes' else
                 (0, 1800) if metric == 'heating_rate' else (0, 150))
    if not isinstance(record, dict):
        return _number(record, low, high)
    fields = {'value', 'indoor', 'outdoor', 'delta', 'duration_seconds'}
    if (version not in (2, 3) or set(record) not in (fields, fields | {'network'}) or
            'network' in record and (version != 3 or not _network_valid(record['network']))):
        return False
    if not _number(record['value'], low, high) or not _number(record['duration_seconds'], 300, 1e12):
        return False
    for key, bounds in (('indoor', (-50, 100)), ('outdoor', (-80, 80)), ('delta', (-130, 180))):
        pair = record[key]
        if key != 'indoor' and pair is None and version == 3 and 'network' in record:
            continue
        if (not isinstance(pair, list) or len(pair) != 2 or
                not all(_number(value, *bounds) for value in pair) or pair[0] > pair[1]):
            return False
    indoor, outdoor, delta = record['indoor'], record['outdoor'], record['delta']
    if outdoor is None or delta is None:
        return outdoor is None and delta is None
    return (_band(delta[0]) == _band(delta[1]) and
            indoor[0] - outdoor[1] - 1e-6 <= delta[0] <= delta[1] <= indoor[1] - outdoor[0] + 1e-6)


def _number(value, low=-1e12, high=1e12):
    return type(value) in (int, float) and math.isfinite(value) and low <= value <= high


def _text(value, limit=128, empty=False):
    return (isinstance(value, str) and (empty or bool(value)) and len(value) <= limit
            and all(ord(char) >= 32 for char in value))


def _entity(value, domains=None):
    return (isinstance(value, str) and (not value or bool(re.fullmatch(
        r'[a-z_]+\.[a-z0-9_]{1,120}', value)))
        and (not value or domains is None or value.split('.')[0] in domains))


def thermal_settings(value=None):
    """Validate settings atomically; partial settings merge with public defaults."""
    if value is not None and (not isinstance(value, dict) or set(value) - set(DEFAULTS)):
        raise ValueError('Invalid thermal settings')
    result = deepcopy({**DEFAULTS, **(value or {})})
    if type(result['enabled']) is not bool or result['activity_mode'] not in (
            'switch', 'entity', 'return_temperature'):
        raise ValueError('Invalid thermal mode')
    for field in ('activity_entity', 'return_entity', 'outdoor_entity'):
        domains = ('sensor', 'weather') if field == 'outdoor_entity' else ('sensor',) if field != 'activity_entity' else (
            ('switch',) if result['activity_mode'] == 'switch' else None)
        if not _entity(result[field], domains):
            raise ValueError('Invalid thermal entity')
    selected = 'return_entity' if result['activity_mode'] == 'return_temperature' else 'activity_entity'
    if result['enabled'] and not result[selected]:
        raise ValueError('Choose an activity source')
    if not _text(result['activity_attribute'], empty=True):
        raise ValueError('Invalid activity attribute')
    for field in ('active_values', 'inactive_values'):
        values = result[field]
        if (not isinstance(values, list) or not 1 <= len(values) <= 16
                or any(not _text(item, 128) for item in values)
                or len(set(values)) != len(values)
                or any(item.lower() in ('unknown', 'unavailable') for item in values)):
            raise ValueError('Invalid activity values')
    if set(result['active_values']) & set(result['inactive_values']):
        raise ValueError('Activity values overlap')
    entities = result['temperature_entities']
    if (not isinstance(entities, dict) or len(entities) > 64
            or any(not _text(key) or not _entity(entity, ('sensor',))
                   for key, entity in entities.items())):
        raise ValueError('Invalid room temperature entities')
    if (not _number(result['return_on'], -50, 150)
            or not _number(result['return_off'], -50, 150)
            or result['return_off'] >= result['return_on']
            or not _number(result['activity_delay'], 0, 3600)
            or not _number(result['stale_seconds'], 60, 86400)):
        raise ValueError('Invalid thermal thresholds')
    return result


class ThermalProfiles:
    """Completed contiguous segments supply evidence, not physical capacity claims."""

    def __init__(self, settings=None):
        self.settings = thermal_settings(settings)
        self._rooms = {}
        self._reset_live()

    def _reset_live(self):
        self._activity = None
        self._pending = None
        self._activity_at = None
        self._sample_at = None
        self._return_temperature = None
        self._outdoor_temperature = None
        for room in self._rooms.values():
            room.update(temperature=None, temperature_source=None, temperature_delta=None, status='waiting',
                        segment=None, last=None, current_network=None, network_enabled=False)

    def configure(self, settings):
        if not isinstance(settings, dict):
            raise ValueError('Invalid thermal settings')
        candidate = thermal_settings({**self.settings, **settings})
        if candidate != self.settings:
            if any(candidate[key] != self.settings[key] for key in DEFAULTS if key != 'enabled'):
                self._rooms = {}
            self.settings = candidate
            self._reset_live()

    def activity(self, value, now):
        """Resolve one fresh source value. Callers must supply None for stale data."""
        if not self.settings['enabled'] or not _number(now):
            self._activity, self._pending = None, None
            return None
        if (self._activity_at is not None and
                (now < self._activity_at or now - self._activity_at > self.settings['stale_seconds'])):
            self._activity, self._pending = None, None
        self._activity_at = now
        mode = self.settings['activity_mode']
        if mode != 'return_temperature':
            on = ['on'] if mode == 'switch' else self.settings['active_values']
            off = ['off'] if mode == 'switch' else self.settings['inactive_values']
            self._activity = True if value in on else False if value in off else None
            return self._activity
        if not _number(value, -50, 150):
            self._activity, self._pending = None, None
            return None
        desired = (True if value >= self.settings['return_on'] else
                   False if value <= self.settings['return_off'] else self._activity)
        if desired is None or desired == self._activity:
            self._pending = None
            return self._activity
        if self._pending is None or self._pending[0] != desired:
            self._pending = (desired, now)
        if now - self._pending[1] >= self.settings['activity_delay']:
            self._activity, self._pending = desired, None
        return self._activity

    def _new_room(self, key, name):
        return dict(key=key, name=name, temperature=None, temperature_source=None, temperature_delta=None,
                    status='waiting', evidence={metric: [] for metric in METRICS},
                    cycles=0, segment=None, last=None, current_network=None, network_enabled=False)

    @staticmethod
    def _add(room, metric, value):
        value = round(value, 6)
        segment = room['segment']
        if segment['conditions'] is not None:
            value = dict(value=value, **deepcopy(segment['conditions']),
                         duration_seconds=segment['points'][-1][0] - segment['points'][0][0])
            if segment.get('network') is not None:
                value['network'] = deepcopy(segment['network'])
        elif segment.get('network') is not None:
            temperatures = [point[1] for point in segment['points']]
            value = dict(value=value, indoor=[min(temperatures), max(temperatures)], outdoor=None,
                         delta=None, network=deepcopy(segment['network']),
                         duration_seconds=segment['points'][-1][0] - segment['points'][0][0])
        room['evidence'][metric].append(value)
        del room['evidence'][metric][:-LIMIT]

    def _finish(self, room):
        segment = room['segment']
        points = segment['points']
        if len(points) < 3 or points[-1][0] - points[0][0] < 300:
            return
        # A slope is endpoint change over independently reported measurements.
        slope = (points[-1][1] - points[0][1]) * 3600 / (points[-1][0] - points[0][0])
        if segment['heating']:
            if slope >= 0:
                self._add(room, 'heating_rate', slope)
                room['cycles'] = min(1000000, room['cycles'] + 1)
            if segment['transition']:
                started, baseline = segment['baseline']
                reaction = next((point for point in points
                                 if point[0] >= started and point[1] >= baseline + .1), None)
                if reaction and reaction[0] - started <= 86400:
                    self._add(room, 'reaction_minutes', (reaction[0] - started) / 60)
        else:
            if slope <= 0:
                self._add(room, 'cooling_rate', slope)
            if segment['transition']:
                started, baseline = segment['baseline']
                early = [temp for at, temp in points if 0 <= at - started <= 3600]
                if early:
                    self._add(room, 'residual_rise', max([baseline, *early]) - baseline)

    def sample(self, now, rooms, activity, return_temperature=None, outdoor_temperature=None):
        """Observe fresh room measurements at most once/minute; never bridge gaps."""
        if not self.settings['enabled'] or not _number(now):
            return
        gated = self._sample_at is not None and 0 <= now - self._sample_at < 60
        gap = self._sample_at is not None and (now < self._sample_at or
                  now - self._sample_at > self.settings['stale_seconds'])
        if not gated:
            self._sample_at = now
        self._activity = activity if type(activity) is bool else None
        self._return_temperature = return_temperature if _number(return_temperature, -50, 150) else None
        self._outdoor_temperature = outdoor_temperature if _number(outdoor_temperature, -80, 80) else None
        context = (self._return_temperature, self._outdoor_temperature)
        present = set()
        for source in (rooms if isinstance(rooms, list) else [])[:64]:
            if not isinstance(source, dict) or not _text(source.get('key')):
                continue
            key = source['key']
            if key in present:
                continue
            present.add(key)
            if key not in self._rooms:
                if len(self._rooms) >= 64:
                    continue
                self._rooms[key] = self._new_room(key, source.get('name', key))
            room = self._rooms[key]
            room['name'] = source.get('name') if _text(source.get('name')) else key
            temp, at = source.get('temperature'), source.get('temperature_at')
            origin = source.get('temperature_source')
            identity = source.get('temperature_identity', origin)
            room['temperature_source'] = origin if _text(origin) else None
            room['temperature'] = temp if _number(temp, -50, 100) else None
            room['temperature_delta'] = (temp - self._outdoor_temperature
                if room['temperature'] is not None and self._outdoor_temperature is not None else None)
            band = _band(room['temperature_delta'])
            room['network_enabled'] = 'network_context' in source
            network = _network_context(source, self._return_temperature, bool(self.settings['return_entity']))
            room['current_network'] = network
            reason = ('unknown_activity' if self._activity is None else
                      (source.get('invalid_reason') if source.get('invalid_reason') in
                       ('cube_unavailable', 'incomplete_coverage', 'unknown_temperature', 'stale_temperature')
                       else 'invalid') if source.get('valid') is not True else
                      'window_open' if source.get('window_open') is True else
                      'unknown_window' if source.get('window_open') is not False else
                      'stale_temperature' if not _number(at) or not 0 <= now - at <= self.settings['stale_seconds'] else
                      'unknown_temperature' if room['temperature'] is None or room['temperature_source'] is None else
                      'unknown_valve' if not _number(source.get('valve_opening'), 0, 100) else None)
            if reason:
                room.update(status=reason, segment=None, last=None)
                continue
            room['status'] = 'observing'
            last = room['last']
            if gap or (last and (origin != last[2] or identity != last[3] or at < last[0]
                                  or at - last[0] > self.settings['stale_seconds'])):
                room['segment'], room['last'], last = None, None, None
            segment = room['segment']
            if room['network_enabled'] and network is None:
                room.update(segment=None, last=None)
                continue
            heating = self._activity and source['valve_opening'] > 0
            network_changed = segment is not None and segment.get('network') != network
            previous_heating = segment['heating'] if segment is not None else None
            if network_changed:
                # Close valid old conditions before adopting new valve/return
                # context. Load changes alone are not heat-on/off transitions.
                self._finish(room)
                room['segment'] = segment = None
            if segment and any(old is not None and new is not None and abs(new - old) > limit
                               for old, new, limit in zip(segment['context'], context, (5, 3))):
                # Reset the learning window, not the independent-measurement
                # watermark: cached room data cannot acquire new weather context.
                room['segment'] = None
            elif segment:
                segment['context'] = tuple(old if old is not None else new
                                           for old, new in zip(segment['context'], context))
            segment = room['segment']
            if segment is not None and segment['condition_bin'] != band:
                # Context changes are not heating transitions and cannot bridge
                # cohorts, including when a cached value is seen inside the gate.
                room['segment'] = segment = None
            if segment is None or segment['heating'] != heating:
                transition = (segment is not None or network_changed and previous_heating != heating)
                if segment is not None:
                    self._finish(room)
                # Cached current temperature is a transition baseline, never a new
                # independent observation. Only genuinely newer measurements count.
                segment = dict(heating=heating, transition=transition, points=[], context=context,
                               condition_bin=band, conditions=None,
                               network=deepcopy(network), context_since=now,
                               baseline=(now, temp))
                room['segment'] = segment
            if gated or (last and at <= last[0]) or (network is not None and at < segment['context_since']):
                continue
            segment['points'].append((at, temp))
            if band is not None:
                if segment['conditions'] is None:
                    # The transition baseline may be cached under older weather.
                    # Only independently accepted measurements describe a cohort.
                    segment['conditions'] = {key: [value, value] for key, value in (
                        ('indoor', temp), ('outdoor', self._outdoor_temperature),
                        ('delta', room['temperature_delta']))}
                for key, value in (('indoor', temp), ('outdoor', self._outdoor_temperature),
                                   ('delta', room['temperature_delta'])):
                    pair = segment['conditions'][key]
                    pair[0], pair[1] = min(pair[0], value), max(pair[1], value)
            # Cap live segment memory; long uninterrupted operation needs no unlimited history.
            if len(segment['points']) > 360:
                del segment['points'][1]
            room['last'] = (at, temp, origin, deepcopy(identity))
        for key in self._rooms.keys() - present:
            self._rooms[key].update(status='missing', temperature=None, temperature_delta=None,
                                    segment=None, last=None, current_network=None)

    def public_state(self):
        rooms = []
        for room in self._rooms.values():
            evidence = room['evidence']
            row = {field: room[field] for field in ('key', 'name', 'temperature',
                   'temperature_source', 'temperature_delta', 'cycles', 'status')}
            row.update(_summary(evidence))
            bands = sorted({_band(record['delta'][0]) for records in evidence.values()
                            for record in records if isinstance(record, dict) and record['delta'] is not None})
            profiles = [{**_summary({metric: [record for record in records
                         if isinstance(record, dict) and record['delta'] is not None and _band(record['delta'][0]) == low]
                         for metric, records in evidence.items()}), 'lower': low, 'upper': low+5}
                        for low in bands]
            current = _band(room['temperature_delta'])
            row['current_condition'] = {'lower': current, 'upper': current+5} if current is not None else None
            row['current_profile'] = next((deepcopy(profile) for profile in profiles
                if profile['lower'] == current), _summary({metric: [] for metric in METRICS}))
            row['condition_profiles'] = profiles
            contexts = {}
            for metric, records in evidence.items():
                for record in records:
                    if not isinstance(record, dict) or 'network' not in record:
                        continue
                    low, network = _band(record['delta'][0]) if record['delta'] is not None else None, record['network']
                    identity = (low, tuple(sorted(network.items())))
                    group = contexts.setdefault(identity, {'lower': low, 'upper': low+5 if low is not None else None,
                        'network': deepcopy(network), 'evidence': {key: [] for key in METRICS}})
                    group['evidence'][metric].append(record)
            row['context_profiles'] = [{**{key: value for key, value in group.items() if key != 'evidence'},
                                        **_summary(group['evidence'])} for group in contexts.values()]
            row['current_network'] = deepcopy(room['current_network'])
            row['network_context_required'] = room['network_enabled']
            if room['network_enabled']:
                row['current_profile'] = next((deepcopy(profile) for profile in row['context_profiles']
                    if current is not None and profile['lower'] == current and profile['network'] == room['current_network']),
                    _summary({metric: [] for metric in METRICS}))
            row['legacy_condition_profiles'] = [{**_summary({metric: [record for record in records
                         if isinstance(record, dict) and 'network' not in record and record['delta'] is not None and _band(record['delta'][0]) == low]
                         for metric, records in evidence.items()}), 'lower': low, 'upper': low+5}
                        for low in bands]
            row['unconditioned_profile'] = _summary({metric: [record for record in records
                if not isinstance(record, dict)] for metric, records in evidence.items()})
            live_context = self.settings['enabled'] and room['status'] == 'observing'
            row['observed_summary'] = thermal_synthesis(evidence,
                room['temperature_delta'] if live_context else None,
                room['current_network'] if live_context else None, room['network_enabled'])
            rooms.append(row)
        return dict(settings=deepcopy(self.settings), activity=self._activity,
                    activity_estimated=self.settings['activity_mode'] == 'return_temperature',
                    return_temperature=self._return_temperature,
                    outdoor_temperature=self._outdoor_temperature,
                    rooms=rooms)

    def dump(self):
        return dict(version=3, settings=deepcopy(self.settings), rooms=[
            {field: deepcopy(room[field]) for field in ('key', 'name', 'evidence', 'cycles')}
            for room in self._rooms.values()])

    def load(self, data):
        """Restore validated summaries only, atomically; never restore a live segment."""
        try:
            if (not isinstance(data, dict) or set(data) != {'version', 'settings', 'rooms'} or
                    type(data['version']) is not int or data['version'] not in (1, 2, 3)):
                return False
            settings = thermal_settings(data['settings'])
            if not isinstance(data['settings'], dict) or set(data['settings']) != set(DEFAULTS):
                return False
            if not isinstance(data['rooms'], list) or len(data['rooms']) > 64:
                return False
            rooms = {}
            for row in data['rooms']:
                if (not isinstance(row, dict) or set(row) != {'key', 'name', 'evidence', 'cycles'}
                        or not _text(row['key']) or not _text(row['name']) or row['key'] in rooms
                        or type(row['cycles']) is not int or not 0 <= row['cycles'] <= 1000000
                        or not isinstance(row['evidence'], dict) or set(row['evidence']) != set(METRICS)):
                    return False
                for metric, values in row['evidence'].items():
                    if (not isinstance(values, list) or len(values) > LIMIT or
                            any(not _valid_observation(value, metric, data['version']) for value in values)):
                        return False
                room = self._new_room(row['key'], row['name'])
                room.update(evidence=deepcopy(row['evidence']), cycles=row['cycles'])
                rooms[row['key']] = room
        except (ValueError, TypeError, KeyError):
            return False
        self.settings, self._rooms = settings, rooms
        self._reset_live()
        return True
