"""MQTT runtime with explicit HA boundaries, no broker/radio side effects."""
import asyncio
import importlib
import json
from types import SimpleNamespace
import unittest
from test_integration import module


class RuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.module = importlib.import_module('custom_components.local_max_cube.runtime')
        self.now = 1800000000
        self.sent = []
        self.coordinator = self.module.Coordinator(SimpleNamespace(), clock=lambda: self.now)

        async def publish(hass, topic, payload, qos, retain):
            self.sent.append((topic, payload, qos, retain))
        self.coordinator._mqtt = SimpleNamespace(async_publish=publish)
        self.info = {'mac_address': '00:11:22:33:44:55', 'max_radio_address': '123456',
                     'max_radio_address_source': 'Cube DataFlash', 'serial_number': 'ABCDEFGHIJ',
                     'identity_valid': True, 'identity_conflict': False, 'uptime': 100,
                     'radio_queue': 0, 'clock_synchronized': True}

    async def asyncTearDown(self):
        await self.coordinator.async_stop()

    def ingest(self, topic, value, retain=False):
        self.coordinator.ingest(topic, json.dumps(value) if isinstance(value, dict) else value, retain=retain)

    async def connect(self):
        self.ingest('max/bridge/info', self.info, True)
        self.ingest('max/bridge/status', 'online', True)
        self.ingest('max/bridge/info', self.info)
        await asyncio.sleep(0)

    async def test_clock_uses_existing_mqtt_no_configuration_replay(self):
        await self.connect()
        self.assertEqual(self.sent, [('max/bridge/time/set', str(self.now), 1, False)])
        self.ingest('max/bridge/info', self.info, True)
        self.ingest('max/bridge/status', 'online', True)
        await asyncio.sleep(0)
        self.assertEqual(len(self.sent), 1)
        self.now += 70
        self.ingest('max/bridge/info', {**self.info, 'uptime': 1})
        await asyncio.sleep(0)
        self.assertEqual(len(self.sent), 2)
        self.assertTrue(all(topic == 'max/bridge/time/set' for topic, *_ in self.sent))

    async def test_thermal_is_passive_and_republished_temperature_does_not_refresh_evidence(self):
        from unittest.mock import AsyncMock
        self.coordinator.hass.states = {'switch.heating': SimpleNamespace(state='on', attributes={})}
        self.coordinator.hass.services = SimpleNamespace(async_call=AsyncMock())
        await self.connect()
        self.coordinator.configure_thermal({'enabled': True, 'activity_entity': 'switch.heating'})
        self.ingest('max/ABCDEF/room', 'Office')
        self.ingest('max/ABCDEF/availability', 'online')
        self.ingest('max/ABCDEF/attributes', {'device_type': 1, 'age_seconds': 0})
        self.ingest('max/ABCDEF/state', {'current_temperature': 20, 'valve_position': 20})
        stamp = self.coordinator.devices['ABCDEF']['_thermal_temperature_at']
        self.now += 30
        self.ingest('max/ABCDEF/state', {'current_temperature': 20, 'valve_position': 30})
        self.assertEqual(self.coordinator.devices['ABCDEF']['_thermal_temperature_at'], stamp)
        self.assertEqual(self.coordinator.public_state()['thermal']['activity'], True)
        self.assertTrue(self.coordinator._stored_state()['thermal']['settings']['enabled'])
        self.ingest('max/ABCDEF/state', {'current_temperature': 22, 'valve_position': 30}, True)
        self.assertIsNone(self.coordinator.devices['ABCDEF'].get('_thermal_temperature_at'))
        self.coordinator.hass.services.async_call.assert_not_awaited()
        self.assertFalse(any('/set' in topic and topic != 'max/bridge/time/set' for topic, *_ in self.sent))

    async def test_identity_conflict_and_stale_bridge_stop_actions(self):
        await self.connect()
        self.assertTrue(self.coordinator.available)
        self.now += 91
        self.assertFalse(self.coordinator.available)
        self.ingest('max/bridge/info', {**self.info, 'mac_address': '00:22:33:44:66:77'})
        self.assertFalse(self.coordinator.available)

    async def test_distinct_radio_measurements_refresh_stable_temperature_not_cached_replays(self):
        await self.connect()
        payload = {'current_temperature': 20, 'valve_position': 20,
                   'temperature_sequence': 1, 'temperature_sample_tick': 1250,
                   'temperature_age_seconds': 5}
        self.ingest('max/ABCDEF/state', payload, True)
        device = self.coordinator.devices['ABCDEF']
        self.assertIsNone(device.get('_thermal_temperature_at'))
        self.ingest('max/ABCDEF/state', payload)
        self.assertIsNone(device.get('_thermal_temperature_at'))
        self.now += 180
        payload.update(temperature_sequence=2, temperature_sample_tick=23750)
        self.ingest('max/ABCDEF/state', payload)
        self.assertEqual(device['_thermal_temperature_at'], self.now - 5)
        stamp = device['_thermal_temperature_at']
        self.now += 60
        self.ingest('max/ABCDEF/state', payload)
        self.assertEqual(device['_thermal_temperature_at'], stamp)
        self.ingest('max/ABCDEF/state', {**payload, 'temperature_sequence': 3,
                    'temperature_sample_tick': 31250, 'temperature_age_seconds': 1000})
        self.assertEqual(device['_thermal_temperature_at'], self.now - 1000)

    async def test_measurement_metadata_invalid_or_missing_never_falls_back_to_value_change(self):
        await self.connect()
        good = {'current_temperature': 20, 'temperature_sequence': 2,
                'temperature_sample_tick': 1250, 'temperature_age_seconds': 0}
        self.ingest('max/ABCDEF/state', good)
        device = self.coordinator.devices['ABCDEF']
        for bad in ({'temperature_sequence': True}, {'temperature_age_seconds': -1},
                    {'temperature_sample_tick': 1.5}, {'temperature_sequence': None}):
            self.ingest('max/ABCDEF/state', {**good, **bad, 'current_temperature': 21})
            self.assertIsNone(device.get('_thermal_temperature_at'))
        self.ingest('max/ABCDEF/state', {'current_temperature': 22})
        self.assertIsNone(device.get('_thermal_temperature_at'))

    async def test_radio_marker_reset_changes_source_identity_and_retained_replay_stays_unusable(self):
        await self.connect()
        for suffix, value in [('room', 'Office'), ('availability', 'online'),
                              ('attributes', {'device_type': 1, 'age_seconds': 0})]:
            self.ingest('max/ABCDEF/' + suffix, value)
        payload = {'current_temperature': 20, 'valve_position': 20,
                   'temperature_sequence': 100, 'temperature_sample_tick': 30000,
                   'temperature_age_seconds': 0}
        self.ingest('max/ABCDEF/state', payload)
        from custom_components.local_max_cube.thermal_runtime import collect
        settings = self.coordinator.thermal.settings
        before = collect(self.coordinator, settings)['rooms'][0]['temperature_identity']
        self.now += 180
        payload.update(temperature_sequence=1, temperature_sample_tick=50)
        self.ingest('max/ABCDEF/state', payload)
        after = collect(self.coordinator, settings)['rooms'][0]['temperature_identity']
        self.assertNotEqual(before, after)
        self.ingest('max/ABCDEF/state', payload, True)
        self.now += 1
        self.ingest('max/ABCDEF/state', payload)
        self.assertIsNone(self.coordinator.devices['ABCDEF'].get('_thermal_temperature_at'))

    async def test_stable_rf_measurements_reach_completed_thermal_profile_end_to_end(self):
        await self.connect()
        self.coordinator.hass.states = {'switch.heating': SimpleNamespace(state='on', attributes={})}
        self.coordinator.configure_thermal({'enabled': True, 'activity_entity': 'switch.heating'})
        self.ingest('max/ABCDEF/room', 'Office')
        self.ingest('max/ABCDEF/availability', 'online')
        self.ingest('max/ABCDEF/attributes', {'device_type': 1, 'age_seconds': 0})
        start = self.now
        for index, delta in enumerate((0, 180, 360, 540, 720)):
            self.now = start + delta
            self.ingest('max/bridge/info', {**self.info, 'uptime': 100 + delta})
            self.ingest('max/ABCDEF/state', {'current_temperature': 20, 'valve_position': 30,
                        'temperature_sequence': index + 1, 'temperature_sample_tick': 1250 + delta * 125,
                        'temperature_age_seconds': 0})
            self.ingest('max/ABCDEF/attributes', {'device_type': 1, 'age_seconds': 0})
        self.coordinator.hass.states['switch.heating'].state = 'off'
        self.now += 60
        self.ingest('max/bridge/info', {**self.info, 'uptime': 880})
        row = self.coordinator.public_state()['thermal']['rooms'][0]
        self.assertEqual(row['heating_rate'], 0)
        self.assertEqual(row['sample_counts']['heating_rate'], 1)
        self.assertEqual(row['cycles'], 1)
        self.assertIsNone(row['reaction_minutes'])

    async def test_unknown_payloads_secrets_and_cache_are_not_exposed(self):
        await self.connect()
        self.ingest('max/bridge/info', {**self.info, 'password': 'secret-password'})
        self.ingest('max/ABCDEF/attributes', {'command_sequence': 8, 'command': 'set_temperature',
                                            'command_status': 'acknowledged', 'password': 'secret-password'}, True)
        self.assertEqual(self.coordinator.journal.entries, [])
        self.ingest('max/ABCDEF/password/set', 'secret-password')
        self.assertNotIn('secret-password', json.dumps(self.coordinator._stored_state()))
        self.ingest('max/ABCDEF/state', {'valve_position': None}, True)
        self.assertIsNone(self.coordinator.devices['ABCDEF']['report_at'])

    async def test_demand_needs_live_known_radio_data_and_availability(self):
        await self.connect()
        self.coordinator.demand.configure({'delay_seconds': 0})
        self.ingest('max/ABCDEF/room', 'Office')
        self.ingest('max/ABCDEF/availability', 'online')
        self.ingest('max/ABCDEF/state', {'valve_position': 20}, True)
        self.assertIsNone(self.coordinator.rooms[0]['demand'])
        self.ingest('max/ABCDEF/state', {'valve_position': 20})
        self.ingest('max/ABCDEF/attributes', {'device_type': 1, 'age_seconds': 0})
        self.assertTrue(self.coordinator.rooms[0]['demand'])
        self.ingest('max/bridge/status', 'offline')
        self.assertIsNone(self.coordinator.rooms[0]['demand'])

    async def test_wall_demand_survives_missing_valve_but_thermal_coverage_does_not(self):
        from test_backup_store import registry
        await self.connect()
        self.coordinator.demand.configure({'delay_seconds': 0})
        self.coordinator.thermal.configure({'enabled': True, 'activity_entity': 'switch.heating'})
        self.coordinator.hass.states = {'switch.heating': SimpleNamespace(state='on', attributes={})}
        for address, kind in [('ABCDEF', 1), ('123ABC', 1), ('BBBBBB', 3)]:
            self.ingest('max/'+address+'/room', 'Office')
            self.ingest('max/'+address+'/registry', registry(address=address, device_type=kind), True)
            self.ingest('max/'+address+'/availability', 'offline' if address=='123ABC' else 'online')
            self.ingest('max/'+address+'/attributes', {'device_type': None, 'age_seconds': 0})
        self.ingest('max/ABCDEF/state', {'valve_position': 0, 'current_temperature': 21})
        self.ingest('max/BBBBBB/state', {'temperature': 21, 'current_temperature': 19, 'mode': 'auto'}, True)
        self.assertNotEqual(self.coordinator.rooms[0]['source'], 'wall_thermostat')
        self.ingest('max/BBBBBB/state', {'temperature': 21, 'current_temperature': 19, 'mode': 'auto'})
        room = self.coordinator.rooms[0]
        self.assertTrue(room['demand'])
        self.assertEqual(room['source'], 'wall_thermostat')
        self.assertEqual((room['known'], room['total']), (1, 2))
        self.assertIn('Device unavailable', room['warnings'])
        self.assertEqual(self.coordinator.thermal.public_state()['rooms'][0]['status'], 'incomplete_coverage')
        self.ingest('max/bridge/status', 'offline')
        self.assertIsNone(self.coordinator.rooms[0]['demand'])

    async def test_restore_waits_for_new_matching_sequence_and_ack_is_not_confirmation(self):
        await self.connect()
        attrs = {'serial_number': '1234567890', 'device_type': 1, 'command_sequence': 8,
                 'command': 'rename', 'command_status': 'saved'}
        self.ingest('max/ABCDEF/attributes', attrs)
        pin = importlib.import_module('custom_components.local_max_cube.backup_store').identity_pin(self.coordinator.backup_state())

        async def publish(hass, topic, payload, qos, retain):
            self.sent.append((topic, payload, qos, retain))
            self.ingest(topic, payload)
            self.ingest('max/ABCDEF/attributes', {**attrs, 'command_sequence': 9,
                        'command': 'config_temperatures', 'command_status': 'acknowledged'})
        self.coordinator._mqtt.async_publish = publish
        result = await self.coordinator.async_restore_operation({'address': 'ABCDEF',
            'topic': 'max/ABCDEF/config_temperatures/set', 'payload': '21,17,30,5,0,12,15',
            'command': 'config_temperatures'}, pin)
        self.assertEqual(result['status'], 'acknowledged')
        self.assertFalse(self.sent[-1][-1])

    async def test_retained_bridge_is_not_fresh_restore_evidence(self):
        self.ingest('max/bridge/info', self.info, True)
        self.ingest('max/bridge/status', 'online', True)
        await asyncio.sleep(0)
        self.assertFalse(self.coordinator.available)

        self.assertEqual(self.sent[0][0], 'max/bridge/time/set')
        self.ingest('max/bridge/info', self.info)
        self.assertTrue(self.coordinator.available)
        self.ingest('max/bridge/info', self.info, True)
        self.assertFalse(self.coordinator.available)

    async def test_invalid_registry_record_cannot_poison_configuration_backups(self):
        await self.connect()
        self.ingest('max/bridge/devices/ABCDEF', '00' * 291, True)
        self.assertNotIn('registry', self.coordinator.devices['ABCDEF'])

    async def test_missing_radiator_is_counted_and_wall_null_is_excluded(self):
        await self.connect()
        self.coordinator.demand.configure({'delay_seconds': 0})
        for address, kind in [('ABCDEF', 1), ('123ABC', 1), ('456ABC', 3)]:
            self.ingest(f'max/{address}/attributes', {'device_type': kind, 'age_seconds': 0})
            self.ingest(f'max/{address}/availability', 'online')
            self.ingest(f'max/{address}/room', 'Office')
        self.ingest('max/ABCDEF/state', {'valve_position': 20})
        self.ingest('max/456ABC/state', {'valve_position': None})
        room = self.coordinator.rooms[0]
        self.assertEqual((room['known'], room['total']), (1, 2))
        self.assertTrue(room['demand'])
        self.assertIn('Device unavailable', room['warnings'])  # No live radiator state yet.

    async def test_state_echo_does_not_refresh_a_stale_radio_timestamp(self):
        await self.connect()
        self.ingest('max/ABCDEF/attributes', {'device_type': 1, 'age_seconds': 1200})
        self.ingest('max/ABCDEF/availability', 'online')
        self.ingest('max/ABCDEF/state', {'valve_position': 30})
        self.assertIsNone(self.coordinator.rooms[0]['demand'])
        self.assertNotIn('room', self.coordinator.backup_state()['devices'][0])

    async def test_reboot_while_waiting_for_queue_cannot_publish(self):
        await self.connect()
        self.ingest('max/ABCDEF/attributes', {'serial_number': '1234567890', 'device_type': 1, 'command_sequence': 8})
        pin = importlib.import_module('custom_components.local_max_cube.backup_store').identity_pin(self.coordinator.backup_state())
        self.ingest('max/bridge/info', {**self.info, 'radio_queue': 6})
        operation = {'address': 'ABCDEF', 'topic': 'max/ABCDEF/name/set', 'payload': 'Radiator', 'command': 'rename'}
        task = asyncio.create_task(self.coordinator.async_restore_operation(operation, pin))
        await asyncio.sleep(0)
        self.ingest('max/bridge/info', {**self.info, 'uptime': 1, 'radio_queue': 0})
        with self.assertRaises(ValueError):
            await task
        self.assertFalse(any(topic.endswith('/name/set') for topic, *_ in self.sent))

    async def restore_fixture(self):
        await self.connect()
        attrs = {'serial_number': '1234567890', 'device_type': 1, 'command_sequence': 8,
                 'command': 'rename', 'command_status': 'saved'}
        self.ingest('max/ABCDEF/attributes', attrs)
        pin = importlib.import_module('custom_components.local_max_cube.backup_store').identity_pin(self.coordinator.backup_state())
        operation = {'address': 'ABCDEF', 'topic': 'max/ABCDEF/config_temperatures/set',
                     'payload': '21,17,30,5,0,12,15', 'command': 'config_temperatures'}
        return attrs, pin, operation

    async def test_other_same_label_command_ack_cannot_complete_restore(self):
        attrs, pin, operation = await self.restore_fixture()

        async def publish(hass, topic, payload, qos, retain):
            self.ingest(topic, payload)
            self.ingest('max/ABCDEF/attributes', {**attrs, 'command': 'config_temperatures',
                        'command_sequence': 9, 'command_status': 'pending'})
            asyncio.get_running_loop().call_soon(self.ingest, 'max/ABCDEF/attributes',
                {**attrs, 'command': 'config_temperatures', 'command_sequence': 10, 'command_status': 'acknowledged'})
        self.coordinator._mqtt.async_publish = publish
        with self.assertRaises(ValueError):
            await asyncio.wait_for(self.coordinator.async_restore_operation(operation, pin), 1)

    async def test_cancel_before_queue_space_sends_no_configuration(self):
        from unittest.mock import AsyncMock
        attrs, pin, operation = await self.restore_fixture()
        self.coordinator.backups = SimpleNamespace(cancel_requested=False, async_close=AsyncMock())
        self.ingest('max/bridge/info', {**self.info, 'radio_queue': 6})

        async def publish(hass, topic, payload, qos, retain):
            self.sent.append((topic, payload, qos, retain))
            self.ingest(topic, payload)
            self.ingest('max/ABCDEF/attributes', {**attrs, 'command': 'config_temperatures',
                        'command_sequence': 9, 'command_status': 'acknowledged'})
        self.coordinator._mqtt.async_publish = publish
        task = asyncio.create_task(self.coordinator.async_restore_operation(operation, pin))
        await asyncio.sleep(0)
        self.coordinator.backups.cancel_requested = True
        self.ingest('max/bridge/info', {**self.info, 'radio_queue': 0})
        self.assertEqual(await asyncio.wait_for(task, 1), {'status': 'cancelled'})
        self.assertFalse(any(topic.endswith('/config_temperatures/set') for topic, *_ in self.sent))

    async def test_skipped_initial_sequence_cannot_be_assigned_to_restore(self):
        attrs, pin, operation = await self.restore_fixture()
        async def publish(hass, topic, payload, qos, retain):
            self.ingest(topic, payload)
            self.ingest('max/ABCDEF/attributes', {**attrs, 'command': 'config_temperatures',
                        'command_sequence': 10, 'command_status': 'acknowledged'})
        self.coordinator._mqtt.async_publish = publish
        with self.assertRaises(ValueError):
            await self.coordinator.async_restore_operation(operation, pin)

    async def test_cached_configuration_load_is_read_only_and_cleans_up(self):
        import inspect
        from copy import deepcopy
        from unittest.mock import AsyncMock, Mock, patch
        values = {'local_max_cube.runtime': {'cube': self.info,
            'decision_settings': {'enabled': True, 'entity_id': 'input_boolean.heating', 'rooms': []},
            'thermal': self.coordinator.thermal.dump(),
            'devices': [{'address': 'ABCDEF', 'attributes': {'device_type': 1},
                         'room': 'Office', 'report_at': self.now, 'available': True}]}}
        values['local_max_cube.runtime']['thermal']['settings'].update(
            enabled=True, activity_entity='switch.heating')
        class Store:
            def __init__(self, hass, version, key, *, atomic_writes=False):
                if not atomic_writes:
                    raise AssertionError('Runtime persistence must use atomic writes')
                self.key = key
            async def async_load(self): return deepcopy(values.get(self.key))
            async def async_save(self, value): values[self.key] = deepcopy(value)
            def async_delay_save(self, function, delay): pass
        unsubscribe, untimer = Mock(), Mock()
        publish = AsyncMock()
        mqtt = SimpleNamespace(async_wait_for_mqtt_client=AsyncMock(),
                               async_subscribe=AsyncMock(return_value=unsubscribe), async_publish=publish)
        components = importlib.import_module('homeassistant.components')
        interval = Mock(return_value=untimer)
        untrack = Mock()
        track = Mock(return_value=untrack)
        services = SimpleNamespace(async_call=AsyncMock())
        hass = SimpleNamespace(data={}, services=services,
            states={'input_boolean.heating': SimpleNamespace(state='off'),
                    'switch.heating': SimpleNamespace(state='on', attributes={})},
            bus=SimpleNamespace(async_listen=Mock(return_value=Mock())))
        coordinator = self.module.Coordinator(hass, clock=lambda: self.now)
        with patch.object(components, 'mqtt', mqtt, create=True), patch.dict('sys.modules', {
                'homeassistant.helpers.storage': SimpleNamespace(Store=Store),
                'homeassistant.helpers.event': SimpleNamespace(async_track_time_interval=interval,
                    async_track_state_change_event=track)}):
            await coordinator.async_setup()
            self.assertFalse(coordinator.decision.settings['enabled'])
            self.assertEqual(coordinator.decision.settings['mode'], 'simulation')
            self.assertEqual([call.args[1] for call in track.call_args_list],
                             [['input_boolean.heating'], ['switch.heating']])
            for registration in track.call_args_list:
                self.assertTrue(inspect.iscoroutinefunction(registration.args[2]))
            await track.call_args.args[2](None)
            await asyncio.sleep(0)
            services.async_call.assert_not_awaited()
            self.assertTrue(inspect.iscoroutinefunction(interval.call_args.args[1]))
            for registration in hass.bus.async_listen.call_args_list:
                self.assertTrue(inspect.iscoroutinefunction(registration.args[1]))
            self.assertFalse(coordinator.available)
            self.assertTrue(coordinator.thermal.settings['enabled'])
            self.assertIsNone(coordinator.thermal.public_state()['activity'])
            self.assertIsNone(coordinator.devices['ABCDEF']['report_at'])
            self.assertEqual(coordinator.backup_state()['cube']['serial_number'], 'ABCDEFGHIJ')
            publish.assert_not_awaited()
            self.assertEqual(len(hass.data['local_max_cube']['backup_managers']), 1)
            await coordinator.async_stop()
            self.assertEqual(unsubscribe.call_count, 2)
            self.assertEqual([call.args[1] for call in mqtt.async_subscribe.call_args_list],
                             ['homeassistant/sensor/+/config', 'max/#'])
            untimer.assert_called_once()
            self.assertEqual(untrack.call_count, 2)
            self.assertFalse(values['local_max_cube.runtime']['decision_settings']['enabled'])
            self.assertEqual(values['local_max_cube.runtime']['heating_schema'], 2)
            self.assertTrue(values['local_max_cube.runtime']['thermal']['settings']['enabled'])
            self.assertEqual(hass.data['local_max_cube']['backup_managers'], [])


if __name__ == '__main__':
    unittest.main()
