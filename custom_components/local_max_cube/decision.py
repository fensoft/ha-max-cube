"""Bounded three-valued heating decision engine. No Home Assistant side effects."""
from copy import deepcopy
import math
import re
import time
from .runtime_models import HeatingDemand

RULE_DEFAULTS = {'criterion': 'both', 'room_combine': 'and', 'valve_on': 15,
                 'valve_off': 5, 'gap_on': .4, 'gap_off': .1}
DECISION_DEFAULTS = {'enabled': False, 'mode': 'disabled', 'entity_id': '', 'rooms': [],
                     'use_rooms': True, 'aggregation': 'any', 'min_rooms': 1,
                     'use_sum': False, 'sum_on': 1.2, 'sum_off': .3,
                     'combine': 'or', 'on_delay': 120, 'off_delay': 120,
                     'min_on': 180, 'min_off': 180}


def number(value, low=0, high=100000):
    return (value if type(value) in (int, float) and math.isfinite(value)
            and low <= value <= high else None)


def _rule(value):
    if not isinstance(value, dict) or set(value) - set(RULE_DEFAULTS):
        raise ValueError('Invalid decision rule')
    result = {**RULE_DEFAULTS, **value}
    if result['criterion'] not in ('auto', 'valve', 'temperature', 'both') or result['room_combine'] not in ('and', 'or'):
        raise ValueError('Invalid decision rule')
    if result['criterion'] == 'auto' and any(number(result[key], 0, 5) is None for key in ('gap_on', 'gap_off')):
        raise ValueError('Invalid automatic thermostat gap')
    for prefix, high in (('valve', 100), ('gap', 30)):
        on, off = result[prefix+'_on'], result[prefix+'_off']
        if number(on, 0, high) is None or number(off, 0, high) is None or off >= on:
            raise ValueError('Invalid decision hysteresis')
    return result


def decision_settings(value=None):
    value = {} if value is None else value
    if not isinstance(value, dict) or set(value) - set(DECISION_DEFAULTS):
        raise ValueError('Invalid decision settings')
    result = deepcopy({**DECISION_DEFAULTS, **value})
    if type(result['enabled']) is not bool:
        raise ValueError('Invalid decision settings')
    if 'mode' not in value:
        result['mode'] = 'active' if result['enabled'] else 'disabled'
    if result['mode'] not in ('disabled', 'simulation', 'active'):
        raise ValueError('Invalid decision mode')
    result['enabled'] = result['mode'] == 'active'
    entity = result['entity_id']
    if (not isinstance(entity, str) or entity and not re.fullmatch(r'(?:switch|input_boolean)\.[a-z0-9_]{1,120}', entity)
            or result['enabled'] and not entity):
        raise ValueError('Choose a relay or helper')
    rooms = result['rooms']
    valid_key = lambda key: isinstance(key, str) and 0 < len(key) <= 128 and all(ord(c) >= 32 for c in key)
    if (not isinstance(rooms, list) or len(rooms) > 64 or any(not valid_key(key) for key in rooms)
            or len(set(rooms)) != len(rooms)):
        raise ValueError('Invalid decision rooms')
    if (result['aggregation'] not in ('any', 'count', 'all')
            or result['combine'] not in ('and', 'or') or type(result['min_rooms']) is not int
            or not 1 <= result['min_rooms'] <= 64):
        raise ValueError('Invalid decision aggregation')
    if any(type(result[key]) is not bool for key in ('use_rooms', 'use_sum')) or not (result['use_rooms'] or result['use_sum']):
        raise ValueError('Choose a decision rule')
    for key in ('on_delay', 'off_delay', 'min_on', 'min_off'):
        if number(result[key], 0, 86400) is None:
            raise ValueError('Invalid decision delay')
    if (number(result['sum_on'], 0, 1920) is None or number(result['sum_off'], 0, 1920) is None
            or result['sum_off'] >= result['sum_on']):
        raise ValueError('Invalid decision hysteresis')
    return result


def combine(values, kind='or', count=1):
    if not values:
        return None
    required = len(values) if kind == 'and' else count
    yes = sum(value is True for value in values)
    unknown = sum(value is None for value in values)
    return True if yes >= required else False if yes + unknown < required else None


