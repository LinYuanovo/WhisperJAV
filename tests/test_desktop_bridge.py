"""Focused stdlib tests; never load an ASR engine or touch user settings."""
import importlib.abc
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
import json
import subprocess
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class NoModels(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname.split('.')[0] in {'torch', 'transformers', 'faster_whisper', 'crispasr'}:
            raise RuntimeError(f'Heavy import forbidden in bridge tests: {fullname}')


class DesktopBridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory(prefix='aura-bridge-')
        cls.env = patch.dict(os.environ, {'APPDATA': cls.folder.name, 'USERPROFILE': cls.folder.name, 'HOME': cls.folder.name})
        cls.env.start()
        cls.guard = NoModels()
        sys.meta_path.insert(0, cls.guard)
        from aura_gui.api import DesktopAPI
        cls.API = DesktopAPI

    @classmethod
    def tearDownClass(cls):
        sys.meta_path.remove(cls.guard)
        cls.env.stop()
        cls.folder.cleanup()

    def setUp(self):
        self.api = self.API()
        self.path = Path(self.folder.name) / 'sample.wav'
        self.path.write_bytes(b'fixture')

    def test_catalog_tracks_shipped_choices_and_model_defaults(self):
        catalog = self.api.get_desktop_catalog()
        self.assertTrue(catalog['settings']['success'])
        self.assertTrue(catalog['providers']['success'])
        self.assertNotIn('apiKey', catalog['translation']['settings'])
        self.assertIn('cohere-crispasr', catalog['models'])
        self.assertEqual(catalog['defaults']['parakeet-crispasr']['segmenter'], 'ten')
        self.assertIn('balanced', [o['id'] for o in catalog['options']['mode']])
        self.assertNotIn('anime', [o['id'] for o in catalog['options']['mode']])

    def test_every_engine_exposes_parameter_schema_without_model_import(self):
        catalog = self.api.get_desktop_catalog()
        for item in catalog['options']['pass1-pipeline']:
            pipeline = item['id']
            defaults = catalog['defaults'].get(pipeline, {})
            config = {'pipeline': pipeline, 'sensitivity': defaults.get('sensitivity', 'balanced'), 'speechSegmenter': defaults.get('segmenter', 'silero'), 'sceneDetector': 'semantic'}
            with self.subTest(pipeline=pipeline):
                schema = self.api.get_desktop_pass_schema(config)
                self.assertTrue(schema['success'], schema.get('error'))
                if pipeline != 'xxl':
                    self.assertTrue(schema['groups'])

    def test_engine_flags_and_model_params_reach_real_builders(self):
        from aura_gui.config import prepare_pass
        for pipeline in ['transformers', 'qwen', 'anime-whisper', 'cohere', 'cohere-crispasr', 'balanced']:
            with self.subTest(pipeline=pipeline):
                row = prepare_pass({'pipeline': pipeline, 'model': 'example-model', 'customized': True,
                    'params': {'beam_size': 4}, 'sceneDetector': 'none', 'framer': 'vad-grouped'})
                args = self.api._build_twopass_args({'inputs': [str(self.path)], 'pass1': row, 'pass2': {'enabled': False}})
                self.assertIn('example-model', ' '.join(args))
                if pipeline == 'transformers': self.assertIn('--pass1-hf-params', args)
                if pipeline in ('qwen', 'anime-whisper', 'cohere'): self.assertIn('--pass1-qwen-params', args)

    def test_schema_defaults_match_current_pass_and_reset_does_not_override(self):
        schema = self.api.get_desktop_pass_schema({'pipeline': 'balanced', 'sensitivity': 'balanced', 'speechSegmenter': 'faster-whisper', 'sceneDetector': 'semantic'})
        self.assertEqual(schema['groups']['scene']['max_duration']['default'], 240)
        anime = self.api.get_desktop_pass_schema({'pipeline': 'anime-whisper', 'speechSegmenter': 'silero', 'sceneDetector': 'semantic'})
        self.assertNotIn('context', anime['groups']['model'])
        self.assertEqual(len(anime['groups']['model']['model_id']['options']), 2)
        from aura_gui.config import prepare_pass
        prepared = prepare_pass({'pipeline': 'qwen', 'customized': False, 'model': 'Qwen/Qwen3-ASR-0.6B', 'params': {}})
        self.assertEqual(prepared['params'], {})
        self.assertFalse(prepared['customized'])
        hf = self.api.get_desktop_pass_schema({'pipeline': 'transformers'})
        self.assertEqual(hf['defaults']['batch_size'], 16)
        self.assertIsNone(hf['defaults']['beam_size'])

    def test_pass_row_framer_wins_over_stale_preset_parameter(self):
        from aura_gui.config import prepare_pass
        row = prepare_pass({'pipeline': 'qwen', 'framer': 'full-scene', 'customized': True, 'params': {'framer': 'vad-grouped'}})
        self.assertEqual(row['framer'], 'full-scene')
        self.assertEqual(row['params']['framer'], 'full-scene')

    def test_saved_temperature_text_reaches_cli_as_numbers(self):
        from aura_gui.config import prepare_pass
        for pipeline in ('fidelity', 'balanced', 'fast', 'faster'):
            for value, expected in (('[0]', [0]), ('[0, 0.2]', [0, 0.2]), ('0', 0), (0.0, 0.0), ([0, .4], [0, .4])):
                with self.subTest(pipeline=pipeline, value=value):
                    original = {'pipeline': pipeline, 'customized': True, 'params': {'temperature': value}}
                    prepared = prepare_pass(original)
                    args = self.api._build_twopass_args({'inputs': [str(self.path)], 'pass1': prepared, 'pass2': {'enabled': False}})
                    packed = json.loads(args[args.index('--pass1-params') + 1])
                    self.assertEqual(packed['temperature'], expected)
                    self.assertEqual(original['params']['temperature'], value)
                    # Whisper iterates a schedule and compares each element to 0.
                    temperatures = packed['temperature']
                    for temperature in temperatures if isinstance(temperatures, list) else [temperatures]:
                        self.assertIsInstance(temperature > 0, bool)

    def test_invalid_temperature_stops_before_any_processing(self):
        for value in ('"[0]"', '["0"]', 'null', None, [], {}, True, -1, [0, -1], float('nan'), float('inf'), 'not-json'):
            with self.subTest(value=value), patch.object(self.api, 'start_ensemble_twopass') as start:
                result = self.api.start_desktop_task('ensemble', {'inputs': [str(self.path)],
                    'pass1': {'pipeline': 'fidelity', 'customized': True, 'params': {'temperature': value}},
                    'pass2': {'pipeline': 'balanced', 'enabled': False}})
                self.assertFalse(result['success'])
                self.assertIn('pass1: temperature', result['error'])
                start.assert_not_called()

    def test_temperature_survives_real_worker_routing_and_asr_preparation(self):
        import ast
        import logging
        from types import SimpleNamespace
        from typing import Any, Dict, List
        from aura_gui.config import prepare_pass
        from whisperjav.config.legacy import resolve_legacy_pipeline
        from whisperjav.config.segmenter_presets import SEGMENTER_PARAMS
        # Execute the actual lightweight routing bodies without importing ASR/torch.
        source = ast.parse((ROOT / 'whisperjav/ensemble/pass_worker.py').read_text(encoding='utf-8-sig'))
        constants = {'MODEL_PARAMS', 'DECODER_PARAMS', 'FEATURE_PARAMS', 'SCENE_DETECTION_PARAMS', 'PIPELINE_BACKENDS',
                     'PROVIDER_PARAMS_COMMON', 'PROVIDER_PARAMS_FASTER_WHISPER', 'PROVIDER_PARAMS_OPENAI_WHISPER', 'PROVIDER_PARAMS_STABLE_TS'}
        bodies = [node for node in source.body if
                  isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id in constants for t in node.targets) or
                  isinstance(node, ast.FunctionDef) and node.name in ('get_valid_provider_params', 'apply_custom_params')]
        namespace = dict(Any=Any, Dict=Dict, List=List, SEGMENTER_PARAMS=SEGMENTER_PARAMS, logger=logging.getLogger('fixture'))
        exec(compile(ast.Module(body=bodies, type_ignores=[]), 'pass_worker.py', 'exec'), namespace)
        asr = ast.parse((ROOT / 'whisperjav/modules/whisper_pro_asr.py').read_text(encoding='utf-8-sig'))
        cls = next(node for node in asr.body if isinstance(node, ast.ClassDef) and node.name == 'WhisperProASR')
        method = next(node for node in cls.body if isinstance(node, ast.FunctionDef) and node.name == '_prepare_whisper_params')
        exec(compile(ast.Module(body=[method], type_ignores=[]), 'whisper_pro_asr.py', 'exec'), namespace)
        for normalize in (False, True):
            row = {'pipeline': 'fidelity', 'customized': True, 'params': {'temperature': '[0]'}}
            params = (prepare_pass(row) if normalize else row)['params']
            resolved = resolve_legacy_pipeline('fidelity', 'aggressive', task='transcribe', scene_method='semantic')
            namespace['apply_custom_params'](resolved, params, 1, 'fidelity')
            model = SimpleNamespace(whisper_params={**resolved['params']['decoder'], **resolved['params']['provider']})
            final = namespace['_prepare_whisper_params'](model)['temperature']
            if normalize:
                self.assertEqual(final, (0,))
                self.assertFalse(final[0] > 0)
            else:
                with self.assertRaises(TypeError):
                    final[0] > 0

    def test_unused_and_non_whisper_temperature_are_not_reinterpreted(self):
        from aura_gui.config import prepare_pass
        for row in ({'pipeline': 'fidelity', 'enabled': False, 'customized': True, 'params': {'temperature': 'unused'}},
                    {'pipeline': 'fidelity', 'customized': False, 'params': {'temperature': 'unused'}},
                    {'pipeline': 'transformers', 'customized': True, 'params': {'temperature': None}}):
            self.assertEqual(prepare_pass(row)['params']['temperature'], row['params']['temperature'])

    def test_custom_provider_tests_the_unsaved_endpoint(self):
        from io import BytesIO
        with patch('urllib.request.urlopen', return_value=BytesIO(b'{"data":[{"id":"example"}]}')) as request:
            result = self.api.test_desktop_provider('custom', 'fixture-key-123', 'http://127.0.0.1:4321/v1/chat/completions')
        self.assertTrue(result['success'])
        self.assertEqual(result['models'], ['example'])
        sent = request.call_args.args[0]
        self.assertEqual(sent.full_url, 'http://127.0.0.1:4321/v1/models')
        self.assertEqual(sent.get_header('Authorization'), 'Bearer fixture-key-123')

    def test_manifest_same_second_as_start_is_current(self):
        import datetime
        root = Path(self.folder.name) / 'same-second'
        root.mkdir(exist_ok=True)
        started = time.time()
        self.api._process_started_at = started
        self.api._run_options = {'inputs': [str(self.path)], 'output_dir': str(root)}
        (root / 'whisperjav_run.json').write_text(json.dumps({'started_at': datetime.datetime.fromtimestamp(started).isoformat(timespec='seconds'), 'files': [{'path': str(self.path), 'state': 'done', 'subtitle_count': 2}], 'counts': {'done': 1}}), encoding='utf-8')
        result = self.api._read_run_summary()
        self.assertIsNotNone(result)
        self.assertEqual(result['files'][0]['path'], str(self.path))
        self.assertEqual(result['files'][0]['subtitle_count'], 2)

    def test_workspace_and_preset_roundtrip_preserve_full_pass(self):
        row = {'pipeline': 'qwen', 'customized': True, 'model': 'Qwen/Qwen3-ASR-0.6B', 'params': {'chunk_threshold_ms': 500, 'aligner_backend': 'none'}, 'enhanceForVad': True, 'dspEffects': ['denoise'], 'framer': 'vad-grouped'}
        self.assertTrue(self.api.save_desktop_workspace({'pass1': row, 'translateAfter': True, 'api_key': 'not-persisted'})['success'])
        restored = self.api.get_desktop_workspace()
        self.assertEqual(restored['pass1'], row)
        self.assertNotIn('api_key', restored)
        self.assertTrue(self.api.save_preset('roundtrip', row)['success'])
        self.assertEqual(self.api.load_preset('roundtrip')['preset']['params'], row['params'])
        self.assertTrue(self.api.delete_preset('roundtrip')['success'])

    def test_unchanged_manifest_from_same_second_is_not_this_run(self):
        import datetime
        root = Path(self.folder.name) / 'unchanged-manifest'
        root.mkdir(exist_ok=True)
        started = time.time()
        self.api._process_started_at = started
        self.api._run_options = {'inputs': [str(self.path)], 'output_dir': str(root)}
        manifest = root / 'whisperjav_run.json'
        manifest.write_text(json.dumps({'started_at': datetime.datetime.fromtimestamp(started).isoformat(timespec='seconds'), 'files': [], 'counts': {'done': 1}}), encoding='utf-8')
        self.api._with_log_file(['--check'], self.api._run_options)
        self.assertIsNone(self.api._read_run_summary())

    def test_saved_translation_zero_values_survive_reload(self):
        with patch('whisperjav.translate.settings.load_settings', return_value={'model_params': {'temperature': 0, 'top_p': 0}}):
            settings = self.api.get_translation_settings()['settings']
        self.assertEqual(settings['temperature'], 0)
        self.assertEqual(settings['topP'], 0)

    def test_real_subprocess_stream_and_manifest_keep_distinct_results(self):
        output_dir = Path(self.folder.name) / 'subprocess-output'
        output_dir.mkdir(exist_ok=True)
        script = Path(self.folder.name) / 'child.py'
        script.write_text('''import datetime,json,pathlib,time
root=pathlib.Path(__file__).parent/'subprocess-output'
started=datetime.datetime.now().isoformat(timespec='seconds')
print('Transcribing [1/2]: first.wav',flush=True)
print('Transcribing-progress [50]',flush=True)
print('[WARNING] sample warning',flush=True)
items=[]
for name,state in [('first','done'),('second','suspect')]:
    out=root/(name+'.srt');out.write_text('1\\n00:00:00,000 --> 00:00:01,000\\nsample\\n')
    items.append({'path':str(root/(name+'.wav')),'state':state,'output':str(out),'subtitle_count':1,'coverage':'low' if state=='suspect' else 'ok','coverage_ratio':.2 if state=='suspect' else 1.0,'translation':'not requested','notes':['fixture']})
(root/'whisperjav_run.json').write_text(json.dumps({'started_at':started,'exit_status':0,'counts':{'done':1,'suspect':1},'files':items}))
print('Transcribing-progress [100]',flush=True)
''', encoding='utf-8')
        real_popen = subprocess.Popen
        spawned = []
        def launch(_command, **kwargs):
            process = real_popen([sys.executable, '-u', str(script)], **kwargs)
            spawned.append(process)
            return process
        with patch('whisperjav.webview_gui.api.subprocess.Popen', side_effect=launch), patch.object(self.api, '_with_log_file', side_effect=lambda args, opts: args):
            self.assertTrue(self.api.start_desktop_task('transcribe', {'inputs': [str(self.path)], 'mode': 'balanced', 'output_dir': str(output_dir)})['success'])
        try:
            deadline = time.time() + 10
            while time.time() < deadline:
                snapshot = self.api.get_desktop_snapshot()
                if snapshot['status']['status'] != 'running': break
                time.sleep(.05)
            self.assertEqual(snapshot['status']['status'], 'completed')
            self.assertEqual(len(snapshot['results']), 2)
            self.assertEqual(len({item['path'] for item in snapshot['results']}), 2)
            self.assertEqual(snapshot['results'][1]['state'], 'suspect')
            self.assertEqual(snapshot['results'][1]['coverage_ratio'], .2)
            self.assertEqual(snapshot['status']['progress'], 100)
            self.assertTrue(any(event['level'] == 'warning' for event in snapshot['events']))
        finally:
            if self.api.process: self.api.cancel_process()
            for process in spawned:
                process.wait(timeout=5)
                if process.stdout: process.stdout.close()

    def test_translation_zero_limits_and_temperature_reach_cli(self):
        class Reader:
            def __init__(self, **kwargs): pass
            def start(self): pass
        class Process:
            pid = 123456
        source = self.path.with_suffix('.srt'); source.write_text('fixture', encoding='utf-8')
        with patch('whisperjav.webview_gui.api.subprocess.Popen', return_value=Process()) as popen, patch('whisperjav.webview_gui.api.threading.Thread', Reader):
            response = self.api.start_desktop_task('translate', {'inputs': [str(source)], 'provider': 'ollama', 'model': 'fixture', 'max_retries': 0, 'rate_limit': 0, 'temperature': 0, 'top_p': 1, 'ollama_url': 'http://127.0.0.1:11435'})
        self.assertTrue(response['success'])
        args = popen.call_args.args[0]
        for flag, expected in [('--max-retries', '0'), ('--rate-limit', '0'), ('--temperature', '0'), ('--top-p', '1'), ('--ollama-url', 'http://127.0.0.1:11435')]:
            self.assertEqual(args[args.index(flag) + 1], expected)

    def test_ensemble_translation_and_alignment_flags(self):
        from aura_gui.config import prepare_pass
        row = prepare_pass({'pipeline': 'qwen', 'model': 'Qwen/Qwen3-ASR-0.6B', 'customized': True, 'params': {'chunk_threshold_ms': 500, 'aligner_backend': 'none', 'timestamp_mode': 'aligner', 'stepdown': True}})
        args = self.api._build_twopass_args({'inputs': [str(self.path)], 'pass1': row, 'pass2': {'enabled': False}, 'translate': True, 'translate_provider': 'ollama', 'translate_target': 'english', 'translate_ollama_url': 'http://127.0.0.1:11435'})
        params = json.loads(args[args.index('--pass1-qwen-params') + 1])
        self.assertEqual(params['chunk_threshold'], .5)
        self.assertEqual(params['timestamp_mode'], 'vad_only')
        self.assertFalse(params['stepdown'])
        self.assertIn('--translate', args)
        self.assertEqual(args[args.index('--translate-provider') + 1], 'ollama')
        self.assertEqual(args[args.index('--ollama-url') + 1], 'http://127.0.0.1:11435')

    def test_select_paths_support_transport_streams_and_reject_wrong_type(self):
        video = self.path.with_suffix('.m2ts'); video.write_bytes(b'fixture')
        result = self.api.inspect_desktop_paths([str(video), str(self.path.with_suffix('.exe'))])
        self.assertEqual(len(result['files']), 1)
        self.assertEqual(len(result['rejected']), 1)
        self.assertEqual(len(self.api.inspect_desktop_paths([str(video)], True)['files']), 0)

    def test_snapshot_retains_cursor_masks_keys_and_does_not_invent_progress(self):
        self.api._desktop_keys = ['test-private-token-1234']
        self.api.log_queue.put('Transcribing [pass 1/2] [1/2]: sample.wav\n')
        self.api.log_queue.put('[WARNING] test-private-token-1234\n')
        first = self.api.get_desktop_snapshot()
        self.assertIsNone(first['status']['progress'])
        self.assertEqual(first['events'][-1]['level'], 'warning')
        self.assertEqual(first['events'][-1]['fileId'], 'sample.wav')
        self.assertNotIn('test-private-token', str(first))
        self.assertEqual(self.api.get_desktop_snapshot(first['cursor'])['events'], [])
        self.assertEqual(len(self.api.get_desktop_snapshot(0)['events']), 2)

    def test_preview_requires_actual_registered_output_and_preserves_verdict(self):
        output = self.path.with_suffix('.srt'); output.write_text('1\n00:00:00,000 --> 00:00:01,000\nsample\n', encoding='utf-8')
        self.assertFalse(self.api.read_desktop_subtitle(str(output))['success'])
        original = {'path': str(self.path), 'state': 'suspect', 'output': str(output), 'coverage': 'low'}
        results = self.api._desktop_results({'status': 'completed', 'run_summary': {'files': [original]}})
        self.assertEqual(results[0]['state'], 'suspect')
        self.assertNotIn('output_available', original)
        self.assertTrue(self.api.read_desktop_subtitle(str(output))['success'])
        output.unlink()
        self.assertFalse(self.api.read_desktop_subtitle(str(output))['success'])

    def test_single_start_lock_covers_translation_and_transcription(self):
        calls = []
        def start(options):
            calls.append(options)
            time.sleep(.02)
            self.api.process = object()
            return {'success': True}
        self.api.start_process = start
        replies = []
        workers = [threading.Thread(target=lambda: replies.append(self.api.start_desktop_task('transcribe', {'inputs': [str(self.path)]}))) for _ in range(2)]
        for worker in workers: worker.start()
        for worker in workers: worker.join()
        self.assertEqual(len(calls), 1)
        self.assertEqual(sum(r['success'] for r in replies), 1)
        self.assertFalse(self.api.start_desktop_task('translate', {'inputs': [str(self.path)]})['success'])

    def test_invalid_path_never_starts_process(self):
        with patch.object(self.api, 'start_process') as start:
            result = self.api.start_desktop_task('transcribe', {'inputs': ['missing.wav']})
        self.assertFalse(result['success'])
        start.assert_not_called()

    def test_real_builders_keep_core_options(self):
        common = {'inputs': [str(self.path)], 'output_dir': 'source', 'mode': 'balanced', 'source_language': 'chinese', 'subs_language': 'native', 'offline_mode': True, 'fail_on_suspect': True, 'output_format': 'both'}
        single = self.api.build_args(common)
        self.assertIn('--offline', single)
        self.assertEqual(single[single.index('--fail-on') + 1], 'suspect')
        ensemble = self.api._build_twopass_args({**common, 'serial_mode': False, 'pass1': {'pipeline': 'cohere-crispasr', 'model': 'cohere-asr-ja-v0.1', 'speechSegmenter': 'firered-vad', 'sceneDetector': 'none'}, 'pass2': {'enabled': False}})
        self.assertIn('--no-ensemble-serial', ensemble)
        self.assertEqual(ensemble[ensemble.index('--pass1-scene-detector') + 1], 'none')
        self.assertNotIn('--pass2-pipeline', ensemble)
        legacy = self.api._build_twopass_args({**common, 'pass1': {'pipeline': 'balanced', 'sceneDetector': 'none', 'vadVersion': '6.2'}, 'pass2': {'enabled': True, 'pipeline': 'fidelity', 'sceneDetector': 'none'}})
        self.assertEqual(legacy[legacy.index('--pass1-scene-detector') + 1], 'none')
        self.assertEqual(legacy[legacy.index('--pass2-scene-detector') + 1], 'none')
        self.assertEqual(legacy[legacy.index('--pass1-vad-version') + 1], '6.2')

    def test_gui_output_format_survives_save_reload(self):
        self.assertTrue(self.api.save_gui_settings({'outputFormat': 'both', 'pass1VadVersion': '6.2'})['success'])
        self.assertEqual(self.api.get_gui_settings()['settings']['outputFormat'], 'both')
        self.assertEqual(self.api.get_gui_settings()['settings']['pass1VadVersion'], '6.2')

    def test_aura_imports_previous_preferences_without_writing_upstream(self):
        from aura_gui import settings
        with tempfile.TemporaryDirectory(dir=self.folder.name) as folder:
            old = Path(folder) / 'gui_settings.json'
            new = Path(folder) / 'aura' / 'settings.json'
            payload = {'version': '1.0.0', 'sensitivity': 'conservative', 'output_format': 'both',
                       'pass1_vad_version': '6.2', 'ui_language': 'en',
                       'aura_workspace': {'pass1': {'pipeline': 'qwen', 'params': {'beam_size': 4}}}}
            old.write_text(json.dumps(payload), encoding='utf-8')
            before = old.read_bytes()
            with patch.object(settings, 'path', return_value=new), patch('whisperjav.settings.gui_settings.get_gui_settings_path', return_value=old):
                restored = settings.load()
                self.assertEqual(restored['settings']['outputFormat'], 'both')
                self.assertEqual(restored['settings']['pass1VadVersion'], '6.2')
                self.assertEqual(restored['workspace']['pass1']['params']['beam_size'], 4)
                self.assertFalse(new.exists())
                self.assertTrue(self.api.save_gui_settings({'sensitivity': 'aggressive', 'api_key': 'never-save'})['success'])
                self.assertTrue(self.api.set_ui_language('zh-CN')['success'])
                old.write_text('{}', encoding='utf-8')
                self.assertEqual(self.api.get_gui_settings()['settings']['sensitivity'], 'aggressive')
                self.assertEqual(self.api.get_ui_language()['language'], 'zh-CN')
                self.assertNotIn('api_key', new.read_text(encoding='utf-8'))
                old.write_bytes(before)
                self.assertTrue(self.api.save_desktop_workspace({'motion': False})['success'])
                self.assertEqual(old.read_bytes(), before)

    def test_corrupt_aura_settings_are_not_silently_overwritten(self):
        from aura_gui import settings
        target = Path(self.folder.name) / 'corrupt-aura.json'
        target.write_text('{broken', encoding='utf-8')
        with patch.object(settings, 'path', return_value=target):
            self.assertFalse(self.api.get_gui_settings()['success'])
            self.assertFalse(self.api.save_gui_settings({'sensitivity': 'balanced'})['success'])
        self.assertEqual(target.read_text(encoding='utf-8'), '{broken')

    def test_compatibility_gate_reports_missing_api_and_menu_drift(self):
        from aura_gui.compatibility import check, check_options
        from whisperjav.webview_gui.api import WhisperJAVAPI
        self.assertEqual(check(), [])
        self.assertEqual(check_options(), [])
        class Incompatible(WhisperJAVAPI):
            _prepare_translation_command = None
            def get_qwen_schema(self): pass
        issues = check(Incompatible)
        self.assertTrue(any('_prepare_translation_command' in item for item in issues))
        self.assertTrue(any('get_qwen_schema' in item for item in issues))
        changed = Path(self.folder.name) / 'changed-menu.html'
        changed.write_text('<select id="mode"><option value="future-engine">New</option></select>', encoding='utf-8')
        self.assertTrue(any('future-engine' in item for item in check_options(changed)))

    def test_production_catalog_does_not_read_upstream_html(self):
        original = Path.read_text
        def read(path, *args, **kwargs):
            if path.suffix == '.html':
                raise AssertionError('Production catalog must not parse the old GUI')
            return original(path, *args, **kwargs)
        with patch.object(Path, 'read_text', read):
            self.assertTrue(self.api.get_desktop_catalog()['success'])

    def test_translation_extension_is_noop_for_original_gui(self):
        from whisperjav.webview_gui.api import WhisperJAVAPI
        original = WhisperJAVAPI()
        args = ['python', '-m', 'whisperjav.translate.cli']
        self.assertIs(original._prepare_translation_command(args, {}), args)

    def test_aura_window_preserves_close_cleanup_and_native_drop_contract(self):
        from aura_gui import __main__ as launcher
        from types import SimpleNamespace
        from whisperjav.webview_gui import main as platform_gui
        window = SimpleNamespace(title='fixture')
        api = SimpleNamespace(_end_runs_on_close=unittest.mock.Mock())
        with patch('aura_gui.runtime.relaunch_with_hidden_console', return_value=False), \
             patch('aura_gui.api.DesktopAPI', return_value=api), patch('aura_gui.compatibility.check', return_value=[]), \
             patch('whisperjav.utils.model_loader.patch_hf_hub_downloads'), patch.object(platform_gui, '_setup_conda_path'), \
             patch.object(platform_gui, 'check_webview2_windows', return_value=True), \
             patch('webview.create_window', return_value=window) as create, \
             patch('webview.start', side_effect=RuntimeError('fixture startup error')):
            with self.assertRaisesRegex(RuntimeError, 'fixture startup error'):
                launcher.main()
        self.assertEqual(Path(create.call_args.args[1]).parts[-3:], ('aura_gui', 'assets', 'index.html'))
        api._end_runs_on_close.assert_called_once()
        class Event:
            def __init__(self): self.handlers = []
            def __iadd__(self, value): self.handlers.append(value); return self
        events = SimpleNamespace(dragenter=Event(), dragover=Event(), drop=Event())
        script = []
        window = SimpleNamespace(dom=SimpleNamespace(document=SimpleNamespace(events=events)), evaluate_js=script.append)
        with patch('webview.dom.DOMEventHandler', side_effect=lambda callback, *args: callback):
            launcher.bind_dom_events(window)
        events.drop.handlers[0]({'dataTransfer': {'files': [{'pywebviewFullPath': 'C:/fixtures/clip.wav'}]}})
        self.assertIn('whisperjav-drop', script[0])
        self.assertIn('C:/fixtures/clip.wav', script[0])

    def test_translation_keeps_only_fresh_outputs(self):
        from whisperjav.translate.output_naming import generate_output_path
        source = self.path.with_suffix('.srt'); source.write_text('source', encoding='utf-8')
        output = Path(generate_output_path(source, 'english')); output.write_text('old', encoding='utf-8')
        os.utime(output, (10, 10))
        self.api._desktop_mode = 'translate'
        self.api._desktop_started = time.time() * 1000
        self.api._desktop_translation_options = {'inputs': [str(source)], 'target_language': 'english'}
        self.assertEqual(self.api._desktop_results({'status': 'completed'}), [])
        output.write_text('new', encoding='utf-8')
        result = self.api._desktop_results({'status': 'error'})
        self.assertEqual(result[0]['state'], 'available')
        self.assertTrue(result[0]['output_available'])

    def test_cancel_routes_to_active_translation(self):
        self.api._desktop_mode = 'translate'
        with patch.object(self.api, 'cancel_translation', return_value={'success': True}) as cancel:
            self.assertTrue(self.api.cancel_desktop_task()['success'])
        cancel.assert_called_once()

    def test_native_export_uses_chosen_path_and_masks_keys(self):
        target = Path(self.folder.name) / 'export.txt'
        self.api._desktop_keys = ['private-token-987654']
        from types import SimpleNamespace
        window = SimpleNamespace(create_file_dialog=lambda *args, **kwargs: [str(target)])
        with patch('aura_gui.api.webview.windows', [window]):
            self.assertTrue(self.api.export_desktop_logs('private-token-987654 sample')['success'])
        self.assertNotIn('private-token', target.read_text(encoding='utf-8'))

    def test_real_start_and_cancel_paths_use_existing_subprocess_contract(self):
        class Reader:
            def __init__(self, **kwargs): pass
            def start(self): pass
        class Process:
            pid = 123456
            stdout = []
            def poll(self): return None
        with patch('whisperjav.webview_gui.api.subprocess.Popen', return_value=Process()) as popen, patch('whisperjav.webview_gui.api.threading.Thread', Reader), patch.object(self.api, '_with_log_file', side_effect=lambda args, opts: args):
            result = self.api.start_desktop_task('transcribe', {'inputs': [str(self.path)], 'mode': 'balanced', 'output_dir': 'source'})
        self.assertTrue(result['success'])
        self.assertIn('whisperjav.main', popen.call_args.args[0])
        with patch('whisperjav.webview_gui.api.terminate_process_tree', return_value={'success': True, 'errors': [], 'terminated': [123456], 'killed': []}):
            self.assertTrue(self.api.cancel_desktop_task()['success'])
        self.assertEqual(self.api.get_desktop_snapshot()['status']['status'], 'cancelled')


if __name__ == '__main__':
    unittest.main(verbosity=2)
