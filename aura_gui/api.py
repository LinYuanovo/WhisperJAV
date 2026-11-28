"""React desktop bridge. Existing CLI builders remain the execution authority."""

import collections
import re
import threading
import time
import json
from pathlib import Path

import webview

from whisperjav.webview_gui.api import mask_keys
from .adapter import UpstreamAdapter
from . import settings as aura_settings
from whisperjav.utils.progress_markers import parse_transcribe_marker


class DesktopAPI(UpstreamAdapter):
    def __init__(self):
        super().__init__()
        self._desktop_lock = threading.Lock()
        self._desktop_events = collections.deque(maxlen=4000)
        self._desktop_sequence = 0
        self._desktop_started = 0
        self._desktop_mode = "transcribe"
        self._desktop_context = None
        self._desktop_translation_options = {}
        self._desktop_outputs = set()
        self._desktop_keys = []
        self._desktop_stopped = 0
        self._desktop_output_before = {}

    def get_desktop_catalog(self):
        options = json.loads((Path(__file__).parent / "options.json").read_text(encoding="utf-8"))
        from whisperjav.crispasr.manifest import PIPELINE_MODELS, MODELS, menu_label
        from whisperjav.config.segmenter_presets import CRISPASR_DEFAULT_SEGMENTERS, CRISPASR_DEFAULT_SENSITIVITY
        models = {pipeline: [{"id": name, "label": menu_label(MODELS[name])} for name in names]
                  for pipeline, names in PIPELINE_MODELS.items()}
        from whisperjav.crispasr.manifest import PIPELINE_DEFAULT_MODEL
        defaults = {pipeline: {"model": PIPELINE_DEFAULT_MODEL[pipeline], "segmenter": CRISPASR_DEFAULT_SEGMENTERS[pipeline],
                               "sensitivity": CRISPASR_DEFAULT_SENSITIVITY[pipeline]} for pipeline in PIPELINE_MODELS}
        translation = self.get_translation_settings()
        saved_key = (translation.get("settings") or {}).pop("apiKey", "")
        if saved_key:
            self._desktop_keys.append(saved_key)
        hf = self.get_transformers_schema()
        if hf.get("success"):
            models["transformers"] = [{"id": item["value"], "label": item["label"]} for item in hf["schema"]["model"]["model_id"]["options"]]
        qwen = self.get_qwen_schema()
        if qwen.get("success"):
            models["qwen"] = [{"id": item["value"], "label": item["label"]} for item in qwen["schema"]["model"]["model_id"]["options"]]
        models["anime-whisper"] = [{"id": name, "label": name} for name in ("litagin/anime-whisper", "efwkjn/whisper-ja-anime-v0.3")]
        models["cohere"] = [{"id": "CohereLabs/cohere-transcribe-03-2026", "label": "Cohere Transcribe"}]
        models["xxl"] = [{"id": name, "label": name} for name in ("large-v2", "large-v3", "large-v3-turbo", "medium")]
        return {"success": True, "options": options, "models": models, "defaults": defaults,
                "workspace": self.get_desktop_workspace(), "language": self.get_ui_language(),
                "byop": self.get_byop_preferences(),
                "settings": self.get_gui_settings(), "translation": translation,
                "translation_tabs": self.get_translation_tab_state(),
                "providers": self.get_translation_providers(), "version": self.get_version()}

    def get_gui_settings(self):
        try:
            return {"success": True, "settings": aura_settings.load()["settings"]}
        except (OSError, ValueError) as exc:
            return {"success": False, "error": str(exc)}

    def save_gui_settings(self, values):
        return aura_settings.save_section("settings", values)

    def get_ui_language(self):
        saved = aura_settings.load()["settings"].get("uiLanguage")
        return {"success": True, "language": saved if saved in self.UI_LANGUAGES else
                "zh-CN" if self._display_language_is_chinese() else "en", "saved": saved in self.UI_LANGUAGES}

    def set_ui_language(self, language):
        if language not in self.UI_LANGUAGES:
            return {"success": False, "error": "Unsupported interface language"}
        return self.save_gui_settings({"uiLanguage": language})

    def get_desktop_workspace(self):
        return aura_settings.load()["workspace"]

    def get_desktop_pass_schema(self, config):
        from .config import pass_schema
        try:
            return pass_schema(self, config)
        except Exception as exc:
            return {"success": False, "error": str(exc)}

    def save_desktop_workspace(self, workspace):
        # Persist only interface/pass configuration; translation keys and per-film context stay separate.
        allowed = {key: workspace[key] for key in ("pass1", "pass2", "hf", "motion", "translateAfter") if key in workspace}
        return aura_settings.save_section("workspace", allowed)

    def test_desktop_provider(self, provider, api_key=None, endpoint=None, ollama_url=None):
        """Test the values currently shown, including an unsaved custom endpoint."""
        if not api_key:
            saved = self.get_translation_settings().get('settings') or {}
            if saved.get('provider') == provider:
                api_key = saved.get('apiKey')
        if provider == 'ollama':
            from whisperjav.translate.ollama_manager import OllamaManager
            manager = OllamaManager(base_url=ollama_url or self._get_ollama_url())
            if not manager.detect_server():
                return {'success': False, 'error': 'Ollama server is not running'}
            return {'success': True, 'message': 'Connected', 'models': [item['name'] for item in manager.list_models()]}
        if provider == 'custom':
            from urllib.parse import urlsplit
            from urllib.request import Request, urlopen
            import json
            address = (endpoint or '').strip().rstrip('/')
            parsed = urlsplit(address)
            if parsed.scheme not in ('http', 'https') or not parsed.netloc:
                return {'success': False, 'error': 'Enter a valid HTTP(S) endpoint'}
            for suffix in ('/chat/completions', '/responses'):
                if address.endswith(suffix): address = address[:-len(suffix)]
            headers = {'Authorization': f'Bearer {api_key}'} if api_key else {}
            try:
                with urlopen(Request(address + '/models', headers=headers), timeout=10) as response:
                    result = json.load(response)
                return {'success': True, 'message': 'Connected', 'models': [item['id'] for item in result.get('data', []) if 'id' in item]}
            except Exception as exc:
                return {'success': False, 'error': mask_keys(str(exc), [api_key] if api_key else [])}
        return self.test_provider_connection(provider, api_key)

    def inspect_desktop_paths(self, paths, subtitles=False):
        from whisperjav.modules.media_discovery import SUPPORTED_EXTENSIONS
        accepted, rejected = [], []
        for value in paths:
            path = Path(value).expanduser().resolve()
            try:
                if path.is_dir() or (path.is_file() and path.suffix.lower() in ({".srt"} if subtitles else SUPPORTED_EXTENSIONS)):
                    accepted.append({"id": str(path), "name": path.name, "path": str(path),
                                     "directory": path.is_dir(), "bytes": 0 if path.is_dir() else path.stat().st_size})
                else:
                    rejected.append(str(path))
            except OSError:
                rejected.append(str(path))
        return {"success": True, "files": accepted, "rejected": rejected}

    def start_desktop_task(self, mode, options):
        with self._desktop_lock:
            self._init_translation_state()
            if self._closing or self.process is not None or self._translate_process is not None:
                return {"success": False, "error": "已有任务正在运行或窗口正在关闭。"}
            methods = {"transcribe": self.start_process, "ensemble": self.start_ensemble_twopass,
                       "translate": self.start_translation}
            if mode not in methods:
                return {"success": False, "error": "不支持的任务类型。"}
            from .config import prepare_pass
            options = dict(options)
            if mode == "ensemble":
                for key in ("pass1", "pass2"):
                    try:
                        options[key] = prepare_pass(options[key])
                    except ValueError as exc:
                        return {"success": False, "error": f"{key}: {exc}"}
                xxl = [p for p in (options["pass1"], options["pass2"]) if p.get("isXxl") and p.get("enabled", True)]
                if xxl:
                    if any(not p.get("xxlExe") or not Path(p["xxlExe"]).is_file() for p in xxl):
                        return {"success": False, "error": "请选择可用的 XXL 程序。"}
                    if len({(p["xxlExe"], p.get("xxlArgs", "")) for p in xxl}) > 1:
                        return {"success": False, "error": "两遍 XXL 必须使用相同程序和额外参数。"}
                    saved = self.save_byop_preferences({"xxl_exe_path": xxl[0]["xxlExe"], "xxl_extra_args": xxl[0].get("xxlArgs", "")})
                    if not saved.get("success"):
                        return saved
            if mode == "transcribe" and options.get("mode") == "transformers":
                params = options.pop("hf_params", {})
                mapping = {"model_id": "hf_model_id", "chunk_length_s": "hf_chunk_length", "stride_length_s": "hf_stride",
                    "batch_size": "hf_batch_size", "scene": "hf_scene", "beam_size": "hf_beam_size", "temperature": "hf_temperature",
                    "attn_implementation": "hf_attn", "timestamps": "hf_timestamps", "language": "hf_language", "dtype": "hf_dtype", "device": "hf_device"}
                options.update({mapping[k]: v for k, v in params.items() if k in mapping})
                options["hf_customized"] = bool(params)
            checked = self.inspect_desktop_paths(options.get("inputs") or [], mode == "translate")
            if not checked["files"] or checked["rejected"]:
                return {"success": False, "error": "输入路径不存在或格式不受支持。"}
            # The fresh queue must not receive a previous stream reader's final lines.
            for name in ("_stream_thread", "_translate_thread"):
                thread = getattr(self, name, None)
                if thread and thread.is_alive():
                    thread.join(timeout=1)
                    if thread.is_alive():
                        return {"success": False, "error": "上一任务正在收尾，请稍后重试。"}
            # Drain the prior task before starting; new output belongs only to the new task.
            self.get_logs()
            self.get_translation_logs()
            if mode == 'translate' or options.get('translate'):
                saved_key = (self.get_translation_settings().get('settings') or {}).get('apiKey')
                if saved_key:
                    self._desktop_keys.append(saved_key)
            before = {}
            if mode == "translate":
                for _, output in self._translation_outputs(options):
                    try:
                        stat = output.stat()
                        before[str(output)] = (stat.st_mtime_ns, stat.st_size)
                    except FileNotFoundError:
                        before[str(output)] = None
            result = methods[mode](options)
            if result.get("success"):
                self._desktop_mode = mode
                self._desktop_started = time.time() * 1000
                self._desktop_stopped = 0
                self._desktop_events.clear()
                self._desktop_context = None
                self._desktop_translation_options = dict(options) if mode == "translate" else {}
                self._desktop_output_before = before
                self._desktop_keys.extend(str(v) for k, v in options.items() if "api_key" in k and v)
            return result

    def start_desktop_check(self):
        with self._desktop_lock:
            self._init_translation_state()
            if self.process is not None or self._translate_process is not None or self._closing:
                return {"success": False, "error": "请先结束当前任务。"}
            self.get_logs()
            result = self.start_process({"check_only": True})
            if result.get("success"):
                self._desktop_mode = "transcribe"
                self._desktop_started = time.time() * 1000
                self._desktop_stopped = 0
                self._desktop_events.clear()
                self._desktop_context = None
            return result

    def retry_desktop_cpu(self):
        with self._desktop_lock:
            if self._desktop_mode == "translate" or not self._last_start:
                return {"success": False, "error": "当前没有可重试的识别任务。"}
            method, options = self._last_start
            mode = "ensemble" if method == "start_ensemble_twopass" else "transcribe"
        return self.start_desktop_task(mode, {**options, "run_on_cpu": True})

    def cancel_desktop_task(self):
        with self._desktop_lock:
            return self.cancel_translation() if self._desktop_mode == "translate" else self.cancel_process()

    def _desktop_results(self, status):
        results = [dict(item) for item in (status.get("run_summary") or {}).get("files") or []]
        if self._desktop_mode == "translate" and status["status"] in ("completed", "error", "cancelled"):
            options = self._desktop_translation_options
            for path, output in self._translation_outputs(options):
                try:
                    stat = output.stat()
                    fresh = stat.st_mtime >= self._desktop_started / 1000 - 1 and self._desktop_output_before.get(str(output)) != (stat.st_mtime_ns, stat.st_size)
                    if fresh:
                        results.append({"path": str(path), "output": str(output), "state": "available", "detail": "已发现本次写入的字幕；质量请预览确认。"})
                except OSError:
                    pass
        # Only actual existing outputs can be previewed. Keep the manifest's verdict unchanged.
        for result in results:
            for key in ("output", "translated_output"):
                value = result.get(key)
                try:
                    result[key + "_available"] = bool(value and Path(value).is_file())
                except OSError:
                    result[key + "_available"] = False
                if result[key + "_available"]:
                    self._desktop_outputs.add(str(Path(value).resolve()))
        return results

    @staticmethod
    def _translation_outputs(options):
        from whisperjav.translate.output_naming import generate_output_path
        for value in options.get("inputs", []):
            source = Path(value)
            for path in sorted(source.glob("*.srt")) if source.is_dir() else [source]:
                output = Path(generate_output_path(path, options.get("target_language", "english")))
                folder = options.get("output_dir", "source")
                if folder and folder != "source":
                    output = Path(folder) / output.name
                yield path, output

    def get_desktop_snapshot(self, after=0):
        with self._desktop_lock:
            translation = self._desktop_mode == "translate"
            status = self.get_translation_status() if translation else self.get_process_status()
            lines = self.get_translation_logs() if translation else self.get_logs()
            for raw in lines:
                for line in raw.splitlines():
                    text = mask_keys(re.sub(r"\x1b\[[0-9;]*m", "", line), self._desktop_keys).strip()
                    if not text:
                        continue
                    marker = parse_transcribe_marker(text)
                    if marker:
                        self._desktop_context = marker["name"]
                    translated = re.match(r"Translating \[\d+/\d+\]: (.+)", text)
                    if translated:
                        self._desktop_context = translated.group(1)
                    level = "error" if re.search(r"\b(ERROR|FAILED|Traceback|Exception)\b", text, re.I) else "warning" if re.search(r"\b(WARN(?:ING)?)\b", text, re.I) else "info"
                    self._desktop_sequence += 1
                    self._desktop_events.append({"id": str(self._desktop_sequence), "sequence": self._desktop_sequence,
                        "time": int(time.time() * 1000), "level": level, "fileId": self._desktop_context,
                        "stage": "翻译输出" if translation else "进程输出", "message": text})
            if self._desktop_started and status["status"] != "running" and not self._desktop_stopped:
                self._desktop_stopped = time.time() * 1000
            return {"success": True, "mode": self._desktop_mode, "started_at": self._desktop_started, "stopped_at": self._desktop_stopped,
                    "status": status, "results": self._desktop_results(status),
                    "events": [e for e in self._desktop_events if e["sequence"] > after],
                    "cursor": self._desktop_sequence,
                    "retained_from": self._desktop_events[0]["sequence"] if self._desktop_events else 0}

    def read_desktop_subtitle(self, path):
        target = Path(path).resolve()
        if str(target) not in self._desktop_outputs or target.suffix.lower() not in (".srt", ".vtt"):
            return {"success": False, "error": "只能预览本次会话已记录的字幕成果。"}
        try:
            if target.stat().st_size > 5 * 1024 * 1024:
                return {"success": False, "error": "字幕超过 5 MB，请打开输出目录查看。"}
            return {"success": True, "text": target.read_text(encoding="utf-8-sig", errors="replace")}
        except OSError as exc:
            return {"success": False, "error": str(exc)}

    def export_desktop_logs(self, text):
        if not webview.windows:
            return {"success": False, "error": "桌面窗口不可用。"}
        selected = webview.windows[0].create_file_dialog(
            webview.FileDialog.SAVE, save_filename="whisperjav-log.txt",
            file_types=("Text Files (*.txt)",))
        if not selected:
            return {"success": True, "cancelled": True}
        target = selected[0] if isinstance(selected, (list, tuple)) else selected
        try:
            Path(target).write_text(mask_keys(text, self._desktop_keys), encoding="utf-8")
            return {"success": True}
        except OSError as exc:
            return {"success": False, "error": str(exc)}
