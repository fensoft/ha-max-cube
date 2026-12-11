"""Stage only public documentation for GitHub Pages; keep README as its source."""
import argparse
import json
from pathlib import Path
import re
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[1]
DOCUMENTS = ('README.md', 'HACS.md', 'frontend/README.md',
             'docs/INSTALLATION.md', 'docs/TESTING.md', 'LICENSE', 'NOTICE',
             *(name for language in ('fr', 'es', 'it', 'de')
               for name in (f'docs/manual/{language}.md', f'docs/manual/INSTALLATION.{language}.md')))


def prepare(output, root=ROOT):
    output = Path(output)
    if output.exists() and any(output.iterdir()):
        raise ValueError('Documentation output must be new or empty')
    output.mkdir(parents=True, exist_ok=True)
    for name in DOCUMENTS:
        source = root / name
        target = output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        text = source.read_text(encoding='utf-8')
        if source.suffix == '.md':
            heading = re.search(r'^# (.+)$', text, re.MULTILINE)
            title = heading.group(1) if heading else source.stem
            # A permalink keeps incoming README.md links valid while making
            # the same guide the site home page, without duplicating its prose.
            front = '---\nlayout: default\ntitle: ' + json.dumps(title) + '\n'
            language = re.fullmatch(r'docs/manual/(?:INSTALLATION\.)?(fr|es|it|de)\.md', name)
            front += 'lang: ' + (language.group(1) if language else 'en') + '\n'
            if name == 'README.md':
                front += 'permalink: /\n'
            text = front + '---\n\n' + text
        target.write_text(text, encoding='utf-8', newline='\n')
    layout = output / '_layouts/default.html'
    layout.parent.mkdir(parents=True, exist_ok=True)
    copyfile(root / 'docs/site/default.html', layout)
    images = output / 'docs/images'
    images.mkdir(parents=True, exist_ok=True)
    for source in sorted((root / 'docs/images').glob('*.png')):
        copyfile(source, images / source.name)
    (output / '_config.yml').write_text(
        'title: "MAX! Cube - Direct MQTT"\n'
        'description: "Local heating control. Native Home Assistant. Direct MQTT."\n'
        'url: "https://fensoft.github.io"\n'
        'baseurl: "/ha-max-cube"\n'
        'lang: en\n'
        'theme: jekyll-theme-cayman\n'
        'plugins:\n  - jekyll-relative-links\n'
        'relative_links:\n  enabled: true\n  collections: true\n',
        encoding='utf-8', newline='\n')
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'docs/artifacts/pages-source')
    args = parser.parse_args()
    print(prepare(args.output))
