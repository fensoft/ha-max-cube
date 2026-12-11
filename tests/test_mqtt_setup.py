"""TCP MQTT setup with an in-memory Cube console, never physical hardware."""
import asyncio
import importlib.util
from pathlib import Path
import unittest
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

package = ModuleType('cube_setup_tests'); package.__path__ = [str(Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube')]
sys.modules['cube_setup_tests'] = package
spec = importlib.util.spec_from_file_location('cube_setup_tests.mqtt_setup', Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/mqtt_setup.py')
mqtt = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = mqtt
spec.loader.exec_module(mqtt)
# Load the sibling before individual tests replace console I/O.
from cube_setup_tests import mqtt_provisioning
MAC = '00:80:41:61:06:E6'


class Console:
    def __init__(self, mac=MAC):
        self.mac = mac
        self.commands = []
        self.values = {'ip': '0.0.0.0', 'port': '1883', 'user': '', 'pass': ''}
        self.saved = False
        self.closed = False
        self.reader = asyncio.StreamReader()

    async def connect(self, host, port, **kwargs):
        return self.reader, self

    def write(self, data):
        command = data.decode().rstrip('\n')
        self.commands.append(command)
        if command == 'qmshow':
            v = self.values
            reply = f"MQTT pending ip={v['ip']} port={v['port']} user={'set' if v['user'] else 'empty'} pass={'set' if v['pass'] else 'empty'} stored={'yes' if self.saved else 'no'}; qmsave to apply"
        elif command == 'V': reply = 'V 1.31 a-culfw CUBe (F-Band: 868MHz)'
        elif command == 'Rim': reply = self.mac
        elif command == 'qmsave':
            self.saved = True
            reply = 'MQTT saved'
        else:
            for key in self.values:
                if command.startswith('qm' + key):
                    self.values[key] = command[len(key) + 2:]
                    break
            reply = 'MQTT staged'
        self.reader.feed_data(('radio noise\r\n' + reply + '\r\n').encode())

    async def drain(self): pass
    def close(self): self.closed = True
    async def wait_closed(self): pass


class SetupTests(unittest.IsolatedAsyncioTestCase):
    async def test_api_denies_nonadmins_and_never_echoes_operation_errors(self):
        ws = SimpleNamespace(websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn, async_register_command=Mock())
        components = ModuleType('homeassistant.components'); components.websocket_api = ws
        vol = ModuleType('voluptuous'); vol.Required = vol.Optional = lambda value: value; vol.In = lambda values: values
        user = SimpleNamespace(is_admin=False, is_active=True)
        hass = SimpleNamespace(auth=SimpleNamespace(async_get_user=AsyncMock(return_value=user)))
        connection = SimpleNamespace(user=SimpleNamespace(id='admin'), send_result=Mock(), send_error=Mock())
        with patch.dict(sys.modules, {'homeassistant.components': components, 'voluptuous': vol}), patch.object(mqtt, 'configure_tcp', AsyncMock(side_effect=ValueError('never-echo-password'))) as setup:
            runtime = {}
            mqtt.async_register_mqtt_setup(hass, runtime)
            mqtt.async_register_mqtt_setup(hass, runtime)
            self.assertEqual(ws.async_register_command.call_count, 2)
            handler = ws.async_register_command.call_args_list[0].args[1]
            msg = {'id': 1, 'host': '192.168.1.20', 'port': 2323, 'action': 'load'}
            await handler(hass, connection, msg)
            setup.assert_not_called()
            self.assertEqual(connection.send_error.call_args.args[1], 'unauthorized')
            user.is_admin = True
            await handler(hass, connection, msg)
            self.assertNotIn('never-echo-password', str(connection.send_error.call_args))
            self.assertEqual(connection.send_error.call_args.args[1], 'mqtt_setup_failed')

    async def test_only_setup_and_discovery_are_registered_and_require_live_admin(self):
        ws = SimpleNamespace(websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn, async_register_command=Mock())
        components = ModuleType('homeassistant.components'); components.websocket_api = ws
        vol = ModuleType('voluptuous'); vol.Required = vol.Optional = lambda value: value; vol.In = lambda values: values
        user = SimpleNamespace(is_admin=False, is_active=True)
        hass = SimpleNamespace(auth=SimpleNamespace(async_get_user=AsyncMock(return_value=user)))
        connection = SimpleNamespace(user=SimpleNamespace(id='admin'), send_result=Mock(), send_error=Mock())
        from cube_setup_tests import mqtt_provisioning as backend
        with patch.dict(sys.modules, {'homeassistant.components':components, 'voluptuous':vol}), patch.object(backend,'cached_discovery',AsyncMock(side_effect=ValueError('console-secret'))):
            mqtt.async_register_mqtt_setup(hass,{})
            self.assertEqual(ws.async_register_command.call_count, 2)
            setup, discover = [call.args[1] for call in ws.async_register_command.call_args_list]
            await discover(hass,connection,{'id':1})
            self.assertEqual(connection.send_error.call_args.args[1],'unauthorized')
            user.is_admin = True
            await discover(hass,connection,{'id':1})
            self.assertEqual(connection.send_result.call_args.args[1]['devices'],[])
            self.assertNotIn('secret',str(connection.send_result.call_args))

    async def test_manual_save_never_reads_ha_mqtt_configuration_and_rejects_legacy_reuse(self):
        ws = SimpleNamespace(websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn, async_register_command=Mock())
        components = ModuleType('homeassistant.components'); components.websocket_api = ws
        vol = ModuleType('voluptuous'); vol.Required = vol.Optional = lambda value: value; vol.In = lambda values: values
        user = SimpleNamespace(is_admin=True,is_active=True)
        hass = SimpleNamespace(auth=SimpleNamespace(async_get_user=AsyncMock(return_value=user)), config_entries=SimpleNamespace(async_entries=Mock(return_value=[SimpleNamespace(state=SimpleNamespace(value='loaded'),data={'broker':'192.168.1.5','username':'server-user','password':'server-secret'},options={})])))
        connection = SimpleNamespace(user=SimpleNamespace(id='admin'),send_result=Mock(),send_error=Mock())
        cube = Console()
        original = mqtt.configure_tcp
        async def local_console(*args,**kwargs):
            return await original(*args,connector=cube.connect,**kwargs)
        with patch.dict(sys.modules, {'homeassistant.components':components,'voluptuous':vol}), patch.object(mqtt,'configure_tcp',local_console):
            mqtt.async_register_mqtt_setup(hass,{})
            handler = ws.async_register_command.call_args_list[0].args[1]
            msg = {'id':1,'host':'192.168.1.20','port':2323,'action':'save','expected_mac':MAC,'use_ha_mqtt':True,'settings':{'broker':'192.168.1.5','port':1883}}
            await handler(hass,connection,msg)
            self.assertEqual(cube.commands, [], 'Old clients must not write or clear credentials')
            connection.send_error.assert_called_once()
            hass.config_entries.async_entries.assert_not_called()
            del msg['use_ha_mqtt']
            msg['settings'].update(username='cube-user', password='cube-secret')
            await handler(hass,connection,msg)
            self.assertIn('qmusercube-user',cube.commands)
            self.assertIn('qmpasscube-secret',cube.commands)
            self.assertTrue(cube.saved)
            hass.config_entries.async_entries.assert_not_called()
            for secret in ('cube-secret','cube-user','server-secret','server-user'):
                self.assertNotIn(secret,str(connection.send_result.call_args))
                self.assertNotIn(secret,str(connection.send_error.call_args))

    async def test_discovery_and_save_share_host_exclusion_and_release_it(self):
        from cube_setup_tests import mqtt_provisioning as backend
        for first_action in ('discover', 'save'):
            with self.subTest(first_action=first_action):
                ws = SimpleNamespace(websocket_command=lambda schema: lambda fn: fn, async_response=lambda fn: fn, async_register_command=Mock())
                components = ModuleType('homeassistant.components'); components.websocket_api = ws
                vol = ModuleType('voluptuous'); vol.Required = vol.Optional = lambda value: value; vol.In = lambda values: values
                user = SimpleNamespace(is_admin=True,is_active=True)
                state = SimpleNamespace(attributes={'max_radio_address_source':'Cube DataFlash','mac_address':MAC,'ip_address':'192.168.1.20','tcp_port':2323})
                hass = SimpleNamespace(auth=SimpleNamespace(async_get_user=AsyncMock(return_value=user)),states=SimpleNamespace(async_all=lambda:[state]))
                connection = SimpleNamespace(user=SimpleNamespace(id='admin'),send_result=Mock(),send_error=Mock())
                entered, release = asyncio.Event(), asyncio.Event()
                cubes = []
                original = mqtt.configure_tcp
                async def local_console(*args,**kwargs):
                    cube = Console(); cubes.append(cube)
                    if len(cubes) == 1:
                        entered.set()
                        await release.wait()
                    return await original(*args,connector=cube.connect,**kwargs)
                with patch.dict(sys.modules,{'homeassistant.components':components,'voluptuous':vol}), patch.object(mqtt,'configure_tcp',local_console), patch.object(backend,'configure_tcp',local_console), patch.object(backend,'lan_interfaces',AsyncMock(return_value=[])):
                    runtime = {}
                    mqtt.async_register_mqtt_setup(hass,runtime)
                    setup, discover = [call.args[1] for call in ws.async_register_command.call_args_list]
                    save_msg = {'id':2,'host':'192.168.1.20','port':2323,'action':'save','expected_mac':MAC,'settings':{'broker':'192.168.1.5','port':1883}}
                    discovery_msg = {'id':1}
                    first = asyncio.create_task((discover(hass,connection,discovery_msg) if first_action == 'discover' else setup(hass,connection,save_msg)))
                    try:
                        await asyncio.wait_for(entered.wait(),.2)
                        if first_action == 'discover':
                            await setup(hass,connection,save_msg)
                            self.assertEqual(connection.send_error.call_args.args[1],'mqtt_setup_failed')
                        else:
                            await discover(hass,connection,discovery_msg)
                            self.assertEqual(connection.send_result.call_args.args[1]['devices'],[])
                        self.assertEqual(len(cubes),1,'A busy Cube console must not get a second connection')
                    finally:
                        release.set()
                        await first
                    runtime.pop('cube_discovery_cache',None)
                    if first_action == 'discover':
                        await setup(hass,connection,save_msg)
                        self.assertTrue(cubes[-1].saved)
                    else:
                        await discover(hass,connection,discovery_msg)
                        self.assertEqual(connection.send_result.call_args.args[1]['devices'][0]['mac'],MAC)
                    self.assertEqual(len(cubes),2,'Console reservation must be released after completion')

    async def test_load_uses_only_read_commands_and_returns_the_actual_mac(self):
        cube = Console()
        result = await mqtt.configure_tcp('192.168.1.20', 2323, 'load', connector=cube.connect)
        self.assertEqual(cube.commands, ['qmshow', 'V', 'Rim'])
        self.assertEqual(result['mac'], MAC)
        self.assertEqual(result['broker'], '0.0.0.0')
        self.assertTrue(cube.closed)

    async def test_save_verifies_identity_before_credentials_and_reads_back(self):
        cube = Console()
        result = await mqtt.configure_tcp('192.168.1.20', 2323, 'save', expected_mac=MAC, settings={'broker': '192.168.1.5', 'port': 1883, 'username': 'mqtt-user', 'password': 'secret'}, connector=cube.connect)
        self.assertLess(cube.commands.index('Rim'), cube.commands.index('qmpasssecret'))
        self.assertEqual(cube.commands[-1], 'qmshow')
        self.assertEqual(result['broker'], '192.168.1.5')
        self.assertTrue(result['stored'])
        self.assertNotIn('secret', str(result))
        self.assertNotIn('mqtt-user', str(result))

    async def test_wrong_cube_unknown_identity_or_invalid_input_never_get_credentials(self):
        for expected, host, settings in [(None, '192.168.1.20', {}), ('00:00:00:00:00:01', '192.168.1.20', {'broker': '192.168.1.5', 'port': 1883}), (MAC, '127.0.0.1', {}), (MAC, '192.168.1.20', {'broker': '192.168.1.5', 'port': 1883, 'username': 'user\nB01'})]:
            cube = Console()
            with self.assertRaises(ValueError):
                await mqtt.configure_tcp(host, 2323, 'save', expected_mac=expected, settings=settings, connector=cube.connect)
            self.assertFalse(any(c.startswith(('qmip', 'qmport', 'qmuser', 'qmpass', 'qmsave')) for c in cube.commands))

    async def test_revoked_admin_never_opens_a_console_connection(self):
        cube = Console()
        connector = AsyncMock(side_effect=cube.connect)
        with self.assertRaises(PermissionError):
            await mqtt.configure_tcp('192.168.1.20',2323,'load',connector=connector,still_allowed=AsyncMock(return_value=False))
        self.assertEqual(connector.await_count,0)

    async def test_revoked_authorization_stops_before_writes(self):
        cube = Console()
        async def allowed(): return len(cube.commands) < 3
        with self.assertRaises(PermissionError):
            await mqtt.configure_tcp('192.168.1.20', 2323, 'save', expected_mac=MAC, settings={'broker': '192.168.1.5', 'port': 1883}, connector=cube.connect, still_allowed=allowed)
        self.assertFalse(cube.saved)
        self.assertTrue(cube.closed)

    async def test_discovery_cancellation_closes_console_without_waiting_for_remote_close(self):
        cube = Console()
        async def slow_close(): await asyncio.sleep(10)
        cube.wait_closed = slow_close
        result = await asyncio.wait_for(mqtt.configure_tcp('192.168.1.20',2323,'load',connector=cube.connect,close_timeout=0),.1)
        self.assertEqual(result['mac'],MAC)
        self.assertTrue(cube.closed)

    async def test_failed_storage_readback_never_confirms_success(self):
        cube = Console()
        original = cube.write
        def write(data):
            original(data)
            if data == b'qmsave\n': cube.saved = False
        cube.write = write
        with self.assertRaises(ValueError):
            await mqtt.configure_tcp('192.168.1.20', 2323, 'save', expected_mac=MAC, settings={'broker': '192.168.1.5', 'port': 1883}, connector=cube.connect)
        self.assertTrue(cube.closed)
