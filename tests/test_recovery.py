"""Recovery v4 tests use disposable signing keys and simulated LAN endpoints."""
import asyncio
import importlib.util
from pathlib import Path
import struct
import unittest
from unittest.mock import AsyncMock
import zlib

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils

spec = importlib.util.spec_from_file_location('cube_recovery', Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/recovery.py')
recovery = importlib.util.module_from_spec(spec)
if spec.loader.path and Path(spec.loader.path).exists():
    spec.loader.exec_module(recovery)

MAC = '00:80:41:61:06:E6'
INFO = {'mac_address': MAC, 'ip_address': '192.168.1.25', 'tcp_port': 2323,
        'firmware': '12.0.0', 'radio_credit_checks': 'disabled'}


def signed_package(version='12.0.1', mode='disabled'):
    key = ec.generate_private_key(ec.SECP256R1())
    public = key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    image = bytearray(b'\0' * 512)
    struct.pack_into('<I', image, 4, 0xE59FF06C)
    struct.pack_into('<I', image, 120, 0x110080)
    text = f'V {version} a-culfw Build: test\0"radio_credit_checks":"{mode}",\0'.encode()
    image[128:128 + len(text)] = text
    fields = struct.pack('<8s6I', b'CUBENET4', 4, 0x110000, len(image), zlib.crc32(image), 0, 0)
    r, s = utils.decode_dss_signature(key.sign(fields + image, ec.ECDSA(hashes.SHA256())))
    manifest = fields + r.to_bytes(32, 'big') + s.to_bytes(32, 'big')
    sectors = []
    for i in range(2):
        header = struct.pack('<8I', 0x0A324655, 0x9E5D5157, 0x2000, 0x110000 + i * 256, 256, i, 2, 0x43554245)
        sectors.append(header + image[i * 256:(i + 1) * 256] + manifest + bytes(124) + struct.pack('<I', 0x0AB16F30))
    return b''.join(sectors), public, bytes(image)


class VerificationTests(unittest.TestCase):
    def test_authenticates_out_of_order_blocks_and_extracts_version_and_mode(self):
        data, public, image = signed_package()
        self.assertEqual(recovery.verify_uf2(data[512:] + data[:512], public), image)
        self.assertEqual(recovery.package_identity(image), ('12.0.1', 'disabled'))

    def test_rejects_bad_signatures_duplicate_blocks_wrong_targets_and_truncation(self):
        data, public, _ = signed_package()
        bad_signature = bytearray(data)
        bad_signature[330] ^= 1
        bad_target = bytearray(data)
        struct.pack_into('<I', bad_target, 12, 0x104000)
        for invalid in [bytes(bad_signature), bytes(bad_target), data[:512] * 2, data[:-1], b'']:
            with self.subTest(length=len(invalid)), self.assertRaises(ValueError):
                recovery.verify_uf2(invalid, public)
        with self.assertRaises(ValueError):
            recovery.verify_uf2(data)  # Disposable key is not the pinned production key.


class Console:
    def __init__(self, mac=MAC, recovery_version=4, versions=('12.0.0', '12.0.1'), upload_status=200):
        self.mac, self.recovery_version = mac, recovery_version
        self.versions, self.connections, self.sent = versions, 0, []
        self.upload_status, self.uploads = upload_status, []

    async def connect(self, host, port, **kwargs):
        self.connections += 1
        reader = asyncio.StreamReader()
        version = self.versions[min(self.connections - 1, len(self.versions) - 1)]
        owner = self
        class Writer:
            def write(self, data):
                if port == 80:
                    owner.uploads.append(data)
                    if owner.upload_status is None:
                        reader.feed_eof()
                    else:
                        reader.feed_data(f'HTTP/1.1 {owner.upload_status} Response\r\nContent-Length: 0\r\n\r\n'.encode())
                    return
                owner.sent.append(data)
                if data == b'V\n': reader.feed_data(f'V {version} a-culfw CUBe (Recovery: {owner.recovery_version})\r\n'.encode())
                if data == b'Rim\n': reader.feed_data((owner.mac + '\r\n').encode())
            async def drain(self): pass
            def close(self): pass
            async def wait_closed(self): pass
        return reader, Writer()


class Response:
    def __init__(self, status=200, data=b'Cube recovery v4'):
        self.status, self.data, self.content = status, data, self
    async def __aenter__(self): return self
    async def __aexit__(self, *args): pass
    async def read(self, size): return self.data[:size]


class Session:
    def __init__(self, body=b'Cube recovery v4'):
        self.body, self.requests = body, []
    def get(self, url, **kwargs):
        self.requests.append(('GET', url, kwargs))
        return Response(data=self.body)


class TransportTests(unittest.IsolatedAsyncioTestCase):
    def test_neighbor_identity_requires_exact_complete_unicast_mac(self):
        header = 'IP address HW type Flags HW address Mask Device\n'
        valid = f"{INFO['ip_address']} 0x1 0x2 {MAC.lower()} * eth0\n"
        self.assertEqual(recovery.neighbor_mac(header + valid, INFO['ip_address']), MAC)
        for invalid in [valid.replace('0x2', '0x0'), valid.replace(MAC.lower(), '00:00:00:00:00:00'),
                        valid.replace(MAC.lower(), 'ff:ff:ff:ff:ff:ff'), valid.replace(INFO['ip_address'], '10.0.0.99')]:
            self.assertIsNone(recovery.neighbor_mac(header + invalid, INFO['ip_address']))

    async def test_cube_entering_recovery_after_review_can_resume(self):
        data, public, _ = signed_package()
        console = Console(versions=('12.0.1',))
        first = True
        async def connect(host, port, **kwargs):
            nonlocal first
            if first and port != 80:
                first = False
                raise ConnectionRefusedError()
            return await console.connect(host, port, **kwargs)
        await recovery.install_recovery(Session(), INFO, data, '12.0.1', public_key=public,
            connector=connect, sleep=AsyncMock(), mac_lookup=AsyncMock(return_value=MAC))
        self.assertEqual(len(console.uploads), 1)
        self.assertNotIn(b'B01\n', console.sent)

    async def test_existing_recovery_skips_console_and_b01_but_verifies_mac(self):
        data, public, _ = signed_package()
        console = Console(versions=('12.0.1',))
        lookup = AsyncMock(return_value=MAC)
        await recovery.install_recovery(Session(), INFO, data, '12.0.1', public_key=public,
            connector=console.connect, sleep=AsyncMock(), already_recovery=True, mac_lookup=lookup)
        self.assertNotIn(b'B01\n', console.sent)
        self.assertEqual(len(console.uploads), 1)
        lookup.assert_awaited_once_with(INFO['ip_address'])

    async def test_existing_recovery_wrong_mac_unknown_neighbor_or_endpoint_never_uploads(self):
        data, public, _ = signed_package()
        for mac, body in [('00:80:41:00:00:01', b'Cube recovery v4'), (None, b'Cube recovery v4'), (MAC, b'Other web server')]:
            console = Console()
            with self.assertRaises(ValueError):
                await recovery.install_recovery(Session(body), INFO, data, '12.0.1', public_key=public,
                    connector=console.connect, already_recovery=True, mac_lookup=AsyncMock(return_value=mac))
            self.assertEqual(console.uploads, [])
            self.assertEqual(console.sent, [])

    async def test_documented_migrated_development_firmware_can_update(self):
        data, public, _ = signed_package()
        console = Console(versions=('11-dev-4', '12.0.1'))
        await recovery.install_recovery(Session(), dict(INFO, firmware='11-dev-4'), data, '12.0.1',
                                        public_key=public, connector=console.connect, sleep=AsyncMock())
        self.assertIn(b'B01\n', console.sent)

    async def test_one_fixed_length_upload_after_identity_then_verifies_reboot(self):
        data, public, _ = signed_package()
        console, session, progress = Console(), Session(), []
        await recovery.install_recovery(session, INFO, data, '12.0.1', progress.append,
                                        public_key=public, connector=console.connect, sleep=AsyncMock())
        self.assertEqual(console.sent, [b'V\n', b'Rim\n', b'B01\n', b'V\n', b'Rim\n'])
        self.assertEqual(len(console.uploads), 1)
        header, body = console.uploads[0].split(b'\r\n\r\n', 1)
        self.assertTrue(header.startswith(b'PUT /firmware HTTP/1.1\r\n'))
        self.assertIn(b'Content-Length: 1024', header)
        self.assertEqual(body, data)
        self.assertEqual(progress[-1], 100)

    async def test_incompatible_cube_or_package_never_enters_recovery(self):
        data, public, _ = signed_package()
        for console, info, target in [(Console(mac='00:80:41:00:00:01'), INFO, '12.0.1'),
                                       (Console(recovery_version=3), INFO, '12.0.1'),
                                       (Console(), dict(INFO, radio_credit_checks='enabled'), '12.0.1'),
                                       (Console(), dict(INFO, radio_credit_checks='unknown'), '12.0.1'),
                                       (Console(), INFO, '12.0.2'),
                                       (Console(versions=('11.0.0',)), INFO, '12.0.1')]:
            session = Session()
            with self.subTest(info=info, target=target), self.assertRaises(ValueError):
                await recovery.install_recovery(session, info, data, target, public_key=public, connector=console.connect)
            self.assertNotIn(b'B01\n', console.sent)
            self.assertEqual(session.requests, [])

    async def test_wrong_endpoint_never_receives_package_and_http_rejection_is_reported(self):
        data, public, _ = signed_package()
        session = Session(body=b'Cube recovery v3')
        with self.assertRaises(TimeoutError):
            await recovery.install_recovery(session, INFO, data, '12.0.1', public_key=public,
                                            connector=Console().connect, recovery_attempts=2, sleep=AsyncMock())
        self.assertFalse(any(r[0] == 'PUT' for r in session.requests))
        session = Session()
        with self.assertRaisesRegex(ValueError, '422'):
            await recovery.install_recovery(session, INFO, data, '12.0.1', public_key=public, connector=Console(upload_status=422).connect)

    async def test_unconfirmed_reboot_does_not_repeat_upload(self):
        data, public, _ = signed_package()
        session = Session()
        console = Console(versions=('12.0.0',))
        with self.assertRaisesRegex(TimeoutError, 'not confirmed'):
            await recovery.install_recovery(session, INFO, data, '12.0.1', public_key=public,
                                            connector=console.connect,
                                            reboot_attempts=2, sleep=AsyncMock())
        self.assertEqual(len(console.uploads), 1)

    async def test_disconnect_after_upload_verifies_reboot_without_a_second_request(self):
        data, public, _ = signed_package()
        console = Console(upload_status=None)
        await recovery.install_recovery(Session(), INFO, data, '12.0.1', public_key=public,
                                        connector=console.connect, sleep=AsyncMock())
        self.assertEqual(len(console.uploads), 1)

    async def test_same_version_reinstall_requires_upload_acknowledgement(self):
        data, public, _ = signed_package()
        for status in (200, None):
            console = Console(versions=('12.0.1',), upload_status=status)
            progress = []
            operation = recovery.install_recovery(Session(), dict(INFO, firmware='12.0.1'), data, '12.0.1',
                progress.append, public_key=public, connector=console.connect, sleep=AsyncMock(), reboot_attempts=1)
            if status == 200:
                await operation
                self.assertEqual(progress[-1], 100)
            else:
                with self.assertRaisesRegex(TimeoutError, 'not confirmed'):
                    await operation
                self.assertNotIn(100, progress)
            self.assertEqual(len(console.uploads), 1)