def room_evidence(devices, now, stale_seconds):
    """Fresh wall pair first; otherwise worst radiator gap with full coverage."""
    groups = {}
    for device in devices:
        groups.setdefault(str(device['room_id']), []).append(device)
    output = []
    for key, members in sorted(groups.items()):
        def fresh(device):
            stamp = number(device.get('report_at'), 0, now + 5)
            return device.get('available') is True and stamp is not None and 0 <= now-stamp <= stale_seconds

        def pair(device):
            current = number(device.get('current_temperature'), -30, 60)
            target = number(device.get('target_temperature'), 4.5, 30.5)
            if not fresh(device) or current is None or target is None:
                return None
            if 'temperature_at' in device:
                stamp = number(device['temperature_at'], 0, now)
                if stamp is None or not 0 <= now-stamp <= stale_seconds:
                    return None
            gap = 0 if device.get('mode') == 'off' else max(0, target-current)
            return (round(gap, 6), device['address'], current, target)

        radiators = [device for device in members if device['role'] == 'radiator']
        valves = [number(device.get('valve_position'), 0, 100) for device in radiators if fresh(device)]
        valves = [valve for valve in valves if valve is not None]
        walls = sorted((value for device in members if device['role'] == 'wall'
                        and (value := pair(device)) is not None), key=lambda value: value[1])
        pairs = [pair(device) for device in radiators]
        chosen = walls[0] if walls else max(pairs) if pairs and all(value is not None for value in pairs) else None
        source = ('wall:' + chosen[1] if walls else 'radiators:' + ','.join(sorted(device['address'] for device in radiators))) if chosen else None
        output.append({'key': key, 'name': members[0]['room_name'],
                       'valve_opening': max(valves) if valves else None, 'known': len(valves),
                       'total': len(radiators), 'temperature_deficit': chosen[0] if chosen else None,
                       'temperature_source': source, 'current_temperature': chosen[2] if chosen else None,
                       'target_temperature': chosen[3] if chosen else None})
    return output


class Hysteresis:
    """Strict three-valued Schmitt triggers shared by independent metrics."""

    def _threshold(self, metric, value, on, off, *, complete=True, identity=None):
        previous, previous_id = self._states.get(metric, (None, None))
        if identity != previous_id:
            previous = None
        if value is None:
            result = None
        elif value >= on:
            result = True
        elif not complete:
            result = None
        elif value <= off:
            result = False
        else:
            result = previous
        self._states[metric] = (result, identity)
        return result


class Decision(Hysteresis):
    """Independent rules with conservative evidence and observed-target timing."""

    def __init__(self, settings=None):
        self.settings = decision_settings(settings)
        self._states = {}
        self._target = None
        self._target_since = None
        self._pending = None
        self._pending_since = None
        self._last_now = None

    def configure(self, value):
        if not isinstance(value, dict):
            raise ValueError('Invalid decision settings')
        merged = {**self.settings, **value}
        if 'enabled' in value and 'mode' not in value:
            merged['mode'] = 'active' if value['enabled'] else 'disabled'
        self.__init__(merged)

    def evaluate(self, rooms, target_state, *, available=True, now=None):
        now = time.monotonic() if now is None else now
        if self._last_now is not None and now < self._last_now:
            self.__init__(self.settings)
        self._last_now = now
        s = self.settings
        current = {room['key']: room for room in rooms}
        keys = s['rooms'] or list(current)
        rows = [current.get(key, {'key': key, 'name': key}) for key in keys]
        # Authoritative room states are inputs, not recalculated here.
        evaluated = [{**deepcopy(row), 'demand': row.get('demand') if type(row.get('demand')) is bool else None}
                     for row in rows]
        deficits = [number(row.get('temperature_deficit'), -100, 100) if available else None for row in rows]
        deficits = [max(0, value) if value is not None else None for value in deficits]
        identities = [(row['key'], row.get('temperature_source')) for row in rows]
        subtotal = round(sum(value for value in deficits if value is not None), 6)
        sum_value = self._threshold('sum', subtotal if any(x is not None for x in deficits) else None,
                                    s['sum_on'], s['sum_off'], complete=bool(rows) and all(x is not None for x in deficits),
                                    identity=tuple(identities))
        values = [row['demand'] for row in evaluated]
        rooms_value = combine(values, 'and' if s['aggregation'] == 'all' else 'or',
                              s['min_rooms'] if s['aggregation'] == 'count' else 1)
        demand = combine(([rooms_value] if s['use_rooms'] else []) + ([sum_value] if s['use_sum'] else []), s['combine'])
        if not available:
            demand = None
        uncertain = demand is None
        desired = 'on' if demand is True else 'off'
        target = target_state if target_state in ('on', 'off') else None
        if target != self._target or self._target_since is None:
            self._target, self._target_since = target, now
        remaining = 0
        reason = 'Uncertain: output OFF' if uncertain else 'Heat requested' if demand else 'Rooms idle'
        if desired != target and not uncertain:
            if self._pending != desired:
                self._pending, self._pending_since = desired, now
            remaining = max(0, (s['on_delay'] if desired == 'on' else s['off_delay']) - (now-self._pending_since),
                                (s['min_off'] if target == 'off' else s['min_on']) - (now-self._target_since))
        else:
            self._pending = self._pending_since = None
        action = None
        if s['mode'] == 'disabled':
            status, reason = 'disabled', 'Output disabled'
        elif s['mode'] == 'simulation':
            status = 'simulation'
        elif target is None:
            status, reason = 'unavailable', 'Stop requested, not confirmed' if desired == 'off' else 'Target unavailable'
        elif remaining:
            status, reason = 'waiting', 'Waiting for stability or minimum duration'
        else:
            action = 'turn_'+desired if desired != target else None
            status = 'pending' if action else desired
        return {'settings': deepcopy(s), 'demand': demand, 'desired_state': desired, 'uncertain': uncertain,
                'status': status, 'reason': reason, 'target_state': target, 'action': action,
                'known': sum(value is not None for value in values), 'total': len(values),
                'remaining_seconds': math.ceil(remaining), 'rooms': evaluated, 'deficit_sum': subtotal,
                'sum_complete': bool(rows) and all(x is not None for x in deficits),
                'rooms_demand': rooms_value, 'sum_demand': sum_value}


