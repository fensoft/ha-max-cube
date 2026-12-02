"""GitHub release parsing uses synthetic archives, never physical hardware."""
import base64
from hashlib import sha256
from io import BytesIO
import unittest
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
from zipfile import ZipFile, BadZipFile
import importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location('cube_firmware', Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/firmware.py')
firmware = importlib.util.module_from_spec(spec)
spec.loader.exec_module(firmware)
unpack_release = firmware.unpack_release


class FirmwareTests(unittest.TestCase):
    def test_release_metadata_rejects_foreign_archives_unverified_assets_and_prereleases(self):
        asset = {'name': 'a-culfw-firmware.zip', 'browser_download_url': 'https://github.com/fensoft/a-culfw/releases/download/v12.0.1/a-culfw-firmware.zip',
                 'size': 100, 'digest': 'sha256:' + '1' * 64}
        release = {'tag_name': 'v12.0.1', 'assets': [asset]}
        self.assertEqual(firmware.release_metadata(release)['tag'], 'v12.0.1')
        self.assertEqual(firmware.release_metadata(dict(release, body='Release details'))['notes'], 'Release details')
        self.assertEqual(firmware.release_metadata(dict(release, body=None))['notes'], '')
        self.assertLessEqual(len(firmware.release_metadata(dict(release, body='x' * 70000))['notes']), 65536)
        for invalid in [dict(release, prerelease=True), dict(release, assets=[asset, asset]),
                        dict(release, assets=[dict(asset, digest='')]), dict(release, assets=[dict(asset, size=17 * 1024 * 1024)]),
                        dict(release, assets=[dict(asset, browser_download_url='https://example.com/a-culfw-firmware.zip')])]:
            with self.assertRaises(ValueError):
                firmware.release_metadata(invalid)

    def test_modern_signed_archive_does_not_require_legacy_bootloader(self):
        out = BytesIO()
        with ZipFile(out, 'w') as archive:
            for name in ('CUBE_RECOVERY.uf2', 'cube_nocredit.uf2'):
                archive.writestr('culfw/Devices/CUBe/' + name, b'u' * 512)
        data = out.getvalue()
        result = unpack_release(data, 'v12.0.1', 'sha256:' + sha256(data).hexdigest())
        self.assertEqual(set(result['files']), {'CUBE_RECOVERY.uf2', 'cube_nocredit.uf2'})

    def archive(self, duplicate=False, nocredit=False):
        out = BytesIO()
        with ZipFile(out, 'w') as archive:
            for name in ('bootloader_CUBE.bin', 'CUBE_BL.bin', 'CUBEx4_BL.bin'):
                archive.writestr('culfw/Devices/CUBe/' + name, b'\x00\x00\x00\xea' + b'\0' * 28)
            if duplicate:
                archive.writestr('culfw/Devices/CUBe/CUBE_BL.bin', b'x' * 32)
            if nocredit:
                archive.writestr('culfw/Devices/CUBe/cube_nocredit.bin', b'\x00\x00\x00\xea' + b'n' * 28)
        return out.getvalue()

    def test_exact_images_and_checksums(self):
        data = self.archive()
        result = unpack_release(data, 'v11', 'sha256:' + sha256(data).hexdigest())
        self.assertEqual(result['tag'], 'v11')
        self.assertEqual(len(result['files']), 3)
        for entry in result['files'].values():
            raw = base64.b64decode(entry['data'])
            self.assertEqual(len(raw), entry['size'])
            self.assertEqual(sha256(raw).hexdigest(), entry['sha256'])

    def test_nocredit_is_returned_when_present_without_breaking_older_releases(self):
        data = self.archive(nocredit=True)
        result = unpack_release(data, 'v12', 'sha256:' + sha256(data).hexdigest())
        self.assertIn('cube_nocredit.bin', result['files'])
        self.assertNotEqual(result['files']['cube_nocredit.bin']['sha256'], result['files']['CUBE_BL.bin']['sha256'])

    def test_checksum_missing_corruption_and_duplicates_rejected(self):
        for data, digest in [(self.archive(), ''), (self.archive(), 'sha256:' + '0' * 64), (b'not a zip', 'sha256:' + sha256(b'not a zip').hexdigest())]:
            with self.assertRaises((ValueError, OSError, BadZipFile)):
                unpack_release(data, 'v11', digest)
        data = self.archive(True)
        with self.assertRaises(ValueError):
            unpack_release(data, 'v11', 'sha256:' + sha256(data).hexdigest())


class FirmwareApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_admin_only_download_caches_verified_release_and_registers_once(self):
        data = FirmwareTests().archive()
        release = {'tag_name': 'v11', 'assets': [{'name': 'a-culfw-firmware.zip', 'browser_download_url': 'https://github.com/fensoft/a-culfw/releases/download/v11/a-culfw-firmware.zip', 'size': len(data), 'digest': 'sha256:' + sha256(data).hexdigest()}]}
        class Response:
            async def __aenter__(self): return self
            async def __aexit__(self, *args): pass
            def raise_for_status(self): pass
            async def json(self): return release
            @property
            def content(self): return self
            async def iter_chunked(self, size): yield data
        session = SimpleNamespace(get=Mock(side_effect=lambda *a, **k: Response()))
        ws = SimpleNamespace(websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn, async_register_command=Mock())
        components = ModuleType('homeassistant.components'); components.websocket_api = ws
        aiohttp = ModuleType('homeassistant.helpers.aiohttp_client'); aiohttp.async_get_clientsession = lambda hass: session
        vol = ModuleType('voluptuous'); vol.Required = lambda value: value; vol.Optional = lambda value: value
        async def execute(fn, *args): return fn(*args)
        hass = SimpleNamespace(async_add_executor_job=execute)
        runtime = {}
        with patch.dict(sys.modules, {'homeassistant.components': components, 'homeassistant.helpers.aiohttp_client': aiohttp, 'voluptuous': vol}):
            firmware.async_register_firmware(hass, runtime)
            firmware.async_register_firmware(hass, runtime)
            self.assertEqual(ws.async_register_command.call_count, 3)
            handler = ws.async_register_command.call_args_list[1].args[1]
            connection = SimpleNamespace(user=SimpleNamespace(is_admin=False), send_result=Mock(), send_error=Mock())
            await handler(hass, connection, {'id': 1})
            session.get.assert_not_called()
            self.assertEqual(connection.send_error.call_args.args[1], 'unauthorized')
            connection.user.is_admin = True
            await handler(hass, connection, {'id': 2})
            self.assertEqual(session.get.call_count, 2)
            self.assertEqual(connection.send_result.call_args.args[1]['tag'], 'v11')
            await handler(hass, connection, {'id': 3})
            self.assertEqual(session.get.call_count, 2)
            signed_handler = ws.async_register_command.call_args_list[2].args[1]
            connection.user.is_admin = False
            connection.send_result.reset_mock()
            await signed_handler(hass, connection, {'id': 4, 'credit_checks': 'disabled'})
            connection.send_result.assert_not_called()
            self.assertEqual(connection.send_error.call_args.args[1], 'unauthorized')
            self.assertEqual(session.get.call_count, 2)

            context_handler = ws.async_register_command.call_args_list[0].args[1]
            entity = SimpleNamespace(entity_id="update.cube", info={"firmware":"12.0.0","ip_address":"192.168.1.20","radio_credit_checks":"disabled"},
                _attr_latest_version="12.0.1", recovery_ready=False, available=False, recovery_error="offline",
                async_update=AsyncMock(), async_write_ha_state=Mock(), async_release_notes=AsyncMock(return_value="Release body"))
            runtime["firmware_entities"] = {"00:80:41:61:06:E6": entity}
            await context_handler(hass, connection, {"id":5})
            entity.async_update.assert_not_called()
            connection.user.is_admin = True
            await context_handler(hass, connection, {"id":6})
            snapshot = connection.send_result.call_args.args[1]
            self.assertEqual(snapshot["creditMode"], "disabled")
            self.assertEqual(snapshot["installedVersion"], "12.0.0")
            self.assertFalse(snapshot["available"])
            self.assertEqual(snapshot["notes"], "Release body")
            self.assertEqual(session.get.call_count, 2)
