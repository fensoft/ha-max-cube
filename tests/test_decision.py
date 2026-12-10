"""Decision output rules and mocked HA helper calls; no physical heating."""
import asyncio
import importlib
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from test_integration import module


class DecisionTests(unittest.TestCase):
    def setUp(self):
        self.models = importlib.import_module('custom_components.local_max_cube.decision')

    def decision(self):
        return self.models.Decision({'enabled': True, 'entity_id': 'input_boolean.heating', 'rooms': [],
                                    'on_delay': 0, 'off_delay': 0, 'min_on': 0, 'min_off': 0})

    def test_disabled_default_and_strict_target_validation(self):
        decision = self.models.Decision()
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'off')['action'])
        for value in [{'enabled': True}, {'entity_id': 'light.boiler'}, {'enabled': 1},
                      {'rooms': ['a', 'a']}, {'unexpected': True}]:
            with self.assertRaises(ValueError):
                self.models.Decision(value)

    def test_any_on_all_off_and_unknown_stops_output(self):
        decision = self.decision()
        self.assertEqual(decision.evaluate([{'key': 'a', 'demand': True}, {'key': 'b', 'demand': None}], 'off')['action'], 'turn_on')
        self.assertEqual(decision.evaluate([{'key': 'a', 'demand': False}], 'on')['action'], 'turn_off')
        self.assertEqual(decision.evaluate([{'key': 'a', 'demand': None}], 'on')['action'], 'turn_off')
        self.assertEqual(decision.evaluate([], 'on')['action'], 'turn_off')
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'on')['action'])
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'off', available=False)['action'])

    def test_room_selection_and_missing_selected_room(self):
        decision = self.decision()
        decision.configure({'rooms': ['a']})
        rooms = [{'key': 'a', 'demand': False}, {'key': 'b', 'demand': True}]
        self.assertEqual(decision.evaluate(rooms, 'on')['action'], 'turn_off')
        decision.configure({'rooms': ['missing']})
        self.assertEqual(decision.evaluate(rooms, 'on')['action'], 'turn_off')


class DecisionRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        runtime = importlib.import_module('custom_components.local_max_cube.runtime')
        self.now = 1800000000
        self.states = {'input_boolean.heating': SimpleNamespace(state='off')}
        async def service(domain, action, data, blocking):
            self.states[data['entity_id']].state = 'on' if action == 'turn_on' else 'off'
        self.hass = SimpleNamespace(states=self.states, services=SimpleNamespace(async_call=AsyncMock(side_effect=service)))
        self.coordinator = runtime.Coordinator(self.hass, clock=lambda: self.now)
        self.coordinator.decision.configure({'on_delay': 0, 'off_delay': 0, 'min_on': 0, 'min_off': 0})
        self.coordinator._online = self.coordinator._info_live = True
        self.coordinator._info_at = self.now
        self.coordinator.info = {'identity_valid': True}
        self.coordinator.refresh_rooms = lambda: None
        self.coordinator.rooms = [{'key': 'office', 'name': 'Office', 'demand': True}]

    async def asyncTearDown(self):
        await self.coordinator.async_stop()

    async def test_only_explicitly_enabled_boolean_and_no_redundant_calls(self):
        self.coordinator._changed()
        await asyncio.sleep(0)
        self.hass.services.async_call.assert_not_awaited()
        self.coordinator.configure_decision({'enabled': True, 'entity_id': 'input_boolean.heating', 'rooms': []})
        self.coordinator.activate_decision('input_boolean.heating')
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_awaited_once_with('input_boolean', 'turn_on', {'entity_id': 'input_boolean.heating'}, blocking=True)
        self.coordinator._changed()
        await asyncio.sleep(.01)
        self.assertEqual(self.hass.services.async_call.await_count, 1)
        self.coordinator.configure_decision({'enabled': False})
        self.coordinator.rooms[0]['demand'] = False
        self.coordinator._changed()
        await asyncio.sleep(.01)
        self.assertEqual(self.states['input_boolean.heating'].state, 'on')

    async def test_unknown_stale_or_invalid_target_never_actuates(self):
        with self.assertRaises(ValueError):
            self.coordinator.configure_decision({'enabled': True, 'entity_id': 'switch.boiler'})
        with self.assertRaises(ValueError):
            self.coordinator.configure_decision({'enabled': True, 'entity_id': 'input_boolean.missing'})
        self.coordinator.rooms[0]['demand'] = None
        self.coordinator.configure_decision({'enabled': True, 'entity_id': 'input_boolean.heating'})
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()
        self.coordinator.rooms[0]['demand'] = True
        self.coordinator._info_at = self.now - 100
        self.coordinator._changed()
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()

    async def test_disable_before_scheduled_work_prevents_output(self):
        self.coordinator.configure_decision({'enabled': True, 'entity_id': 'input_boolean.heating'})
        self.coordinator.configure_decision({'enabled': False})
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()

    async def test_failure_is_bounded_and_backed_off(self):
        self.hass.services.async_call.side_effect = RuntimeError('private exception')
        self.coordinator.configure_decision({'enabled': True, 'entity_id': 'input_boolean.heating'})
        self.coordinator.activate_decision('input_boolean.heating')
        await self.coordinator._decision_task
        self.assertEqual(self.coordinator.public_state()['decision']['status'], 'error')
        for _ in range(3):
            self.coordinator._changed()
            await asyncio.sleep(0)
        self.assertEqual(self.hass.services.async_call.await_count, 1)
        self.now += 61
        self.coordinator._info_at = self.now
        self.coordinator._changed()
        await self.coordinator._decision_task
        self.assertEqual(self.hass.services.async_call.await_count, 2)

    async def test_relay_requires_separate_activation_and_unknown_stops(self):
        self.states['switch.heating'] = SimpleNamespace(state='on')
        result = self.coordinator.configure_decision({'mode': 'active', 'entity_id': 'switch.heating'})
        self.assertEqual(result['settings']['mode'], 'simulation')
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()
        with self.assertRaises(ValueError):
            self.coordinator.activate_decision('switch.other')
        self.coordinator.activate_decision('switch.heating')
        self.coordinator.rooms[0]['demand'] = None
        self.coordinator._changed()
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_awaited_once_with('switch', 'turn_off', {'entity_id': 'switch.heating'}, blocking=True)

    async def test_material_change_requires_reactivation(self):
        self.states['switch.heating'] = SimpleNamespace(state='off')
        self.coordinator.configure_decision({'entity_id': 'switch.heating', 'mode': 'simulation'})
        self.coordinator.activate_decision('switch.heating')
        self.coordinator.configure_demand({'valve_on': 30})
        self.assertEqual(self.coordinator.decision.settings['mode'], 'simulation')
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()

    async def test_retained_radiator_does_not_establish_decision_evidence(self):
        self.coordinator.devices['ABCDEF'] = {'address': 'ABCDEF', 'attributes': {'device_type': 1},
            'available': True, 'report_at': self.now, '_thermal_state_live': False,
            'state': {'valve_position': 60, 'current_temperature': 19, 'target_temperature': 21}}
        type(self.coordinator).refresh_rooms(self.coordinator)
        self.assertEqual(self.coordinator.rooms[0]['known'], 0)
        self.assertIsNone(self.coordinator.rooms[0]['temperature_deficit'])
        self.coordinator.devices['ABCDEF']['_thermal_state_live'] = True
        type(self.coordinator).refresh_rooms(self.coordinator)
        self.assertEqual(self.coordinator.rooms[0]['known'], 1)

    async def test_shared_automatic_demand_requires_live_radiator_evidence(self):
        self.coordinator.devices['ABCDEF'] = {'address': 'ABCDEF', 'attributes': {'device_type': 1},
            'available': True, 'report_at': self.now, '_thermal_state_live': False,
            'state': {'valve_position': 60, 'current_temperature': 19, 'target_temperature': 21}}
        self.coordinator.configure_decision({'entity_id': 'input_boolean.heating', 'enabled': True})
        self.coordinator.activate_decision('input_boolean.heating')
        type(self.coordinator).refresh_rooms(self.coordinator)
        self.now += 121
        self.coordinator._info_at = self.now
        type(self.coordinator).refresh_rooms(self.coordinator)
        self.assertIsNone(self.coordinator.rooms[0]['demand'])
        self.assertIsNone(self.coordinator._decision_view()['demand'])

    async def test_noop_save_does_not_reset_engine_history(self):
        original = self.coordinator.decision
        self.coordinator.configure_decision({})
        self.assertIs(self.coordinator.decision, original)

    async def test_unified_room_values_are_exact_global_inputs(self):
        self.coordinator.devices['ABCDEF'] = {'address': 'ABCDEF', 'attributes': {'device_type': 1},
            'available': True, 'report_at': self.now, '_thermal_state_live': True,
            'state': {'valve_position': 3, 'current_temperature': 19, 'target_temperature': 21}}
        self.coordinator.configure_demand({'criterion': 'both', 'valve_on': 15, 'valve_off': 5,
                                           'gap_on': .4, 'gap_off': .1, 'delay_seconds': 0})
        type(self.coordinator).refresh_rooms(self.coordinator)
        self.assertFalse(self.coordinator.rooms[0]['demand'])
        result = self.coordinator._decision_view()
        self.assertEqual(result['rooms'], self.coordinator.rooms)
        self.assertFalse(result['demand'])
        self.assertEqual(self.coordinator._stored_state()['heating_schema'], 2)

    async def test_shared_rule_edit_invalidates_pending_output_and_requires_reactivation(self):
        self.coordinator.configure_decision({'entity_id': 'input_boolean.heating', 'mode': 'simulation'})
        self.coordinator.activate_decision('input_boolean.heating')
        generation = self.coordinator._decision_generation
        self.coordinator.configure_demand({'criterion': 'valve', 'valve_on': 30})
        self.assertGreater(self.coordinator._decision_generation, generation)
        self.assertEqual(self.coordinator.decision.settings['mode'], 'simulation')
        await asyncio.sleep(.01)
        self.hass.services.async_call.assert_not_awaited()

    async def test_invalid_shared_rule_edit_leaves_active_configuration_intact(self):
        original = self.coordinator.demand.settings.copy()
        with self.assertRaises(ValueError):
            self.coordinator.configure_demand({'valve_on': 1, 'valve_off': 5})
        self.assertEqual(self.coordinator.demand.settings, original)

    async def test_failed_on_does_not_delay_emergency_off(self):
        attempts = []
        async def service(domain, action, data, blocking):
            attempts.append(action)
            if action == 'turn_on':
                self.states['input_boolean.heating'].state = 'on'
                self.coordinator.rooms[0]['demand'] = None
                raise TimeoutError('uncertain service outcome')
            self.states['input_boolean.heating'].state = 'off'
        self.hass.services.async_call.side_effect = service
        self.coordinator.configure_decision({'entity_id': 'input_boolean.heating', 'enabled': True})
        self.coordinator.activate_decision('input_boolean.heating')
        await self.coordinator._decision_task
        if self.coordinator._decision_task:
            await self.coordinator._decision_task
        self.assertEqual(attempts, ['turn_on', 'turn_off'],
                         (self.coordinator._decision_view(), self.coordinator._decision_last_attempt,
                          self.coordinator._decision_task))


if __name__ == '__main__':
    unittest.main()
