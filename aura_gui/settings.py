"""Aura preferences with read-only import of the previous GUI settings."""
import copy
import json
import os
from pathlib import Path
import sys
import threading

_LOCK = threading.RLock()
VERSION = 1
WORKSPACE_KEYS = {"pass1", "pass2", "hf", "motion", "translateAfter"}


def path():
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", Path.home()))
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path.home() / ".config"
    return base / "whisperjav-aura" / "settings.json"


def defaults():
    from whisperjav.settings.gui_settings import DEFAULT_GUI_SETTINGS
    from whisperjav.webview_gui.api import WhisperJAVAPI
    values = {camel: copy.deepcopy(DEFAULT_GUI_SETTINGS[snake])
              for snake, camel in WhisperJAVAPI._GUI_SETTINGS_MAP.items() if snake in DEFAULT_GUI_SETTINGS}
    values.update(outputFormat="srt", pass1VadVersion="4.0", pass2VadVersion="4.0")
    return {"version": VERSION, "settings": values, "workspace": {}}


def load():
    target = path()
    result = defaults()
    if target.exists():
        data = json.loads(target.read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict) or data.get("version") != VERSION:
            raise ValueError(f"Unsupported Aura settings: {target}")
        if not isinstance(data.get("settings", {}), dict) or not isinstance(data.get("workspace", {}), dict):
            raise ValueError(f"Invalid Aura settings: {target}")
        result["settings"].update(data.get("settings", {}))
        result["workspace"].update(data.get("workspace", {}))
        return result
    # Read raw JSON: upstream's schema loader would discard Aura-only keys.
    from whisperjav.settings.gui_settings import get_gui_settings_path
    from whisperjav.webview_gui.api import WhisperJAVAPI
    old = get_gui_settings_path()
    if old.exists():
        data = json.loads(old.read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict) or not isinstance(data.get("aura_workspace") or {}, dict):
            raise ValueError(f"Invalid previous GUI settings: {old}")
        mapping = {**WhisperJAVAPI._GUI_SETTINGS_MAP, "output_format": "outputFormat",
                   "pass1_vad_version": "pass1VadVersion", "pass2_vad_version": "pass2VadVersion"}
        result["settings"].update({camel: data[snake] for snake, camel in mapping.items() if snake in data})
        workspace = data.get("aura_workspace") or {}
        result["workspace"] = {key: workspace[key] for key in WORKSPACE_KEYS if key in workspace}
    return result


def save_section(section, values):
    try:
        with _LOCK:
            data = load()
            allowed = set(defaults()["settings"]) if section == "settings" else WORKSPACE_KEYS
            data[section].update({key: value for key, value in values.items() if key in allowed})
            target = path()
            target.parent.mkdir(parents=True, exist_ok=True)
            temporary = target.with_suffix(".tmp")
            with temporary.open("w", encoding="utf-8") as stream:
                json.dump(data, stream, ensure_ascii=False, indent=2)
                stream.flush()
                os.fsync(stream.fileno())
            temporary.replace(target)
        return {"success": True}
    except (OSError, ValueError) as exc:
        return {"success": False, "error": str(exc)}