ROOM_DEFAULTS = {**RULE_DEFAULTS, 'criterion': 'auto', 'valve_on': 10, 'valve_off': 5,
                 'gap_on': .2, 'gap_off': 0, 'room_rules': {}, 'delay_seconds': 120,
                 'stale_seconds': 900}
ROOM_ALIASES = {'on_threshold': 'valve_on', 'off_threshold': 'valve_off',
                'temperature_on_delta': 'gap_on', 'temperature_off_delta': 'gap_off'}


def room_settings(value=None):
    value = {} if value is None else value
    if not isinstance(value, dict):
        raise ValueError('Invalid demand settings')
    value = {ROOM_ALIASES.get(key, key): item for key, item in value.items()}
    if set(value) - set(ROOM_DEFAULTS):
        raise ValueError('Invalid demand settings')
    result = deepcopy({**ROOM_DEFAULTS, **value})
    base = _rule({key: result[key] for key in RULE_DEFAULTS})
    if number(result['delay_seconds'], 0, 3600) is None or number(result['stale_seconds'], 30, 86400) is None:
        raise ValueError('Invalid demand settings')
    rules = result['room_rules']
    if (not isinstance(rules, dict) or len(rules) > 64
            or any(not isinstance(key, str) or not 0 < len(key) <= 128
                   or any(ord(char) < 32 for char in key) for key in rules)):
        raise ValueError('Invalid demand rooms')
    for rule in rules.values():
        if not isinstance(rule, dict) or set(rule) - set(RULE_DEFAULTS):
            raise ValueError('Invalid demand rule')
        _rule({**base, **rule})
    return result


