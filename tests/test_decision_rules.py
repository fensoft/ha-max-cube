"""Pure decision rules; never contacts Home Assistant or heating hardware."""
import importlib
import unittest
from test_integration import module


class RulesTests(unittest.TestCase):
    def setUp(self):
        self.Decision = importlib.import_module('custom_components.local_max_cube.decision').Decision

    def engine(self, **settings):
        return self.Decision({'mode': 'active', 'entity_id': 'switch.heating',
                              'on_delay': 0, 'off_delay': 0, 'min_on': 0, 'min_off': 0, **settings})

    def room(self, key='a', valve=20, gap=.5, known=1, total=1, demand=True):
        return {'key': key, 'name': key, 'demand': demand, 'valve_opening': valve, 'known': known, 'total': total,
                'temperature_deficit': gap, 'temperature_source': 'wall:ABCDEF'}

    def test_explicit_relay_and_uncertain_off(self):
        engine = self.engine()
        self.assertEqual(engine.evaluate([self.room()], 'off', now=0)['action'], 'turn_on')
        result = engine.evaluate([], 'on', now=1)
        self.assertEqual(result['action'], 'turn_off')
        self.assertTrue(result['uncertain'])
        self.assertIsNone(result['demand'])
        self.assertEqual(engine.evaluate([self.room()], 'on', now=2, available=False)['action'], 'turn_off')

    def test_sum_is_positive_deficit_and_partial_sum_cannot_prove_off(self):
        engine = self.engine(use_rooms=False, use_sum=True)
        rooms = [self.room('a', gap=.7), self.room('b', gap=.5)]
        self.assertTrue(engine.evaluate(rooms, 'off', now=0)['demand'])
        rooms[1]['temperature_deficit'] = None
        result = engine.evaluate(rooms, 'on', now=1)
        self.assertIsNone(result['demand'])
        self.assertEqual(result['deficit_sum'], .7)
        rooms[0]['temperature_deficit'] = 1.2
        self.assertTrue(engine.evaluate(rooms, 'off', now=2)['demand'])
        rooms[0]['temperature_deficit'] = -.1
        rooms[1]['temperature_deficit'] = .2
        self.assertFalse(engine.evaluate(rooms, 'on', now=3)['demand'])

    def test_n_and_all_aggregation(self):
        rows = [self.room('a'), self.room('b', valve=0, gap=0, demand=False), self.room('c', valve=None, gap=None, demand=None)]
        self.assertIsNone(self.engine(aggregation='count', min_rooms=2).evaluate(rows, 'on', now=0)['demand'])
        self.assertFalse(self.engine(aggregation='all').evaluate(rows, 'on', now=0)['demand'])
        self.assertTrue(self.engine(aggregation='count', min_rooms=1).evaluate(rows, 'off', now=0)['demand'])

    def test_timing_and_emergency_off_bypass_on_hold(self):
        engine = self.engine(on_delay=120, off_delay=120, min_on=180, min_off=180)
        rows = [self.room()]
        self.assertIsNone(engine.evaluate(rows, 'off', now=0)['action'])
        self.assertEqual(engine.evaluate(rows, 'off', now=120)['remaining_seconds'], 60)
        self.assertEqual(engine.evaluate(rows, 'off', now=180)['action'], 'turn_on')
        self.assertIsNone(engine.evaluate(rows, 'on', now=181)['action'])
        result = engine.evaluate([], 'on', now=182)
        self.assertEqual(result['action'], 'turn_off')
        engine.evaluate(rows, 'off', now=183)
        self.assertIsNone(engine.evaluate(rows, 'off', now=302)['action'])
        self.assertEqual(engine.evaluate(rows, 'off', now=363)['action'], 'turn_on')

    def test_disabled_simulation_and_target_unavailable(self):
        for mode in ('disabled', 'simulation'):
            engine = self.engine(mode=mode)
            self.assertIsNone(engine.evaluate([], 'on', now=0)['action'])
        result = self.engine().evaluate([], 'unavailable', now=0)
        self.assertEqual(result['desired_state'], 'off')
        self.assertIsNone(result['action'])
        self.assertEqual(result['reason'], 'Stop requested, not confirmed')

    def test_strict_settings(self):
        for settings in ({'valve_on': True}, {'valve_off': 15}, {'gap_on': float('nan')},
                         {'sum_on': .3}, {'min_rooms': 1.5}, {'mode': 'bogus'},
                         {'room_rules': {'a': {'entity_id': 'switch.bad'}}},
                         {'use_rooms': False, 'use_sum': False}, {'entity_id': 'light.heating'}):
            with self.subTest(settings=settings), self.assertRaises(ValueError):
                self.engine(**settings)
        for value in (None, [], 'invalid'):
            with self.subTest(configuration=value), self.assertRaises(ValueError):
                self.engine().configure(value)

    def test_evidence_wall_priority_and_full_radiator_fallback(self):
        evidence = importlib.import_module('custom_components.local_max_cube.decision').room_evidence
        radiator = {'address': '111111', 'room_id': 'a', 'room_name': 'A', 'role': 'radiator',
                    'available': True, 'report_at': 100, 'current_temperature': 19,
                    'target_temperature': 21, 'valve_position': 20}
        wall = {**radiator, 'role': 'wall', 'address': '222222', 'current_temperature': 20}
        rows = [radiator, wall]
        result = evidence(rows, 100, 900)[0]
        self.assertEqual(result['temperature_deficit'], 1)
        self.assertEqual(result['temperature_source'], 'wall:222222')
        wall['available'] = False
        result = evidence(rows, 100, 900)[0]
        self.assertEqual(result['temperature_deficit'], 2)
        rows.append({**radiator, 'address': '333333', 'available': False})
        result = evidence(rows, 100, 900)[0]
        self.assertIsNone(result['temperature_deficit'])
        self.assertEqual(result['valve_opening'], 20)
        self.assertEqual((result['known'], result['total']), (1, 2))
        self.assertIsNone(evidence(rows, 1100, 900)[0]['valve_opening'])

    def test_normal_off_respects_stability_and_minimum_on(self):
        engine = self.engine(off_delay=120, min_on=180)
        engine.evaluate([self.room()], 'on', now=0)
        cold = [self.room(valve=0, gap=0, demand=False)]
        self.assertIsNone(engine.evaluate(cold, 'on', now=1)['action'])
        self.assertEqual(engine.evaluate(cold, 'on', now=121)['remaining_seconds'], 59)
        self.assertEqual(engine.evaluate(cold, 'on', now=180)['action'], 'turn_off')

    def test_global_and_or_and_explicit_missing_selection(self):
        rows = [self.room(gap=.5)]
        self.assertFalse(self.engine(use_sum=True, combine='and', sum_on=2, sum_off=1).evaluate(rows, 'on', now=0)['demand'])
        self.assertTrue(self.engine(use_sum=True, combine='or', sum_on=2, sum_off=1).evaluate(rows, 'off', now=0)['demand'])
        self.assertIsNone(self.engine(rooms=['missing']).evaluate(rows, 'on', now=0)['demand'])

    def test_repeated_reads_do_not_restart_pending_but_restart_does(self):
        settings = {'on_delay': 120}
        engine = self.engine(**settings)
        rows = [self.room()]
        for now in range(120):
            self.assertIsNone(engine.evaluate(rows, 'off', now=now)['action'])
        self.assertEqual(engine.evaluate(rows, 'off', now=120)['action'], 'turn_on')
        restarted = self.Decision(engine.settings)
        self.assertEqual(restarted.evaluate([], 'on', now=121)['action'], 'turn_off')
        self.assertIsNone(restarted.evaluate(rows, 'off', now=122)['action'])

    def test_explicit_temperature_age_cannot_be_refreshed_by_rf_only(self):
        evidence = importlib.import_module('custom_components.local_max_cube.decision').room_evidence
        radiator = {'address': '111111', 'room_id': 'a', 'room_name': 'A', 'role': 'radiator',
                    'available': True, 'report_at': 1000, 'temperature_at': 0,
                    'current_temperature': 10, 'target_temperature': 21, 'valve_position': 20}
        result = evidence([radiator], 1000, 900)[0]
        self.assertIsNone(result['temperature_deficit'])
        self.assertEqual(result['valve_opening'], 20)
        radiator['temperature_at'] = 999
        self.assertEqual(evidence([radiator], 1000, 900)[0]['temperature_deficit'], 11)


if __name__ == '__main__':
    unittest.main()
