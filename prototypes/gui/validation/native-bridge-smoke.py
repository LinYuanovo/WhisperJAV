"""Open an isolated WebView2 window and verify calls from the actual React page."""
import os
from pathlib import Path
import sys
import tempfile
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

with tempfile.TemporaryDirectory(prefix='aura-native-') as folder:
    import webview
    from aura_gui.api import DesktopAPI
    from aura_gui.__main__ import bind_dom_events

    ready = threading.Event()
    calls = set()

    class SmokeAPI(DesktopAPI):
        def get_desktop_workspace(self):
            return {}

        def select_files(self):
            sample = Path(folder) / 'sample.wav'
            sample.write_bytes(b'fixture')
            return {'success': True, 'paths': [str(sample)]}

        def get_ui_language(self):
            return {'success': True, 'language': 'zh-CN'}

        def list_presets(self):
            return {'success': True, 'presets': []}

        def get_byop_preferences(self):
            return {}

        def get_speech_segmenter_backends(self):
            return {'success': True, 'backends': []}

        def get_speech_enhancer_backends(self):
            return {'success': True, 'backends': []}

        def get_crispasr_status(self, *args, **kwargs):
            return {'success': True, 'lines': [], 'runtime': {}}

        def check_for_updates(self, force=False):
            return {'success': True, 'update_available': False}

        def detect_ollama(self):
            return {'success': False, 'error': 'isolated validation'}

        def save_translation_tab_state(self, *args, **kwargs):
            return {'success': True}

        def save_desktop_workspace(self, *args, **kwargs):
            return {'success': True}

        def save_gui_settings(self, *args, **kwargs):
            return {'success': True}

        def get_gui_settings(self):
            from whisperjav.settings.gui_settings import DEFAULT_GUI_SETTINGS
            return {'success': True, 'settings': {camel: DEFAULT_GUI_SETTINGS[snake] for snake, camel in self._GUI_SETTINGS_MAP.items() if snake in DEFAULT_GUI_SETTINGS}}

        def get_translation_settings(self):
            return {'success': True, 'settings': {'provider': 'ollama', 'targetLang': 'english', 'tone': 'standard'}}

        def get_translation_tab_state(self):
            return {'success': True, 'state': {}}

        def get_desktop_catalog(self):
            result = super().get_desktop_catalog()
            calls.add('catalog')
            return result

        def get_desktop_snapshot(self, after=0):
            result = super().get_desktop_snapshot(after)
            calls.add('snapshot')
            if 'catalog' in calls:
                ready.set()
            return result

        def get_desktop_pass_schema(self, config):
            result = super().get_desktop_pass_schema(config)
            if result.get('success'):
                calls.add('schema')
            return result

    webview.settings['OPEN_DEVTOOLS_IN_DEBUG'] = False
    interactive = '--interactive' in sys.argv
    if interactive:
        webview.settings['REMOTE_DEBUGGING_PORT'] = 9224
    api = SmokeAPI()
    window = None
    def verify():
        print('Renderer:', webview.guilib.renderer, flush=True)
        bind_dom_events(window)
        if interactive:
            threading.Event().wait(60)
        else:
            ready.wait(25)
        print('Bridge calls:', sorted(calls))
        window.destroy()
    if '--launcher' in sys.argv:
        from unittest.mock import patch
        from aura_gui.__main__ import main
        create_window, start = webview.create_window, webview.start
        def create(*args, **kwargs):
            global window
            # Exercise the production launcher with the current dev assets and isolated API.
            window = create_window(args[0], 'http://127.0.0.1:5178/desktop.html', **kwargs)
            return window
        def run(func, **kwargs):
            def ready_and_verify():
                func()
                verify()
            return start(ready_and_verify, private_mode=True, storage_path=folder, gui='edgechromium', debug=True)
        with patch('aura_gui.api.DesktopAPI', return_value=api), patch('webview.create_window', side_effect=create), patch('webview.start', side_effect=run):
            main()
    else:
        window = webview.create_window('浮光桌面连接验证', 'http://127.0.0.1:5178/desktop.html', js_api=api, width=1180, height=820)
        webview.start(verify, private_mode=True, storage_path=folder, gui='edgechromium', debug=True)
    api._end_runs_on_close()
    if not ready.is_set():
        raise SystemExit('FAIL: React did not call both native catalog and snapshot endpoints')
    print('PASS: WebView2 rendered React and called real catalog/status APIs; no task started')
