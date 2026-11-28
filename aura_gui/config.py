"""Lightweight configuration descriptions for the React parameter editor."""
from copy import deepcopy
import json
import math


def checked(result):
    if not result.get("success"):
        raise ValueError(result.get("error") or result.get("message") or "Configuration unavailable")
    return result


def field(value, name):
    return {"label": name.replace("_", " ").title(), "default": value,
            "type": "checkbox" if isinstance(value, bool) else "number" if isinstance(value, (int, float))
            else "json" if isinstance(value, (list, dict)) else "text",
            "nullable": value is None}


def pass_schema(api, config):
    pipeline = config["pipeline"]
    sensitivity = config.get("sensitivity") or "balanced"
    segmenter = config.get("speechSegmenter") or "none"
    scene = config.get("sceneDetector") or "none"
    groups = {}
    if pipeline == "xxl":
        return {"success": True, "groups": {}, "defaults": {}}
    if pipeline == "transformers":
        groups = deepcopy(checked(api.get_transformers_schema())["schema"])
        resolved = checked(api.get_pipeline_defaults(pipeline, sensitivity))["params"]
        # Match main.py / pass_worker.DEFAULT_HF_PARAMS when no override is sent.
        resolved.update(batch_size=16, beam_size=None, temperature=None, stride_length_s=None)
        for values in groups.values():
            for name, description in values.items():
                if name in resolved:
                    description["default"] = resolved[name]
                    description["nullable"] = resolved[name] is None
        groups["model"]["model_id"]["default"] = config.get("model") or resolved["model_id"]
    elif pipeline in ("qwen", "anime-whisper", "cohere"):
        generator = {"qwen": "qwen3", "anime-whisper": "anime-whisper", "cohere": "cohere"}[pipeline]
        groups = deepcopy(checked(api.get_qwen_schema(sensitivity, generator, segmenter))["schema"])
        overrides = {"model_id": config.get("model") or "Qwen/Qwen3-ASR-1.7B", "scene": scene}
        if pipeline == "anime-whisper":
            overrides.update(model_id=config.get("model") or "litagin/anime-whisper", repetition_penalty=1.0, assembly_cleaner="passthrough", context="")
        elif pipeline == "cohere":
            overrides.update(model_id=config.get("model") or "CohereLabs/cohere-transcribe-03-2026", max_new_tokens=512,
                timestamp_mode="aligner_vad_fallback", assembly_cleaner="passthrough", stepdown=False,
                chunk_threshold_ms=1000, max_group_duration=6, aligner_backend="crispasr", language="Japanese")
        for values in groups.values():
            for name, description in values.items():
                if name in overrides:
                    description["default"] = overrides[name]
        if pipeline != "qwen":
            groups["model"]["model_id"]["options"] = [{"value": overrides["model_id"], "label": overrides["model_id"]}]
            groups["model"].pop("context", None)  # These generators do not accept prompt context.
        if pipeline == "anime-whisper":
            groups["model"]["model_id"]["options"] = [{"value": name, "label": name} for name in
                ("litagin/anime-whisper", "efwkjn/whisper-ja-anime-v0.3")]
        # The outer pass owns these selectors; do not offer a second conflicting choice.
        for values in groups.values():
            values.pop("scene", None)
    else:
        crisp = pipeline.endswith("-crispasr")
        if crisp:
            resolved = checked(api.get_crispasr_customize_defaults(pipeline, sensitivity, segmenter, scene))
            segment_values, scene_values = resolved["segmenter"], resolved["scene"]
            if resolved.get("model"):
                model = resolved["model"]
                groups["context"] = {key: {**value, "default": model["defaults"].get(key, value.get("default"))}
                                     for key, value in model["schema"].items()}
        else:
            resolved = checked(api.get_pipeline_defaults(pipeline, sensitivity,
                                "faster-whisper" if pipeline == "balanced" else segmenter, scene))
            params = resolved["params"]
            groups["quality"] = {name: field(value, name) for part in ("decoder", "provider", "vad")
                                 for name, value in params.get(part, {}).items()}
            from whisperjav.config.legacy import LEGACY_PIPELINES
            metadata = checked(api.get_component_schema('asr', LEGACY_PIPELINES[pipeline]['asr']))['schema']['parameters']
            for item in metadata:
                name = item['name']
                if name not in groups['quality']:
                    continue
                desc = groups['quality'][name]
                constraints = item.get('constraints') or {}
                desc.update(description=item.get('description', ''), original_type=item.get('type', '').removeprefix('Optional[').removesuffix(']'))
                if 'ge' in constraints: desc['min'] = constraints['ge']
                if 'le' in constraints: desc['max'] = constraints['le']
                if item.get('enum'): desc.update(type='dropdown', options=item['enum'])
                elif desc['original_type'] in ('int', 'float', 'integer', 'number'): desc['type'] = 'number'
                if name in ('temperature', 'suppress_tokens'): desc['type'] = 'json'
            groups["model"] = {"device": {"type": "dropdown", "label": "Device", "default": "auto", "options": ["auto", "cuda", "cpu"]}}
            groups["quality"].pop("device", None)
            segment_values, scene_values = params.get("vad", {}), resolved.get("scene_params", {})
        if pipeline not in ("fast", "faster"):
            schema = checked(api.get_segmenter_schema("faster-whisper" if pipeline == "balanced" else segmenter))
            groups["segmenter"] = deepcopy(schema["parameters"])
            for name, description in groups["segmenter"].items():
                if name in segment_values:
                    description["default"] = segment_values[name]
                groups.get("quality", {}).pop(name, None)
        schema = checked(api.get_scene_detector_schema(scene, pipeline))
        groups["scene"] = deepcopy(schema["parameters"])
        for name, description in groups["scene"].items():
            if name in scene_values:
                description["default"] = scene_values[name]
    # Model choice is made in the pass row. Preserve it through custom parameter packing.
    defaults = {name: value.get("default") for values in groups.values() for name, value in values.items()}
    return {"success": True, "groups": groups, "defaults": defaults}


