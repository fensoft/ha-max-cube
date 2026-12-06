"""Decision output rules and mocked HA helper calls; no physical heating."""
import asyncio
import importlib
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
from test_integration import module


class DecisionTests(unittest.TestCase):
    def setUp(self):
        self.models = importlib.import_module('custom_components.local_max_cube.runtime_models')

    def decision(self):
        return self.models.Decision({'enabled': True, 'entity_id': 'input_boolean.heating', 'rooms': []})

    def test_disabled_default_and_strict_target_validation(self):
        decision = self.models.Decision()
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'off')['action'])
        for value in [{'enabled': True}, {'entity_id': 'switch.boiler'}, {'enabled': 1},
                      {'rooms': ['a', 'a']}, {'unexpected': True}]:
            with self.assertRaises(ValueError):
                self.models.Decision(value)

    def test_any_on_all_off_and_unknown_holds_output(self):
        decision = self.decision()
        self.assertEqual(decision.evaluate([{'key': 'a', 'demand': True}, {'key': 'b', 'demand': None}], 'off')['action'], 'turn_on')
        self.assertEqual(decision.evaluate([{'key': 'a', 'demand': False}], 'on')['action'], 'turn_off')
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': None}], 'on')['action'])
        self.assertIsNone(decision.evaluate([], 'on')['action'])
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'on')['action'])
        self.assertIsNone(decision.evaluate([{'key': 'a', 'demand': True}], 'off', available=False)['action'])

    def test_room_selection_and_missing_selected_room(self):
        decision = self.decision()
        decision.configure({'rooms': ['a']})
        rooms = [{'key': 'a', 'demand': False}, {'key': 'b', 'demand': True}]
        self.assertEqual(decision.evaluate(rooms, 'on')['action'], 'turn_off')
        decision.configure({'rooms': ['missing']})
        self.assertIsNone(decision.evaluate(rooms, 'on')['action'])


class DecisionRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        runtime = importlib.import_module('custom_components.local_max_cube.runtime')
        self.now = 1800000000
        self.states = {'input_boolean.heating': SimpleNamespace(state='off')}
        async def service(domain, action, data, blocking):
            self.states[data['entity_id']].state = 'on' if action == 'turn_on' else 'off'
        self.hass = SimpleNamespace(states=self.states, services=SimpleNamespace(async_call=AsyncMock(side_effect=service)))
        self.coordinator = runtime.Coordinator(self.hass, clock=lambda: self.now)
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


if __name__ == '__main__':
    unittest.main()
