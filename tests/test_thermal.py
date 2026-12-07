"""Synthetic observations only: passive empirical thermal profiles."""
import importlib.util
from pathlib import Path
import unittest

PATH = Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/thermal.py'
spec = importlib.util.spec_from_file_location('thermal_profiles', PATH)
thermal = importlib.util.module_from_spec(spec)
if PATH.exists():
    spec.loader.exec_module(thermal)


class ThermalTests(unittest.TestCase):
    def model(self, **settings):
        self.assertTrue(hasattr(thermal, 'ThermalProfiles'), 'Passive thermal model is missing')
        return thermal.ThermalProfiles({'enabled': True, 'activity_entity': 'switch.test', **settings})

    def room(self, now, temp=20, **extra):
        return dict(key='1', name='Office', temperature=temp, temperature_at=now,
                    temperature_source='wall', valve_opening=30, window_open=False,
                    valid=True, **extra)

    def row(self, model):
        return model.public_state()['rooms'][0]

    def test_disabled_default_and_strict_atomic_configuration(self):
        model = self.model()
        model.configure({'enabled': False})
        model.sample(0, [self.room(0)], True)
        self.assertEqual(model.public_state()['rooms'], [])
        for bad in [{'enabled': 1}, {'nope': 2}, {'return_on': 20, 'return_off': 30},
                    {'activity_mode': 'auto'}, {'activity_entity': 'bad'},
                    {'active_values': ['off']}, {'stale_seconds': float('nan')},
                    {'temperature_entities': {'1': 'switch.room'}}, {'activity_delay': True}]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                model.configure(bad)
        self.assertFalse(model.public_state()['settings']['enabled'])

    def test_activity_modes_unknown_and_temperature_debounce(self):
        model = self.model()
        self.assertTrue(model.activity('on', 0))
        self.assertIsNone(model.activity('unknown', 1))
        self.assertFalse(model.activity('off', 2))
        model.configure({'activity_mode': 'return_temperature', 'return_entity': 'sensor.return_water',
                         'activity_delay': 120})
        self.assertIsNone(model.activity(40, 0))
        self.assertIsNone(model.activity(40, 60))
        self.assertTrue(model.activity(40, 120))
        self.assertTrue(model.activity(32, 180))
        self.assertTrue(model.activity(29, 240))
        self.assertFalse(model.activity(29, 360))
        self.assertIsNone(model.activity(None, 400))
        self.assertIsNone(model.activity(40, 410))
        self.assertTrue(model.public_state()['activity_estimated'])

    def test_empirical_slopes_reaction_and_post_closure_rise(self):
        model = self.model()
        for now, temp, active in [(0, 20, False), (60, 20, True), (360, 20.5, True),
                                  (660, 21, True), (720, 21, False), (1020, 21.3, False),
                                  (1320, 21.1, False), (1620, 20.8, False),
                                  (1920, 20.5, False), (1980, 20.5, True)]:
            model.sample(now, [self.room(now, temp)], active)
        row = self.row(model)
        self.assertAlmostEqual(row['heating_rate'], 6)
        self.assertLess(row['cooling_rate'], 0)
        self.assertEqual(row['reaction_minutes'], 5)
        self.assertAlmostEqual(row['residual_rise'], .3)
        self.assertEqual(row['cycles'], 1)
        self.assertEqual(row['confidence'], 'low')

    def test_repeated_echoes_never_manufacture_evidence(self):
        model = self.model()
        for now in range(0, 601, 60):
            model.sample(now, [self.room(0)], True)
        model.sample(660, [self.room(660)], False)
        row = self.row(model)
        self.assertIsNone(row['heating_rate'])
        self.assertEqual(row['cycles'], 0)
        self.assertEqual(row['confidence'], 'insufficient')

    def test_distinct_stable_measurements_record_zero_slopes_not_reaction(self):
        model = self.model()
        for now in (0, 180, 360):
            model.sample(now, [self.room(now)], True)
        model.sample(540, [self.room(540)], False)
        for now in (720, 900):
            model.sample(now, [self.room(now)], False)
        model.sample(1080, [self.room(1080)], True)
        row = self.row(model)
        self.assertEqual(row['heating_rate'], 0)
        self.assertEqual(row['cooling_rate'], 0)
        self.assertEqual(row['sample_counts']['heating_rate'], 1)
        self.assertEqual(row['cycles'], 1)
        self.assertIsNone(row['reaction_minutes'])
        restored = self.model()
        self.assertTrue(restored.load(model.dump()))
        self.assertEqual(self.row(restored)['heating_rate'], 0)

    def test_unknown_window_gap_and_source_change_break_segments(self):
        for cause in ['window', 'activity', 'stale', 'gap', 'source', 'invalid']:
            with self.subTest(cause=cause):
                model = self.model()
                model.sample(0, [self.room(0)], True)
                model.sample(300, [self.room(300, 20.5)], True)
                room = self.room(600, 21)
                active, now = True, 600
                if cause == 'window': room['window_open'] = None
                if cause == 'activity': active = None
                if cause == 'stale': room['temperature_at'] = -1000
                if cause == 'gap': now = 3000; room['temperature_at'] = now
                if cause == 'source': room['temperature_source'] = 'override'
                if cause == 'invalid': room['valid'] = False
                model.sample(now, [room], active)
                model.sample(now + 60, [self.room(now + 60, 21)], False)
                self.assertIsNone(self.row(model)['heating_rate'])

    def test_load_keeps_evidence_not_live_segments_and_rejects_bad_data(self):
        model = self.model()
        for now, temp in [(0, 20), (300, 20.5), (600, 21)]:
            model.sample(now, [self.room(now, temp)], True)
        model.sample(660, [self.room(660, 21)], False)
        restored = self.model()
        self.assertTrue(restored.load(model.dump()))
        self.assertEqual(self.row(restored)['heating_rate'], 6)
        self.assertIsNone(self.row(restored)['temperature'])
        self.assertIsNone(restored.public_state()['activity'])
        restored.sample(10000, [self.room(10000, 25)], True)
        self.assertEqual(self.row(restored)['cycles'], 1)
        for bad in [None, {}, {'version': 2}, {**model.dump(), 'rooms': [None]}]:
            self.assertFalse(restored.load(bad))

    def test_histories_rooms_and_sampling_are_bounded(self):
        model = self.model()
        for cycle in range(160):
            base = cycle * 1200
            for delta, temp in [(0, 20), (300, 20.5), (600, 21)]:
                model.sample(base + delta, [self.room(base + delta, temp)], True)
            model.sample(base + 660, [self.room(base + 660, 21)], False)
        data = model.dump()
        self.assertLess(len(str(data)), 20000)
        rooms = [{**self.room(200000), 'key': str(index)} for index in range(100)]
        model.sample(200000, rooms, True)
        self.assertLessEqual(len(model.public_state()['rooms']), 64)

    def test_brief_invalid_events_inside_minute_gate_break_evidence(self):
        for field in ('window', 'activity', 'source', 'missing'):
            with self.subTest(field=field):
                model = self.model()
                model.sample(0, [self.room(0)], True)
                model.sample(300, [self.room(300, 20.5)], True)
                room, active = self.room(301, 20.5), True
                if field == 'window': room['window_open'] = True
                if field == 'activity': active = None
                if field == 'source': room['temperature_source'] = 'override'
                model.sample(301, [] if field == 'missing' else [room], active)
                model.sample(600, [self.room(600, 21)], True)
                model.sample(660, [self.room(660, 21)], False)
                self.assertIsNone(self.row(model)['heating_rate'])

    def test_material_settings_clear_evidence_but_pause_retains_it(self):
        model = self.model()
        for now, temp in [(0, 20), (300, 20.5), (600, 21)]:
            model.sample(now, [self.room(now, temp)], True)
        model.sample(660, [self.room(660, 21)], False)
        model.configure({'enabled': False})
        self.assertEqual(self.row(model)['heating_rate'], 6)
        model.configure({'enabled': True, 'temperature_entities': {'1': 'sensor.office'}})
        self.assertEqual(model.public_state()['rooms'], [])

    def test_drastic_context_drift_invalidates_segment(self):
        for field in ('return_temperature', 'outdoor_temperature'):
            model = self.model()
            for now, temp, context in [(0, 20, 20), (300, 20.5, 20), (600, 21, 30)]:
                model.sample(now, [self.room(now, temp)], True, **{field: context})
            model.sample(660, [self.room(660, 21)], False, **{field: 30})
            self.assertIsNone(self.row(model)['heating_rate'])

    def test_sensor_membership_identity_breaks_segment(self):
        model = self.model()
        model.sample(0, [{**self.room(0), 'temperature_identity': 'A'}], True)
        model.sample(300, [{**self.room(300, 20.5), 'temperature_identity': 'A'}], True)
        model.sample(600, [{**self.room(600, 21), 'temperature_identity': 'B'}], True)
        model.sample(660, [{**self.room(660, 21), 'temperature_identity': 'B'}], False)
        self.assertIsNone(self.row(model)['heating_rate'])

    def test_enabled_sources_and_domains_are_validated(self):
        self.assertFalse(thermal.ThermalProfiles().settings['enabled'])
        for bad in [{'enabled': True}, {'return_entity': 'switch.heat'},
                    {'outdoor_entity': 'input_number.outside'},
                    {'activity_entity': 'sensor.heat'},
                    {'enabled': True, 'activity_mode': 'return_temperature'}]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                thermal.ThermalProfiles(bad)
        model = self.model(activity_mode='entity', activity_entity='binary_sensor.heating',
                           active_values=['YES'], inactive_values=['NO'])
        self.assertTrue(model.activity('YES', 0))
        self.assertIsNone(model.activity('yes', 1))

    def test_activity_events_between_gates_keep_completed_cycles_and_transition_time(self):
        model = self.model()
        for now, temp, active, measured in [
                (0, 20, True, 0), (300, 20.5, True, 300), (600, 21, True, 600),
                (601, 21, False, 600), (900, 21.3, False, 900),
                (1200, 21.1, False, 1200), (1500, 20.7, False, 1500),
                (1501, 20.7, True, 1500), (1800, 20.7, True, 1800),
                (2100, 21.2, True, 2100), (2400, 21.7, True, 2400),
                (2401, 21.7, False, 2400)]:
            model.sample(now, [self.room(measured, temp)], active)
        row = self.row(model)
        self.assertEqual(row['cycles'], 2)
        self.assertEqual(row['heating_rate'], 6)
        self.assertAlmostEqual(row['cooling_rate'], -3.6)
        self.assertAlmostEqual(row['reaction_minutes'], 599 / 60, places=5)
        self.assertAlmostEqual(row['residual_rise'], .3)


if __name__ == '__main__':
    unittest.main()
