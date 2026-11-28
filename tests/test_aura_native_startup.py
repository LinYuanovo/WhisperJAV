"""Actual WebView2 visibility after a hidden-console launch; no media or models."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


def probe(result_path):
    import ctypes
    import threading
    import time
    from ctypes import wintypes
    sys.path.insert(0, str(ROOT))
    from aura_gui.runtime import relaunch_with_hidden_console

    assert not relaunch_with_hidden_console(), 'Fixture already owns a hidden console'
    import webview
    user32 = ctypes.windll.user32
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    window = webview.create_window('Aura startup verification',
                                  html='<html><body>Startup verification</body></html>',
                                  width=480, height=320)

    def verify():
        try:
            loaded = window.events.loaded.wait(15)
            # Native visibility is essential: pywebview can report shown/loaded
            # while STARTUPINFO has actually hidden the window.
            deadline = time.monotonic() + 3
            visible = False
            while window.native is not None and time.monotonic() < deadline:
                visible = bool(user32.IsWindowVisible(window.native.Handle.ToInt64()))
                if visible:
                    break
                time.sleep(.05)
            console = ctypes.windll.kernel32.GetConsoleWindow()
            result = {'loaded': loaded, 'window_visible': visible,
                      'console_attached': bool(console),
                      'console_visible': bool(user32.IsWindowVisible(console))}
            Path(result_path).write_text(json.dumps(result), encoding='utf-8')
        finally:
            window.destroy()

    threading.Thread(target=verify, daemon=True).start()
    webview.start(private_mode=True, gui='edgechromium')


@unittest.skipUnless(sys.platform == 'win32', 'Windows WebView2 startup')
class NativeStartupTests(unittest.TestCase):
    def test_hidden_console_keeps_real_webview_visible(self):
        with tempfile.TemporaryDirectory(prefix='aura-native-startup-') as folder:
            result_path = Path(folder) / 'result.json'
            startup = subprocess.STARTUPINFO(dwFlags=subprocess.STARTF_USESHOWWINDOW,
                                             wShowWindow=subprocess.SW_HIDE)
            result = subprocess.run([sys.executable, '-I', '-X', 'utf8', str(Path(__file__).resolve()),
                                     '--probe', str(result_path)],
                                    startupinfo=startup, creationflags=subprocess.CREATE_NEW_CONSOLE,
                                    capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=25)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertTrue(result_path.is_file(), result.stdout + result.stderr)
            self.assertEqual(json.loads(result_path.read_text()),
                             {'loaded': True, 'window_visible': True,
                              'console_attached': True, 'console_visible': False})


if __name__ == '__main__':
    if '--probe' in sys.argv:
        probe(sys.argv[sys.argv.index('--probe') + 1])
    else:
        unittest.main(verbosity=2)
