"""Synthetic HA configuration and bounded Cube discovery tests."""
import asyncio
import importlib.util
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

ROOT = Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube'
package = ModuleType('cube_backend'); package.__path__ = [str(ROOT)]
sys.modules['cube_backend'] = package
spec = importlib.util.spec_from_file_location('cube_backend.mqtt_provisioning', ROOT / 'mqtt_provisioning.py')
backend = importlib.util.module_from_spec(spec)
if spec.loader and (ROOT / 'mqtt_provisioning.py').exists():
    sys.modules[spec.name] = backend
    spec.loader.exec_module(backend)

MAC = '00:80:41:61:06:E6'
def adapter(address='192.168.10.2', prefix=24, **extra):
    return dict(name='eth0', index=1, enabled=True, auto=True, default=True,
                ipv4=[dict(address=address, network_prefix=prefix)], ipv6=[], **extra)

def hass_for(data=None, options=None, state='loaded', adapters=None, states=()):
    entry = SimpleNamespace(data=data or {'broker':'192.168.10.3'}, options=options or {}, state=SimpleNamespace(value=state))
    hass = SimpleNamespace(config_entries=SimpleNamespace(async_entries=Mock(return_value=[entry])),
                           states=SimpleNamespace(async_all=Mock(return_value=list(states))))
    return hass, entry, [adapter()] if adapters is None else adapters

class DiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def test_candidates_are_bounded_known_first_and_exclude_non_lan(self):
        state = SimpleNamespace(attributes={'max_radio_address_source':'Cube DataFlash','mac_address':MAC,'ip_address':'192.168.10.88','tcp_port':2444})
        hass, _, _ = hass_for(states=[state])
        candidates = backend.discovery_candidates(hass, backend.interfaces_from_adapters([adapter(prefix=16),dict(adapter('10.1.1.2'),name='docker0')]))
        self.assertEqual(candidates[0], ('192.168.10.88',2444,MAC))
        self.assertLessEqual(len(candidates),256)
        self.assertTrue(all(host.startswith('192.168.10.') for host, _, _ in candidates))
        self.assertFalse(any(host in ('192.168.10.0','192.168.10.2','192.168.10.255') for host, _, _ in candidates))

    async def test_discovery_checks_identity_deduplicates_and_limits_parallel_probes(self):
        active = peak = 0
        async def probe(host, port, action, **kw):
            nonlocal active, peak
            self.assertEqual(action,'load')
            active += 1; peak = max(peak,active)
            await asyncio.sleep(.001)
            active -= 1
            if host.endswith('.3'): return {'mac':MAC,'broker':'192.168.10.2','port':1883}
            if host.endswith('.4'): return {'mac':MAC,'broker':'192.168.10.2','port':1883}
            raise ValueError('untrusted-console-secret')
        hass, _, adapters = hass_for()
        with patch.object(backend,'lan_interfaces',AsyncMock(return_value=backend.interfaces_from_adapters(adapters))):
            result = await backend.discover_cubes(hass, probe=probe)
        self.assertEqual(len(result['devices']),1)
        self.assertEqual(result['devices'][0]['port'],2323)
        self.assertEqual(result['devices'][0]['mac'],MAC)
        self.assertLessEqual(peak,24)
        self.assertNotIn('untrusted',str(result))

    async def test_discovery_is_singleflight_cached_and_expected_mac_filtered(self):
        hass, _, _ = hass_for()
        async def scan(*args, **kwargs):
            await asyncio.sleep(.01)
            return {'devices':[{'host':'192.168.10.3','port':2323,'mac':MAC}], 'manual_fallback':True}
        runtime = {}
        with patch.object(backend,'discover_cubes',AsyncMock(side_effect=scan)) as scanning:
            first, second = await asyncio.gather(backend.cached_discovery(hass,runtime),backend.cached_discovery(hass,runtime,'00:00:00:00:00:01'))
            third = await backend.cached_discovery(hass,runtime,MAC)
        self.assertEqual(len(first['devices']),1)
        self.assertEqual(second['devices'],[])
        self.assertEqual(len(third['devices']),1)
        self.assertEqual(scanning.await_count,1)

    async def test_unresponsive_probes_timeout_and_never_exceed_candidate_budget(self):
        attempts = 0
        async def probe(*args, **kwargs):
            nonlocal attempts
            attempts += 1
            await asyncio.sleep(10)
        hass, _, adapters = hass_for()
        with patch.object(backend,'lan_interfaces',AsyncMock(return_value=backend.interfaces_from_adapters(adapters))), patch.object(backend,'PROBE_TIMEOUT',.002):
            result = await backend.discover_cubes(hass,probe=probe)
        self.assertEqual(result['devices'],[])
        self.assertLessEqual(attempts,256)
        self.assertTrue(result['manual_fallback'])

    async def test_known_cube_with_mismatched_console_identity_is_not_discovered(self):
        state = SimpleNamespace(attributes={'max_radio_address_source':'Cube DataFlash','mac_address':MAC,'ip_address':'192.168.10.88','tcp_port':2444})
        hass, _, _ = hass_for(states=[state])
        async def probe(*args, **kwargs):
            return {'mac':'00:00:00:00:00:01'}
        with patch.object(backend,'lan_interfaces',AsyncMock(return_value=[])):
            result = await backend.discover_cubes(hass,probe=probe)
        self.assertEqual(result['devices'],[])

    async def test_network_adapter_lookup_is_included_in_discovery_timeout(self):
        hass, _, _ = hass_for()
        async def slow_adapters(*args): await asyncio.sleep(10)
        with patch.object(backend,'lan_interfaces',slow_adapters), patch.object(backend,'DISCOVERY_TIMEOUT',.01):
            result = await asyncio.wait_for(backend.discover_cubes(hass),.1)
        self.assertEqual(result['devices'],[])
        self.assertTrue(result['timed_out'])

    async def test_revoked_admin_stops_discovery_before_any_probe(self):
        hass, _, adapters = hass_for()
        attempts = 0
        async def probe(*args, **kwargs):
            nonlocal attempts
            attempts += 1
            raise PermissionError('revoked')
        with patch.object(backend,'lan_interfaces',AsyncMock(return_value=backend.interfaces_from_adapters(adapters))):
            result = await backend.discover_cubes(hass,probe=probe,still_allowed=AsyncMock(return_value=False))
        self.assertEqual(attempts,0)
        self.assertEqual(result['devices'],[])
