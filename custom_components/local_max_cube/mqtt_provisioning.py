"""Bounded, read-only LAN Cube identification."""
import asyncio
from ipaddress import IPv4Interface
import re
from time import monotonic

from .mqtt_setup import MAC, configure_tcp, ipv4, port_number

# HA's network adapter model does not mark virtual interfaces explicitly.
_VIRTUAL = re.compile(r'^(?:lo\d*$|docker|veth|br-|hassio|virbr|cni|flannel|tailscale|tun|tap|wg|zt)', re.I)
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
