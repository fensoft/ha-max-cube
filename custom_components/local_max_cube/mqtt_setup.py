"""Bounded MQTT console operations over Ethernet, with identity before writes."""
import asyncio
from contextlib import suppress
from ipaddress import IPv4Address
import re

MAC = re.compile(r'(?:[0-9A-F]{2}:){5}[0-9A-F]{2}')
SUMMARY = re.compile(r'MQTT pending ip=(\d{1,3}(?:\.\d{1,3}){3}) port=(\d{1,5}) user=(set|empty) pass=(set|empty) stored=(yes|no); qmsave to apply')


def ipv4(value, target=False):
    address = IPv4Address(value)
    if target and (not address.is_private or address.is_loopback or address.is_link_local or address.is_unspecified or address.is_multicast or int(address) & 255 in (0, 255)):
        raise ValueError('Enter the Cube LAN IPv4 address')
    return str(address)


def port_number(value):
    if isinstance(value, bool) or not re.fullmatch(r'\d{1,5}', str(value)) or not 1 <= int(value) <= 65535:
        raise ValueError('Invalid TCP port')
    return int(value)


def validate_settings(settings):
    broker = ipv4(settings.get('broker', ''))
    if not 1 <= int(broker.split('.')[0]) < 224:
        raise ValueError('Invalid broker IPv4')
    port = port_number(settings.get('port'))
    username, password = settings.get('username', ''), settings.get('password', '')
    for value in (username, password):
        if not isinstance(value, str) or re.search(r'[\x00-\x1f\x7f]', value) or len(value.encode('utf-8')) > 96:
            raise ValueError('Invalid MQTT credentials')
    if password and not username:
        raise ValueError('Password requires username')
    return broker, port, username, password


async def configure_tcp(host, port, action, settings=None, expected_mac=None, connector=asyncio.open_connection, still_allowed=None, close_timeout=2):
    host, port = ipv4(host, target=True), port_number(port)
    if action not in ('load', 'save') or (expected_mac is not None and not MAC.fullmatch(expected_mac)):
        raise ValueError('Invalid setup operation or Cube MAC')
    if action == 'save' and not expected_mac:
        raise ValueError('Load and verify Cube identity before saving')
    values = validate_settings(settings or {}) if action == 'save' else None
    if still_allowed and not await still_allowed():
        raise PermissionError('Administrator access lost')
    reader, writer = await asyncio.wait_for(connector(host, port, limit=1024), 10)
    async def command(text, match):
        if still_allowed and not await still_allowed():
            raise PermissionError('Administrator access lost')
        writer.write((text + '\n').encode('utf-8'))
        await asyncio.wait_for(writer.drain(), 10)
        async def receive():
            for _ in range(128):
                raw = await reader.readline()
                if not raw or len(raw) > 512:
                    raise ValueError('Invalid Cube console response')
                line = raw.rstrip(b'\r\n').decode('ascii', errors='ignore')
                if line.startswith('MQTT ERROR:'):
                    raise ValueError('Cube rejected MQTT settings')
                if match(line):
                    return line
            raise ValueError('Too much unrelated console output')
        return await asyncio.wait_for(receive(), 10)
    async def read():
        summary = await command('qmshow', lambda line: SUMMARY.fullmatch(line))
        broker, port, user, password, stored = SUMMARY.fullmatch(summary).groups()
        return {'broker': ipv4(broker), 'port': port_number(port), 'usernameSet': user == 'set', 'passwordSet': password == 'set', 'stored': stored == 'yes', 'summary': summary}
    try:
        result = await read()
        await command('V', lambda line: re.fullmatch(r'V .* CUBe(?: .*|)', line))
        mac = await command('Rim', MAC.fullmatch)
        if expected_mac and mac != expected_mac:
            raise ValueError('Cube MAC does not match the reviewed identity')
        if values:
            broker, port, username, password = values
            for text in (f'qmip{broker}', f'qmport{port}', f'qmuser{username}', f'qmpass{password}'):
                await command(text, lambda line: line == 'MQTT staged')
            await command('qmsave', lambda line: line == 'MQTT saved')
            result = await read()
            if (result['broker'], result['port'], result['usernameSet'], result['passwordSet'], result['stored']) != (broker, port, bool(username), bool(password), True):
                raise ValueError('Saved MQTT settings could not be verified')
        return dict(result, mac=mac)
    finally:
        writer.close()
        if close_timeout:
            with suppress(Exception):
                await asyncio.wait_for(writer.wait_closed(), close_timeout)


