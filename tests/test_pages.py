"""Keep the Pages artifact limited to public documentation."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prepare_pages', ROOT / 'scripts/prepare-pages.py')
pages = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages)


class PagesTests(unittest.TestCase):
    def test_only_public_docs_and_images_are_staged_with_the_readme_as_home(self):
        with TemporaryDirectory() as folder:
            output = pages.prepare(Path(folder) / 'source')
            guide = (output / 'README.md').read_text(encoding='utf-8')
            self.assertIn('permalink: /\n', guide)
            self.assertIn('# MAX! Cube - Direct MQTT', guide)
            for name in pages.DOCUMENTS:
                self.assertTrue((output / name).is_file(), name)
            screenshots = list((ROOT / 'docs/images').glob('*.png'))
            self.assertEqual(len(list((output / 'docs/images').glob('*.png'))), len(screenshots))
            for source in screenshots:
                self.assertEqual((output / 'docs/images' / source.name).read_bytes(), source.read_bytes())
            self.assertFalse((output / 'custom_components').exists())
            self.assertFalse((output / 'tests').exists())
            self.assertFalse((output / 'docs/artifacts').exists())
            with self.assertRaises(ValueError):
                pages.prepare(output)
