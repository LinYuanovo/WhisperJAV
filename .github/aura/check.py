"""CI uses only lightweight dependencies and a disposable preference directory."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def main():
    with tempfile.TemporaryDirectory(prefix='aura-ci-') as folder:
        env = {**os.environ, **dict.fromkeys(('HOME', 'USERPROFILE', 'APPDATA'), folder),
               'PYTHONUTF8': '1', 'PYTEST_DISABLE_PLUGIN_AUTOLOAD': '1'}
        commands = [
            [sys.executable, '-m', 'unittest', 'discover', '-s', '.github/aura', '-p', 'test_*.py'],
            [sys.executable, '-m', 'aura_gui.compatibility'],
            [sys.executable, 'tests/test_desktop_bridge.py'],
            [sys.executable, 'tests/test_aura_runtime.py'],
            [sys.executable, 'tests/test_aura_native_startup.py'],
            [sys.executable, '-m', 'pytest', '-q', '-o', 'addopts=', '--basetemp', str(Path(folder) / 'pytest'),
             '-k', 'not test_the_command_line', # Four CLI cases require the complete PyTorch environment.
             'tests/test_gui_run_summary.py', 'tests/test_gui_settings.py', 'tests/test_gui_finish_each_file_default.py'],
        ]
        for command in commands:
            subprocess.run(command, cwd=ROOT, env=env, check=True)


if __name__ == '__main__':
    main()
