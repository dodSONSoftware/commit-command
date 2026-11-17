"""Version synchronization must preserve dependencies and fail without partial edits."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class VersionSyncTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.desktop = self.root / 'app' / 'desktop'
        source = Path(__file__).resolve().parents[1]
        for name in ('scripts/sync-version.py', 'package.json', 'package-lock.json',
                     'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json'):
            target = self.desktop / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source / name, target)
        self.script = self.desktop / 'scripts' / 'sync-version.py'

    def run_sync(self, *args):
        return subprocess.run([sys.executable, str(self.script), *args], capture_output=True, text=True)

    def snapshot(self):
        return {str(path.relative_to(self.desktop)): path.read_bytes()
                for path in self.desktop.rglob('*') if path.is_file()}

    def test_drift_is_read_only_until_sync_and_preserves_dependencies(self):
        (self.root / 'VERSION').write_text('7.8.9\n')
        before = self.snapshot()
        self.assertNotEqual(self.run_sync('--check').returncode, 0)
        self.assertEqual(before, self.snapshot())
        self.assertEqual(self.run_sync().returncode, 0)
        self.assertEqual(self.run_sync('--check').returncode, 0)
        for name in ('package.json', 'package-lock.json', 'src-tauri/tauri.conf.json'):
            self.assertEqual(json.loads((self.desktop / name).read_text())['version'], '7.8.9')
        old = json.loads(before['package-lock.json'])
        new = json.loads((self.desktop / 'package-lock.json').read_text())
        for name, package in old['packages'].items():
            if name:
                self.assertEqual(package, new['packages'][name])
        expected_lock = before['src-tauri/Cargo.lock'].decode()
        old_version = json.loads(before['package.json'])['version']
        expected_lock = expected_lock.replace(f'name = "gitfleet-desktop"\nversion = "{old_version}"',
                                              'name = "gitfleet-desktop"\nversion = "7.8.9"')
        self.assertEqual(expected_lock, (self.desktop / 'src-tauri/Cargo.lock').read_text())

    def test_invalid_version_never_changes_metadata(self):
        before = self.snapshot()
        for version in ('0.6', 'v0.6.0\n', '0.6.0', '01.6.0\n'):
            (self.root / 'VERSION').write_text(version)
            self.assertNotEqual(self.run_sync().returncode, 0)
            self.assertEqual(before, self.snapshot())


if __name__ == '__main__':
    unittest.main()