def normalize_temperature(value):
    """Older GUI presets saved the temperature editor's JSON as a string."""
    message = 'temperature 必须是非负数字或非空数字数组，例如 0 或 [0, 0.2]。'
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError as exc:
            raise ValueError(message) from exc
    values = value if isinstance(value, list) else [value]
    if not values or any(type(item) not in (int, float) or not math.isfinite(item) or item < 0 for item in values):
        raise ValueError(message)
    return value


def prepare_pass(config):
    """Mirror legacy collectConfig flags; the Python CLI builders own argument syntax."""
    result = deepcopy(config)
    pipeline = result["pipeline"]
    result.update(isTransformers=pipeline == "transformers", isQwen=pipeline in ("qwen", "anime-whisper", "cohere"),
                  isAnimeWhisper=pipeline == "anime-whisper", isCohere=pipeline == "cohere",
                  isCrispasr=pipeline.endswith("-crispasr"), isXxl=pipeline == "xxl")
    params = result.get("params") or {}
    if result["isQwen"] or result["isTransformers"]:
        if result.get("model"):
            params["model_id"] = result["model"]
        # Always forward a selected HF model, even without opening the parameter editor.
        if result["isTransformers"]:
            result["customized"] = True
        if result["isQwen"] and result.get("framer"):
            params["framer"] = result["framer"]
        elif result["isQwen"] and params.get("framer"):
            result["framer"] = params["framer"]
    elif params.get("model_name"):
        params["model_name"] = result.get("model") or params["model_name"]
    if "scene_detection_method" in params and result.get("sceneDetector"):
        params["scene_detection_method"] = result["sceneDetector"]
    if pipeline in ("balanced", "transformers"):
        result["speechSegmenter"] = None
    if pipeline == "transformers":
        result["sensitivity"] = None
    if result.get("customized"):
        if result.get("enabled", True) and pipeline in ("balanced", "fast", "faster", "fidelity", "kotoba-faster-whisper") and "temperature" in params:
            params["temperature"] = normalize_temperature(params["temperature"])
        result["params"] = params
    if pipeline in ("anime-whisper", "cohere"):
        params.pop("context", None)
    if params.get("aligner_backend") == "qwen3":
        params["aligner_id"] = "Qwen/Qwen3-ForcedAligner-0.6B"
    return result
