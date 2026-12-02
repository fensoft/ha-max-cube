"""Fetch only official Cube firmware releases; never accept caller URLs."""
import asyncio
import base64
from hashlib import sha256
from io import BytesIO
import re
from time import monotonic
from urllib.parse import quote
from zipfile import ZipFile

API = 'https://api.github.com/repos/fensoft/a-culfw/releases/latest'
MAX_ARCHIVE = 16 * 1024 * 1024
NAMES = ('bootloader_CUBE.bin', 'CUBE_BL.bin', 'CUBEx4_BL.bin', 'cube_nocredit.bin')
SIGNED_NAMES = ('CUBE_RECOVERY.uf2', 'cube_nocredit.uf2')


def unpack_release(data, tag, digest):
    """Check GitHub's archive digest and extract only bounded Cube images."""
    if len(data) > MAX_ARCHIVE or not re.fullmatch(r'sha256:[a-f0-9]{64}', digest or ''):
        raise ValueError('Missing GitHub archive checksum or oversized archive')
    if sha256(data).hexdigest() != digest[7:]:
        raise ValueError('GitHub archive checksum mismatch')
    result = {'tag': tag, 'url': 'https://github.com/fensoft/a-culfw/releases/tag/' + quote(tag, safe=''), 'files': {}}
    with ZipFile(BytesIO(data)) as archive:
        modern = any(e.filename == 'culfw/Devices/CUBe/CUBE_RECOVERY.uf2' for e in archive.infolist())
        for name in (*NAMES, *SIGNED_NAMES):
            entries = [e for e in archive.infolist() if e.filename == 'culfw/Devices/CUBe/' + name]
            if not entries and (modern or name in ('cube_nocredit.bin', *SIGNED_NAMES)):
                continue
            limit = (65536 if modern else 16384) if name == NAMES[0] else 524288 - 16384
            if len(entries) != 1 or not 32 <= entries[0].file_size <= limit:
                raise ValueError('Missing, duplicate or oversized ' + name)
            image = archive.read(entries[0])
            if name not in SIGNED_NAMES and image[3] not in (0xE5, 0xEA):
                raise ValueError('Invalid ARM image: ' + name)
            result['files'][name] = {'size': len(image), 'sha256': sha256(image).hexdigest(), 'data': base64.b64encode(image).decode('ascii')}
    return result


def release_metadata(release):
    """Keep the exact archive identity used when the user clicks Install."""
    assets = [a for a in release.get('assets', []) if a.get('name') == 'a-culfw-firmware.zip']
    tag = release.get('tag_name')
    if not isinstance(tag, str) or not re.fullmatch(r'v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?|v\d+', tag) or len(assets) != 1:
        raise ValueError('GitHub release has no unique firmware archive or version')
    asset = assets[0]
    url = asset.get('browser_download_url', '')
    if url != 'https://github.com/fensoft/a-culfw/releases/download/' + quote(tag, safe='') + '/a-culfw-firmware.zip':
        raise ValueError('Unexpected GitHub firmware URL')
    if type(asset.get('size')) is not int or not 32 <= asset['size'] <= MAX_ARCHIVE:
        raise ValueError('Invalid GitHub firmware size')
    if not re.fullmatch(r'sha256:[a-f0-9]{64}', asset.get('digest') or ''):
        raise ValueError('Missing GitHub archive checksum')
    if release.get('draft') or release.get('prerelease'):
        raise ValueError('Only stable published firmware is supported')
    return {'tag': tag, 'url': 'https://github.com/fensoft/a-culfw/releases/tag/' + quote(tag, safe=''),
            'archive_url': url, 'size': asset['size'], 'digest': asset['digest'],
            'notes': release['body'][:65536] if isinstance(release.get('body'), str) else ''}


