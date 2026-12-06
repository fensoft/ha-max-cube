"""Pure runtime rules: no HA installation, sockets or physical commands."""
import importlib.util
from pathlib import Path
import unittest

PATH = Path(__file__).resolve().parents[1] / 'custom_components/local_max_cube/runtime_models.py'
spec = importlib.util.spec_from_file_location('max_runtime_models', PATH)
models = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models)


class DemandTests(unittest.TestCase):
    def device(self, valve=20, report=1000, available=True):
        return {'address': 'ABCDEF', 'room_id': 'office', 'room_name': 'Office',
                'valve_position': valve, 'report_at': report, 'available': available}

    def test_hysteresis_delay_and_stale_coverage(self):
        demand = models.HeatingDemand({'delay_seconds': 10, 'stale_seconds': 60})
        self.assertIsNone(demand.update([self.device()], 1000)[0]['demand'])
        self.assertTrue(demand.update([self.device()], 1010)[0]['demand'])
        self.assertTrue(demand.update([self.device(7)], 1011)[0]['demand'])
        self.assertTrue(demand.update([self.device(3)], 1012)[0]['demand'])
        self.assertFalse(demand.update([self.device(3)], 1022)[0]['demand'])
        room = demand.update([self.device()], 1061)[0]
        self.assertIsNone(room['demand'])
        self.assertEqual(room['known'], 0)
        self.assertIsNone(demand.update([self.device(report=1062)], 1062)[0]['demand'])

    def test_unknown_or_offline_member_is_unavailable_not_off(self):
        demand = models.HeatingDemand({'delay_seconds': 0})
        other = {**self.device(None), 'address': '123ABC'}
        room = demand.update([self.device(), other], 1000)[0]
        self.assertTrue(room['demand'])
        self.assertEqual((room['known'], room['total']), (1, 2))
        self.assertIsNone(demand.update([self.device(0), other], 1000)[0]['demand'])
        self.assertIsNone(demand.update([self.device(0, available=False)], 1001)[0]['demand'])

    def wall(self, current=19, target=21, report=1000, available=True):
        return {**self.device(report=report, available=available), 'address': 'WALL01',
                'role': 'wall', 'current_temperature': current, 'target_temperature': target}

    def test_wall_priority_ignores_missing_radiator_for_demand_not_coverage(self):
        demand = models.HeatingDemand({'delay_seconds': 0})
        room = demand.update([self.wall(), self.device(None, available=False)], 1000)[0]
        self.assertTrue(room['demand'])
        self.assertEqual(room['source'], 'wall_thermostat')
        self.assertEqual((room['known'], room['total']), (0, 1))
        self.assertIn('Device unavailable', room['warnings'])
        room = demand.update([self.wall(current=22), self.device(100)], 1001)[0]
        self.assertFalse(room['demand'])

    def test_wall_temperature_hysteresis_delay_and_fallback(self):
        demand = models.HeatingDemand({'delay_seconds': 10, 'stale_seconds': 60})
        self.assertIsNone(demand.update([self.wall(current=20.7)], 1000)[0]['demand'])
        self.assertTrue(demand.update([self.wall(current=20.7)], 1010)[0]['demand'])
        self.assertTrue(demand.update([self.wall(current=20.9)], 1011)[0]['demand'])
        self.assertTrue(demand.update([self.wall(current=21)], 1012)[0]['demand'])
        self.assertFalse(demand.update([self.wall(current=21)], 1022)[0]['demand'])
        room = demand.update([self.wall(report=900), self.device(25, report=1023)], 1023)[0]
        self.assertEqual(room['source'], 'valves')
        self.assertIsNone(room['demand'])
        self.assertTrue(demand.update([self.wall(report=900), self.device(25, report=1033)], 1033)[0]['demand'])

    def test_missing_wall_values_never_mean_zero_or_off(self):
        demand = models.HeatingDemand({'delay_seconds': 0})
        for wall in [self.wall(current=None), self.wall(target=None), self.wall(available=False)]:
            self.assertIsNone(demand.update([wall], 1000)[0]['demand'])
        room = demand.update([{**self.wall(), 'mode': 'off'}], 1000)[0]
        self.assertFalse(room['demand'])

    def test_partial_coverage_invalidates_previous_off_during_on_debounce(self):
        demand = models.HeatingDemand({'delay_seconds': 10})
        first, second = self.device(0), {**self.device(0), 'address': '123ABC'}
        demand.update([first, second], 1000)
        self.assertFalse(demand.update([first, second], 1010)[0]['demand'])
        missing = {**second, 'available': False}
        self.assertIsNone(demand.update([self.device(20), missing], 1011)[0]['demand'])
        self.assertTrue(demand.update([self.device(20), missing], 1021)[0]['demand'])

    def test_settings_validate_and_max_aggregate(self):
        for value in [{'off_threshold': 20, 'on_threshold': 10}, {'delay_seconds': -1},
                      {'on_threshold': True}, {'stale_seconds': 100000}, {'unexpected': 1}]:
            with self.assertRaises(ValueError):
                models.demand_settings(value)
        demand = models.HeatingDemand({'delay_seconds': 0})
        devices = [self.device(0), {**self.device(30), 'address': '123ABC'}]
        self.assertEqual(demand.update(devices, 1000)[0]['valve_opening'], 30)
        self.assertTrue(demand.update(devices, 1000)[0]['demand'])


