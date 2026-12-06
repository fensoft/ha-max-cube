"""Portable backup model and HA boundary tests; no physical MQTT writes."""
import asyncio
import binascii
from copy import deepcopy
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

PATH = Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube'


def load(name):
    spec = importlib.util.spec_from_file_location(name, PATH / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def state():
    return {'cube': {'max_radio_address': 'ABCDEF', 'serial_number': 'ABCDEFGHIJ',
                     'identity_valid': True, 'identity_conflict': False},
            'devices': [{'address': '123456', 'serial_number': 'DEV0000001',
                         'name': 'Radiator', 'room': 'Office',
                         'attributes': {'device_type': 1, 'group_id': 2,
                                        'comfort_temp': 21, 'unknown': 'retained',
                                        'mqtt_password': 'secret'},
                         'week_profiles': {'monday': '17,06:00,21,22:00,17'}}]}


def registry(version=3, *, address='123456', serial='DEV0000001', device_type=1):
    data = bytearray({1: 271, 2: 290, 3: 291}[version])
    data[0] = version
    data[1:4] = bytes.fromhex(address)
    data[4:6] = bytes([2 if device_type == 3 else 1, 2])
    data[6:14] = b'Radiator'
    data[38] = 1
    data[39:46] = bytes([42, 34, 61, 9, 7, 24, 3])
    data[46] = 1 << 2  # Monday; independent of frontend visibility.
    data[99:125] = b'\x51\x20' * 13  # 20 C until 24:00, padded valid points.
    data[229:234] = bytes.fromhex('654321') + bytes([2, 1])
    if version >= 2:
        data[269:277] = bytes([40, 12, 255, 0, 1, 2, device_type, 16])
        data[277:287] = serial.encode('ascii')
    if version == 3:
        data[288] = 2
    data[-2:] = binascii.crc_hqx(data[:-2], 0xffff).to_bytes(2, 'big')
    return data.hex().upper()


class ModelTests(unittest.TestCase):
    def setUp(self):
        self.module = load('backup_store')

    def test_digest_roundtrip_allowlist_and_tamper(self):
        source = state()
        source['devices'][0]['attributes'].update(command_confirmation='none',
            command='config_temperatures', command_status='acknowledged', command_sequence=13)
        source['devices'][0]['state'] = {'hvac_mode': 'auto', 'target_temperature': 20}
        snapshot = self.module.create_snapshot(source)
        self.assertNotIn('secret', str(snapshot))
        self.assertEqual(snapshot['devices'][0]['attributes']['command_confirmation'], 'none')
        self.assertEqual(snapshot['devices'][0]['state']['hvac_mode'], 'auto')
        self.assertEqual(self.module.validate_snapshot(snapshot), snapshot)
        snapshot['devices'][0]['name'] = 'Changed'
        with self.assertRaises(ValueError):
            self.module.validate_snapshot(snapshot)

    def test_preview_diff_requires_matching_verified_identity(self):
        snapshot = self.module.create_snapshot(state())
        current = state()
        current['devices'][0]['name'] = 'Other'
        preview = self.module.preview_snapshot(snapshot, current)
        names = [op for op in preview['operations'] if op['label'] == 'name']
        self.assertEqual(names[0]['payload'], 'Radiator')
        self.assertEqual(names[0]['before'], 'Other')
        self.assertNotIn('config_temperatures', [o['label'] for o in preview['operations']])
        current['cube']['identity_valid'] = False
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(snapshot, current)
        current = state()
        current['devices'][0]['serial_number'] = 'DEV0000002'
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(snapshot, current)

    def test_unknowns_never_default_and_observed_partners_never_link(self):
        saved = state()
        saved['devices'][0]['attributes']['partners'] = [
            {'address': '654321', 'observed': True, 'same_group': True}]
        preview = self.module.preview_snapshot(self.module.create_snapshot(saved), state())
        self.assertFalse(any(o['label'] == 'link' for o in preview['operations']))
        self.assertTrue(preview['warnings'])

    def test_hidden_registry_roundtrip_all_versions_and_crc(self):
        for version in (1, 2, 3):
            raw = registry(version)
            decoded = self.module.decode_registry(raw, '123456')
            self.assertEqual(decoded['week_profiles'], {'monday': '20'})
            self.assertEqual(decoded['comfort_temp'], 21)
            self.assertEqual(decoded['partners'][0]['configured'], True)
            if version >= 2:
                self.assertEqual(decoded['display_mode'], 'Actual')
                self.assertEqual(decoded['boost_duration'], 5)
            with self.assertRaises(ValueError):
                self.module.decode_registry(raw[:-2] + '00', '123456')

    def test_hidden_registry_creates_supported_operations_without_replay(self):
        saved = state()
        saved['devices'][0]['attributes'] = {'device_type': 1}
        saved['devices'][0]['week_profiles'] = {}
        saved['devices'][0]['registry'] = registry()
        current = state()
        current['devices'][0]['attributes'] = {'device_type': 1}
        current['devices'][0]['week_profiles'] = {}
        preview = self.module.preview_snapshot(self.module.create_snapshot(saved), current)
        labels = {op['label'] for op in preview['operations']}
        self.assertIn('config_temperatures', labels)
        self.assertIn('config_valve', labels)
        self.assertIn('week_profile/monday', labels)
        self.assertNotIn('display_mode', labels)  # wall thermostat only
        self.assertFalse(any('bridge/devices' in op['topic'] for op in preview['operations']))

    def test_registry_identity_conflicts_and_wrong_device_types_rejected(self):
        saved = state()
        saved['devices'][0]['registry'] = registry(serial='DEV0000002')
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(self.module.create_snapshot(saved), state())
        saved = state()
        saved['devices'][0]['registry'] = registry(device_type=3)
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(self.module.create_snapshot(saved), state())

    def test_wall_display_exact_case_and_room_is_local_metadata(self):
        saved, current = state(), state()
        saved['devices'][0]['attributes'] = {'device_type': 3, 'display_mode': 'Actual'}
        current['devices'][0]['attributes'] = {'device_type': 3, 'display_mode': 'Setpoint'}
        current['devices'][0]['room'] = 'Kitchen'
        operations = self.module.preview_snapshot(self.module.create_snapshot(saved), current)['operations']
        display = next(op for op in operations if op['label'] == 'display_mode')
        self.assertEqual(display['payload'], 'Actual')
        room = next(op for op in operations if op['label'] == 'room')
        self.assertEqual(room['topic'], 'ha/device/room')
        self.assertEqual(room['expected'], 'saved')

    def test_ha_name_override_is_independent_and_never_subject_to_firmware_limit(self):
        saved, current = state(), state()
        saved['devices'][0]['ha_name'] = 'Long Home Assistant display name separate from the firmware alias'
        current['devices'][0]['ha_name'] = None
        snapshot = self.module.create_snapshot(saved)
        self.assertEqual(snapshot['devices'][0]['ha_name'], saved['devices'][0]['ha_name'])
        operations = self.module.preview_snapshot(snapshot, current)['operations']
        self.assertFalse(any(op['topic'].endswith('/name/set') for op in operations))
        name = next(op for op in operations if op['topic'] == 'ha/device/name')
        self.assertEqual(name['payload'], saved['devices'][0]['ha_name'])
        self.assertEqual(name['command'], 'ha_name')
        self.assertEqual(name['expected'], 'saved')
        saved['devices'][0]['ha_name'] = None
        current['devices'][0]['ha_name'] = 'Override to clear'
        clear = self.module.preview_snapshot(self.module.create_snapshot(saved), current)['operations']
        self.assertIsNone(next(op for op in clear if op['topic'] == 'ha/device/name')['payload'])

    def test_ha_name_override_is_bounded_and_unknown_not_defaulted(self):
        saved, current = state(), state()
        current['devices'][0]['ha_name'] = 'Keep existing override'
        operations = self.module.preview_snapshot(self.module.create_snapshot(saved), current)['operations']
        self.assertFalse(any(op['topic'] == 'ha/device/name' for op in operations))
        saved['devices'][0]['ha_name'] = 'x' * 101
        with self.assertRaises(ValueError):
            self.module.create_snapshot(saved)

    def test_explicit_unassigned_room_clears_area_without_inventing_a_name(self):
        saved, current = state(), state()
        saved['devices'][0]['room'] = ''
        operations = self.module.preview_snapshot(self.module.create_snapshot(saved), current)['operations']
        clear = next(op for op in operations if op['topic'] == 'ha/device/room')
        self.assertEqual(clear['payload'], '')
        saved['devices'][0].pop('room')
        operations = self.module.preview_snapshot(self.module.create_snapshot(saved), current)['operations']
        self.assertFalse(any(op['topic'] == 'ha/device/room' for op in operations))

    def test_partner_link_requires_both_serials_and_types_and_only_adds(self):
        saved, current = state(), state()
        peer = {'address': '654321', 'serial_number': 'DEV0000002',
                'attributes': {'device_type': 1}, 'name': 'Partner'}
        saved['devices'].append(deepcopy(peer))
        current['devices'].append(deepcopy(peer))
        current['devices'][0]['attributes']['partners'] = []
        saved['devices'][0]['attributes']['partners'] = [
            {'address': '654321', 'type': 1, 'configured': True}]
        preview = self.module.preview_snapshot(self.module.create_snapshot(saved), current)
        links = [op for op in preview['operations'] if op['label'] == 'link']
        self.assertEqual(links[0]['payload'], '654321:1')
        self.assertEqual(preview['pin']['devices']['654321']['serial_number'], 'DEV0000002')
        self.assertFalse(any('unlink' in op['topic'] for op in preview['operations']))

    def test_imported_settings_preserve_provenance_and_require_matching_identity(self):
        saved = state()
        saved['devices'][0]['backup'] = {
            'schema': 1, 'source': 'max_backup', 'state': 'Imported backup',
            'cube_radio_address': 'ABCDEF', 'address': '123456',
            'serial': 'DEV0000001', 'kind': 1,
            'settings': {'week_profiles': {'tuesday': '21'}}}
        snapshot = self.module.create_snapshot(saved)
        self.assertEqual(snapshot['devices'][0]['backup']['source'], 'max_backup')
        operations = self.module.preview_snapshot(snapshot, state())['operations']
        self.assertTrue(any(op['label'] == 'week_profile/tuesday' for op in operations))
        saved['devices'][0]['backup']['cube_radio_address'] = 'FEDCBA'
        operations = self.module.preview_snapshot(self.module.create_snapshot(saved), state())['operations']
        self.assertFalse(any(op['label'] == 'week_profile/tuesday' for op in operations))

    def test_unknown_partner_capacity_and_identity_conflict_fail_closed(self):
        saved, current = state(), state()
        peer = {'address': '654321', 'serial_number': 'DEV0000002',
                'attributes': {'device_type': 1}}
        saved['devices'].append(deepcopy(peer))
        current['devices'].append(deepcopy(peer))
        saved['devices'][0]['attributes']['partners'] = [
            {'address': '654321', 'type': 1, 'configured': True}]
        preview = self.module.preview_snapshot(self.module.create_snapshot(saved), current)
        self.assertFalse(any(op['label'] == 'link' for op in preview['operations']))
        current['devices'][1]['serial_number'] = 'DEV0000003'
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(self.module.create_snapshot(saved), current)

    def test_malformed_nested_input_rejected_without_attribute_errors(self):
        for field in ('attributes', 'state', 'week_profiles', 'backup'):
            saved = state()
            saved['devices'][0][field] = ['malformed']
            with self.assertRaises(ValueError):
                self.module.create_snapshot(saved)

    def test_public_normalizer_safely_caches_legacy_import_before_bridge_info(self):
        record = {'address': '123456', 'backup': {
            'schema': 1, 'source': 'max_backup', 'state': 'Imported backup',
            'cube_radio_address': 'ABCDEF', 'address': '123456',
            'serial': 'DEV0000001', 'kind': 1, 'password': 'secret',
            'settings': {'temperatures': {'comfort_temp': 21, 'password': 'secret'},
                         'week_profiles': {'tuesday': '21'}, 'password': 'secret'}}}
        normalized = self.module.normalize_device(record)
        self.assertNotIn('secret', str(normalized))
        self.assertEqual(normalized['backup']['settings']['temperatures'], {'comfort_temp': 21})
        self.assertEqual(normalized['backup']['settings']['week_profiles'], {'tuesday': '21'})
        for field, value in [('comfort_temp', 31), ('eco_temp', {'password': 'secret'}),
                             ('window_open_duration', 2), ('measurement_offset', True)]:
            bad = deepcopy(record)
            bad['backup']['settings']['temperatures'][field] = value
            with self.assertRaises(ValueError):
                self.module.normalize_device(bad)
        bad = deepcopy(record)
        bad['backup']['settings']['week_profiles']['tuesday'] = '20,12:03,17'
        with self.assertRaises(ValueError):
            self.module.normalize_device(bad)
        bad = deepcopy(record)
        bad['backup']['address'] = '654321'
        with self.assertRaises(ValueError):
            self.module.normalize_device(bad)

    def test_input_bounds_and_invalid_known_values_fail_closed(self):
        malformed = state()
        malformed['devices'] *= 65
        with self.assertRaises(ValueError):
            self.module.create_snapshot(malformed)
        saved = state()
        saved['devices'][0]['week_profiles']['monday'] = '20,12:03,17'
        with self.assertRaises(ValueError):
            self.module.preview_snapshot(self.module.create_snapshot(saved), state())


class ManagerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.module = load('backup_store')
        self.storage = SimpleNamespace(async_load=AsyncMock(return_value=None), async_save=AsyncMock())
        self.current = state()
        self.coordinator = SimpleNamespace(backup_state=lambda: deepcopy(self.current),
            async_restore_operation=AsyncMock(return_value={'status': 'acknowledged'}))
        self.hass = SimpleNamespace(data={})
        self.manager = self.module.BackupManager(self.hass, self.coordinator, store=self.storage)
        await self.manager.async_setup()

    async def test_creation_rotation_and_setup_do_not_publish(self):
        for _ in range(7):
            await self.manager.async_create()
        self.assertEqual(len(await self.manager.async_list()), 5)
        self.storage.async_save.assert_awaited()
        self.coordinator.async_restore_operation.assert_not_awaited()

    async def test_restore_one_use_background_and_ack_not_confirmed(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        preview = await self.manager.async_preview(snapshot)
        status = await self.manager.async_restore(preview['token'])
        self.assertEqual(status['status'], 'running')
        with self.assertRaises(ValueError):
            await self.manager.async_restore(preview['token'])
        await self.manager._task
        self.assertEqual(self.manager.restore_status['status'], 'completed')
        self.assertEqual(self.manager.restore_status['results'][0]['status'], 'acknowledged')

    async def test_identity_change_after_preview_stops_before_publish(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        preview = await self.manager.async_preview(snapshot)
        self.current['cube']['max_radio_address'] = 'FEDCBA'
        with self.assertRaises(ValueError):
            await self.manager.async_restore(preview['token'])
        self.coordinator.async_restore_operation.assert_not_awaited()

    async def test_cancel_does_not_schedule_following_operations(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        self.current['devices'][0]['attributes']['group_id'] = 1
        gate = asyncio.Event()
        async def operation(*args):
            await gate.wait()
            return {'status': 'acknowledged'}
        self.coordinator.async_restore_operation.side_effect = operation
        preview = await self.manager.async_preview(snapshot)
        await self.manager.async_restore(preview['token'])
        await asyncio.sleep(0)
        await self.manager.async_cancel()
        gate.set()
        await self.manager._task
        self.assertEqual(self.coordinator.async_restore_operation.await_count, 1)
        self.assertEqual(self.manager.restore_status['status'], 'cancelled')

    async def test_cancel_wakes_queue_wait_and_cancelled_outcome_is_not_failure(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        self.current['devices'][0]['attributes']['group_id'] = 1
        gate = asyncio.Event()
        self.coordinator.notify_restore_cancelled = Mock(side_effect=gate.set)
        async def operation(*args):
            await gate.wait()
            self.assertTrue(self.manager.cancel_requested)
            return {'status': 'cancelled'}
        self.coordinator.async_restore_operation.side_effect = operation
        preview = await self.manager.async_preview(snapshot)
        await self.manager.async_restore(preview['token'])
        self.assertFalse(self.manager.cancel_requested)
        await asyncio.sleep(0)
        await self.manager.async_cancel()
        await self.manager._task
        self.coordinator.notify_restore_cancelled.assert_called_once()
        status = self.manager.restore_status
        self.assertEqual(status['status'], 'cancelled')
        self.assertEqual(status['completed'], 0)
        self.assertNotIn('error', status)
        self.assertEqual(self.coordinator.async_restore_operation.await_count, 1)
        with self.assertRaises(AttributeError):
            self.manager.cancel_requested = False

    async def test_close_wakes_pending_restore_and_unregisters_without_replay(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        gate = asyncio.Event()
        self.coordinator.notify_restore_cancelled = Mock(side_effect=gate.set)
        async def operation(*args):
            await gate.wait()
            return {'status': 'cancelled'}
        self.coordinator.async_restore_operation.side_effect = operation
        preview = await self.manager.async_preview(snapshot)
        await self.manager.async_restore(preview['token'])
        await asyncio.sleep(0)
        await self.manager.async_close()
        await asyncio.wait_for(self.manager._task, timeout=.1)
        self.assertTrue(self.manager.cancel_requested)
        self.assertEqual(self.manager.restore_status['status'], 'cancelled')
        self.coordinator.notify_restore_cancelled.assert_called_once()
        self.assertEqual(self.hass.data['local_max_cube']['backup_managers'], [])

    async def test_expired_tokens_and_transport_failure_never_retry(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        preview = await self.manager.async_preview(snapshot)
        self.manager._previews[preview['token']]['expires'] = 0
        with self.assertRaises(ValueError):
            await self.manager.async_restore(preview['token'])
        preview = await self.manager.async_preview(snapshot)
        self.coordinator.async_restore_operation.side_effect = RuntimeError('secret payload')
        await self.manager.async_restore(preview['token'])
        await self.manager._task
        self.assertEqual(self.coordinator.async_restore_operation.await_count, 1)
        self.assertEqual(self.manager.restore_status['status'], 'failed')
        self.assertNotIn('secret', str(self.manager.restore_status))

    async def test_explicit_rejection_remains_rejected_not_unconfirmed(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        self.coordinator.async_restore_operation.return_value = {'status': 'rejected'}
        preview = await self.manager.async_preview(snapshot)
        await self.manager.async_restore(preview['token'])
        await self.manager._task
        status = self.manager.restore_status
        self.assertEqual(status['status'], 'failed')
        self.assertEqual(status['results'][0]['status'], 'rejected')
        self.assertEqual(status['completed'], 0)
        self.assertEqual(self.coordinator.async_restore_operation.await_count, 1)

    async def test_known_firmware_failure_codes_are_preserved_truthfully(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        for code in ('invalid', 'configuration_unknown', 'busy', 'clock_unset',
                     'identity_unavailable', 'queue_expired'):
            self.coordinator.async_restore_operation.return_value = {'status': code}
            preview = await self.manager.async_preview(snapshot)
            await self.manager.async_restore(preview['token'])
            await self.manager._task
            self.assertEqual(self.manager.restore_status['results'][0]['status'], code)

    async def test_ha_pre_backup_flushes_each_time_post_hook_never_replays(self):
        hooks = load('backup')
        await hooks.async_pre_backup(self.hass)
        await hooks.async_post_backup(self.hass)
        await hooks.async_pre_backup(self.hass)
        self.assertEqual(len(await self.manager.async_list()), 2)
        self.assertEqual(self.storage.async_save.await_count, 2)
        self.assertEqual((await self.manager.async_list())[0]['reason'], 'ha_backup')
        self.coordinator.async_restore_operation.assert_not_awaited()
        await self.manager.async_close()
        self.assertEqual(self.hass.data['local_max_cube']['backup_managers'], [])

    async def test_saved_snapshots_load_without_any_automatic_restore(self):
        snapshot = self.module.create_snapshot(state())
        self.storage.async_load.return_value = {'snapshots': [snapshot, {'bad': 'data'}]}
        manager = self.module.BackupManager(self.hass, self.coordinator, store=self.storage)
        await manager.async_setup()
        self.assertEqual(len(await manager.async_list()), 1)
        await manager.async_get(snapshot['id'])
        self.coordinator.async_restore_operation.assert_not_awaited()

    async def test_real_store_boundary_is_lazy_and_in_ha_backup_storage(self):
        storage_module = ModuleType('homeassistant.helpers.storage')
        storage_module.Store = Mock(return_value=self.storage)
        with patch.dict(sys.modules, {'homeassistant.helpers.storage': storage_module}):
            manager = self.module.BackupManager(self.hass, self.coordinator)
            storage_module.Store.assert_not_called()
            await manager.async_setup()
            storage_module.Store.assert_called_once_with(
                self.hass, 1, 'local_max_cube.configuration_backups', atomic_writes=True)
        self.coordinator.async_restore_operation.assert_not_awaited()

    async def test_ha_background_task_boundary_does_not_wait_for_restore(self):
        snapshot = (await self.manager.async_create())['snapshot']
        self.current['devices'][0]['name'] = 'Other'
        self.hass.async_create_background_task = Mock(
            side_effect=lambda coro, name: asyncio.create_task(coro))
        preview = await self.manager.async_preview(snapshot)
        result = await self.manager.async_restore(preview['token'])
        self.assertEqual(result['status'], 'running')
        self.hass.async_create_background_task.assert_called_once()
        await self.manager._task
        self.assertEqual(self.manager.restore_status['status'], 'completed')

    async def test_public_objects_cannot_mutate_stored_preview_or_snapshot(self):
        created = await self.manager.async_create()
        original_name = created['snapshot']['devices'][0]['name']
        created['snapshot']['devices'][0]['name'] = 'Not saved'
        saved = await self.manager.async_get(created['id'])
        self.assertEqual(saved['devices'][0]['name'], original_name)
        self.current['devices'][0]['name'] = 'Other'
        preview = await self.manager.async_preview(saved)
        preview['operations'][0]['payload'] = 'Not authorized'
        await self.manager.async_restore(preview['token'])
        await self.manager._task
        operation = self.coordinator.async_restore_operation.await_args.args[0]
        self.assertEqual(operation['payload'], original_name)


if __name__ == '__main__':
    unittest.main()
