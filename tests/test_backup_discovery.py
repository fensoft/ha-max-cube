"""Imported discovery ownership and removal, using explicit MQTT/store doubles."""
import asyncio
import importlib
import json
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch
from test_integration import module


TOPIC = 'homeassistant/sensor/max_123456_ABCDEF_backup/config'
PAYLOAD = {'uniq_id': 'max_ABCDEF_backup_configuration',
           'stat_t': 'max/backup/123456/ABCDEF',
           'json_attr_t': 'max/backup/123456/ABCDEF',
           'dev': {'ids': ['max_ABCDEF']}}


class BackupDiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import sys
        if 'homeassistant.components.mqtt' not in sys.modules:
            module('homeassistant.components.mqtt')
        self.target = importlib.import_module('custom_components.local_max_cube.backup_discovery')
        self.store = SimpleNamespace(async_load=AsyncMock(return_value=[]), async_save=AsyncMock())
        self.mqtt = SimpleNamespace(async_subscribe=AsyncMock(return_value=Mock()),
                                    async_publish=AsyncMock())
        self.hass = SimpleNamespace()
        self.patch = patch.object(self.target, '_store', Mock(return_value=self.store))
        self.patch.start()
        self.addCleanup(self.patch.stop)
        mqtt_patch = patch.object(importlib.import_module('homeassistant.components'), 'mqtt', self.mqtt, create=True)
        mqtt_patch.start()
        self.addCleanup(mqtt_patch.stop)

    async def test_retained_and_new_discovery_are_saved_and_unload_does_not_clear(self):
        unsubscribe = await self.target.async_track(self.hass)
        callback = self.mqtt.async_subscribe.call_args.args[2]
        await callback(SimpleNamespace(topic=TOPIC, payload=json.dumps(PAYLOAD)))
        self.store.async_save.assert_awaited_once_with([TOPIC])
        await callback(SimpleNamespace(topic=TOPIC, payload=json.dumps(PAYLOAD)))
        self.assertEqual(self.store.async_save.await_count, 1)
        await unsubscribe()
        self.mqtt.async_publish.assert_not_awaited()

    async def test_shutdown_drains_pending_ownership_save(self):
        started, release = asyncio.Event(), asyncio.Event()
        async def save(value):
            started.set()
            await release.wait()
            self.store.async_load.return_value = value
        self.store.async_save.side_effect = save
        stop = await self.target.async_track(self.hass)
        callback = self.mqtt.async_subscribe.call_args.args[2]
        pending = asyncio.create_task(callback(SimpleNamespace(topic=TOPIC, payload=json.dumps(PAYLOAD))))
        await started.wait()
        stopping = asyncio.create_task(stop())
        await asyncio.sleep(0)
        self.assertFalse(stopping.done())
        release.set()
        await pending
        await stopping
        await self.target.async_remove(self.hass)
        self.mqtt.async_publish.assert_awaited_once_with(self.hass, TOPIC, '', qos=1, retain=True)

    async def test_unrelated_or_mismatched_discovery_is_not_owned(self):
        await self.target.async_track(self.hass)
        callback = self.mqtt.async_subscribe.call_args.args[2]
        for topic, payload in [('homeassistant/sensor/other/config', PAYLOAD),
                               (TOPIC, {**PAYLOAD, 'stat_t': 'max/backup/654321/ABCDEF'}),
                               (TOPIC, []), (TOPIC, {})]:
            await callback(SimpleNamespace(topic=topic, payload=json.dumps(payload)))
        await callback(SimpleNamespace(topic=TOPIC, payload=''))
        self.store.async_save.assert_not_awaited()

    async def test_tracking_after_restart_preserves_previous_imports(self):
        previous = 'homeassistant/sensor/max_654321_FEDCBA_backup/config'
        self.store.async_load.return_value = [previous]
        await self.target.async_track(self.hass)
        callback = self.mqtt.async_subscribe.call_args.args[2]
        await callback(SimpleNamespace(topic=TOPIC, payload=json.dumps(PAYLOAD)))
        self.store.async_save.assert_awaited_once_with(sorted([previous, TOPIC]))

    async def test_remove_after_unload_only_clears_valid_discovery_topics(self):
        self.store.async_load.return_value = [TOPIC, 'max/bridge/config', 'homeassistant/sensor/other/config']
        await self.target.async_remove(self.hass)
        self.mqtt.async_publish.assert_awaited_once_with(self.hass, TOPIC, '', qos=1, retain=True)
        self.store.async_save.assert_awaited_once_with([])

    async def test_publish_failure_preserves_cleanup_record(self):
        self.store.async_load.return_value = [TOPIC]
        self.mqtt.async_publish.side_effect = RuntimeError('broker unavailable')
        with self.assertLogs(self.target.__name__, level='WARNING'):
            await self.target.async_remove(self.hass)
        self.store.async_save.assert_awaited_once_with([TOPIC])

    async def test_integration_removal_hook_calls_cleanup(self):
        integration = importlib.import_module('custom_components.local_max_cube')
        with patch.object(self.target, 'async_remove', new=AsyncMock()) as cleanup:
            await integration.async_remove_entry(self.hass, SimpleNamespace())
        cleanup.assert_awaited_once_with(self.hass)
