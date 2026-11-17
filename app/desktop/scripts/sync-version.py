"""Synchronize desktop release metadata from the authoritative root VERSION."""
import argparse
import json
from pathlib import Path
import re


def synchronize(check=False):
    desktop = Path(__file__).resolve().parents[1]
    version = (desktop.parents[1] / 'VERSION').read_text()
    if not re.fullmatch(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\n', version):
        raise SystemExit('VERSION must contain one MAJOR.MINOR.PATCH value and a newline.')
    version = version.strip()
    changes = {}
    for name in ('package.json', 'package-lock.json', 'src-tauri/tauri.conf.json'):
        path = desktop / name
        original = path.read_text()
        data = json.loads(original)
        data['version'] = version
        if name == 'package-lock.json':
            data['packages']['']['version'] = version
        updated = json.dumps(data, indent=2, ensure_ascii=False) + '\n'
        if updated != original:
            changes[path] = updated
    for name, pattern in (
        ('src-tauri/Cargo.toml', r'(\[package\]\nname = "gitfleet-desktop"\nversion = ")[^"]+("\n)'),
        ('src-tauri/Cargo.lock', r'(\[\[package\]\]\nname = "gitfleet-desktop"\nversion = ")[^"]+("\n)'),
    ):
        path = desktop / name
        original = path.read_text()
        updated, count = re.subn(pattern, lambda match: match[1] + version + match[2], original)
        if count != 1:
            raise SystemExit(f'Expected exactly one desktop package version in {path}.')
        if updated != original:
            changes[path] = updated
    if check and changes:
        raise SystemExit('Desktop version metadata differs from VERSION. Run npm run version:sync.\n' + '\n'.join(str(path) for path in changes))
    for path, updated in changes.items():
        path.write_text(updated)
    print(f'Desktop version {version}: {"verified" if check else "synchronized"}.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    synchronize(parser.parse_args().check)
