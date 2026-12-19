"""Expose the MAX! Cube UI through an owned Home Assistant sidebar panel."""
from functools import partial
from contextlib import suppress
from hashlib import sha256
from pathlib import Path
import json
import re

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig

from .const import DOMAIN, PANEL_PATH

FRONTEND_DIR = Path(__file__).parent / "frontend"


def _asset_revision(directory):
    """Version the complete asset graph, including embedded firmware."""
    digest = sha256()
    for path in sorted(directory.iterdir()):
        if path.is_file():
            digest.update(path.name.encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


def _asset_bundle(directory):
    """Read an atomically published build's identity outside the event loop."""
    manifest = json.loads((directory / "asset-manifest.json").read_text())
    element = manifest.get("webcomponent_name", "")
    if not isinstance(element, str) or not re.fullmatch(r"local-max-cube-panel-v[0-9a-f]{12}", element):
        raise ValueError("Invalid MAX! Cube frontend build identity; rebuild integration assets")
    if not (directory / "local-max-cube-panel.js").is_file():
        raise ValueError("Missing MAX! Cube frontend entry module")
    return _asset_revision(directory), element


async def async_setup_entry(hass, entry):
    """Recompute the build identity on every setup, including entry reloads."""
    runtime = hass.data.setdefault(DOMAIN, {})
    from .firmware import async_register_firmware
    async_register_firmware(hass, runtime)
    from .mqtt_setup import async_register_mqtt_setup
    async_register_mqtt_setup(hass, runtime)
    revision, element = await hass.async_add_executor_job(partial(_asset_bundle, FRONTEND_DIR))
    static_url = f"/local_max_cube_static/{revision}"
    registered = runtime.setdefault("static_urls", set())
    if static_url not in registered:
        await hass.http.async_register_static_paths([
            StaticPathConfig(static_url, str(FRONTEND_DIR), True),
        ])
        registered.add(static_url)
    runtime["static_url"] = static_url
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_PATH,
        webcomponent_name=element,
        sidebar_title="MAX! Cube",
        sidebar_icon="mdi:radiator",
        module_url=f"{runtime['static_url']}/local-max-cube-panel.js",
        embed_iframe=False,
        require_admin=False,
        config_panel_domain=DOMAIN,
    )
    from .runtime import async_start_runtime
    try:
        await async_start_runtime(hass, entry, runtime)
        await hass.config_entries.async_forward_entry_setups(entry, ['update', 'sensor', 'binary_sensor'])
    except Exception:
        coordinator = runtime.pop('coordinator', None)
        if coordinator:
            with suppress(Exception):
                await coordinator.async_stop()
        with suppress(Exception):
            await hass.config_entries.async_unload_platforms(entry, ['update', 'sensor', 'binary_sensor'])
        frontend.async_remove_panel(hass, PANEL_PATH)
        raise
    return True


async def async_unload_entry(hass, entry):
    """Remove the sidebar; keep the registered static route for reload."""
    if not await hass.config_entries.async_unload_platforms(entry, ['update', 'sensor', 'binary_sensor']):
        return False
    coordinator = hass.data.get(DOMAIN, {}).pop('coordinator', None)
    if coordinator:
        await coordinator.async_stop()
    frontend.async_remove_panel(hass, PANEL_PATH)
    return True


async def async_remove_entry(hass, entry):
    """Clear imported-backup discovery only on deletion, never on reload."""
    from .backup_discovery import async_remove
    await async_remove(hass)