class RoomDemand(Hysteresis):
    """The only room-demand calculation, shared by entities, panel and output."""

    def __init__(self, settings=None):
        self.settings = room_settings(settings)
        self._states = {}
        self._rooms = {}
        self._automatic = {}
        self._last_now = None

    def configure(self, value):
        if not isinstance(value, dict):
            raise ValueError('Invalid demand settings')
        normalized = {ROOM_ALIASES.get(key, key): item for key, item in value.items()}
        candidate = room_settings({**self.settings, **normalized})
        if candidate != self.settings:
            self.__init__(candidate)

    def update(self, devices, now):
        if self._last_now is not None and now < self._last_now:
            self.__init__(self.settings)
        self._last_now = now
        groups = {}
        for device in devices:
            groups.setdefault(str(device['room_id']), []).append(device)
        evidence = room_evidence(devices, now, self.settings['stale_seconds'])
        base = {key: self.settings[key] for key in RULE_DEFAULTS}
        output = []
        for row in evidence:
            key = row['key']
            rule = {**base, **self.settings['room_rules'].get(key, {})}
            if rule['criterion'] == 'auto':
                legacy_settings = {'on_threshold': rule['valve_on'], 'off_threshold': rule['valve_off'],
                    'temperature_on_delta': rule['gap_on'], 'temperature_off_delta': rule['gap_off'],
                    'delay_seconds': self.settings['delay_seconds'], 'stale_seconds': self.settings['stale_seconds']}
                engine = self._automatic.get(key)
                if engine is None:
                    engine = self._automatic[key] = HeatingDemand(legacy_settings)
                elif engine.settings != legacy_settings:
                    engine.configure(legacy_settings)
                members = []
                for device in groups[key]:
                    member = dict(device)
                    if 'temperature_at' in member:
                        stamp = number(member['temperature_at'], 0, now)
                        if stamp is None or not 0 <= now-stamp <= self.settings['stale_seconds']:
                            member['current_temperature'] = None
                    members.append(member)
                calculated = engine.update(members, now)[0]
                # The same selected temperature pair is visible even in valve fallback.
                source = calculated['source']
                calculated.update({name: row[name] for name in ('temperature_deficit', 'temperature_source',
                                  'current_temperature', 'target_temperature')})
                calculated.update(rule=deepcopy(rule), source=source)
                output.append(calculated)
                continue
            self._automatic.pop(key, None)
            identity = (rule['criterion'], row['temperature_source'] if rule['criterion'] != 'valve' else None)
            state = self._rooms.setdefault(key, {'value': None, 'target': None, 'since': now, 'identity': identity})
            if state['identity'] != identity:
                state.update(value=None, target=None, since=now, identity=identity)
            complete = bool(row['total'] and row['known'] == row['total'])
            v = self._threshold((key, 'v'), row['valve_opening'], rule['valve_on'], rule['valve_off'], complete=complete)
            t = self._threshold((key, 't'), row['temperature_deficit'], rule['gap_on'], rule['gap_off'],
                                identity=row['temperature_source'])
            desired = v if rule['criterion'] == 'valve' else t if rule['criterion'] == 'temperature' else combine([v, t], rule['room_combine'])
            if desired is None:
                state.update(value=None, target=None, since=now)
            else:
                if not complete and rule['criterion'] != 'temperature' and desired and state['value'] is False:
                    state.update(value=None, target=None, since=now)
                if desired == state['value']:
                    state.update(target=None, since=now)
                else:
                    if state['target'] != desired:
                        state.update(target=desired, since=now)
                    if now-state['since'] >= self.settings['delay_seconds']:
                        state.update(value=desired, target=None, since=now)
            pending = state['target'] is not None
            source = ('valves' if rule['criterion'] == 'valve' else 'combined' if rule['criterion'] == 'both'
                      else 'wall_thermostat' if (row['temperature_source'] or '').startswith('wall:') else 'radiator_temperature')
            warnings = ['Incomplete radiator coverage'] if row['known'] < row['total'] else []
            output.append({**row, 'demand': state['value'], 'rule': deepcopy(rule), 'pending': pending,
                           'reason': 'Pending' if pending else 'Current' if desired is not None else 'Waiting for data',
                           'source': source, 'source_address': (row['temperature_source'] or '').split(':')[-1] or None,
                           'warnings': warnings})
        keys = set(groups)
        self._states = {key: value for key, value in self._states.items() if key[0] in keys}
        self._rooms = {key: value for key, value in self._rooms.items() if key in keys}
        self._automatic = {key: value for key, value in self._automatic.items() if key in keys}
        return output


def migrate_heating(demand=None, decision=None, *, schema=1):
    """Deterministically pick one prior rule source, then persist only once."""
    demand = {} if demand is None else demand
    decision = {} if decision is None else decision
    if not isinstance(demand, dict) or not isinstance(decision, dict):
        raise ValueError('Invalid heating settings')
    if schema == 2:
        return room_settings(demand), decision_settings(decision)
    allowed_previous = set(DECISION_DEFAULTS) | set(RULE_DEFAULTS) | {'strategy', 'room_rules'}
    if set(decision) - allowed_previous:
        raise ValueError('Invalid heating settings')
    shared = room_settings(demand)
    globals_ = {key: value for key, value in decision.items() if key in DECISION_DEFAULTS}
    if decision.get('strategy') == 'rules':
        shared = room_settings({**shared, **{key: decision.get(key, default) for key, default in RULE_DEFAULTS.items()},
                                'room_rules': decision.get('room_rules', {}), 'delay_seconds': 0})
    else:
        globals_.update(use_rooms=True, use_sum=False, aggregation='any', combine='or',
                        on_delay=0, off_delay=0, min_on=0, min_off=0)
    if globals_.get('mode') == 'active' or globals_.get('enabled'):
        globals_.update(mode='simulation', enabled=False)
    return shared, decision_settings(globals_)
