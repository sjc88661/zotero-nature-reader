"""Build the reader and bridge from their public add-on directories."""
import json
from pathlib import Path
import subprocess
from xml.etree import ElementTree
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'


def build(folder, name):
    addon = ROOT / folder
    version = json.loads((addon / 'manifest.json').read_text(encoding='utf-8'))['version']
    files = {}
    for source in sorted(addon.rglob('*')):
        if source.is_symlink():
            raise RuntimeError(f'Unexpected symbolic link: {source}')
        if not source.is_file() or source.suffix not in {'.js', '.xhtml', '.css', '.json'}:
            continue
        if source.suffix == '.json' and source.name != 'manifest.json':
            continue
        relative = source.relative_to(addon)
        if any(part.startswith('.') for part in relative.parts):
            continue
        if source.suffix == '.js':
            subprocess.run(['node', '--check', str(source)], check=True)
        files[relative.as_posix()] = source.read_bytes()
    if 'bootstrap.js' not in files:
        raise RuntimeError('Missing bootstrap.js')
    for filename, data in files.items():
        if not filename.endswith('.xhtml'):
            continue
        for element in ElementTree.fromstring(data).iter():
            for field in ('href', 'src'):
                uri = element.get(field, '')
                if uri.startswith('chrome://') and '/content/' in uri:
                    target = 'content/' + uri.split('/content/', 1)[1].split('?')[0]
                    if target not in files:
                        raise RuntimeError(f'Missing resource {target} referenced by {filename}')
    DIST.mkdir(exist_ok=True)
    package = DIST / f'{name}-{version}.xpi'
    with ZipFile(package, 'w') as archive:
        for filename, data in files.items():
            entry = ZipInfo(filename)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(package) as archive:
        if archive.testzip() or set(archive.namelist()) != set(files):
            raise RuntimeError(f'Invalid archive: {package}')
    print(package.relative_to(ROOT))


if __name__ == '__main__':
    build('addon', 'zotero-nature-reader')
    build('bridge/addon', 'obsidian-literature-bridge')
