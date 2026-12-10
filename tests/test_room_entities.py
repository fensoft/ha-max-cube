"""Room platform contracts using isolated HA boundary doubles, not an HA runtime."""
import importlib
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch


class EntityDouble:
    """Only the HA entity lifecycle used at this boundary."""

    def __init__(self):
        self.removers = []
        self.writes = 0

    async def async_added_to_hass(self):
        pass

    def async_on_remove(self, remove):
        self.removers.append(remove)

    def async_write_ha_state(self):
        self.writes += 1


class CoordinatorDouble:
    def __init__(self):
        self.rooms = [dict(key='room:kitchen', name='Kitchen', demand=True,
                           valve_opening=42, known=2, total=2, reason='Current', pending=False)]
        self.demand = SimpleNamespace(settings=dict(on_threshold=10, off_threshold=5,
                                                   delay_seconds=120, stale_seconds=900))
        self.listeners = set()

    def listen(self, callback):
        self.listeners.add(callback)
        return lambda: self.listeners.discard(callback)

    def changed(self):
        for callback in list(self.listeners):
            callback()


def module(name, **values):
    result = ModuleType(name)
    result.__dict__.update(values)
    return result


class RoomEntityTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # A private package alias bypasses integration setup and never replaces
        # test_integration's shared homeassistant modules or cached integration.
        self.package = '_room_entity_boundary'
        folder = Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube'
        package = module(self.package, __path__=[str(folder)])
        doubles = {
            self.package: package,
            'homeassistant.components.sensor': module('sensor', SensorEntity=EntityDouble,
                SensorStateClass=SimpleNamespace(MEASUREMENT='measurement')),
            'homeassistant.components.binary_sensor': module('binary_sensor', BinarySensorEntity=EntityDouble,
                BinarySensorDeviceClass=SimpleNamespace(HEAT='heat')),
        }
        self.patch = patch.dict(sys.modules, doubles)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.coordinator = CoordinatorDouble()
        self.hass = SimpleNamespace(data={'local_max_cube': {'coordinator': self.coordinator}})
        self.unloads = []
        self.entry = SimpleNamespace(entry_id='entry-1', async_on_unload=self.unloads.append)

    async def setup_platform(self, platform):
        target = importlib.import_module(self.package + '.' + platform)
        entities = []
        await target.async_setup_entry(self.hass, self.entry, entities.extend)
        return entities

    async def test_native_values_and_unknown_coverage_are_not_off_or_zero(self):
        sensors = await self.setup_platform('sensor')
        demands = await self.setup_platform('binary_sensor')
        sensor, demand = sensors[0], demands[0]
        self.assertEqual(sensor.native_value, 42)
        self.assertTrue(sensor.available)
        self.assertTrue(demand.is_on)
        self.assertTrue(demand.available)
        self.assertEqual(sensor._attr_native_unit_of_measurement, '%')
        self.assertEqual(sensor._attr_state_class, 'measurement')
        self.assertEqual(demand._attr_device_class, 'heat')
        self.coordinator.rooms[0].update(demand=None, known=1, valve_opening=42,
                                         reason='Stale data', pending=False)
        self.coordinator.changed()
        self.assertFalse(sensor.available)
        self.assertIsNone(sensor.native_value)
        self.assertFalse(demand.available)
        self.assertIsNone(demand.is_on)
        self.coordinator.rooms[0].update(demand=False, known=2, valve_opening=0)
        self.assertTrue(sensor.available)
        self.assertEqual(sensor.native_value, 0)
        self.assertTrue(demand.available)
        self.assertIs(demand.is_on, False)

    async def test_full_coverage_sensor_remains_available_during_debounce(self):
        sensor = (await self.setup_platform('sensor'))[0]
        demand = (await self.setup_platform('binary_sensor'))[0]
        self.coordinator.rooms[0].update(demand=None, pending=True, reason='Pending')
        self.assertTrue(sensor.available)
        self.assertEqual(sensor.native_value, 42)
        self.assertFalse(demand.available)
        self.assertTrue(sensor.extra_state_attributes['pending'])
        self.assertEqual(sensor.extra_state_attributes['known'], 2)
        self.assertEqual(sensor.extra_state_attributes['total'], 2)
        self.coordinator.demand.settings['on_threshold'] = 20
        self.assertEqual(demand.extra_state_attributes['on_threshold'], 20)
        self.assertEqual(demand.extra_state_attributes['off_threshold'], 5)

    async def test_empty_coverage_or_missing_maximum_is_unavailable(self):
        sensor = (await self.setup_platform('sensor'))[0]
        for values in [dict(known=0, total=0, valve_opening=0),
                       dict(known=2, total=2, valve_opening=None)]:
            with self.subTest(values=values):
                self.coordinator.rooms[0].update(values)
                self.assertFalse(sensor.available)
                self.assertIsNone(sensor.native_value)

    async def test_native_entity_and_global_decision_share_room_result_and_rule(self):
        engine = importlib.import_module(self.package + '.decision')
        shared = engine.RoomDemand({'criterion': 'both', 'delay_seconds': 0,
                                    'valve_on': 15, 'valve_off': 5, 'gap_on': .4, 'gap_off': .1})
        self.coordinator.demand = shared
        self.coordinator.rooms = shared.update([{'room_id': 'a', 'room_name': 'A', 'address': 'ABCDEF',
            'role': 'radiator', 'available': True, 'report_at': 1000, 'valve_position': 3,
            'current_temperature': 19, 'target_temperature': 21}], 1000)
        entity = (await self.setup_platform('binary_sensor'))[0]
        result = engine.Decision().evaluate(self.coordinator.rooms, None, now=1000)
        self.assertIs(entity.is_on, False)
        self.assertIs(entity.is_on, result['rooms'][0]['demand'])
        self.assertEqual(entity.extra_state_attributes['rule'], self.coordinator.rooms[0]['rule'])
        self.assertEqual(entity.extra_state_attributes['temperature_deficit'], 2)
        self.assertNotIn('room_rules', entity.extra_state_attributes)

    async def test_dynamic_rooms_removed_rooms_and_stable_unique_ids(self):
        sensors = await self.setup_platform('sensor')
        initial = sensors[0]
        initial_id = initial._attr_unique_id
        self.assertIn('Kitchen', initial.name)
        self.coordinator.rooms[0]['name'] = 'Renamed'
        self.assertIn('Renamed', initial.name)
        self.assertEqual(initial._attr_unique_id, initial_id)
        self.coordinator.rooms.append(dict(self.coordinator.rooms[0], key='room:office', name='Office'))
        self.coordinator.changed()
        self.coordinator.changed()
        self.assertEqual(len(sensors), 2)
        self.assertNotEqual(initial_id, sensors[1]._attr_unique_id)
        self.coordinator.rooms = []
        self.coordinator.changed()
        self.assertFalse(initial.available)
        self.coordinator.rooms = [dict(key='room:kitchen', name='Kitchen', demand=False,
            valve_opening=0, known=1, total=1, pending=False, reason='Current')]
        self.coordinator.changed()
        self.assertEqual(len(sensors), 2)
        self.assertTrue(initial.available)
        self.assertEqual(initial.native_value, 0)
        reloaded = (await self.setup_platform('sensor'))[0]
        self.assertEqual(reloaded._attr_unique_id, initial_id)
        self.entry.entry_id = 'entry-2'
        separate = (await self.setup_platform('sensor'))[0]
        self.assertNotEqual(separate._attr_unique_id, initial_id)

    async def test_entity_and_platform_listeners_are_removed(self):
        for platform in ('sensor', 'binary_sensor'):
            with self.subTest(platform=platform):
                entity = (await self.setup_platform(platform))[0]
                await entity.async_added_to_hass()
                self.assertEqual(len(self.coordinator.listeners), 2)
                self.coordinator.changed()
                self.assertEqual(entity.writes, 1)
                for remove in entity.removers:
                    remove()
                self.coordinator.changed()
                self.assertEqual(entity.writes, 1)
                for unload in self.unloads:
                    unload()
                self.assertEqual(len(self.coordinator.listeners), 0)


if __name__ == '__main__':
    unittest.main()
