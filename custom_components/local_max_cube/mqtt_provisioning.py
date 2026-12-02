"""Server-side HA MQTT reuse and bounded, read-only LAN Cube identification."""
import asyncio
from ipaddress import IPv4Address, IPv4Interface
import re
import socket
from time import monotonic

from .mqtt_setup import MAC, configure_tcp, ipv4, port_number, validate_settings

# HA's network adapter model does not mark virtual interfaces explicitly.
_VIRTUAL = re.compile(r'^(?:lo\d*$|docker|veth|br-|hassio|virbr|cni|flannel|tailscale|tun|tap|wg|zt)', re.I)
_LOCAL_BROKERS = {'core-mosquitto', 'localhost', 'localhost.localdomain', '127.0.0.1', '::1'}
MAX_CANDIDATES = 256
CONCURRENCY = 24
PROBE_TIMEOUT = 1
DISCOVERY_TIMEOUT = 20
CACHE_SECONDS = 10


def interfaces_from_adapters(adapters):
    """Use enabled physical LAN IPv4s, with the primary adapter first."""
    interfaces = []
    for adapter in sorted(adapters, key=lambda a: not a.get('default', False)):
        if not adapter.get('enabled') or _VIRTUAL.match(adapter.get('name', '')):
            continue
        for item in adapter.get('ipv4', []):
            try:
                address = ipv4(item['address'], target=True)
                interface = IPv4Interface(f"{address}/{item['network_prefix']}")
            except (ValueError, KeyError, TypeError):
                continue
            if interface not in interfaces:
                interfaces.append(interface)
    return interfaces


async def lan_interfaces(hass):
    from homeassistant.components import network
    return interfaces_from_adapters(await network.async_get_adapters(hass))


def _mqtt_config(hass):
    entries = [entry for entry in hass.config_entries.async_entries('mqtt')
               if getattr(entry.state, 'value', entry.state) == 'loaded']
    if len(entries) != 1:
        raise ValueError('One loaded MQTT integration is required')
    # This is the same merge used by HA MQTT async_setup_entry.
    config = dict(entries[0].data) | dict(entries[0].options)
    if config.get('transport', 'tcp') != 'tcp' or any(config.get(key) is not None
            for key in ('certificate', 'certificate_file', 'client_cert', 'client_cert_file', 'client_key', 'client_key_file')):
        raise ValueError('Cube requires plain TCP MQTT without TLS or client certificates')
    return config


def _broker_ip(value):
    address = IPv4Address(value)
    if address.is_loopback or address.is_link_local or address.is_unspecified or address.is_multicast or address.is_reserved or int(address) == 0xffffffff:
        raise ValueError('Broker needs a reachable IPv4 address')
    return str(address)


async def resolve_ipv4(host):
    records = await asyncio.wait_for(asyncio.get_running_loop().getaddrinfo(host, None, family=socket.AF_INET, type=socket.SOCK_STREAM), 5)
    addresses = []
    for record in records:
        try:
            address = _broker_ip(record[4][0])
        except ValueError:
            continue
        if address not in addresses:
            addresses.append(address)
    return sorted(addresses)


async def _defaults_and_config(hass):
    config = _mqtt_config(hass)
    host = config.get('broker', '')
    if not isinstance(host, str) or not host or len(host) > 253:
        raise ValueError('Invalid MQTT host')
    local = host.lower().rstrip('.') in _LOCAL_BROKERS
    if local:
        addresses = list(dict.fromkeys(str(interface.ip) for interface in await lan_interfaces(hass)))
    else:
        try:
            addresses = [_broker_ip(host)]
        except ValueError:
            # Numeric IPv4s must never fall back to DNS after validation fails.
            if re.fullmatch(r'[\d.]+', host):
                raise
            addresses = await resolve_ipv4(host)
    if not addresses:
        raise ValueError('No usable broker LAN IPv4 address')
    port = port_number(config.get('port', 1883))
    username, password = config.get('username') or '', config.get('password') or ''
    validate_settings({'broker':addresses[0], 'port':port, 'username':username, 'password':password})
    defaults = {'broker':addresses[0] if len(addresses) == 1 else '', 'broker_candidates':addresses,
                'port':port, 'usernameSet':bool(username), 'passwordSet':bool(password),
                'source':'home_assistant', 'requires_review':local or len(addresses) > 1}
    return defaults, {'username':username, 'password':password}


async def mqtt_defaults(hass):
    defaults, _ = await _defaults_and_config(hass)
    return defaults


