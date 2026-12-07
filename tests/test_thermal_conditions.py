"""Conditioned passive profiles: actual measured context, never retrofitted history."""
from copy import deepcopy
import unittest
from test_thermal import thermal


class ThermalConditionTests(unittest.TestCase):
    def model(self):
        return thermal.ThermalProfiles({'enabled': True, 'activity_entity': 'switch.test'})

    def room(self, at, temperature=20):
        return dict(key='office', name='Office', temperature=temperature, temperature_at=at,
                    temperature_source='wall', temperature_identity='ABC',
                    valve_opening=30, window_open=False, valid=True)

    def row(self, model):
        row = model.public_state()['rooms'][0]
        self.assertIn('current_profile', row, 'Missing conditioned thermal summaries')
        return row

    def heat(self, model, base=0, outdoor=8, temperatures=(20, 20.2, 20.4)):
        for offset, temperature in zip((0, 180, 360), temperatures):
            model.sample(base+offset, [self.room(base+offset, temperature)], True,
                         outdoor_temperature=outdoor)
        model.sample(base+540, [self.room(base+540, temperatures[-1])], False,
                     outdoor_temperature=outdoor)

    def test_selects_current_band_without_falling_back_to_other_conditions(self):
        model = self.model()
        self.heat(model)
        self.heat(model, 2000, 0, (20, 20.5, 21))
        model.sample(2600, [self.room(2600)], False, outdoor_temperature=8)
        row = self.row(model)
        self.assertEqual(row['temperature_delta'], 12)
        self.assertEqual(row['current_condition'], {'lower': 10, 'upper': 15})
        self.assertAlmostEqual(row['current_profile']['heating_rate'], 4)
        self.assertEqual([p['lower'] for p in row['condition_profiles']], [10, 20])
        self.assertAlmostEqual(row['condition_profiles'][1]['heating_rate'], 10)
        self.assertEqual(row['current_profile']['sample_counts']['heating_rate'], 1)
        context = row['current_profile']['ranges']['heating_rate']
        self.assertEqual(context['indoor'], [20, 20.4])
        self.assertEqual(context['outdoor'], [8, 8])
        self.assertEqual(context['duration_seconds'], [360, 360])
        model.sample(2700, [self.room(2700)], False, outdoor_temperature=15)
        row = self.row(model)
        self.assertEqual(row['current_condition'], {'lower': 5, 'upper': 10})
        self.assertIsNone(row['current_profile']['heating_rate'])
        self.assertEqual(row['current_profile']['confidence'], 'insufficient')
        self.assertIsNotNone(row['heating_rate'])  # compatibility total only

    def test_half_open_negative_and_exact_boundary_bands(self):
        for indoor, outdoor, low in ((20, 10, 10), (20, 10.1, 5), (10, 10.1, -5),
                                     (5, 10, -5), (20.4, 10.4, 10)):
            with self.subTest(indoor=indoor, outdoor=outdoor):
                model = self.model()
                self.heat(model, outdoor=outdoor, temperatures=(indoor, indoor, indoor))
                row = self.row(model)
                self.assertEqual(row['current_condition'], {'lower': low, 'upper': low+5})
                self.assertEqual(row['current_profile']['heating_rate'], 0)
                self.assertIsNone(row['current_profile']['reaction_minutes'])

    def test_context_histories_are_bounded_and_pause_keeps_evidence(self):
        model = self.model()
        for cycle in range(150):
            self.heat(model, cycle * 2000, outdoor=cycle%3,
                      temperatures=(20, 20.2, 20.4))
        saved = model.dump()
        values = saved['rooms'][0]['evidence']['heating_rate']
        self.assertEqual(len(values), 128)
        self.assertTrue(all(isinstance(value, dict) for value in values))
        self.assertLess(len(str(saved)), 50000)
        model.configure({'enabled': False})
        self.assertEqual(model.dump()['rooms'], saved['rooms'])
        self.assertIsNone(self.row(model)['current_condition'])
        model.configure({'outdoor_entity': 'weather.new'})
        self.assertEqual(model.public_state()['rooms'], [])

    def test_missing_outdoor_context_never_relabels_history(self):
        model = self.model()
        self.heat(model, outdoor=None)
        self.assertEqual(self.row(model)['unconditioned_profile']['sample_counts']['heating_rate'], 1)
        self.assertEqual(self.row(model)['condition_profiles'], [])
        model.sample(600, [self.room(600)], False, outdoor_temperature=8)
        self.assertIsNone(self.row(model)['current_profile']['heating_rate'])
        model.sample(660, [self.room(660)], False, outdoor_temperature=None)
        row = self.row(model)
        self.assertIsNone(row['temperature_delta'])
        self.assertIsNone(row['current_condition'])
        self.assertIsNone(row['current_profile']['heating_rate'])

    def test_boundary_and_unknown_context_inside_gate_break_segments_not_create_points(self):
        for change in (None, 5):
            model = self.model()
            for now, temp in ((0, 20), (180, 20.2)):
                model.sample(now, [self.room(now, temp)], True, outdoor_temperature=8)
            model.sample(181, [self.room(180, 20.2)], True, outdoor_temperature=change)
            for now, temp in ((360, 20.4), (540, 20.6)):
                model.sample(now, [self.room(now, temp)], True, outdoor_temperature=8)
            model.sample(600, [self.room(600, 20.6)], False, outdoor_temperature=8)
            self.assertIsNone(self.row(model)['current_profile']['heating_rate'])
        model = self.model()
        for now in range(0, 601, 60):
            model.sample(now, [self.room(0)], True, outdoor_temperature=8 if now%120 else 10)
        model.sample(660, [self.room(660)], False, outdoor_temperature=8)
        self.assertIsNone(self.row(model)['heating_rate'])

    def test_version_one_migrates_as_contextless_and_version_two_round_trips(self):
        model = self.model()
        legacy = {'version': 1, 'settings': deepcopy(model.settings), 'rooms': [
            {'key': 'office', 'name': 'Office', 'cycles': 2,
             'evidence': {key: [2] if key == 'heating_rate' else [] for key in thermal.METRICS}}]}
        self.assertTrue(model.load(legacy))
        self.assertEqual(self.row(model)['unconditioned_profile']['heating_rate'], 2)
        self.assertEqual(self.row(model)['condition_profiles'], [])
        self.heat(model)
        saved = model.dump()
        self.assertEqual(saved['version'], 2)
        restored = self.model()
        self.assertTrue(restored.load(saved))
        self.assertEqual(self.row(restored)['condition_profiles'], self.row(model)['condition_profiles'])
        self.assertEqual(self.row(restored)['unconditioned_profile']['heating_rate'], 2)
        self.assertIsNone(self.row(restored)['current_condition'])

    def test_large_same_band_weather_change_does_not_relabel_cached_indoor_measurement(self):
        model = self.model()
        for now in (0, 180):
            model.sample(now, [self.room(now)], True, outdoor_temperature=9.8)
        # Both delta10.2 and delta14.8 belong to the same band, but a >3C
        # outdoor jump invalidates the segment even inside the minute gate.
        model.sample(181, [self.room(180)], True, outdoor_temperature=5.2)
        model.sample(240, [self.room(180)], True, outdoor_temperature=5.2)
        for now in (360, 540):
            model.sample(now, [self.room(now)], True, outdoor_temperature=5.2)
        model.sample(600, [self.room(540)], False, outdoor_temperature=5.2)
        self.assertIsNone(self.row(model)['current_profile']['heating_rate'])

    def test_corrupted_context_records_are_rejected_atomically(self):
        model = self.model()
        self.heat(model)
        saved = model.dump()
        self.assertIsInstance(saved['rooms'][0]['evidence']['heating_rate'][0], dict,
                              'Temperature context is not yet persisted')
        for patch in ({'value': True}, {'indoor': [21, 20]}, {'delta': [12, 17]},
                      {'outdoor': [float('nan'), 8]}, {'duration_seconds': -1},
                      {'extra': 1}, {'delta': [100, 101]}):
            with self.subTest(patch=patch):
                bad = deepcopy(saved)
                bad['rooms'][0]['evidence']['heating_rate'][0].update(patch)
                self.assertFalse(model.load(bad))
                self.assertEqual(model.dump(), saved)

    def test_context_ranges_start_with_first_new_measurement_not_cached_transition(self):
        model = self.model()
        for now in (0, 180):
            model.sample(now, [self.room(now)], True, outdoor_temperature=8)
        model.sample(181, [self.room(180)], True, outdoor_temperature=0)
        for now, temp in ((360, 21), (540, 21.2), (720, 21.4)):
            model.sample(now, [self.room(now, temp)], True, outdoor_temperature=0)
        model.sample(780, [self.room(720, 21.4)], False, outdoor_temperature=0)
        context = self.row(model)['current_profile']['ranges']['heating_rate']
        self.assertEqual(context['indoor'], [21, 21.4])
        self.assertEqual(context['delta'], [21, 21.4])
        self.assertEqual(context['duration_seconds'], [360, 360])

    def test_per_metric_counts_and_context_ranges_are_independent(self):
        model = self.model()
        self.heat(model)
        for now, temp in ((720, 20.4), (900, 20.3), (1080, 20.2)):
            model.sample(now, [self.room(now, temp)], False, outdoor_temperature=8)
        model.sample(1140, [self.room(1140, 20.2)], True, outdoor_temperature=8)
        p = self.row(model)['current_profile']
        self.assertEqual(p['sample_counts'], {'heating_rate': 1, 'cooling_rate': 1,
                                            'reaction_minutes': 0, 'residual_rise': 1})
        self.assertEqual(p['ranges']['cooling_rate']['indoor'], [20.2, 20.4])
        self.assertIsNone(p['ranges']['reaction_minutes'])


if __name__ == '__main__':
    unittest.main()
