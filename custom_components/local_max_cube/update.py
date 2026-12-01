"""Native HA firmware notifications and user-triggered signed LAN installs."""
from datetime import timedelta
import json
import logging
import re
from time import monotonic

from awesomeversion import AwesomeVersion
from homeassistant.components.update import UpdateDeviceClass, UpdateEntity, UpdateEntityFeature
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity import EntityCategory

from .const import DISCOVERY_TOPIC, DOMAIN
from .firmware import get_release_client
from .recovery import MAC, PACKAGES, install_recovery, lan_host, normalize_version

SCAN_INTERVAL = timedelta(hours=6)
PARALLEL_UPDATES = 0
_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass, entry, async_add_entities):
    from homeassistant.components import mqtt

    client = get_release_client(hass, hass.data[DOMAIN])
    entities = {}

    async def info_received(message):
        try:
            if len(message.payload) > 16384:
                return
            info = json.loads(message.payload)
            if not isinstance(info, dict) or info.get('max_radio_address_source') != 'Cube DataFlash':
                return
            mac = str(info.get('mac_address', '')).upper()
            if not MAC.fullmatch(mac) or not isinstance(info.get('firmware'), str) or not 1 <= len(info['firmware']) <= 128:
                return
            lan_host(info.get('ip_address', ''))
            info['mac_address'] = mac
        except (ValueError, TypeError):
            return
        if mac in entities:
            entities[mac].receive_info(info, live_info=not getattr(message, 'retain', False))
        else:
            entity = entities[mac] = CubeFirmwareUpdate(client, info, live_info=not getattr(message, 'retain', False))
            async_add_entities([entity], update_before_add=True)

    async def status_received(message):
        for entity in entities.values():
            entity.online = message.payload == 'online'
            if entity.hass:
                entity.async_write_ha_state()

    entry.async_on_unload(await mqtt.async_subscribe(hass, DISCOVERY_TOPIC, info_received, qos=0))
    entry.async_on_unload(await mqtt.async_subscribe(hass, 'max/bridge/status', status_received, qos=0))


class CubeFirmwareUpdate(UpdateEntity):
    _attr_has_entity_name = True
    _attr_name = 'Firmware'
    _attr_device_class = UpdateDeviceClass.FIRMWARE
    _attr_entity_category = EntityCategory.CONFIG
    _attr_supported_features = UpdateEntityFeature.INSTALL | UpdateEntityFeature.PROGRESS | UpdateEntityFeature.RELEASE_NOTES
    _attr_should_poll = True
    _attr_in_progress = False
    _attr_update_percentage = None
    _attr_latest_version = None
    _attr_title = 'MAX! Cube firmware'

    def __init__(self, client, info, *, live_info=True):
        self.client = client
        self.info = dict(info)
        self.last_seen = monotonic()
        self.live_info = live_info
        self.online = True
        self.release = None
        self._attr_unique_id = info['mac_address'] + '_firmware'
        # Firmware MQTT discovery already registers this MAC on max_bridge.
        self._attr_device_info = {'connections': {('mac', info['mac_address'])}, 'name': 'MAX! Cube',
                                  'manufacturer': 'eQ-3', 'model': 'CUBe MQTT'}
        self._attr_installed_version = info['firmware'].removeprefix('v')

    @property
    def available(self):
        return self._attr_in_progress or (self.live_info and self.online and monotonic() - self.last_seen < 100)

    @property
    def extra_state_attributes(self):
        return {'mac_address': self.info['mac_address'], 'credit_mode': self.info.get('radio_credit_checks', 'unknown'),
                'update_transport': 'Ethernet / signed recovery v4'}

    def receive_info(self, info, *, live_info=True):
        if info.get('mac_address') != self.info['mac_address']:
            return
        self.info = dict(info)
        self.last_seen, self.online = monotonic(), True
        self.live_info = live_info
        if not self._attr_in_progress:
            self._attr_installed_version = info['firmware'].removeprefix('v')
        if self.hass:
            self.async_write_ha_state()

    async def async_update(self):
        try:
            release = await self.client.async_latest(force=True)
            version = normalize_version(release['tag'])
        except Exception:
            _LOGGER.debug('Official Cube firmware release check unavailable')
            return  # Keep local heating/panel and the last known release usable offline.
        self.release = release
        self._attr_latest_version = version
        self._attr_release_url = release['url']
        mode = self.info.get('radio_credit_checks')
        label = 'normal credit limits' if mode == 'enabled' else 'no credit limits' if mode == 'disabled' else 'unknown credit mode'
        self._attr_release_summary = (
            f'Signed firmware {version}; preserves {label}, settings and pairings. '
            'Install downloads, verifies and uploads over Ethernet, then checks the restarted Cube. '
            'Requires a Cube already migrated to recovery v4. Keep power and Ethernet connected.'
        )

    async def async_release_notes(self):
        return getattr(self, '_attr_release_summary', '') + '\n\n[Official release](' + getattr(self, '_attr_release_url', 'https://github.com/fensoft/a-culfw/releases') + ')'

    def version_is_newer(self, latest_version, installed_version):
        # Recovery v4 migration shipped 11-dev-4 before semver release tags.
        # Interpret that documented lineage as 11.0.0-dev.4 for comparison only.
        def comparable(value):
            return AwesomeVersion(re.sub(r'^v?(\d+)-dev-(\d+)$', r'\1.0.0-dev.\2', value))
        try:
            return comparable(latest_version) > comparable(installed_version)
        except Exception:
            return False

    def _progress(self, value):
        self._attr_update_percentage = value
        self.async_write_ha_state()

    async def async_install(self, version, backup, **kwargs):
        if self._attr_in_progress:
            raise HomeAssistantError('A firmware installation is already in progress')
        if not self.available:
            raise HomeAssistantError('Wait for a fresh online Cube MQTT report before installing')
        info, release = dict(self.info), self.release
        if info.get('radio_credit_checks') not in PACKAGES:
            raise HomeAssistantError('Unknown original credit mode; refresh Cube diagnostics before installing')
        if release is None:
            raise HomeAssistantError('Check for firmware updates before installing')
        target = normalize_version(release['tag'])
        if version is not None and version != target:
            raise HomeAssistantError('Only the displayed official firmware release can be installed')
        if not self.version_is_newer(target, info['firmware']):
            raise HomeAssistantError('The Cube already runs this firmware or a newer version')
        if backup:
            raise HomeAssistantError('Firmware backup is not supported by this update action')
        self._attr_in_progress = True
        self._progress(0)
        try:
            _, data = await self.client.async_package(release, info['radio_credit_checks'])
            # Recheck telemetry after download and immediately before B01.
            def unchanged():
                return self.live_info and self.online and monotonic() - self.last_seen < 100 and all(
                    self.info.get(key) == info.get(key) for key in ('mac_address', 'ip_address', 'tcp_port', 'firmware', 'radio_credit_checks'))
            if not unchanged():
                raise ValueError('Cube identity or credit mode changed while downloading; refresh before retrying')
            await install_recovery(self.client.session, info, data, target, self._progress, still_allowed=unchanged)
            self._attr_installed_version = target
        except Exception as error:
            raise HomeAssistantError(str(error)) from error
        finally:
            self._attr_in_progress = False
            self._attr_update_percentage = None
            self.async_write_ha_state()