async def ha_mqtt_settings(hass, settings):
    """Bind secret reuse to fresh broker candidates; never accept browser secrets."""
    if not isinstance(settings, dict) or set(settings) != {'broker', 'port'}:
        raise ValueError('Select the reviewed Home Assistant broker and port')
    defaults, credentials = await _defaults_and_config(hass)
    if settings['broker'] not in defaults['broker_candidates'] or port_number(settings['port']) != defaults['port']:
        raise ValueError('Home Assistant MQTT settings changed; review them again')
    return {'broker':settings['broker'], 'port':defaults['port'], **credentials}


def discovery_candidates(hass, interfaces):
    """Known telemetry first, then a /24 maximum around each HA LAN address."""
    own = {str(interface.ip) for interface in interfaces}
    candidates, seen = [], set()
    networks = [IPv4Interface(f'{interface.ip}/{max(24, interface.network.prefixlen)}').network for interface in interfaces]
    def add(host, port, mac=None):
        if len(candidates) >= MAX_CANDIDATES or (host, port) in seen or host in own:
            return
        seen.add((host, port))
        candidates.append((host, port, mac))
    for state in hass.states.async_all():
        info = state.attributes
        if info.get('max_radio_address_source') != 'Cube DataFlash':
            continue
        try:
            host = ipv4(info.get('ip_address', ''), target=True)
            port = port_number(info.get('tcp_port', 2323))
            mac = str(info.get('mac_address', '')).upper()
            if not MAC.fullmatch(mac):
                continue
        except (ValueError, TypeError):
            continue
        # A known Cube may be on another routed private subnet; its IP remains
        # only a candidate, and its reported MAC must match the TCP response.
        add(host, port, mac)
    for network in networks:
        for host in network.hosts():
            try:
                add(ipv4(str(host), target=True), 2323)
            except ValueError:
                continue
            if len(candidates) >= MAX_CANDIDATES:
                return candidates
    return candidates


async def discover_cubes(hass, *, probe=None, still_allowed=None, busy_hosts=None):
    probe = probe or configure_tcp
    busy_hosts = busy_hosts if busy_hosts is not None else {}
    started = monotonic()
    try:
        interfaces = await asyncio.wait_for(lan_interfaces(hass), DISCOVERY_TIMEOUT)
    except asyncio.TimeoutError:
        return {'devices':[], 'manual_fallback':True, 'limited':True, 'timed_out':True}
    candidates = discovery_candidates(hass, interfaces)
    devices, identities = [], set()
    queue = asyncio.Queue()
    for candidate in candidates:
        queue.put_nowait(candidate)
    async def worker():
        while not queue.empty():
            if still_allowed and not await still_allowed():
                return
            host, port, expected_mac = queue.get_nowait()
            # Check and reserve without awaiting: HA runs both websocket
            # handlers and workers on the same event loop. Never wait for a
            # busy host inside a bounded scan.
            if host in busy_hosts:
                continue
            busy_hosts[host] = True
            try:
                result = await asyncio.wait_for(probe(host, port, 'load', expected_mac=expected_mac, still_allowed=still_allowed, close_timeout=0), PROBE_TIMEOUT)
                mac = result.get('mac', '')
                if not MAC.fullmatch(mac) or (expected_mac and expected_mac != mac) or mac in identities:
                    continue
                identities.add(mac)
                devices.append({'host':host, 'port':port, 'mac':mac, **{key:result[key] for key in ('broker','usernameSet','passwordSet','stored') if key in result}, 'broker_port':result.get('port')})
            except Exception:
                pass  # An open port or arbitrary console response is not a Cube.
            finally:
                busy_hosts.pop(host, None)
    tasks = [asyncio.create_task(worker()) for _ in range(min(CONCURRENCY,len(candidates)))]
    timed_out = False
    try:
        await asyncio.wait_for(asyncio.gather(*tasks), max(0, DISCOVERY_TIMEOUT - (monotonic() - started)))
    except asyncio.TimeoutError:
        timed_out = True
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
    return {'devices':devices, 'manual_fallback':True, 'limited':True, 'timed_out':timed_out}


async def cached_discovery(hass, runtime, expected_mac=None, *, still_allowed=None):
    if expected_mac is not None and not MAC.fullmatch(expected_mac):
        raise ValueError('Invalid Cube MAC')
    cache = runtime.get('cube_discovery_cache')
    if cache and monotonic() - cache[0] < CACHE_SECONDS:
        result = cache[1]
    else:
        task = runtime.get('cube_discovery_task')
        if task is None or task.done():
            async def scan():
                result = await discover_cubes(hass, still_allowed=still_allowed, busy_hosts=runtime.setdefault('mqtt_console_hosts', {}))
                runtime['cube_discovery_cache'] = (monotonic(), result)
                return result
            task = runtime['cube_discovery_task'] = asyncio.create_task(scan())
        result = await asyncio.shield(task)
    return {**result, 'devices':[dict(device) for device in result['devices'] if expected_mac is None or device['mac'] == expected_mac]}
