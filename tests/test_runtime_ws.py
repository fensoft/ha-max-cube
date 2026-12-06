"""Administrative boundary and response shape of runtime WebSocket commands."""
import importlib
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch
from test_integration import module


class WebSocketTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.runtime_module = importlib.import_module('custom_components.local_max_cube.runtime')
        self.registered = {}

        def schema(value):
            def decorate(function):
                function.ws_type = value['type']
                return function
            return decorate

        websocket = SimpleNamespace(websocket_command=schema, async_response=lambda f: f,
            async_register_command=lambda hass, fn: self.registered.__setitem__(fn.ws_type, fn))
        components = importlib.import_module('homeassistant.components')
        self.patch = patch.object(components, 'websocket_api', websocket, create=True)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.vol = patch.dict('sys.modules', {'voluptuous': SimpleNamespace(Required=lambda key: key)})
        self.vol.start()
        self.addCleanup(self.vol.stop)
        self.backups = SimpleNamespace(async_list=AsyncMock(return_value=[{'id': 'one'}]),
            async_get=AsyncMock(return_value={'format': 'snapshot'}),
            async_restore=AsyncMock(return_value={'status': 'running'}))
        coordinator = SimpleNamespace(_stopped=False, backups=self.backups)
        self.state = {'coordinator': coordinator}
        self.runtime_module.async_register_runtime(SimpleNamespace(), self.state)

    async def invoke(self, suffix, admin=True, **kwargs):
        connection = SimpleNamespace(user=SimpleNamespace(is_admin=admin),
            send_result=Mock(), send_error=Mock())
        await self.registered['local_max_cube/' + suffix](SimpleNamespace(), connection, {'id': 5, **kwargs})
        return connection

    async def test_list_and_get_match_frontend_wrappers(self):
        connection = await self.invoke('backup/list')
        connection.send_result.assert_called_once_with(5, {'backups': [{'id': 'one'}]})
        connection = await self.invoke('backup/get', backup_id='one')
        connection.send_result.assert_called_once_with(5, {'snapshot': {'format': 'snapshot'}})

    async def test_decision_is_admin_only_and_returns_current_state(self):
        decision = {'settings': {'enabled': False, 'entity_id': '', 'rooms': []}, 'status': 'disabled'}
        configure = Mock(return_value=decision)
        self.state['coordinator'].configure_decision = configure
        denied = await self.invoke('decision/configure', admin=False, settings={'enabled': True})
        denied.send_error.assert_called_once()
        configure.assert_not_called()
        connection = await self.invoke('decision/configure', settings={'enabled': False})
        configure.assert_called_once_with({'enabled': False})
        connection.send_result.assert_called_once_with(5, decision)

    async def test_thermal_configuration_is_admin_only(self):
        configure = Mock(return_value={'settings': {'enabled': False}, 'rooms': []})
        self.state['coordinator'].configure_thermal = configure
        denied = await self.invoke('thermal/configure', admin=False, settings={'enabled': True})
        denied.send_error.assert_called_once()
        configure.assert_not_called()
        allowed = await self.invoke('thermal/configure', settings={'enabled': False})
        configure.assert_called_once_with({'enabled': False})
        allowed.send_result.assert_called_once_with(5, configure.return_value)

    async def test_restore_requires_admin_and_explicit_true(self):
        connection = await self.invoke('backup/restore', admin=False, token='one', confirm=True)
        connection.send_error.assert_called_once()
        connection = await self.invoke('backup/restore', token='one', confirm=False)
        connection.send_error.assert_called_once()
        self.backups.async_restore.assert_not_awaited()
        await self.invoke('backup/restore', token='one', confirm=True)
        self.backups.async_restore.assert_awaited_once_with('one')


if __name__ == '__main__':
    unittest.main()