class JournalTests(unittest.TestCase):
    def test_exact_native_commands_and_retained_ack_does_not_complete_request(self):
        journal = models.CommandJournal()
        for suffix, command in [('link/set', 'link'), ('group_id/set', 'group_id'),
                                ('comfort_temp/set', 'comfort_temp'), ('factory_reset/set', 'factory_reset')]:
            journal.requested('ABCDEF', suffix, 'secret-password', 1000)
            self.assertEqual(journal.entries[0]['command'], command)
        journal.requested('ABCDEF', 'set', '20', 1001)
        journal.observe('ABCDEF', {'command_sequence': 1, 'command': 'set_temperature',
                                   'command_status': 'acknowledged'}, 1002, live=False)
        self.assertEqual(journal.entries[0]['status'], 'requested')
    def test_retained_bootstrap_does_not_invent_a_new_command(self):
        journal = models.CommandJournal(limit=3)
        attrs = {'command_sequence': 8, 'command': 'set_temperature', 'command_status': 'acknowledged'}
        journal.observe('ABCDEF', attrs, 1000, live=False)
        self.assertEqual(journal.entries, [])
        journal.requested('ABCDEF', 'set', '21', 1001)
        journal.observe('ABCDEF', {**attrs, 'command_sequence': 9, 'command_status': 'pending'}, 1002)
        journal.observe('ABCDEF', {**attrs, 'command_sequence': 9}, 1003)
        self.assertEqual(len(journal.entries), 1)
        self.assertEqual(journal.entries[0]['status'], 'acknowledged')
        journal.observe('ABCDEF', {**attrs, 'command_sequence': 9, 'command_status': 'confirmed',
                                    'command_confirmation': 'radio_value'}, 1004)
        self.assertEqual(journal.entries[0]['status'], 'confirmed')

    def test_bounded_and_no_arbitrary_payload_or_false_confirmation(self):
        journal = models.CommandJournal(limit=3)
        journal.requested('ABCDEF', 'password/set', 'secret-password', 1000)
        journal.requested('ABCDEF', 'name/set', 'secret-password', 1000)
        self.assertNotIn('secret-password', str(journal.entries))
        for n in range(7):
            journal.requested('ABCDEF', 'set', str(18 + n / 2), 1001 + n)
        self.assertLessEqual(len(journal.entries), 3)
        journal.observe('ABCDEF', {'command_sequence': 1, 'command': 'set_temperature',
                                   'command_status': 'confirmed'}, 1008)
        self.assertNotEqual(journal.entries[0]['status'], 'confirmed')


if __name__ == '__main__':
    unittest.main()