def async_register_mqtt_setup(hass, runtime):
    from homeassistant.components import websocket_api
    import voluptuous as vol
    if runtime.get('mqtt_setup_registered'):
        return
    from .mqtt_provisioning import cached_discovery, ha_mqtt_settings, mqtt_defaults
    locks = runtime.setdefault('mqtt_console_hosts', {})

    async def allowed(connection):
        user = await hass.auth.async_get_user(connection.user.id)
        return bool(user and user.is_active and user.is_admin)

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/mqtt_setup', vol.Required('host'): str, vol.Required('port'): int, vol.Required('action'): vol.In(['load', 'save']), vol.Optional('expected_mac'): str, vol.Optional('settings'): dict, vol.Optional('use_ha_mqtt'): bool})
    @websocket_api.async_response
    async def setup(hass, connection, msg):
        async def still_allowed():
            return await allowed(connection)
        if not await still_allowed():
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        try:
            settings = msg.get('settings')
            if msg.get('use_ha_mqtt'):
                if msg['action'] != 'save':
                    raise ValueError('HA settings are only used when saving')
                settings = await ha_mqtt_settings(hass, settings)
            host = ipv4(msg['host'], target=True)
            # One console connection per host, shared with read-only discovery.
            if host in locks:
                raise ValueError('Another setup is already in progress')
            locks[host] = True
            try:
                result = await asyncio.wait_for(configure_tcp(host, msg['port'], msg['action'], settings=settings, expected_mac=msg.get('expected_mac'), still_allowed=still_allowed), 75)
                connection.send_result(msg['id'], result)
            finally:
                locks.pop(host, None)
        except Exception:
            # Never include arbitrary TCP replies or credentials in logs/errors.
            connection.send_error(msg['id'], 'mqtt_setup_failed', 'Ethernet setup could not be confirmed. Check the Cube IP, TCP port and reviewed MAC. A save may have completed; load settings to inspect it.')
    websocket_api.async_register_command(hass, setup)

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/mqtt_defaults'})
    @websocket_api.async_response
    async def defaults(hass, connection, msg):
        if not await allowed(connection):
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        try:
            result = await asyncio.wait_for(mqtt_defaults(hass), 8)
            if not await allowed(connection):
                connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
                return
            connection.send_result(msg['id'], result)
        except Exception:
            connection.send_error(msg['id'], 'mqtt_defaults_failed', 'Home Assistant MQTT settings cannot be used automatically. Configure a loaded plain TCP MQTT connection with a reachable LAN IPv4 broker, or enter settings manually.')

    @websocket_api.websocket_command({vol.Required('type'): 'local_max_cube/discover_cubes', vol.Optional('expected_mac'): str})
    @websocket_api.async_response
    async def discover(hass, connection, msg):
        if not await allowed(connection):
            connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
            return
        async def still_allowed():
            return await allowed(connection)
        try:
            result = await cached_discovery(hass, runtime, msg.get('expected_mac'), still_allowed=still_allowed)
            if not await allowed(connection):
                connection.send_error(msg['id'], 'unauthorized', 'Administrator access required')
                return
            connection.send_result(msg['id'], result)
        except Exception:
            connection.send_result(msg['id'], {'devices':[], 'manual_fallback':True, 'limited':True})

    websocket_api.async_register_command(hass, defaults)
    websocket_api.async_register_command(hass, discover)
    runtime['mqtt_setup_registered'] = True
