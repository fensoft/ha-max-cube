"""Exercise the manual package builder in a throwaway minimal repository."""
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile


class PackageTests(unittest.TestCase):
    def test_manual_install_zip_contains_native_update_and_recovery_modules(self):
        root = Path(__file__).resolve().parents[1]
        with TemporaryDirectory() as folder:
            target = Path(folder)
            scripts = target / 'scripts'
            scripts.mkdir()
            shutil.copyfile(root / 'scripts/package-integration.py', scripts / 'package-integration.py')
            component = target / 'custom_components/local_max_cube'
            assets = component / 'frontend'
            assets.mkdir(parents=True)
            (component / 'translations').mkdir()
            for name in ('__init__.py', 'const.py', 'config_flow.py', 'firmware.py', 'mqtt_setup.py', 'mqtt_provisioning.py',
                         'update.py', 'recovery.py', 'manifest.json', 'strings.json',
                         'runtime.py', 'runtime_models.py', 'backup.py', 'backup_store.py',
                         'sensor.py', 'binary_sensor.py', 'room_entities.py', 'thermal.py', 'thermal_runtime.py',
                         'thermal_measurements.py', 'decision.py', 'backup_discovery.py'):
                (component / name).write_text('fixture')
            (component / 'brand').mkdir()
            (component / 'brand/icon.png').write_bytes(b'icon-fixture')
            (component / 'brand/icon@2x.png').write_bytes(b'icon-hdpi-fixture')
            (assets / 'app.js').write_bytes(b'fixture')
            (assets / 'SHA256SUMS').write_text(sha256(b'fixture').hexdigest() + '  app.js\n')
            subprocess.run([sys.executable, str(scripts / 'package-integration.py')], check=True, capture_output=True)
            with ZipFile(target / 'docs/artifacts/local-max-cube-integration.zip') as archive:
                self.assertIn('custom_components/local_max_cube/update.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/recovery.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/thermal.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/thermal_runtime.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/thermal_measurements.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/decision.py', archive.namelist())
                self.assertIn('custom_components/local_max_cube/backup_discovery.py', archive.namelist())
                self.assertEqual(archive.read('custom_components/local_max_cube/brand/icon.png'), b'icon-fixture')
                self.assertEqual(archive.read('custom_components/local_max_cube/brand/icon@2x.png'), b'icon-hdpi-fixture')
