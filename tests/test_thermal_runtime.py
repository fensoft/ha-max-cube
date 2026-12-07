"""Read-only thermal collection: mocked HA, no heating services."""
from datetime import datetime, timezone
import importlib
from types import SimpleNamespace
import unittest

from test_integration import module


class ThermalCollectionTests(unittest.TestCase):
    def setUp(self):
        self.api = importlib.import_module('custom_components.local_max_cube.thermal_runtime')
        self.now = 1800000000
        self.states = {}
        self.coordinator = SimpleNamespace(hass=SimpleNamespace(states=self.states),
            available=True, clock=lambda: self.now, rooms=[{'key': 'office', 'name': 'Office',
            'valve_opening': 35, 'known': 1, 'total': 1}], devices={}, _room=lambda d: ('office', 'Office'))
        self.settings = {'activity_mode': 'switch', 'activity_entity': 'switch.heating',
            'activity_attribute': '', 'return_entity': '', 'outdoor_entity': '',
            'temperature_entities': {}, 'stale_seconds': 900}

    def state(self, value, unit=None, age=0, **attrs):
        if unit is not None:
            attrs['unit_of_measurement'] = unit
        return SimpleNamespace(state=value, attributes=attrs,
            last_reported=datetime.fromtimestamp(self.now-age, timezone.utc))

    def device(self, address, kind, temp=None, age=0):
        self.coordinator.devices[address] = {'address': address, 'available': True,
            'attributes': {'device_type': kind}, 'state': {'current_temperature': temp},
            'report_at': self.now-age, '_thermal_temperature_at': self.now-age, '_thermal_state_live': True}
        return self.coordinator.devices[address]

    def collect(self):
        return self.api.collect(self.coordinator, self.settings)

    def test_generic_radio_age_jitter_does_not_manufacture_temperature_samples(self):
        wall = self.device('ABCDEF', 3, 20, age=10)
        wall['report_at'] = self.now - 10.5
        first = self.collect()['rooms'][0]['temperature_at']
        wall['report_at'] = self.now - 9.5
        second = self.collect()['rooms'][0]['temperature_at']
        self.assertEqual(first, self.now - 10)
        self.assertEqual(second, first)

    def test_outdoor_weather_temperature_and_units(self):
        from custom_components.local_max_cube.thermal import thermal_settings
        self.settings['outdoor_entity'] = 'weather.example'
        self.assertEqual(thermal_settings(self.settings)['outdoor_entity'], 'weather.example')
        for value, unit in ((10, '°C'), (50, '°F'), (283.15, 'K')):
            self.states['weather.example'] = self.state('cloudy', temperature=value, temperature_unit=unit)
            self.assertAlmostEqual(self.collect()['outdoor_temperature'], 10)

    def test_weather_invalid_or_stale_temperature_stays_unknown(self):
        self.settings['outdoor_entity'] = 'weather.example'
        for status, attrs in (
            ('unavailable', {'temperature': 10, 'temperature_unit': '°C'}),
            ('cloudy', {'temperature_unit': '°C'}),
            ('cloudy', {'temperature': 'NaN', 'temperature_unit': '°C'}),
            ('cloudy', {'temperature': 10, 'temperature_unit': '%'}),
            ('cloudy', {'temperature': 10, 'temperature_unit': '°C', 'age': 901}),
            ('cloudy', {'temperature': 10, 'temperature_unit': '°C', 'restored': True}),
        ):
            with self.subTest(status=status, attrs=attrs):
                self.states['weather.example'] = self.state(status, **attrs)
                self.assertIsNone(self.collect()['outdoor_temperature'])

    def test_weather_is_not_allowed_as_room_or_return_sensor(self):
        from custom_components.local_max_cube.thermal import thermal_settings
        for values in ({'return_entity': 'weather.example'},
                       {'temperature_entities': {'office': 'weather.example'}}):
            with self.assertRaises(ValueError):
                thermal_settings(values)

    def test_wall_preferred_no_setpoint_or_retained_temperature(self):
        self.device('AAAAAA', 1, 25)
        wall = self.device('BBBBBB', 3, 20)
        self.assertEqual(self.collect()['rooms'][0]['temperature'], 20)
        wall['state'] = {'target_temperature': 23}
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])
        wall['state'] = {'current_temperature': 20}
        wall['_thermal_temperature_at'] = None
        self.assertFalse(self.collect()['rooms'][0]['valid'])

    def test_retained_registry_supplies_missing_radio_device_types(self):
        from test_backup_store import registry
        radiator = self.device('AAAAAA', None, 25)
        radiator['registry'] = registry(address='AAAAAA', device_type=1)
        wall = self.device('BBBBBB', None, 20)
        wall['registry'] = registry(address='BBBBBB', device_type=3)
        self.assertEqual(self.collect()['rooms'][0]['temperature'], 20)
        self.assertEqual(self.collect()['rooms'][0]['temperature_source'], 'MAX wall thermostat')
        self.coordinator.devices.pop('BBBBBB')
        self.assertEqual(self.collect()['rooms'][0]['temperature'], 25)

    def test_unknown_type_with_observed_valve_is_radiator_not_wall(self):
        radiator = self.device('AAAAAA', None, 20)
        radiator['state']['valve_position'] = 35
        self.assertEqual(self.collect()['rooms'][0]['temperature'], 20)
        self.assertEqual(self.collect()['rooms'][0]['temperature_source'], 'MAX radiator temperature')

    def test_incomplete_coverage_has_explicit_reason(self):
        self.device('AAAAAA', 3, 20)
        self.coordinator.rooms[0]['known'] = 0
        self.assertEqual(self.collect()['rooms'][0]['invalid_reason'], 'incomplete_coverage')

    def test_registry_inferred_wall_stays_unknown_when_stale(self):
        from test_backup_store import registry
        self.device('AAAAAA', 1, 25)
        wall = self.device('BBBBBB', None, 20, age=901)
        wall['registry'] = registry(address='BBBBBB', device_type=3)
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])
        self.assertEqual(self.collect()['rooms'][0]['temperature_source'], 'MAX wall thermostat')

    def test_corrupt_registry_cannot_supply_a_temperature_source(self):
        from test_backup_store import registry
        device = self.device('AAAAAA', None, 20)
        valid = registry(address='AAAAAA', device_type=3)
        device['registry'] = valid[:-4] + ('0000' if valid[-4:] != '0000' else 'FFFF')
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])

    def test_override_no_fallback_and_sensor_units_freshness(self):
        self.device('AAAAAA', 3, 20)
        self.settings['temperature_entities'] = {'office': 'sensor.office'}
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])
        self.states['sensor.office'] = self.state('68', '°F')
        self.assertEqual(self.collect()['rooms'][0]['temperature'], 20)
        self.states['sensor.office'] = self.state('20', '°C', age=901)
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])
        self.states['sensor.office'] = self.state('20', '%')
        self.assertIsNone(self.collect()['rooms'][0]['temperature'])
        self.states['sensor.office'] = self.state('293.15', 'K')
        self.assertAlmostEqual(self.collect()['rooms'][0]['temperature'], 20)

    def test_median_identity_tracks_actual_fresh_contributors(self):
        first = self.device('AAAAAA', 1, 20)
        self.device('BBBBBB', 1, 24)
        before = self.collect()['rooms'][0]
        first['_thermal_temperature_at'] = self.now - 901
        after = self.collect()['rooms'][0]
        self.assertNotEqual(before['temperature_identity'], after['temperature_identity'])

    def test_thermal_freshness_also_applies_to_valves_with_external_temperature(self):
        self.settings['stale_seconds'] = 60
        self.settings['temperature_entities'] = {'office': 'sensor.office'}
        self.states['sensor.office'] = self.state('20', '°C')
        self.device('AAAAAA', 1, 21, age=61)
        self.assertFalse(self.collect()['rooms'][0]['valid'])

    def test_activity_modes_read_only_and_no_fallback(self):
        self.states['switch.heating'] = self.state('on')
        self.assertEqual(self.collect()['activity_value'], 'on')
        self.states['switch.heating'] = self.state('unavailable')
        self.settings['return_entity'] = 'sensor.return_water'
        self.states['sensor.return_water'] = self.state('45', '°C')
        self.assertIsNone(self.collect()['activity_value'])
        self.settings.update(activity_mode='entity', activity_entity='climate.heating', activity_attribute='hvac_action')
        self.states['climate.heating'] = self.state('heat', hvac_action='heating')
        self.assertEqual(self.collect()['activity_value'], 'heating')
        self.settings['activity_mode'] = 'return_temperature'
        self.assertEqual(self.collect()['activity_value'], 45)

    def test_unknown_window_and_partial_valve_coverage_block_observation(self):
        self.device('AAAAAA', 3, 20)
        contact = self.device('CCCCCC', 4)
        self.assertIsNone(self.collect()['rooms'][0]['window_open'])
        contact['state'] = {'window': 'closed'}
        self.assertFalse(self.collect()['rooms'][0]['window_open'])
        contact['state'] = {'window': 'open'}
        self.assertTrue(self.collect()['rooms'][0]['window_open'])
        self.coordinator.available = False
        self.assertFalse(self.collect()['rooms'][0]['valid'])


if __name__ == '__main__':
    unittest.main()
