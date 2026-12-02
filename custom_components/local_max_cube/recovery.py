"""Authenticate and install application-only Cube recovery v4 packages.

Format/protocol: a-culfw v12.0.1 bootloader/tools/recovery_tool.py (GPL-2.0).
Only the public release verification key is embedded here.
"""
import asyncio
from contextlib import suppress
from ipaddress import IPv4Address
from pathlib import Path
import re
import struct
import zlib

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from aiohttp import ClientError

PUBLIC_KEY = b'''-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEpfcQOKLAtUtSiZ882TDdp9xj9Ghg
2PawhcTw4bgGsAWlo3T5oKVbT0bD9reCulwfbsUHA4MnrUSgUPr91O4DEg==
-----END PUBLIC KEY-----
'''
MAX_IMAGE = 0x2FF00
MAX_UF2 = ((MAX_IMAGE + 255) // 256) * 512
MAC = re.compile(r'(?:[0-9A-F]{2}:){5}[0-9A-F]{2}')
VERSION = re.compile(r'v?(?:\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?|\d+-dev-\d+)')
PACKAGES = {'enabled': 'CUBE_RECOVERY.uf2', 'disabled': 'cube_nocredit.uf2'}


def normalize_version(value):
    value = str(value)
    if not VERSION.fullmatch(value):
        raise ValueError('Unrecognized firmware version')
    return value.removeprefix('v')


def verify_uf2(data, public_key=PUBLIC_KEY):
    """Verify every block, ARM entry, CRC and ECDSA signature before B01."""
    if not data or len(data) % 512 or len(data) > MAX_UF2:
        raise ValueError('Invalid UF2 length')
    blocks, manifest = {}, None
    count = len(data) // 512
    for offset in range(0, len(data), 512):
        sector = data[offset:offset + 512]
        a, b, flags, address, size, index, total, family = struct.unpack_from('<8I', sector)
        current = sector[288:384]
        if (a, b, flags, size, total, family, struct.unpack_from('<I', sector, 508)[0]) != (
                0x0A324655, 0x9E5D5157, 0x2000, 256, count, 0x43554245, 0x0AB16F30):
            raise ValueError('Invalid UF2 header')
        if index >= count or address != 0x110000 + 256 * index or index in blocks:
            raise ValueError('Invalid UF2 block address or duplicate')
        if manifest is not None and current != manifest:
            raise ValueError('Mixed UF2 manifests')
        manifest, blocks[index] = current, sector[32:288]
    magic, version, target, size, crc, reserved0, reserved1 = struct.unpack_from('<8s6I', manifest)
    if (magic, version, target, reserved0, reserved1) != (b'CUBENET4', 4, 0x110000, 0, 0):
        raise ValueError('Unsupported recovery manifest')
    if not 128 <= size <= MAX_IMAGE or (size + 255) // 256 != count:
        raise ValueError('Invalid application size')
    image = b''.join(blocks[i] for i in range(count))[:size]
    entry = struct.unpack_from('<I', image, 120)[0]
    if struct.unpack_from('<I', image, 4)[0] != 0xE59FF06C or entry % 4 or not 0x110000 <= entry < 0x110000 + size:
        raise ValueError('Unsupported ARM application layout')
    if zlib.crc32(image) != crc:
        raise ValueError('Application checksum failed')
    key = serialization.load_pem_public_key(public_key)
    if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(key.curve, ec.SECP256R1):
        raise ValueError('Expected P-256 public key')
    signature = utils.encode_dss_signature(int.from_bytes(manifest[32:64], 'big'), int.from_bytes(manifest[64:96], 'big'))
    try:
        key.verify(signature, manifest[:32] + image, ec.ECDSA(hashes.SHA256()))
    except InvalidSignature:
        raise ValueError('Firmware signature authentication failed') from None
    return image


def package_identity(image):
    versions = set(re.findall(rb'V ([0-9A-Za-z.+-]+) a-culfw ', image))
    modes = set(re.findall(rb'"radio_credit_checks":"(enabled|disabled)"', image))
    if len(versions) != 1 or len(modes) != 1:
        raise ValueError('Cannot identify signed firmware version and credit mode')
    return normalize_version(versions.pop().decode('ascii')), modes.pop().decode('ascii')


def lan_host(value):
    address = IPv4Address(value)
    if not address.is_private or address.is_loopback or address.is_link_local or address.is_unspecified or address.is_multicast or int(address) & 255 in (0, 255):
        raise ValueError('Expected the Cube LAN IPv4 address')
    return str(address)


def neighbor_mac(text, host):
    """Read only complete, unicast ARP entries for this exact LAN address."""
    for line in text.splitlines()[1:]:
        fields = line.split()
        if len(fields) != 6 or fields[0] != host:
            continue
        try:
            if int(fields[1], 0) != 1 or not int(fields[2], 0) & 2:
                continue
            mac = fields[3].upper()
            if MAC.fullmatch(mac) and mac != '00:00:00:00:00:00' and not int(mac[:2], 16) & 1:
                return mac
        except ValueError:
            continue
    return None


async def local_neighbor_mac(host):
    try:
        text = await asyncio.to_thread(Path('/proc/net/arp').read_text, encoding='ascii')
    except OSError:
        return None
    return neighbor_mac(text, host)


async def probe_recovery(session, info, *, mac_lookup=None):
    """Identify existing recovery without MQTT, console writes or IP guessing.

    Current bootloaders expose only a generic HTTP banner. A successful HTTP
    connection populates the local neighbor table; require the known Cube MAC
    there too. Routed networks without that proof deliberately fail closed.
    """
    host, mac = lan_host(info['ip_address']), info['mac_address']
    if not MAC.fullmatch(mac):
        raise ValueError('Invalid Cube MAC identity')
    async with session.get(f'http://{host}/', timeout=3, allow_redirects=False) as response:
        if response.status != 200 or b'Cube recovery v4' not in await response.content.read(1024):
            raise ValueError('Not a compatible recovery endpoint')
    actual = await (mac_lookup or local_neighbor_mac)(host)
    if actual != mac:
        raise ValueError('Cannot verify recovery Cube MAC on the local network; check its address and use HA on the same LAN')


async def probe_console(host, port, mac, *, enter=False, expected_version=None, connector=None, still_allowed=lambda: True):
    """Keep the identity probe and B01 on the same connection."""
    host = lan_host(host)
    if not MAC.fullmatch(mac) or isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535:
        raise ValueError('Invalid Cube identity or TCP port')
    connector = connector or asyncio.open_connection
    reader, writer = await asyncio.wait_for(connector(host, port, limit=1024), 5)
    async def command(text, pattern):
        writer.write(text)
        await asyncio.wait_for(writer.drain(), 5)
        async def receive():
            for _ in range(64):
                raw = await reader.readline()
                if not raw or len(raw) > 512:
                    raise ValueError('Invalid Cube response')
                line = raw.rstrip(b'\r\n').decode('ascii', errors='strict')
                if pattern.fullmatch(line):
                    return line
            raise ValueError('Too much unrelated Cube output')
        return await asyncio.wait_for(receive(), 5)
    try:
        version_line = await command(b'V\n', re.compile(r'V \S+ .*\bCUBe(?: .*|)'))
        actual_mac = await command(b'Rim\n', MAC)
        if actual_mac != mac:
            raise ValueError('Cube MAC identity mismatch')
        if '(Recovery: 4)' not in version_line:
            raise ValueError('Recovery migration is required before automatic updates')
        version = normalize_version(version_line.split()[1])
        if expected_version is not None and version != normalize_version(expected_version):
            raise ValueError('Cube firmware changed; refresh its MQTT report before retrying')
        if enter:
            if not still_allowed():
                raise ValueError('Cube identity or credit mode changed; refresh before retrying')
            writer.write(b'B01\n')
            await asyncio.wait_for(writer.drain(), 5)
        return version
    finally:
        writer.close()
        with suppress(Exception):
            await asyncio.wait_for(writer.wait_closed(), 2)


async def upload_once(host, data, *, connector=None):
    """One fixed-length HTTP PUT with no HTTP-library reconnect/replay policy."""
    host = lan_host(host)
    connector = connector or asyncio.open_connection
    reader, writer = await asyncio.wait_for(connector(host, 80, limit=1024), 5)
    try:
        async def transfer():
            header = (f'PUT /firmware HTTP/1.1\r\nHost: {host}\r\n'
                      f'Content-Type: application/octet-stream\r\nContent-Length: {len(data)}\r\n'
                      'Connection: close\r\n\r\n').encode('ascii')
            writer.write(header + data)
            await writer.drain()
            line = await reader.readline()
            match = re.fullmatch(rb'HTTP/1\.[01] ([0-9]{3}) [^\r\n]*\r\n', line)
            if not match:
                raise OSError('Upload response was not confirmed')
            status = int(match[1])
            if status != 200:
                raise ValueError(f'Cube rejected firmware upload (HTTP {status})')
        await asyncio.wait_for(transfer(), 120)
    finally:
        writer.close()
        with suppress(Exception):
            await asyncio.wait_for(writer.wait_closed(), 2)


async def install_recovery(session, info, data, version, progress=lambda value: None, *,
                           public_key=PUBLIC_KEY, connector=None, sleep=asyncio.sleep,
                           recovery_attempts=45, reboot_attempts=60, still_allowed=lambda: True,
                           already_recovery=False, mac_lookup=None):
    """Send exactly one package, then establish the actual post-reboot version."""
    target = normalize_version(version)
    signed_version, signed_mode = package_identity(await asyncio.to_thread(verify_uf2, data, public_key))
    if signed_version != target or signed_mode != info.get('radio_credit_checks'):
        raise ValueError('Signed package does not match the requested version and original credit mode')
    host, port, mac = lan_host(info['ip_address']), info.get('tcp_port', 2323), info['mac_address']
    progress(15)
    if already_recovery:
        await probe_recovery(session, info, mac_lookup=mac_lookup)
        if not still_allowed():
            raise ValueError('Cube identity or credit mode changed; review before retrying')
    else:
        try:
            await probe_console(host, port, mac, enter=True, expected_version=info['firmware'], connector=connector, still_allowed=still_allowed)
        except (OSError, TimeoutError, asyncio.TimeoutError):
            # The user may have entered recovery after the review screen.
            # Identity/version mismatches from a responding console stay fatal.
            await probe_recovery(session, info, mac_lookup=mac_lookup)
            if not still_allowed():
                raise ValueError('Cube identity or credit mode changed; review before retrying')
    progress(25)
    url = f'http://{host}/'
    for attempt in range(recovery_attempts):
        try:
            async with session.get(url, timeout=3, allow_redirects=False) as response:
                if response.status != 200 or b'Cube recovery v4' not in await response.content.read(1024):
                    raise ValueError('Not a recovery v4 endpoint')
            break
        except (OSError, ValueError, TimeoutError, asyncio.TimeoutError, ClientError):
            if attempt == recovery_attempts - 1:
                raise TimeoutError('Recovery endpoint unavailable; check B01, Cube address and DHCP') from None
            await sleep(1)
    progress(40)
    # A connection failure can occur after acceptance. Never replay a PUT,
    # including HTTP clients' automatic retries for "idempotent" requests.
    upload_confirmed = False
    try:
        await upload_once(host, data, connector=connector)
        upload_confirmed = True
    except (OSError, TimeoutError, asyncio.TimeoutError, ClientError):
        pass  # Reboot verification resolves an ambiguous upload result.
    progress(75)
    for _ in range(reboot_attempts):
        await sleep(3)
        try:
            if await probe_console(host, port, mac, connector=connector) == target:
                # With the same version before and after, a version readback
                # cannot resolve a lost upload acknowledgement.
                if not upload_confirmed and info['firmware'].removeprefix('v') == target:
                    break
                progress(100)
                return
        except (OSError, ValueError, TimeoutError, asyncio.TimeoutError, ClientError):
            pass
    raise TimeoutError('Firmware installation not confirmed after upload. The Cube may still restart; check its version before retrying.')
