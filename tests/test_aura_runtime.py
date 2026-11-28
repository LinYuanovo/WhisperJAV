"""Windows launch regression with real lightweight processes, never ASR or media."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from aura_gui import runtime


# The fixture package exercises the real relaunch function before its fake GUI.
# Its CLI starts a spawn worker which executes the exact stdio repair from main.py.
# Child stdout/stderr travel through the same pipes as the GUI's real CLI jobs.
FIXTURE = r'''
import ctypes, io, json, multiprocessing as mp, os, pathlib, subprocess, sys, time
from aura_gui.runtime import relaunch_with_hidden_console
folder = pathlib.Path(os.environ['AURA_RUNTIME_FIXTURE'])

def console():
    hwnd = ctypes.windll.kernel32.GetConsoleWindow()
    return {'attached': bool(hwnd), 'visible': bool(ctypes.windll.user32.IsWindowVisible(hwnd)),
            'python': pathlib.Path(sys.executable).name, 'pid': os.getpid()}

def worker():
    import io
    try:
        exec((folder / 'fix_stdout.py').read_text(encoding='utf-8'), globals())
        fix_stdout()
    except Exception as exc:
        (folder / 'failure.json').write_text(json.dumps({'type': type(exc).__name__, 'errno': exc.errno}))
        raise
    (folder / 'worker.json').write_text(json.dumps(console()))
    print('WORKER_STDOUT', flush=True)
    print('WORKER_STDERR', file=sys.stderr, flush=True)
    if os.environ.get('AURA_RUNTIME_ERROR') == '1': raise RuntimeError('FIXTURE_WORKER_FAILURE')
    if os.environ.get('AURA_RUNTIME_WAIT') == '1': time.sleep(45)

def cli():
    print('CLI_STDOUT', flush=True)
    p = mp.get_context('spawn').Process(target=worker)
    p.start()
    p.join(50)
    if p.is_alive(): p.kill(); p.join()
    print('WORKER_EXIT=' + str(p.exitcode), flush=True)
    return p.exitcode

def gui():
    # No flags here: mirror upstream GUI launches (stdout pipe + merged stderr).
    p = subprocess.Popen([sys.executable, '-X', 'utf8', '-m', 'aura_gui', '--cli'],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         encoding='utf-8', errors='replace')
    (folder / 'cli.json').write_text(json.dumps({'pid': p.pid}))
    output, _ = p.communicate(timeout=60)
    # A representative external console tool, launched like ffprobe / nvidia-smi.
    external = subprocess.run([sys.executable, '-c',
        'import ctypes,json; h=ctypes.windll.kernel32.GetConsoleWindow(); print(json.dumps(dict(attached=bool(h),visible=bool(ctypes.windll.user32.IsWindowVisible(h)))))'],
        capture_output=True, text=True, check=True)
    result = {'gui': console(), 'exit': p.returncode, 'output': output, 'tool': json.loads(external.stdout)}
    (folder / 'result.json').write_text(json.dumps(result))

def main():
    if '--cli' in sys.argv: sys.exit(cli())
    if os.environ.get('AURA_RUNTIME_LEGACY') != '1' and relaunch_with_hidden_console(): sys.exit(0)
    (folder / 'gui.json').write_text(json.dumps(console()))
    gui()
'''


class AuraRuntimeTests(unittest.TestCase):
    def test_non_windows_does_not_relaunch(self):
        with patch.object(sys, 'platform', 'linux'), patch.object(subprocess, 'Popen') as launch:
            self.assertFalse(runtime.relaunch_with_hidden_console())
        launch.assert_not_called()

    def test_handoff_returns_before_gui_imports(self):
        from aura_gui.__main__ import main
        with patch.object(runtime, 'relaunch_with_hidden_console', return_value=True):
            self.assertEqual(main(), 0)

    @unittest.skipUnless(sys.platform == 'win32', 'Windows launch flags')
    def test_pythonw_launch_uses_sibling_console_python_and_preserves_isolation(self):
        import ctypes
        from ctypes import wintypes
        from types import SimpleNamespace
        with patch.object(sys, 'executable', r'C:\fixture\pythonw.exe'), \
             patch.object(sys, 'flags', SimpleNamespace(isolated=1)), \
             patch.object(Path, 'is_file', return_value=True), patch.object(subprocess, 'Popen') as launch:
            self.assertTrue(runtime.relaunch_with_hidden_console())
        args, kwargs = launch.call_args
        self.assertEqual(args[0], [r'C:\fixture\python.exe', '-I', '-X', 'utf8', '-m', 'aura_gui'])
        self.assertEqual(kwargs['creationflags'], subprocess.CREATE_NEW_CONSOLE)
        self.assertEqual(kwargs['startupinfo'].wShowWindow, subprocess.SW_HIDE)

    @unittest.skipUnless(sys.platform == 'win32', 'Windows console / spawn regression')
    def test_real_pythonw_handoff_workers_logs_tools_and_cancellation(self):
        import ast
        import psutil
        from whisperjav.utils.process_manager import terminate_process_tree
        pythonw = Path(sys.executable).with_name('pythonw.exe')
        # venvs / standalone CI Python both ship pythonw alongside python.
        self.assertTrue(pythonw.is_file())
        source = (ROOT / 'whisperjav/main.py').read_text(encoding='utf-8-sig')
        repair = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == 'fix_stdout')
        for mode in ('legacy', 'fixed', 'error', 'cancel'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory(prefix='aura-runtime-') as folder:
                base = Path(folder)
                package = base / 'aura_gui'
                package.mkdir()
                (package / '__init__.py').write_text('')
                (package / 'jobs.py').write_text(FIXTURE, encoding='utf-8')
                (package / '__main__.py').write_text('from .jobs import main\nmain()\n', encoding='utf-8')
                (package / 'runtime.py').write_text(Path(runtime.__file__).read_text(), encoding='utf-8')
                (base / 'fix_stdout.py').write_text(ast.get_source_segment(source, repair), encoding='utf-8')
                env = {**os.environ, 'AURA_RUNTIME_FIXTURE': folder, 'PYTHONUTF8': '1',
                       'AURA_RUNTIME_LEGACY': '1' if mode == 'legacy' else '0',
                       'AURA_RUNTIME_ERROR': '1' if mode == 'error' else '0',
                       'AURA_RUNTIME_WAIT': '1' if mode == 'cancel' else '0'}
                # Recreate a desktop shortcut: no console and no inherited stdio.
                with subprocess.Popen([str(pythonw), '-m', 'aura_gui'], cwd=folder, env=env,
                                      creationflags=subprocess.DETACHED_PROCESS) as launcher:
                    identities = []
                    try:
                        target = base / ('worker.json' if mode == 'cancel' else 'result.json')
                        deadline = time.monotonic() + 20
                        while not target.is_file() and time.monotonic() < deadline:
                            time.sleep(.05)
                        self.assertTrue(target.is_file(), f'{mode}: fixture did not finish')
                        gui = json.loads((base / 'gui.json').read_text())
                        gui_process = psutil.Process(gui['pid']) if psutil.pid_exists(gui['pid']) else None
                        if gui_process: identities.append(gui_process)
                        if mode == 'legacy':
                            failure = json.loads((base / 'failure.json').read_text())
                            self.assertEqual(failure, {'type': 'OSError', 'errno': 9})
                            result = json.loads(target.read_text())
                            self.assertEqual(result['exit'], 1)
                            self.assertNotIn('WORKER_STDOUT', result['output'])
                        else:
                            worker = json.loads((base / 'worker.json').read_text())
                            for process in (gui, worker):
                                self.assertTrue(process['attached'])
                                self.assertFalse(process['visible'])
                                self.assertEqual(process['python'].lower(), 'python.exe')
                            if mode == 'cancel':
                                cli = json.loads((base / 'cli.json').read_text())
                                worker_process = psutil.Process(worker['pid'])
                                identities.append(worker_process)
                                stopped = terminate_process_tree(cli['pid'], timeout=2)
                                self.assertTrue(stopped['success'], stopped)
                                self.assertFalse(worker_process.is_running())
                            else:
                                result = json.loads(target.read_text())
                                self.assertEqual(result['exit'], 1 if mode == 'error' else 0)
                                for marker in ('CLI_STDOUT', 'WORKER_STDOUT', 'WORKER_STDERR'):
                                    self.assertIn(marker, result['output'])
                                if mode == 'error': self.assertIn('RuntimeError: FIXTURE_WORKER_FAILURE', result['output'])
                                else: self.assertIn('WORKER_EXIT=0', result['output'])
                                self.assertEqual(result['tool'], {'attached': True, 'visible': False})
                    finally:
                        # Fixture identities only, never enumerate or stop real application processes.
                        gui_file = base / 'gui.json'
                        if not identities and gui_file.is_file():
                            try: identities.append(psutil.Process(json.loads(gui_file.read_text())['pid']))
                            except psutil.NoSuchProcess: pass
                        for process in identities:
                            if process.is_running():
                                terminate_process_tree(process.pid, timeout=2)
                        if launcher.poll() is None:
                            terminate_process_tree(launcher.pid, timeout=2)
                        launcher.wait(timeout=5)


if __name__ == '__main__':
    unittest.main(verbosity=2)
