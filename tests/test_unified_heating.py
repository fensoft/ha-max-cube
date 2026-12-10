"""One authoritative room calculation feeds HA entities and global aggregation."""
import importlib
import unittest
from test_integration import module


class UnifiedHeatingTests(unittest.TestCase):
    def setUp(self):
        self.models = importlib.import_module('custom_components.local_max_cube.decision')

    def devices(self, valve=20, gap=.5, now=1000, complete=True):
        base = {'room_id': 'a', 'room_name': 'A', 'available': True, 'report_at': now,
                'target_temperature': 21, 'current_temperature': 21-gap}
        rows = [{**base, 'address': '111111', 'role': 'radiator', 'valve_position': valve},
                {**base, 'address': '222222', 'role': 'wall'}]
        if not complete:
            rows.append({**base, 'address': '333333', 'role': 'radiator', 'available': False})
        return rows

    def shared(self, **settings):
        return self.models.RoomDemand({'criterion': 'both', 'valve_on': 15, 'valve_off': 5,
            'gap_on': .4, 'gap_off': .1, 'delay_seconds': 0, **settings})

    def decision(self, **settings):
        return self.models.Decision({'mode': 'active', 'entity_id': 'switch.heating',
            'on_delay': 0, 'off_delay': 0, 'min_on': 0, 'min_off': 0, **settings})

    def test_decision_consumes_exact_authoritative_demand(self):
        rows = self.shared().update(self.devices(valve=3, gap=1), 1000)
        self.assertIs(rows[0]['demand'], False)
        decision = self.decision().evaluate(rows, 'on', now=1000)
        self.assertIs(decision['rooms'][0]['demand'], rows[0]['demand'])
        self.assertEqual(decision['action'], 'turn_off')
        # A global evaluator may not reinterpret contradictory raw metrics.
        rows[0].update(demand=True, valve_opening=0, temperature_deficit=0)
        self.assertTrue(self.decision().evaluate(rows, 'off', now=1001)['demand'])

    def test_global_api_rejects_duplicate_room_settings(self):
        for value in ({'criterion': 'valve'}, {'valve_on': 30}, {'room_rules': {}}, {'strategy': 'rules'}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.decision(**value)

    def test_room_overrides_apply_once_for_all_consumers(self):
        model = self.shared(room_rules={'a': {'valve_on': 30, 'valve_off': 10}})
        self.assertFalse(model.update(self.devices(valve=5), 1000)[0]['demand'])
        self.assertFalse(model.update(self.devices(valve=20), 1001)[0]['demand'])
        rows = model.update(self.devices(valve=30), 1002)
        self.assertTrue(rows[0]['demand'])
        self.assertTrue(self.decision().evaluate(rows, 'off', now=1002)['demand'])

    def test_partial_coverage_and_unknown_are_not_off(self):
        model = self.shared(criterion='valve')
        self.assertTrue(model.update(self.devices(valve=20, complete=False), 1000)[0]['demand'])
        rows = model.update(self.devices(valve=2, complete=False), 1001)
        self.assertIsNone(rows[0]['demand'])
        self.assertEqual(self.decision().evaluate(rows, 'on', now=1001)['action'], 'turn_off')

    def test_shared_debounce_and_source_change(self):
        model = self.shared(criterion='temperature', delay_seconds=10)
        self.assertIsNone(model.update(self.devices(), 1000)[0]['demand'])
        self.assertTrue(model.update(self.devices(), 1010)[0]['demand'])
        rows = self.devices(gap=.2, now=1011)
        rows[1]['available'] = False
        self.assertIsNone(model.update(rows, 1011)[0]['demand'])

    def test_automatic_wall_priority_and_radiator_fallback_remain_available(self):
        model = self.shared(criterion='auto')
        rows = self.devices(valve=0, gap=1)
        self.assertTrue(model.update(rows, 1000)[0]['demand'])
        rows[1]['available'] = False
        self.assertFalse(model.update(rows, 1001)[0]['demand'])

    def test_custom_settings_migrate_to_shared_not_duplicate(self):
        demand, decision = self.models.migrate_heating(
            {'on_threshold': 10, 'off_threshold': 5, 'delay_seconds': 120, 'stale_seconds': 900},
            {'mode': 'active', 'enabled': True, 'entity_id': 'switch.heating', 'strategy': 'rules',
             'criterion': 'both', 'valve_on': 25, 'valve_off': 6, 'gap_on': .8, 'gap_off': .2,
             'room_rules': {'a': {'valve_on': 35}}, 'on_delay': 20})
        self.assertEqual((demand['valve_on'], demand['gap_on'], demand['delay_seconds']), (25, .8, 0))
        self.assertEqual(demand['room_rules']['a']['valve_on'], 35)
        self.assertNotIn('room_rules', decision)
        self.assertEqual(decision['on_delay'], 20)
        self.assertEqual(decision['mode'], 'simulation')

    def test_legacy_migration_preserves_native_thresholds_and_total_delay(self):
        demand, decision = self.models.migrate_heating(
            {'on_threshold': 12, 'off_threshold': 4, 'temperature_on_delta': .3,
             'temperature_off_delta': 0, 'delay_seconds': 45, 'stale_seconds': 800},
            {'enabled': False, 'entity_id': '', 'rooms': []})
        self.assertEqual((demand['criterion'], demand['valve_on'], demand['gap_on'], demand['delay_seconds']),
                         ('auto', 12, .3, 45))
        self.assertEqual((decision['on_delay'], decision['off_delay'], decision['min_on'], decision['min_off']), (0, 0, 0, 0))
        repeated = self.models.migrate_heating(demand, decision, schema=2)
        self.assertEqual(repeated, (demand, decision))

    def test_invalid_shared_rule_is_rejected_atomically(self):
        model = self.shared()
        original = model.settings.copy()
        with self.assertRaises(ValueError):
            model.configure({'room_rules': {'a': {'valve_off': 90}}})
        self.assertEqual(model.settings, original)

    def test_shared_schmitt_boundaries_and_partial_band(self):
        model = self.shared(criterion='valve')
        self.assertIsNone(model.update(self.devices(valve=10), 1000)[0]['demand'])
        self.assertTrue(model.update(self.devices(valve=15), 1001)[0]['demand'])
        self.assertTrue(model.update(self.devices(valve=10), 1002)[0]['demand'])
        self.assertIsNone(model.update(self.devices(valve=10, complete=False), 1003)[0]['demand'])
        self.assertFalse(model.update(self.devices(valve=5), 1004)[0]['demand'])

    def test_shared_and_or_respect_unknown_inputs(self):
        devices = self.devices(valve=20, gap=.5)
        devices[0]['valve_position'] = None
        self.assertIsNone(self.shared(room_combine='and').update(devices, 1000)[0]['demand'])
        self.assertTrue(self.shared(room_combine='or').update(devices, 1000)[0]['demand'])
        devices[1]['current_temperature'] = 21
        devices[0]['current_temperature'] = 21
        self.assertFalse(self.shared(room_combine='and').update(devices, 1000)[0]['demand'])

    def test_shared_temperature_age_and_stale_rf_are_unknown(self):
        devices = self.devices()
        for device in devices:
            device['temperature_at'] = 0
        self.assertIsNone(self.shared(criterion='temperature').update(devices, 1000)[0]['demand'])
        self.assertIsNone(self.shared(criterion='auto').update(devices, 2000)[0]['demand'])

    def test_shared_settings_strict_validation(self):
        for settings in ({'valve_on': True}, {'gap_on': float('nan')}, {'delay_seconds': -1},
                         {'room_rules': {'a': {'entity_id': 'switch.bad'}}}, {'stale_seconds': 0}):
            with self.subTest(settings=settings), self.assertRaises(ValueError):
                self.shared(**settings)
        with self.assertRaises(ValueError):
            self.shared(criterion='auto', gap_on=6)


if __name__ == '__main__':
    unittest.main()