class FirmwareReleaseClient:
    """Share release metadata and verified archives across HA and USB clients."""

    def __init__(self, hass):
        self.hass = hass
        self.lock = asyncio.Lock()
        self.metadata = None
        self.checked = 0
        self.archive = None
        self.archive_digest = None

    @property
    def session(self):
        from homeassistant.helpers.aiohttp_client import async_get_clientsession
        return async_get_clientsession(self.hass)

    async def async_latest(self, *, force=False):
        async with self.lock:
            if force or self.metadata is None or monotonic() - self.checked > 600:
                async with self.session.get(API, headers={'Accept': 'application/vnd.github+json'}, timeout=30) as response:
                    response.raise_for_status()
                    self.metadata = release_metadata(await response.json())
                self.checked = monotonic()
            return dict(self.metadata)

    async def async_release(self, metadata=None):
        metadata = metadata or await self.async_latest()
        async with self.lock:
            if self.archive_digest != metadata['digest']:
                data = bytearray()
                async with self.session.get(metadata['archive_url'], timeout=90) as response:
                    response.raise_for_status()
                    async for chunk in response.content.iter_chunked(65536):
                        data.extend(chunk)
                        if len(data) > MAX_ARCHIVE:
                            raise ValueError('Firmware archive too large')
                if len(data) != metadata['size']:
                    raise ValueError('GitHub archive size mismatch')
                self.archive = await self.hass.async_add_executor_job(unpack_release, bytes(data), metadata['tag'], metadata['digest'])
                self.archive_digest = metadata['digest']
            return self.archive

    async def async_package(self, metadata, mode):
        from .recovery import PACKAGES, normalize_version, package_identity, verify_uf2
        name = PACKAGES.get(mode)
        if name is None:
            raise ValueError('Unknown original credit mode; refresh Cube diagnostics')
        release = await self.async_release(metadata)
        entry = release['files'].get(name)
        if entry is None:
            raise ValueError('This release has no signed package for the original credit mode')
        data = base64.b64decode(entry['data'], validate=True)
        image = await self.hass.async_add_executor_job(verify_uf2, data)
        if package_identity(image) != (normalize_version(metadata['tag']), mode):
            raise ValueError('Signed package version or credit mode mismatch')
        return name, data


def get_release_client(hass, runtime):
    if 'release_client' not in runtime:
        runtime['release_client'] = FirmwareReleaseClient(hass)
    return runtime['release_client']


def async_register_firmware(hass, runtime):
    """Register an admin-only command once, keeping a short in-memory cache."""
    from homeassistant.components import websocket_api
    import voluptuous as vol

    if runtime.get('firmware_registered'):
        return
    client = get_release_client(hass, runtime)

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/firmware_context', vol.Optional('mac'): str})
    @websocket_api.async_response
    async def firmware_context(hass, connection, msg):
        if not connection.user.is_admin:
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        try:
            entities = runtime.get('firmware_entities', {})
            mac = msg.get('mac', '').upper()
            if not mac:
                if len(entities) != 1:
                    raise ValueError('No unique known Cube. Connect the Cube firmware to MQTT once before using recovery.')
                mac = next(iter(entities))
            entity = entities.get(mac)
            if entity is None:
                raise ValueError('This Cube has no saved firmware context. Connect it to MQTT once before using recovery.')
            await entity.async_update()
            entity.async_write_ha_state()
            info = entity.info
            connection.send_result(msg['id'], {
                'entityId': entity.entity_id, 'mac': mac, 'ipAddress': info['ip_address'],
                'installedVersion': info['firmware'].removeprefix('v'), 'targetVersion': entity._attr_latest_version,
                'creditMode': info.get('radio_credit_checks', 'unknown'), 'notes': await entity.async_release_notes(),
                'recoveryMode': entity.recovery_ready, 'available': bool(entity.available), 'error': entity.recovery_error,
            })
        except Exception as error:
            connection.send_error(msg['id'], 'firmware_context_unavailable', str(error))

    websocket_api.async_register_command(hass, firmware_context)

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/firmware'})
    @websocket_api.async_response
    async def download(hass, connection, msg):
        if not connection.user.is_admin:
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        try:
            connection.send_result(msg['id'], await client.async_release())
        except Exception:
            connection.send_error(msg['id'], 'firmware_unavailable', 'Could not verify the latest GitHub firmware release. Check HA internet access and GitHub availability, then retry.')

    websocket_api.async_register_command(hass, download)

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/recovery_firmware', vol.Required('credit_checks'): str})
    @websocket_api.async_response
    async def signed_download(hass, connection, msg):
        if not connection.user.is_admin:
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        try:
            metadata = await client.async_latest()
            name, data = await client.async_package(metadata, msg['credit_checks'])
            connection.send_result(msg['id'], {'tag': metadata['tag'], 'url': metadata['url'], 'name': name,
                                               'data': base64.b64encode(data).decode('ascii'),
                                               'size': len(data), 'sha256': sha256(data).hexdigest()})
        except Exception:
            connection.send_error(msg['id'], 'firmware_unavailable', 'Could not authenticate signed firmware for this credit mode. Check HA internet access and the official release.')
    websocket_api.async_register_command(hass, signed_download)
    runtime['firmware_registered'] = True
