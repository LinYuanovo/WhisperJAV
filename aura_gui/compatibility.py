"""Lightweight gates for the upstream API and its GUI option vocabulary."""
import inspect
import json
from pathlib import Path

from whisperjav.webview_gui.api import WhisperJAVAPI

# Positional argument counts sent by the UI or adapter, excluding self.
CALLS = {
    "build_args": 1, "_build_twopass_args": 1, "_prepare_translation_command": 2,
    "start_process": 1, "start_ensemble_twopass": 1, "start_translation": 1,
    "cancel_process": 0, "cancel_translation": 0, "get_process_status": 0,
    "get_translation_status": 0, "get_logs": 0, "get_translation_logs": 0,
    "_end_runs_on_close": 0, "_init_translation_state": 0, "_with_log_file": 2,
    "_output_dir": 1, "_get_ollama_url": 0,
    "get_transformers_schema": 0, "get_qwen_schema": 3, "get_pipeline_defaults": 4,
    "get_crispasr_customize_defaults": 4, "get_segmenter_schema": 1,
    "get_scene_detector_schema": 2, "get_component_schema": 2,
    "get_crispasr_status": 3, "get_chronosjav_crispasr_status": 4,
    "get_speech_segmenter_backends": 0, "get_speech_enhancer_backends": 0,
    "get_translation_settings": 0, "save_translation_settings": 1,
    "get_translation_providers": 0, "get_translation_tab_state": 0,
    "save_translation_tab_state": 2, "test_provider_connection": 2,
    "get_byop_preferences": 0, "save_byop_preferences": 1,
    "list_presets": 0, "load_preset": 1, "save_preset": 2, "delete_preset": 1,
    "select_files": 0, "select_folder": 0, "select_output_directory": 0,
    "select_srt_files": 0, "select_srt_folder": 0, "select_xxl_exe": 0,
    "detect_ollama": 0, "start_ollama_server": 0, "list_ollama_models": 0,
    "get_ollama_curated_models": 0, "recommend_ollama_model": 0, "pull_ollama_model": 1,
    "check_for_updates": 1, "dismiss_update_notification": 1, "get_version": 0,
    "open_guide": 1, "open_url": 1, "open_output_folder": 1,
}


def check(api_class=WhisperJAVAPI):
    issues = []
    for name, count in CALLS.items():
        method = getattr(api_class, name, None)
        if not callable(method):
            issues.append(f"Missing API: {name}")
            continue
        try:
            inspect.signature(method).bind(None, *([None] * count))
        except TypeError as exc:
            issues.append(f"Changed API signature: {name}: {exc}")
    return issues


def check_options(html_path=None):
    # This is an update-time drift detector; production catalog never parses old HTML.
    from html.parser import HTMLParser
    class Menu(HTMLParser):
        def __init__(self):
            super().__init__()
            self.options, self.key = {}, None
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if tag == "select":
                self.key = attrs.get("id")
                self.options[self.key] = []
            elif tag == "option" and self.key and "disabled" not in attrs:
                self.options[self.key].append(attrs.get("value", ""))
        def handle_endtag(self, tag):
            if tag == "select":
                self.key = None
    if html_path is None:
        html_path = Path(inspect.getfile(WhisperJAVAPI)).parent / "assets" / "index.html"
    parser = Menu()
    parser.feed(Path(html_path).read_text(encoding="utf-8"))
    supported = json.loads((Path(__file__).parent / "options.json").read_text(encoding="utf-8"))
    issues = []
    for key, values in supported.items():
        expected = {item["id"] for item in values}
        actual = set(parser.options.get(key, []))
        if expected != actual:
            issues.append(f"Option drift {key}: added={sorted(actual - expected)}, removed={sorted(expected - actual)}")
    return issues


def main():
    issues = check() + check_options()
    if not issues:
        from .api import DesktopAPI
        api = DesktopAPI()
        options = json.loads((Path(__file__).parent / "options.json").read_text(encoding="utf-8"))
        for item in options["pass1-pipeline"]:
            result = api.get_desktop_pass_schema({"pipeline": item["id"], "sensitivity": "balanced",
                "speechSegmenter": "silero", "sceneDetector": "semantic"})
            if not result.get("success"):
                issues.append(f"Schema unavailable: {item['id']}: {result.get('error')}")
    if issues:
        print("Aura compatibility FAILED\n" + "\n".join(issues))
        return 1
    print(f"Aura compatibility PASS: {len(CALLS)} API contracts, option vocabulary and pipeline schemas")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
