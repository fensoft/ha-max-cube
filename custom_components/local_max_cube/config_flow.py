"""Zero-field setup using Home Assistant's existing MQTT connection."""
import json
import re

from homeassistant.config_entries import ConfigFlow

from .const import DISCOVERY_TOPIC, DOMAIN


class LocalMaxCubeConfigFlow(ConfigFlow, domain=DOMAIN):
    """One panel/update platform per installation; no stored broker credentials."""

    VERSION = 1

    async def _async_create(self):
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="MAX! Cube", data={})

    async def async_step_mqtt(self, discovery_info):
        """Accept only this firmware's Cube identity announcement."""
        try:
            info = json.loads(discovery_info.payload)
            valid = (
                discovery_info.topic == DISCOVERY_TOPIC
                and isinstance(info, dict)
                and info.get("max_radio_address_source") == "Cube DataFlash"
                and re.fullmatch(r"[0-9A-Fa-f]{6}", str(info.get("max_radio_address", "")))
                and re.fullmatch(r"(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}", str(info.get("mac_address", "")))
            )
        except (ValueError, TypeError, UnicodeDecodeError):
            valid = False
        if not valid:
            return self.async_abort(reason="invalid_discovery")
        return await self._async_create()

    async def async_step_user(self, user_input=None):
        """Allow adding the panel while the Cube is offline, without fields."""
        return await self._async_create()
