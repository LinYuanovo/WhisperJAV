import test from 'node:test';
import assert from 'node:assert/strict';
import { commonOptions, transcriptionOptions, ensembleOptions, translationChoices, waitForDesktop } from '../src/desktop.ts';
import { parseTemperature } from '../src/parameter-values.ts';

test('temperature editor retains numeric types and rejects JSON of the wrong shape', () => {
  assert.equal(parseTemperature('0'), 0);
  assert.deepEqual(parseTemperature('[0, 0.2]'), [0, 0.2]);
  for (const value of ['"[0]"', '["0"]', 'true', 'null', '{}', '[]', '-1', '[0, -1]', '1e999', 'not-json']) {
    assert.throws(() => parseTemperature(value), /temperature/);
  }
});

const settings = { mode: 'fidelity', sensitivity: 'aggressive', sourceLanguage: 'chinese', subsLanguage: 'native', outputToSource: true, outputDir: 'C:/out', outputFormat: 'both', skipExisting: true, failOnEmpty: true, failOnSuspect: true, subsSanitizationGate: 'relaxed', asrTelemetry: false, offlineMode: true, debugLogging: true, modelRefreshAudioMinutes: 20, tempDir: 'C:/work', keepTemp: true, asyncProcessing: true, modelOverrideEnabled: true, modelOverride: 'turbo', pass1Pipeline: 'balanced', pass1VadVersion: '6.2', pass1SpeechSegmenter: 'silero', pass1Sensitivity: 'balanced', pass1SceneDetector: 'none', pass1SpeechEnhancer: 'none', pass1Model: 'large-v3', pass2Enabled: false, pass2Pipeline: 'cohere-crispasr', mergeStrategy: 'pass1_primary', ensembleSerial: false };
test('source output and every advanced boolean retain their meaning', () => {
  const args = commonOptions(settings, ['C:/media/a.wav']);
  assert.equal(args.output_dir, 'source');
  assert.deepEqual(args.inputs, ['C:/media/a.wav']);
  for (const key of ['skip_existing', 'fail_on_empty', 'fail_on_suspect', 'offline_mode', 'debug', 'keep_temp']) assert.equal(args[key], true);
  assert.equal(args.asr_telemetry, false);
  assert.equal(args.subs_sanitization_gate, 'relaxed');
  assert.equal(args.output_format, 'both');
});
test('explicit destination and disabled model override', () => {
  const args = transcriptionOptions({ ...settings, outputToSource: false, modelOverrideEnabled: false }, ['a']);
  assert.equal(args.output_dir, 'C:/out');
  assert.equal(args.model_override, '');
  assert.equal(args.async_processing, true);
});
test('single-pass options use actual pipeline names', () => {
  const args = transcriptionOptions(settings, ['a']);
  assert.equal(args.mode, 'fidelity');
  assert.equal(args.model_override, 'turbo');
  assert.equal(args.source_language, 'chinese');
});
test('ensemble keeps disabled pass and built-in VAD version separate', () => {
  const args = ensembleOptions(settings, ['a']);
  assert.equal(args.pass1.sceneDetector, 'none');
  assert.equal(args.pass1.vadVersion, '6.2');
  assert.equal(args.pass1.speechSegmenter, '');
  assert.equal(args.pass2.enabled, false);
  assert.equal(args.serial_mode, false);
});
test('bridge waits until methods have been injected', async () => {
  globalThis.window = new EventTarget();
  window.pywebview = { api: {} };
  let resolved = false;
  const ready = waitForDesktop().then(() => { resolved = true; });
  await Promise.resolve();
  assert.equal(resolved, false);
  window.pywebview.api.get_desktop_catalog = () => Promise.resolve({});
  window.dispatchEvent(new Event('pywebviewready'));
  await ready;
  assert.equal(resolved, true);
  delete globalThis.window;
});
test('legacy translation choices preserve custom model precedence and separate providers', () => {
  assert.deepEqual(translationChoices({ provider: 'custom', customModel: 'own-model', model: 'default-model' }, { provider: 'ollama' }), { provider: 'custom', model: 'own-model' });
  assert.deepEqual(translationChoices({ provider: 'ollama', modelOverride: 'local:7b', model: 'base' }), { provider: 'ollama', model: 'local:7b' });
  assert.deepEqual(translationChoices(undefined, { provider: 'ollama' }), { provider: 'ollama', model: '' });
});
