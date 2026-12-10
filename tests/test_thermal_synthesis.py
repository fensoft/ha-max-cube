"""Historical reporting only; synthetic completed observations, no actuation."""
from copy import deepcopy
import unittest
from test_thermal import thermal


def record(value=1, own=25, other=1, water=40, gap=10, indoor=20, topology='a'):
    return dict(value=value, indoor=[indoor, indoor+.2], outdoor=[indoor-gap, indoor-gap+.2],
                delta=[gap, gap+.2], duration_seconds=600,
                network=dict(topology=topology*64, own_total=1, own_open=1,
                             own_opening_band=own, other_total=4, other_open=other,
                             other_opening_band=other*100, return_band=water))


class ThermalSynthesisTests(unittest.TestCase):
    def evidence(self, heating=(), cooling=()):
        return dict(heating_rate=list(heating), cooling_rate=list(cooling), reaction_minutes=[], residual_rise=[])

    def summary(self, evidence, gap=10, network=None, required=True):
        return thermal.thermal_synthesis(evidence, gap, network, required)

    def test_sparse_global_uses_raw_observations_and_preserves_zero(self):
        evidence=self.evidence([record(0),record(1),record(9)], [record(-.2)])
        before=deepcopy(evidence)
        result=self.summary(evidence)
        metric=result['metrics']['heating_rate']
        self.assertEqual((metric['value'], metric['count'], metric['scope'], metric['confidence']), (1,3,'global','medium'))
        self.assertEqual(result['metrics']['cooling_rate']['count'],1)
        self.assertIsNone(result['metrics']['reaction_minutes']['value'])
        self.assertEqual(evidence,before)
        self.assertEqual(self.summary(self.evidence([0]))['metrics']['heating_rate']['value'],0)

    def test_comparable_neighbors_not_exact_only_and_per_metric_fallback(self):
        rows=[record(1,own=25),record(2,own=50),record(3,own=25),record(20,own=100)]
        result=self.summary(self.evidence(rows,[record(-.2,own=100)]),network=record()['network'])
        self.assertEqual((result['metrics']['heating_rate']['value'],result['metrics']['heating_rate']['scope']), (2,'comparable'))
        self.assertEqual(result['metrics']['heating_rate']['total_count'],4)
        self.assertEqual(result['metrics']['cooling_rate']['scope'],'global')

    def test_missing_current_gap_or_network_does_not_claim_comparable(self):
        rows=[record() for _ in range(4)]
        for gap,network in ((None,record()['network']),(10,None),(10,record(topology='b')['network'])):
            self.assertEqual(self.summary(self.evidence(rows),gap,network)['metrics']['heating_rate']['scope'],'global')

    def test_summary_handles_old_numeric_evidence_and_does_not_weight_contexts_equally(self):
        rows=[record(1) for _ in range(9)]+[record(10,own=100)]
        self.assertEqual(self.summary(self.evidence(rows))['metrics']['heating_rate']['value'],1)
        result=self.summary(self.evidence([1,2]),required=False)['metrics']['heating_rate']
        self.assertEqual((result['value'],result['scope'],result['confidence']),(1.5,'global','low'))

    def test_central_range_uses_quartiles_from_four_observations(self):
        metric=self.summary(self.evidence([0,1,2,100]))['metrics']['heating_rate']
        self.assertEqual((metric['lower'],metric['upper']),(.75,26.5))
        metric=self.summary(self.evidence([0,1,100]))['metrics']['heating_rate']
        self.assertEqual((metric['lower'],metric['upper']),(0,100))

    def supported(self, factor='own_valves', reverse=False):
        rows=[]
        for indoor in (18,22):
            for high in (False,True):
                kw={'indoor':indoor}
                if factor=='own_valves':kw['own']=75 if high else 25
                elif factor=='other_radiators':kw['other']=3 if high else 1
                elif factor=='return_temperature':kw['water']=60 if high else 40
                elif factor=='outdoor_gap':kw['gap']=20 if high else 10
                value=(2 if high else 1)
                if reverse and indoor==22:value=3-value
                if factor=='outdoor_gap':value=-value
                rows.extend(record(value,**kw) for _ in range(3))
        return rows

    def test_supported_matched_influences_for_all_four_factors(self):
        for factor in ('own_valves','other_radiators','return_temperature','outdoor_gap'):
            rows=self.supported(factor)
            evidence=self.evidence(cooling=rows) if factor=='outdoor_gap' else self.evidence(rows)
            effect=next(x for x in self.summary(evidence)['influences'] if x['factor']==factor)
            self.assertEqual(effect['status'],'observed',factor)
            self.assertEqual((effect['strata'],effect['low_count'],effect['high_count']),(2,6,6))
            self.assertEqual(effect['change'],-1 if factor=='outdoor_gap' else 1)

    def test_contradictory_small_and_confounder_effects_stay_undetermined(self):
        for rows in (self.supported(reverse=True), self.supported()[:6]):
            self.assertEqual(self.summary(self.evidence(rows))['influences'][0]['status'],'undetermined')
        for field in ('topology','return_band','other_open'):
            rows=self.supported()
            for row in rows:
                if row['network']['own_opening_band']==75:
                    row['network'][field]={'topology':'b'*64,'return_band':60,'other_open':2}[field]
            self.assertEqual(self.summary(self.evidence(rows))['influences'][0]['status'],'undetermined',field)

    def test_missing_return_or_wide_context_cannot_establish_its_influence(self):
        rows=self.supported('return_temperature')
        for row in rows:row['network']['return_band']=None
        self.assertEqual(self.summary(self.evidence(rows))['influences'][2]['status'],'undetermined')
        rows=self.supported()
        for row in rows:row['indoor']=[15,25]
        self.assertEqual(self.summary(self.evidence(rows))['influences'][0]['status'],'undetermined')

    def test_public_state_additive_reporting_does_not_mutate_persistence(self):
        m=thermal.ThermalProfiles();r=m._new_room('one','Room');r['evidence']=self.evidence([record(1)])
        m._rooms['one']=r;before=m.dump();row=m.public_state()['rooms'][0]
        self.assertIn('observed_summary',row)
        self.assertIn('current_profile',row)
        self.assertEqual(row['observed_summary']['metrics']['heating_rate']['value'],1)
        self.assertEqual(m.dump(),before)

    def test_stale_live_context_never_labels_history_as_comparable(self):
        m=thermal.ThermalProfiles({'enabled':True,'activity_entity':'switch.test'})
        r=m._new_room('one','Room');r.update(evidence=self.evidence([record(1) for _ in range(4)]),
            temperature_delta=10,current_network=record()['network'],network_enabled=True,status='observing')
        m._rooms['one']=r
        self.assertEqual(m.public_state()['rooms'][0]['observed_summary']['metrics']['heating_rate']['scope'],'comparable')
        r['status']='stale_temperature'
        metric=m.public_state()['rooms'][0]['observed_summary']['metrics']['heating_rate']
        self.assertEqual((metric['value'],metric['scope']),(1,'global'))
