"""Compatibility with the upstream GUI API. Keep backend-specific repairs here."""
import json
from pathlib import Path

from whisperjav.webview_gui.api import WhisperJAVAPI


class UpstreamAdapter(WhisperJAVAPI):
    def __init__(self):
        super().__init__()
        self._prior_manifest_signature = None

    def _with_log_file(self, args, options):
        from whisperjav.utils.run_outcome import default_manifest_path
        self._prior_manifest_signature = None
        path = default_manifest_path(str(self._output_dir(options)), options.get("inputs") or [])
        try:
            if path and path.is_file():
                stat = path.stat()
                self._prior_manifest_signature = (str(path), stat.st_mtime_ns, stat.st_size)
        except OSError:
            pass
        return super()._with_log_file(args, options)

    def _build_twopass_args(self, config):
        args = super()._build_twopass_args(config)
        for n in (1, 2):
            row = config.get(f"pass{n}") or {}
            flag = f"--pass{n}-scene-detector"
            if (n == 1 or row.get("enabled")) and row.get("pipeline") != "xxl" and row.get("sceneDetector") == "none" and flag not in args:
                args += [flag, "none"]
        if config.get("translate") and config.get("translate_ollama_url"):
            args = replace_option(args, "--ollama-url", config["translate_ollama_url"])
        return args

    def _prepare_translation_command(self, args, options):
        args = super()._prepare_translation_command(args, options)
        for key in ("rate_limit", "scene_threshold", "max_batch_size", "max_retries", "temperature", "top_p"):
            if options.get(key) is not None:
                args = replace_option(args, "--" + key.replace("_", "-"), options[key])
        if options.get("provider") == "ollama" and options.get("ollama_url"):
            args = replace_option(args, "--ollama-url", options["ollama_url"])
        return args

    def get_translation_settings(self):
        result = super().get_translation_settings()
        if result.get("success"):
            from whisperjav.translate.settings import load_settings
            params = load_settings().get("model_params") or {}
            for key, gui in (("temperature", "temperature"), ("top_p", "topP")):
                if params.get(key) is not None:
                    result["settings"][gui] = params[key]
        return result

    def _read_run_summary(self):
        """Read the manifest the CLI wrote for the run that just exited.

        The manifest path is derived exactly as the CLI derives it, from the
        same output directory and inputs. A manifest older than this process is
        a previous run's and is ignored, so a crash before the CLI's finisher
        never shows stale states. Never raises.
        """
        try:
            import datetime as _dt

            from whisperjav.utils.run_outcome import STATES, default_manifest_path

            opts = self._run_options or {}
            # The same call, on the same raw inputs and output_dir the CLI was
            # given, as the CLI itself makes in _finish_run().
            inputs = [str(p) for p in (opts.get("inputs") or [])]
            output_dir = opts.get("output_dir") or self.default_output
            path = default_manifest_path(str(output_dir), inputs)
            if path is None or not path.exists():
                return None
            stat = path.stat()
            if (str(path), stat.st_mtime_ns, stat.st_size) == self._prior_manifest_signature:
                return None
            with open(path, encoding="utf-8") as fh:
                data = json.load(fh)
            # This run's manifest, not a previous run's: the CLI stamps its own
            # start time, on the same clock as ours, after this process began.
            started = data.get("started_at")
            if started:
                # The manifest writer records whole seconds; the GUI start clock has fractions.
                if _dt.datetime.fromisoformat(started).timestamp() + 1 <= self._process_started_at:
                    return None
            elif path.stat().st_mtime < self._process_started_at:
                return None
            counts = {s: int((data.get("counts") or {}).get(s, 0)) for s in STATES}
            files = [
                {
                    "name": Path(f.get("path", "")).name,
                    "path": f.get("path", ""),
                    "state": f.get("state"),
                    "detail": f.get("detail", ""),
                    "output": f.get("output"),
                    "translated_output": f.get("translated_output"),
                    "subtitle_count": f.get("subtitle_count"),
                    "coverage": f.get("coverage", "not assessed"),
                    "coverage_ratio": f.get("coverage_ratio"),
                    "coverage_detail": f.get("coverage_detail", ""),
                    "translation": f.get("translation", "not requested"),
                    "error": f.get("error"),
                    "notes": f.get("notes") or [],
                    "processing_time_s": f.get("processing_time_s"),
                }
                for f in (data.get("files") or [])
            ]
            return {
                "manifest_path": str(path),
                "exit_status": data.get("exit_status"),
                "fails_on": data.get("fails_on") or ["failed"],
                "note": data.get("note"),
                "counts": counts,
                "tally": " · ".join(f"{s} {counts[s]}" for s in STATES),
                "files": files,
            }
        except Exception:  # noqa: BLE001 - reporting must not break the GUI
            return None


def replace_option(args, flag, value):
    """Keep one value for an existing CLI option, including a valid numeric zero."""
    args = list(args)
    if flag in args:
        index = args.index(flag)
        args[index + 1] = str(value)
    else:
        args += [flag, str(value)]
    return args
