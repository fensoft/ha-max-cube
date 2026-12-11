"""Keep the Pages artifact limited to public documentation."""
import importlib.util
import re
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('prepare_pages', ROOT / 'scripts/prepare-pages.py')
pages = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages)


class PagesTests(unittest.TestCase):
    def test_translated_manuals_keep_all_sections_images_and_local_links(self):
        english = (ROOT / 'README.md').read_text(encoding='utf-8')
        headings = re.findall(r'^#{2,6} (.+)$', english, re.MULTILINE)
        anchors = [re.sub(r'[^\w\- ]', '', title.lower()).replace(' ', '-') for title in headings]
        images = re.findall(r'!\[[^]]*\]\(([^)]+)\)', english)
        for language in ('fr', 'es', 'it', 'de'):
            path = ROOT / f'docs/manual/{language}.md'
            text = path.read_text(encoding='utf-8')
            with self.subTest(language=language):
                for anchor in anchors:
                    self.assertIn(f'id="{anchor}"', text, f'{language}: section {anchor}')
                self.assertEqual(len(re.findall(r'^#{2,6} ', text, re.MULTILINE)), len(headings))
                for image in images:
                    self.assertIn(Path(image).name, text)
                for token in ('max/#', 'homeassistant/#', 'localhost', 'core-mosquitto',
                              '/overview', '/maintenance', 'switch', 'input_boolean',
                              'weather', 'temperature', 'temperature_unit', 'B01', '.bin'):
                    self.assertIn('`' + token + '`', text, f'{language}: literal protocol token {token}')
                for name in (language + '.md', 'INSTALLATION.' + language + '.md'):
                    document = ROOT / 'docs/manual' / name
                    for target in re.findall(r'\]\(([^)]+)\)', document.read_text(encoding='utf-8')):
                        if target.startswith(('https://', 'http://', '#')):
                            continue
                        target, _, fragment = target.partition('#')
                        destination = document.parent / target
                        self.assertTrue(destination.is_file(), f'{document}: {target}')
                        if fragment and destination.suffix == '.md':
                            linked = destination.read_text(encoding='utf-8')
                            ids = set(re.findall(r'<a id="([^"]+)"', linked))
                            ids.update(re.sub(r'[^\w\- ]', '', title.lower()).replace(' ', '-')
                                       for title in re.findall(r'^#{1,6} (.+)$', linked, re.MULTILINE))
                            self.assertIn(fragment, ids, f'{document}: {target}#{fragment}')
                self.assertNotRegex(text, r'10\.68\.69\.|ha\.fensoft\.info|Use Home Assistant MQTT settings')

    def test_requested_languages_are_staged_with_explicit_page_language(self):
        with TemporaryDirectory() as folder:
            output = pages.prepare(Path(folder) / 'source')
            self.assertTrue('lang: en\n' in (output / 'README.md').read_text(encoding='utf-8'), 'English page language metadata')
            for language in ('fr', 'es', 'it', 'de'):
                for name in (f'docs/manual/{language}.md', f'docs/manual/INSTALLATION.{language}.md'):
                    with self.subTest(name=name):
                        self.assertTrue((output / name).is_file(), name)
                        self.assertIn(f'lang: {language}\n', (output / name).read_text(encoding='utf-8'))
            layout = (output / '_layouts/default.html').read_text(encoding='utf-8')
            self.assertIn('page.lang', layout)
            for language in ('en', 'fr', 'es', 'it', 'de'):
                self.assertIn(f'hreflang="{language}"', layout)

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
