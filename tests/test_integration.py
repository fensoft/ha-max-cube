"""Integration contracts with explicit HA boundary doubles (not a HA runtime test)."""
import asyncio
import importlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class Flow:
    def __init_subclass__(cls, **kwargs):
        pass

    async def async_set_unique_id(self, value):
        self.unique_id = value

    def _abort_if_unique_id_configured(self):
        if getattr(self, "configured", False):
            raise RuntimeError("already_configured")

    def async_create_entry(self, **kwargs):
        return {"type": "create_entry", **kwargs}

    def async_abort(self, **kwargs):
        return {"type": "abort", **kwargs}


def module(name, **values):
    result = ModuleType(name)
    result.__dict__.update(values)
    sys.modules[name] = result
    return result


def config_entries():
    return SimpleNamespace(async_forward_entry_setups=AsyncMock(), async_unload_platforms=AsyncMock(return_value=True))


module("homeassistant")
module("homeassistant.config_entries", ConfigFlow=Flow)
module("homeassistant.components")
frontend = module("homeassistant.components.frontend", async_remove_panel=Mock())
panel_custom = module("homeassistant.components.panel_custom", async_register_panel=AsyncMock())
module("homeassistant.components.http", StaticPathConfig=lambda *args: args)


class IntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        runtime = importlib.import_module('custom_components.local_max_cube.runtime')
        runtime_patch = patch.object(runtime, 'async_start_runtime', new=AsyncMock())
        runtime_patch.start()
        self.addCleanup(runtime_patch.stop)
        mqtt_setup = importlib.import_module('custom_components.local_max_cube.mqtt_setup')
        mqtt_patch = patch.object(mqtt_setup, 'async_register_mqtt_setup')
        mqtt_patch.start()
        self.addCleanup(mqtt_patch.stop)
        firmware = importlib.import_module('custom_components.local_max_cube.firmware')
        patcher = patch.object(firmware, 'async_register_firmware')
        patcher.start()
        self.addCleanup(patcher.stop)

    async def test_valid_discovery_creates_singleton_without_storing_secrets(self):
        flow_module = importlib.import_module("custom_components.local_max_cube.config_flow")
        flow = flow_module.LocalMaxCubeConfigFlow()
        payload = json.dumps({"max_radio_address_source": "Cube DataFlash", "max_radio_address": "1810B9",
                              "mac_address": "00:1A:22:11:22:33", "password": "never persist this"})
        result = await flow.async_step_mqtt(SimpleNamespace(topic="max/bridge/info", payload=payload))
        self.assertEqual(result["type"], "create_entry")
        self.assertEqual(result["data"], {})
        self.assertEqual(flow.unique_id, "local_max_cube")
        flow.configured = True
        with self.assertRaisesRegex(RuntimeError, "already_configured"):
            await flow.async_step_mqtt(SimpleNamespace(topic="max/bridge/info", payload=payload))

    async def test_bad_discovery_is_ignored_and_manual_setup_has_no_fields(self):
        cls = importlib.import_module("custom_components.local_max_cube.config_flow").LocalMaxCubeConfigFlow
        for payload in ["", "online", "[]", "{}", '{"max_radio_address_source":"Cube DataFlash","max_radio_address":"oops"}']:
            self.assertEqual((await cls().async_step_mqtt(SimpleNamespace(topic="max/bridge/info", payload=payload)))["type"], "abort")
        valid = '{"max_radio_address_source":"Cube DataFlash","max_radio_address":"1810B9","mac_address":"00:1A:22:11:22:33"}'
        self.assertEqual((await cls().async_step_mqtt(SimpleNamespace(topic="other/bridge/info", payload=valid)))["type"], "abort")
        self.assertEqual((await cls().async_step_user())["type"], "create_entry")

    async def test_setup_unload_reload_registers_static_once_and_removes_panel(self):
        integration = importlib.import_module("custom_components.local_max_cube")
        async def executor(function):
            return function()
        hass = SimpleNamespace(data={}, config_entries=config_entries(), async_add_executor_job=executor, http=SimpleNamespace(async_register_static_paths=AsyncMock()))
        panel_custom.async_register_panel.reset_mock()
        frontend.async_remove_panel.reset_mock()
        self.assertTrue(await integration.async_setup_entry(hass, SimpleNamespace()))
        self.assertEqual(hass.config_entries.async_forward_entry_setups.call_args.args[1], ['update', 'sensor', 'binary_sensor'])
        kwargs = panel_custom.async_register_panel.call_args.kwargs
        self.assertEqual(kwargs["frontend_url_path"], "local-max-cube")
        self.assertRegex(kwargs["webcomponent_name"], r"^local-max-cube-panel-v[a-f0-9]{12}$")
        self.assertRegex(kwargs["module_url"], r"/local_max_cube_static/[a-f0-9]{12}/local-max-cube-panel.js$")
        self.assertFalse(kwargs.get("require_admin", False))
        self.assertTrue(await integration.async_unload_entry(hass, SimpleNamespace()))
        frontend.async_remove_panel.assert_called_once_with(hass, "local-max-cube")
        await integration.async_setup_entry(hass, SimpleNamespace())
        self.assertEqual(hass.http.async_register_static_paths.await_count, 1)

    async def test_updated_assets_get_new_url_and_element_on_reload(self):
        integration = importlib.import_module("custom_components.local_max_cube")
        async def executor(function):
            return function()
        hass = SimpleNamespace(data={}, config_entries=config_entries(), async_add_executor_job=executor, http=SimpleNamespace(async_register_static_paths=AsyncMock()))
        with TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "local-max-cube-panel.js").write_text("old")
            manifest = directory / "asset-manifest.json"
            manifest.write_text(json.dumps({"webcomponent_name": "local-max-cube-panel-v111111111111"}))
            with patch.object(integration, "FRONTEND_DIR", directory):
                await integration.async_setup_entry(hass, SimpleNamespace())
                old_url = panel_custom.async_register_panel.call_args.kwargs["module_url"]
                await integration.async_unload_entry(hass, SimpleNamespace())
                (directory / "local-max-cube-panel.js").write_text("new")
                manifest.write_text(json.dumps({"webcomponent_name": "local-max-cube-panel-v222222222222"}))
                await integration.async_setup_entry(hass, SimpleNamespace())
                current = panel_custom.async_register_panel.call_args.kwargs
                self.assertNotEqual(old_url, current["module_url"])
                self.assertEqual(current["webcomponent_name"], "local-max-cube-panel-v222222222222")
                await integration.async_unload_entry(hass, SimpleNamespace())
                await integration.async_setup_entry(hass, SimpleNamespace())
                self.assertEqual(hass.http.async_register_static_paths.await_count, 2)

    async def test_failed_registration_can_retry(self):
        integration = importlib.import_module("custom_components.local_max_cube")
        async def executor(function):
            return function()
        register = AsyncMock(side_effect=[RuntimeError("HTTP not ready"), None])
        hass = SimpleNamespace(data={}, config_entries=config_entries(), async_add_executor_job=executor, http=SimpleNamespace(async_register_static_paths=register))
        with self.assertRaises(RuntimeError):
            await integration.async_setup_entry(hass, SimpleNamespace())
        self.assertNotIn("static_url", hass.data["local_max_cube"])
        self.assertTrue(await integration.async_setup_entry(hass, SimpleNamespace()))

    async def test_repeated_reload_keeps_one_static_route(self):
        integration = importlib.import_module("custom_components.local_max_cube")
        async def executor(function):
            return function()
        hass = SimpleNamespace(data={}, config_entries=config_entries(), async_add_executor_job=executor, http=SimpleNamespace(async_register_static_paths=AsyncMock()))
        for _ in range(100):
            await integration.async_setup_entry(hass, SimpleNamespace())
            await integration.async_unload_entry(hass, SimpleNamespace())
        self.assertEqual(hass.http.async_register_static_paths.await_count, 1)
        self.assertEqual(len(hass.data["local_max_cube"]["static_urls"]), 1)

    async def test_platform_setup_failure_stops_started_runtime(self):
        integration = importlib.import_module('custom_components.local_max_cube')
        runtime_module = importlib.import_module('custom_components.local_max_cube.runtime')
        coordinator = SimpleNamespace(async_stop=AsyncMock())
        async def executor(function):
            return function()
        hass = SimpleNamespace(data={}, config_entries=config_entries(), async_add_executor_job=executor,
                               http=SimpleNamespace(async_register_static_paths=AsyncMock()))
        hass.config_entries.async_forward_entry_setups.side_effect = RuntimeError('Platform unavailable')
        async def start(hass, entry, runtime):
            runtime['coordinator'] = coordinator
            return coordinator
        with patch.object(runtime_module, 'async_start_runtime', side_effect=start):
            with self.assertRaises(RuntimeError):
                await integration.async_setup_entry(hass, SimpleNamespace())
        coordinator.async_stop.assert_awaited_once()
        self.assertNotIn('coordinator', hass.data['local_max_cube'])

    async def test_asset_revision_changes_with_transitive_module_or_firmware(self):
        revision = importlib.import_module("custom_components.local_max_cube")._asset_revision
        with TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "child.js").write_text("old")
            initial = revision(directory)
            (directory / "child.js").write_text("new")
            updated = revision(directory)
            self.assertNotEqual(initial, updated)
            (directory / "CUBE_BL.bin").write_bytes(b"new firmware")
            self.assertNotEqual(updated, revision(directory))


if __name__ == "__main__":
    unittest.main()
