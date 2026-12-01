"""TCP MQTT setup with an in-memory Cube console, never physical hardware."""
import asyncio
import importlib.util
from pathlib import Path
import unittest
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

spec = importlib.util.spec_from_file_location('cube_mqtt_setup', Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/mqtt_setup.py')
mqtt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mqtt)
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
            self.assertEqual(ws.async_register_command.call_count, 1)
            handler = ws.async_register_command.call_args.args[1]
            msg = {'id': 1, 'host': '10.68.69.121', 'port': 2323, 'action': 'load'}
            await handler(hass, connection, msg)
            setup.assert_not_called()
            self.assertEqual(connection.send_error.call_args.args[1], 'unauthorized')
            user.is_admin = True
            await handler(hass, connection, msg)
            self.assertNotIn('never-echo-password', str(connection.send_error.call_args))
            self.assertEqual(connection.send_error.call_args.args[1], 'mqtt_setup_failed')

    async def test_load_uses_only_read_commands_and_returns_the_actual_mac(self):
        cube = Console()
        result = await mqtt.configure_tcp('10.68.69.121', 2323, 'load', connector=cube.connect)
        self.assertEqual(cube.commands, ['qmshow', 'V', 'Rim'])
        self.assertEqual(result['mac'], MAC)
        self.assertEqual(result['broker'], '0.0.0.0')
        self.assertTrue(cube.closed)

    async def test_save_verifies_identity_before_credentials_and_reads_back(self):
        cube = Console()
        result = await mqtt.configure_tcp('10.68.69.121', 2323, 'save', expected_mac=MAC, settings={'broker': '10.68.69.5', 'port': 1883, 'username': 'mqtt-user', 'password': 'secret'}, connector=cube.connect)
        self.assertLess(cube.commands.index('Rim'), cube.commands.index('qmpasssecret'))
        self.assertEqual(cube.commands[-1], 'qmshow')
        self.assertEqual(result['broker'], '10.68.69.5')
        self.assertTrue(result['stored'])
        self.assertNotIn('secret', str(result))
        self.assertNotIn('mqtt-user', str(result))

    async def test_wrong_cube_unknown_identity_or_invalid_input_never_get_credentials(self):
        for expected, host, settings in [(None, '10.68.69.121', {}), ('00:00:00:00:00:01', '10.68.69.121', {'broker': '10.68.69.5', 'port': 1883}), (MAC, '127.0.0.1', {}), (MAC, '10.68.69.121', {'broker': '10.68.69.5', 'port': 1883, 'username': 'user\nB01'})]:
            cube = Console()
            with self.assertRaises(ValueError):
                await mqtt.configure_tcp(host, 2323, 'save', expected_mac=expected, settings=settings, connector=cube.connect)
            self.assertFalse(any(c.startswith(('qmip', 'qmport', 'qmuser', 'qmpass', 'qmsave')) for c in cube.commands))

    async def test_revoked_authorization_stops_before_writes(self):
        cube = Console()
        async def allowed(): return len(cube.commands) < 3
        with self.assertRaises(PermissionError):
            await mqtt.configure_tcp('10.68.69.121', 2323, 'save', expected_mac=MAC, settings={'broker': '10.68.69.5', 'port': 1883}, connector=cube.connect, still_allowed=allowed)
        self.assertFalse(cube.saved)
        self.assertTrue(cube.closed)

    async def test_failed_storage_readback_never_confirms_success(self):
        cube = Console()
        original = cube.write
        def write(data):
            original(data)
            if data == b'qmsave\n': cube.saved = False
        cube.write = write
        with self.assertRaises(ValueError):
            await mqtt.configure_tcp('10.68.69.121', 2323, 'save', expected_mac=MAC, settings={'broker': '10.68.69.5', 'port': 1883}, connector=cube.connect)
        self.assertTrue(cube.closed)
