"""Shared boiler context is observed valve loading, never measured flow/power."""
from copy import deepcopy
import unittest
from test_thermal import thermal
import test_thermal_runtime


class NetworkCollectionTests(unittest.TestCase):
    setUp = test_thermal_runtime.ThermalCollectionTests.setUp
    device = test_thermal_runtime.ThermalCollectionTests.device
    collect = test_thermal_runtime.ThermalCollectionTests.collect
    def test_shared_network_excludes_own_room_and_rejects_stale_or_retained(self):
        self.coordinator._room = lambda d: (d.get('room', 'office'), '')
        a = self.device('AAAAAA', 1, 20)
        a['state']['valve_position'] = 40
        b = self.device('BBBBBB', 1, 19)
        b['room'] = 'other'
        b['state']['valve_position'] = 60
        c = self.collect()['rooms'][0]['network_context']
        self.assertEqual((c['own_open'], c['own_total'], c['own_opening']), (1, 1, 40))
        self.assertEqual((c['other_open'], c['other_total'], c['other_opening']), (1, 1, 60))
        for field, value in (('report_at', self.now-901), ('_thermal_state_live', False), ('available', False)):
            old = b[field]
            b[field] = value
            self.assertIsNone(self.collect()['rooms'][0]['network_context'])
            b[field] = old
        b['state']['valve_position'] = 0
        self.assertEqual(self.collect()['rooms'][0]['network_context']['other_open'], 0)
        self.assertEqual(self.collect()['rooms'][0]['network_context']['topology'], c['topology'])
        b['room'] = 'different'
        self.assertNotEqual(self.collect()['rooms'][0]['network_context']['topology'], c['topology'])
        self.device('CCCCCC', None)
        self.assertIsNone(self.collect()['rooms'][0]['network_context'])


