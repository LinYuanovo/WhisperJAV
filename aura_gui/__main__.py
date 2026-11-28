"""Standalone Aura window; upstream continues to own platform and process helpers."""
import json
import os
from pathlib import Path
import sys


def bind_dom_events(window):
    from webview.dom import DOMEventHandler

    def dropped(event):
        files = event.get("dataTransfer", {}).get("files", [])
        paths = [item["pywebviewFullPath"] for item in files if item.get("pywebviewFullPath")]
        if paths:
            window.evaluate_js("window.dispatchEvent(new CustomEvent('whisperjav-drop', {detail: "
                               + json.dumps(paths) + "}));")
        if len(paths) != len(files):
            window.evaluate_js("window.dispatchEvent(new CustomEvent('whisperjav-drop-error', "
                               "{detail: '部分路径不可用，请使用添加文件。'}));")

    window.dom.document.events.dragenter += DOMEventHandler(lambda event: None, True, True)
    window.dom.document.events.dragover += DOMEventHandler(lambda event: None, True, True)
    window.dom.document.events.drop += DOMEventHandler(dropped, True, True)


def main():
    from .runtime import relaunch_with_hidden_console
    if relaunch_with_hidden_console():
        return 0
    from whisperjav.webview_gui import main as platform_gui
    from whisperjav.utils.model_loader import patch_hf_hub_downloads
    from .api import DesktopAPI
    from .compatibility import check
    import webview

    issues = check()
    if issues:
        raise SystemExit("Aura compatibility check failed:\n" + "\n".join(issues))
    html = Path(__file__).parent / "assets" / "index.html"
    if not html.is_file():
        raise SystemExit("Run scripts/build_aura_gui.ps1 first.")
    patch_hf_hub_downloads()
    platform_gui._setup_conda_path()
    if not platform_gui.check_webview2_windows():
        platform_gui.show_webview2_error()
        return 1
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("WhisperJAV.Aura")
    api = DesktopAPI()
    def ready():
        bind_dom_events(window)
        if sys.platform == "win32":
            try:
                platform_gui._set_windows_icon(window.title, platform_gui.get_asset_path("icon.ico"))
            except FileNotFoundError:
                pass
    try:
        window = webview.create_window("WhisperJAV · 浮光", str(html), js_api=api,
                                      width=1280, height=920, min_size=(800, 600), text_select=True)
        webview.start(ready, debug=os.getenv("WHISPERJAV_DEBUG", "").lower() in ("1", "true", "yes"), private_mode=True)
    finally:
        api._end_runs_on_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
