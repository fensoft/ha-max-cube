"""HA boundary tests: real update logic with explicit MQTT/entity doubles."""
import asyncio
import importlib
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_recovery import signed_package, INFO


class Entity:
    hass = None
    entity_id = 'update.cube_firmware'
    def async_write_ha_state(self): pass
    def async_on_remove(self, callback): pass


def boundary_modules():
    values = {}
    def module(name, **attrs):
        value = ModuleType(name)
        value.__dict__.update(attrs)
        values[name] = value
        return value
    module('homeassistant.components.update', UpdateEntity=Entity,
           UpdateDeviceClass=SimpleNamespace(FIRMWARE='firmware'),
           UpdateEntityFeature=SimpleNamespace(INSTALL=1, SPECIFIC_VERSION=2, PROGRESS=4, RELEASE_NOTES=16))
    module('homeassistant.exceptions', HomeAssistantError=RuntimeError)
    module('homeassistant.helpers.entity', EntityCategory=SimpleNamespace(CONFIG='config'))
    module('homeassistant.helpers.storage', Store=Mock(return_value=SimpleNamespace(async_load=AsyncMock(return_value=None), async_save=AsyncMock())))
    return values


class UpdateTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # test_integration installs HA package doubles for standalone unit tests.
        import test_integration
        self.patch = patch.dict(sys.modules, boundary_modules())
        self.patch.start()
        self.addCleanup(self.patch.stop)
        sys.modules.pop('custom_components.local_max_cube.update', None)
        self.update = importlib.import_module('custom_components.local_max_cube.update')
        self.client = SimpleNamespace(async_latest=AsyncMock(return_value={
            'tag': 'v12.0.1', 'url': 'https://github.com/fensoft/a-culfw/releases/tag/v12.0.1'}),
            async_package=AsyncMock(return_value=('cube_nocredit.uf2', b'signed')), session=object())
        self.hass = SimpleNamespace(data={}, async_add_executor_job=AsyncMock())

    async def test_native_update_preserves_credit_mode_and_reports_only_verified_version(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO)
        entity.hass = self.hass
        await entity.async_update()
        self.client.async_latest.assert_awaited_once_with(force=True)
        self.assertEqual(entity._attr_installed_version, '12.0.0')
        self.assertEqual(entity._attr_latest_version, '12.0.1')
        self.assertEqual(entity._attr_device_info['connections'], {('mac', INFO['mac_address'])})
        async def install(session, info, data, version, progress, **kwargs):
            self.assertEqual(info['radio_credit_checks'], 'disabled')
            self.assertEqual(version, '12.0.1')
            progress(75)
        with patch.object(self.update, 'install_recovery', side_effect=install):
            await entity.async_install(None, False)
        self.assertEqual(self.client.async_package.call_args.args[1], 'disabled')
        self.assertEqual(entity._attr_installed_version, '12.0.1')
        self.assertFalse(entity._attr_in_progress)

    async def test_documented_development_version_offers_native_upgrade(self):
        entity = self.update.CubeFirmwareUpdate(self.client, dict(INFO, firmware='11-dev-4'))
        entity.hass = self.hass
        await entity.async_update()
        self.assertTrue(entity.version_is_newer('12.0.1', '11-dev-4'))
        self.assertFalse(entity.version_is_newer('12.0.1', '13-dev-1'))
        with patch.object(self.update, 'install_recovery', new=AsyncMock()):
            await entity.async_install(None, False)
        self.assertEqual(entity._attr_installed_version, '12.0.1')

    async def test_verified_recovery_can_update_without_live_mqtt(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO, live_info=False)
        entity.hass = self.hass
        entity.online = False
        with patch.object(self.update, 'probe_recovery', new=AsyncMock()):
            await entity.async_update()
        self.assertTrue(entity.available)
        self.assertTrue(entity.extra_state_attributes['recovery_mode'])
        with patch.object(self.update, 'install_recovery', new=AsyncMock()) as install:
            await entity.async_install('12.0.1', False)
        self.assertTrue(install.call_args.kwargs['already_recovery'])
        self.assertEqual(self.client.async_package.call_args.args[1], INFO['radio_credit_checks'])

    async def test_unverified_recovery_does_not_make_an_offline_cube_available(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO, live_info=False)
        entity.hass = self.hass
        with patch.object(self.update, 'probe_recovery', new=AsyncMock(side_effect=ValueError('Cube MAC identity mismatch'))):
            await entity.async_update()
        self.assertFalse(entity.available)
        with self.assertRaises(RuntimeError): await entity.async_install('12.0.1', False)
        self.client.async_package.assert_not_called()

    async def test_recovery_is_detected_even_just_after_live_mqtt_and_expires(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO)
        entity.hass = self.hass
        with patch.object(self.update, 'probe_recovery', new=AsyncMock()) as probe:
            await entity.async_update()
            probe.assert_awaited_once()
        self.assertTrue(entity.recovery_ready)
        entity.live_info = False
        with patch.object(self.update, 'monotonic', return_value=entity.recovery_seen + 61):
            self.assertFalse(entity.available)

    async def test_release_notes_include_the_github_release_body(self):
        self.client.async_latest.return_value['notes'] = '## Changes\n- Improved radio queue'
        entity = self.update.CubeFirmwareUpdate(self.client, INFO)
        entity.hass = self.hass
        await entity.async_update()
        self.assertIn('## Changes\n- Improved radio queue', await entity.async_release_notes())

    async def test_explicit_current_release_can_be_reinstalled_without_allowing_downgrades(self):
        entity = self.update.CubeFirmwareUpdate(self.client, dict(INFO, firmware='12.0.1'))
        entity.hass = self.hass
        await entity.async_update()
        with patch.object(self.update, 'install_recovery', new=AsyncMock()) as install:
            await entity.async_install('12.0.1', False)
            install.assert_awaited_once()
        self.assertEqual(self.client.async_package.call_args.args[1], INFO['radio_credit_checks'])
        self.assertTrue(entity._attr_supported_features & 2)
        with self.assertRaises(RuntimeError): await entity.async_install(None, False)
        with self.assertRaises(RuntimeError): await entity.async_install('12.0.0', False)

    async def test_retained_info_must_be_followed_by_live_telemetry_before_install(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO, live_info=False)
        entity.hass = self.hass
        await entity.async_update()
        with self.assertRaises(RuntimeError): await entity.async_install(None, False)
        self.client.async_package.assert_not_called()
        entity.receive_info(INFO, live_info=True)
        with patch.object(self.update, 'install_recovery', new=AsyncMock()):
            await entity.async_install(None, False)
        self.assertEqual(entity._attr_installed_version, '12.0.1')

    async def test_unknown_mode_missing_package_and_failed_upload_do_not_claim_success(self):
        for mode, package_error, install_error in [('unknown', None, None), ('disabled', ValueError('missing signed variant'), None),
                                                  ('enabled', None, TimeoutError('installation not confirmed'))]:
            entity = self.update.CubeFirmwareUpdate(self.client, dict(INFO, radio_credit_checks=mode))
            entity.hass = self.hass
            await entity.async_update()
            self.client.async_package.reset_mock()
            self.client.async_package.side_effect = package_error
            with patch.object(self.update, 'install_recovery', new=AsyncMock(side_effect=install_error)) as install:
                with self.assertRaises(RuntimeError):
                    await entity.async_install(None, False)
                if mode == 'unknown':
                    self.client.async_package.assert_not_called()
                if package_error:
                    install.assert_not_called()
            self.assertEqual(entity._attr_installed_version, '12.0.0')
            self.assertFalse(entity._attr_in_progress)

    async def test_offline_release_check_does_not_remove_installed_version(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO)
        entity.hass = self.hass
        await entity.async_update()
        self.client.async_latest.side_effect = OSError('offline')
        await entity.async_update()
        self.assertEqual(entity._attr_installed_version, '12.0.0')
        self.assertEqual(entity._attr_latest_version, '12.0.1')

    async def test_concurrent_install_and_newer_installed_firmware_are_rejected(self):
        entity = self.update.CubeFirmwareUpdate(self.client, INFO)
        entity.hass = self.hass
        await entity.async_update()
        entity._attr_in_progress = True
        with self.assertRaises(RuntimeError): await entity.async_install(None, False)
        entity._attr_in_progress = False
        entity.receive_info(dict(INFO, firmware='12.1.0'))
        with self.assertRaises(RuntimeError): await entity.async_install(None, False)
        self.client.async_package.assert_not_called()

    async def test_mqtt_discovery_ignores_invalid_info_and_unsubscribes_on_unload(self):
        callbacks, removed, added = {}, [], []
        async def subscribe(hass, topic, callback, **kwargs):
            callbacks[topic] = callback
            return lambda: removed.append(topic)
        mqtt = ModuleType('homeassistant.components.mqtt')
        mqtt.async_subscribe = subscribe
        entry = SimpleNamespace(async_on_unload=lambda callback: removed.append(callback))
        runtime = {'release_client': self.client}
        self.hass.data['local_max_cube'] = runtime
        with patch.dict(sys.modules, {'homeassistant.components.mqtt': mqtt}):
            await self.update.async_setup_entry(self.hass, entry, lambda entities, **kw: added.extend(entities))
        import json
        callback = callbacks['max/bridge/info']
        for value in [[], {}, dict(INFO, mac_address='invalid'), dict(INFO, ip_address='127.0.0.1')]:
            await callback(SimpleNamespace(payload=json.dumps(value)))
        self.assertEqual(added, [])
        valid = dict(INFO, max_radio_address_source='Cube DataFlash')
        await callback(SimpleNamespace(payload=json.dumps(valid)))
        await callback(SimpleNamespace(payload=json.dumps(valid, sort_keys=True)))
        self.assertEqual(len(added), 1)
        self.assertIn(INFO['mac_address'], added[0]._attr_unique_id)
        for stop in list(removed):
            if callable(stop): stop()
        self.assertIn('max/bridge/info', removed)
        self.assertIn('max/bridge/status', removed)

    async def test_last_known_cube_is_restored_and_live_metadata_is_persisted(self):
        callbacks, added = {}, []
        cached = dict(INFO, max_radio_address_source='Cube DataFlash')
        store = SimpleNamespace(async_load=AsyncMock(return_value={'cubes': [cached]}), async_save=AsyncMock())
        async def subscribe(hass, topic, callback, **kwargs):
            callbacks[topic] = callback
            return lambda: None
        mqtt = ModuleType('homeassistant.components.mqtt')
        mqtt.async_subscribe = subscribe
        entry = SimpleNamespace(async_on_unload=lambda callback: None)
        self.hass.data['local_max_cube'] = {'release_client': self.client}
        with patch.dict(sys.modules, {'homeassistant.components.mqtt': mqtt}), patch.object(self.update, 'Store', return_value=store):
            await self.update.async_setup_entry(self.hass, entry, lambda entities, **kw: added.extend(entities))
        self.assertEqual(len(added), 1)
        self.assertFalse(added[0].live_info)
        import json
        await callbacks['max/bridge/info'](SimpleNamespace(payload=json.dumps(dict(cached, firmware='12.0.2', password='must-not-persist'))))
        saved = store.async_save.call_args.args[0]['cubes'][0]
        self.assertEqual(saved['firmware'], '12.0.2')
        self.assertNotIn('password', saved)
        self.assertEqual(len(added), 1)