class SharedBoilerTests(unittest.TestCase):
    def model(self):
        return thermal.ThermalProfiles({'enabled': True, 'activity_entity': 'switch.test'})

    def room(self, now, temp=20, other=1, opening=60, own=40):
        return dict(key='office', name='Office', temperature=temp, temperature_at=now,
                    temperature_source='wall', valve_opening=own, window_open=False, valid=True,
                    network_context=dict(topology='a'*64, own_open=1, own_total=1,
                        own_opening=own, other_open=other, other_total=3, other_opening=opening))

    def cycle(self, model, base=0, other=1, opening=60, own=40, water=40, rise=.4):
        for offset, temp in ((0, 20), (180, 20+rise/2), (360, 20+rise)):
            model.sample(base+offset, [self.room(base+offset, temp, other, opening, own)], True,
                         return_temperature=water, outdoor_temperature=8)
        model.sample(base+540, [self.room(base+540, 20+rise, other, opening, own)], False,
                     return_temperature=water, outdoor_temperature=8)

    def row(self, model):
        return model.public_state()['rooms'][0]

    def test_matching_outside_load_own_opening_and_return_are_not_pooled(self):
        m = self.model()
        self.cycle(m)
        self.cycle(m, 2000, other=3, opening=220, rise=.2)
        self.assertAlmostEqual(self.row(m)['current_profile']['heating_rate'], 2)
        self.assertEqual(len(self.row(m)['context_profiles']), 2)
        for patch in ({'other': 2}, {'own': 80}, {'water': 60}, {'opening': 180}):
            args = dict(other=1, opening=60, own=40, water=40)
            args.update(patch)
            m.sample(3000, [self.room(3000, other=args['other'], opening=args['opening'], own=args['own'])],
                     True, return_temperature=args['water'], outdoor_temperature=8)
            self.assertIsNone(self.row(m)['current_profile']['heating_rate'], patch)
        self.cycle(m, 4000, rise=.6)
        self.assertEqual(self.row(m)['current_profile']['sample_counts']['heating_rate'], 2)

    def test_context_switch_finishes_stable_segment_without_fake_reaction(self):
        m = self.model()
        for now, temp in ((0, 20), (180, 20.2), (360, 20.4)):
            m.sample(now, [self.room(now, temp)], True, outdoor_temperature=8)
        # A load change inside the minute gate must split immediately.
        m.sample(361, [self.room(360, 20.4, other=2)], True, outdoor_temperature=8)
        for now, temp in ((540, 20.5), (720, 20.6), (900, 20.7)):
            m.sample(now, [self.room(now, temp, other=2)], True, outdoor_temperature=8)
        m.sample(1080, [self.room(1080, 20.7, other=2)], False, outdoor_temperature=8)
        profiles = self.row(m)['context_profiles']
        self.assertEqual(len(profiles), 2)
        self.assertTrue(all(p['sample_counts']['heating_rate'] == 1 for p in profiles))
        self.assertTrue(all(p['reaction_minutes'] is None for p in profiles))

    def test_unknown_context_never_falls_back_to_old_weather_only_evidence(self):
        m = self.model()
        self.cycle(m)
        old = m.dump()
        for row in old['rooms']:
            for values in row['evidence'].values():
                for value in values:
                    if isinstance(value, dict):
                        value.pop('network', None)
        old['version'] = 2
        self.assertTrue(m.load(old))
        m.sample(1000, [self.room(1000)], True, return_temperature=40, outdoor_temperature=8)
        self.assertIsNone(self.row(m)['current_profile']['heating_rate'])
        self.assertTrue(self.row(m)['condition_profiles'])  # legacy history retained
        row = self.room(1180)
        row['network_context'] = None
        m.sample(1180, [row], True, return_temperature=40, outdoor_temperature=8)
        self.assertIsNone(self.row(m)['current_network'])
        self.assertIsNone(self.row(m)['current_profile']['heating_rate'])

    def test_schema_roundtrip_and_atomic_rejection_of_corrupt_network(self):
        m = self.model()
        self.cycle(m)
        saved = m.dump()
        self.assertEqual(saved['version'], 3)
        self.assertIn('network', saved['rooms'][0]['evidence']['heating_rate'][0])
        n = self.model()
        self.assertTrue(n.load(saved))
        self.assertEqual(n.dump(), saved)
        for patch in ({'own_open': True}, {'other_open': 1000}, {'return_band': float('nan')},
                      {'topology': 'bad'}, {'other_opening_band': -1}, {'extra': 1}):
            bad = deepcopy(saved)
            bad['rooms'][0]['evidence']['heating_rate'][0]['network'].update(patch)
            self.assertFalse(n.load(bad), patch)
            self.assertEqual(n.dump(), saved)

    def test_configured_missing_return_does_not_create_comparable_context(self):
        m = self.model()
        m.configure({'return_entity': 'sensor.return_water'})
        self.cycle(m, water=None)
        self.assertIsNone(self.row(m)['current_network'])
        self.assertEqual(self.row(m)['context_profiles'], [])

    def test_network_history_survives_without_outdoor_and_cannot_be_relabelled(self):
        m = self.model()
        for base, other, rise in ((0, 1, .4), (2000, 2, .2)):
            for offset, temp in ((0, 20), (180, 20+rise/2), (360, 20+rise)):
                m.sample(base+offset, [self.room(base+offset, temp, other=other)], True)
            m.sample(base+540, [self.room(base+540, 20+rise, other=other)], False)
        profiles = self.row(m)['context_profiles']
        self.assertEqual(len(profiles), 2)
        self.assertEqual(sorted(p['heating_rate'] for p in profiles), [2, 4])
        self.assertTrue(all(p['lower'] is None for p in profiles))
        self.assertIsNone(self.row(m)['current_profile']['heating_rate'])
        self.assertIsNone(self.row(m)['unconditioned_profile']['heating_rate'])
        restored = self.model()
        self.assertTrue(restored.load(m.dump()))
        self.assertEqual(restored.dump(), m.dump())
        restored.sample(3000, [self.room(3000)], True, outdoor_temperature=8)
        self.assertIsNone(self.row(restored)['current_profile']['heating_rate'])

    def test_real_transition_is_preserved_once_when_network_also_changes(self):
        m = self.model()
        for now in (0, 180, 360):
            m.sample(now, [self.room(now)], False, outdoor_temperature=8)
        for now, temp in ((540, 20), (720, 20.1), (900, 20.2)):
            m.sample(now, [self.room(now, temp, other=2)], True, outdoor_temperature=8)
        for now, temp in ((1080, 20.3), (1260, 20.4), (1440, 20.3), (1620, 20.2)):
            m.sample(now, [self.room(now, temp, other=3)], False, outdoor_temperature=8)
        m.sample(1800, [self.room(1800, 20.2)], True, outdoor_temperature=8)
        records = m.dump()['rooms'][0]['evidence']
        self.assertEqual(len(records['reaction_minutes']), 1)
        self.assertEqual(records['reaction_minutes'][0]['value'], 3)
        self.assertEqual(len(records['residual_rise']), 1)
        self.assertEqual(records['residual_rise'][0]['value'], .1)
