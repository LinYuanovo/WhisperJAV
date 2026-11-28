import json
import os
from pathlib import Path
import tempfile
import subprocess
import sys
import unittest
from unittest.mock import patch
import zipfile
import shutil

import sync
import notify
from package import package_files


class AutomationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='aura-actions-')
        self.addCleanup(self.temp.cleanup)
        self.previous = Path.cwd()
        os.chdir(self.temp.name)
        self.addCleanup(os.chdir, self.previous)
        sync.git('init', '-b', 'main')
        sync.git('config', 'user.email', 'fixture@example.invalid')
        sync.git('config', 'user.name', 'Fixture')
        Path('shared.txt').write_text('base\n')
        Path('.github/workflows').mkdir(parents=True)
        Path('.github/aura').mkdir()
        Path('aura_gui').mkdir()
        Path('.github/workflows/owned.yml').write_text('fork workflow')
        Path('.github/aura/check.py').write_text('# fork check')
        sync.git('add', '.')
        sync.git('commit', '-m', 'base')
        self.base = sync.git('rev-parse', 'HEAD')

    def commit(self, name, text):
        Path(name).write_text(text)
        sync.git('add', name)
        sync.git('commit', '-m', 'fixture')
        return sync.git('rev-parse', 'HEAD')

    def test_clean_merge_keeps_both_ui_and_upstream(self):
        sync.git('switch', '-c', 'upstream-fixture')
        target = self.commit('engine.txt', 'new engine')
        sync.git('switch', 'main')
        self.commit('ui.txt', 'custom UI')
        sync.merge_candidate(target)
        self.assertTrue(sync.ancestor(target, 'HEAD'))
        self.assertEqual(Path('ui.txt').read_text(), 'custom UI')
        self.assertEqual(Path('engine.txt').read_text(), 'new engine')

    def test_conflict_aborts_and_keeps_fork_head(self):
        sync.git('switch', '-c', 'upstream-fixture')
        target = self.commit('shared.txt', 'upstream\n')
        sync.git('switch', 'main')
        fork = self.commit('shared.txt', 'fork\n')
        with self.assertRaisesRegex(RuntimeError, 'shared.txt'):
            sync.merge_candidate(target)
        self.assertEqual(sync.git('rev-parse', 'HEAD'), fork)
        self.assertEqual(Path('shared.txt').read_text(), 'fork\n')
        self.assertFalse(Path('.git/MERGE_HEAD').exists())

    def test_remote_update_is_not_overwritten(self):
        remote = str(Path('remote.git').resolve())
        sync.git('init', '--bare', remote)
        sync.git('push', remote, 'HEAD:refs/heads/main')
        candidate = self.commit('ui.txt', 'candidate')
        sync.push_candidate(remote, 'main', self.base, candidate)
        remote_head = sync.git('ls-remote', remote, 'refs/heads/main').split()[0]
        self.assertEqual(remote_head, candidate)
        sync.push_candidate(remote, 'main', self.base, candidate)  # publication retry is idempotent
        newer = self.commit('ui.txt', 'human change after build')
        sync.git('push', remote, 'HEAD:refs/heads/main')
        with self.assertRaisesRegex(RuntimeError, 'changed while CI ran'):
            sync.push_candidate(remote, 'main', self.base, candidate)
        self.assertEqual(sync.git('ls-remote', remote, 'refs/heads/main').split()[0], newer)

    def prepare_fixture(self, *, published=False):
        sync.git('switch', '-c', 'upstream-fixture')
        target = self.commit('engine.txt', 'upstream release')
        self.commit('.github/workflows/owned.yml', 'upstream workflow')
        target = sync.git('rev-parse', 'HEAD')
        sync.git('tag', 'v1')
        sync.git('switch', 'main')
        release = {'draft': False, 'prerelease': False, 'tag_name': 'v1', 'id': 123, 'html_url': 'https://example.invalid/release'}
        env = {**os.environ, 'AURA_OUTPUT': str(Path('artifacts').resolve()), 'GITHUB_REPOSITORY': 'fixture/repo',
               'AURA_BRANCH': 'main', 'AURA_REBUILD': 'false', 'GITHUB_RUN_ID': '10', 'GITHUB_RUN_ATTEMPT': '1',
               'GITHUB_OUTPUT': str(Path('output.txt').resolve()), 'GITHUB_STEP_SUMMARY': str(Path('summary.txt').resolve())}
        original_git = sync.git
        def local_git(*args):
            if args[0] == 'fetch' and 'https://github.com/' in args[2]:
                return original_git('fetch', '--no-tags', str(Path.cwd()), args[3])
            return original_git(*args)
        def response(endpoint, optional=False):
            if endpoint.endswith('/releases/latest'): return release
            return {'draft': not published, 'html_url': 'https://example.invalid/aura'}
        return target, env, local_git, response

    def test_prepare_preserves_ci_policy_and_records_exact_release(self):
        target, env, local_git, response = self.prepare_fixture()
        with patch('sync.os.environ', env), patch('sync.git', side_effect=local_git), patch('sync.api', side_effect=response):
            sync.prepare()
        data = json.loads(Path('artifacts/metadata.json').read_text())
        self.assertEqual(data['upstream_sha'], target)
        self.assertEqual(data['base'], self.base)
        self.assertTrue(sync.ancestor(target, 'HEAD'))
        self.assertEqual(Path('.github/workflows/owned.yml').read_text(), 'fork workflow')
        self.assertIn('changed=true', Path('output.txt').read_text())

    def test_completed_release_skips_but_draft_retries(self):
        target, env, local_git, response = self.prepare_fixture(published=True)
        sync.merge_candidate(target)
        receipt = {'upstream_sha': target, 'release_tag': 'previous-build'}
        self.commit('aura_gui/upstream-release.json', json.dumps(receipt))
        with patch('sync.os.environ', env), patch('sync.git', side_effect=local_git), patch('sync.api', side_effect=response):
            sync.prepare()
        self.assertIn('changed=false', Path('output.txt').read_text())
        self.assertEqual(sync.git('branch', '--show-current'), 'main')
        def draft(endpoint, optional=False):
            result = response(endpoint, optional)
            return result if endpoint.endswith('/latest') else {**result, 'draft': True}
        with patch('sync.os.environ', env), patch('sync.git', side_effect=local_git), patch('sync.api', side_effect=draft):
            sync.prepare()
        self.assertEqual(sync.git('branch', '--show-current'), 'aura-candidate')
        self.assertTrue(Path('output.txt').read_text().endswith('changed=true\n'))

    def test_missing_smtp_does_not_claim_delivery(self):
        empty = dict.fromkeys(('AURA_SMTP_HOST', 'AURA_SMTP_USER', 'AURA_SMTP_PASSWORD', 'AURA_MAIL_FROM', 'AURA_MAIL_TO'), '')
        with patch('notify.os.environ', {**os.environ, **empty}), patch('notify.smtplib.SMTP_SSL') as smtp:
            self.assertFalse(notify.send())
        smtp.assert_not_called()

    def test_failure_email_uses_tls_and_links_to_run_without_logs(self):
        env = {'AURA_SMTP_HOST': 'smtp.example.invalid', 'AURA_SMTP_USER': 'user',
               'AURA_SMTP_PASSWORD': 'fixture-password', 'AURA_MAIL_FROM': 'from@example.invalid',
               'AURA_MAIL_TO': 'owner@example.invalid', 'GITHUB_REPOSITORY': 'fixture/repo',
               'GITHUB_RUN_ID': '123', 'AURA_JOB_RESULTS': json.dumps({'build': {'result': 'failure'}})}
        with patch('notify.os.environ', {**os.environ, **env}), patch('notify.ssl.create_default_context'), patch('notify.smtplib.SMTP_SSL') as smtp:
            client = smtp.return_value
            self.assertTrue(notify.send())
            message = client.send_message.call_args.args[0]
            self.assertIn('/actions/runs/123', message.get_content())
            self.assertIn('build', message['Subject'])
            self.assertNotIn(env['AURA_SMTP_PASSWORD'], message.as_string())
            self.assertEqual(smtp.call_args.args[1], 465)

    def test_update_archive_contains_matched_wheels_and_instructions(self):
        files = [Path('backend.whl'), Path('aura.whl')]
        for file in files: file.write_bytes(b'fixture')
        name = package_files(Path('.'), {'release_tag': 'aura-fixture', 'upstream_tag': 'v1', 'candidate': 'abc'}, files)
        with zipfile.ZipFile(name) as archive:
            self.assertEqual(set(archive.namelist()), {'backend.whl', 'aura.whl', 'install.ps1', '安装浮光.cmd', 'README.txt', 'build.json'})
            self.assertTrue(archive.read('install.ps1').startswith(b'\xef\xbb\xbf'))
            self.assertIn('--no-deps', archive.read('install.ps1').decode('utf-8-sig'))
            self.assertIn('Stop-AuraRunning $runtime.prefix', archive.read('install.ps1').decode('utf-8-sig'))
            self.assertIn('DisableDelayedExpansion', archive.read('安装浮光.cmd').decode())
            self.assertIn('会询问是否帮你关闭', archive.read('README.txt').decode('utf-8-sig'))
            self.assertEqual(len(json.loads(archive.read('build.json'))['wheel_sha256']), 2)

    def test_packaging_commit_and_bundle_in_disposable_checkout(self):
        # Exercise commit/archive/bundle with tiny buildable stand-ins, not the user's branch.
        for directory, name in [(Path('.'), 'fixture_backend'), (Path('aura_gui'), 'aura_gui')]:
            (directory / 'pyproject.toml').write_text(
                '[build-system]\nrequires=["setuptools", "wheel"]\nbuild-backend="setuptools.build_meta"\n'
                f'[project]\nname="{"whisperjav" if directory == Path(".") else "whisperjav-aura-ui"}"\nversion="0.0.0"\n'
                f'[tool.setuptools]\npy-modules=["{name}"]\n')
            (directory / f'{name}.py').write_text('# fixture\n')
        Path('aura_gui/assets').mkdir()
        Path('aura_gui/assets/index.html').write_text('fixture UI')
        sync.git('add', '--all')
        sync.git('commit', '-m', 'fixture build sources')
        base = sync.git('rev-parse', 'HEAD')
        sync.git('switch', '-c', 'aura-candidate')
        folder = Path('artifacts').resolve()
        folder.mkdir()
        (folder / 'metadata.json').write_text(json.dumps({'base': base, 'release_tag': 'fixture-release', 'upstream_tag': 'v1'}))
        env = {**os.environ, 'GITHUB_ACTIONS': 'true', 'AURA_OUTPUT': str(folder)}
        done = subprocess.run([sys.executable, str(Path(__file__).with_name('package.py'))], env=env, capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr + done.stdout)
        data = json.loads((folder / 'metadata.json').read_text())
        self.assertTrue(sync.ancestor(base, data['candidate']))
        sync.git('bundle', 'verify', str(folder / 'candidate.bundle'))
        self.assertEqual(len(data['checksums']), 3)
        with zipfile.ZipFile(folder / 'fixture-release-source.zip') as archive:
            self.assertIn('aura_gui/assets/index.html', archive.namelist())

    @unittest.skipUnless(os.name == 'nt', 'Windows installer')
    def test_windows_installer_discovery_preflight_and_shortcut(self):
        template = Path('install.ps1').resolve()
        template.write_text(Path(__file__).with_name('install.ps1').read_text(encoding='utf-8-sig'), encoding='utf-8-sig')
        shell = shutil.which('powershell.exe') or shutil.which('pwsh')
        done = subprocess.run([shell, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
                               str(Path(__file__).with_name('test_installer.ps1')), '-Template', str(template)],
                              capture_output=True, text=True, encoding='utf-8', errors='replace')
        self.assertEqual(done.returncode, 0, done.stdout + done.stderr)


if __name__ == '__main__':
    unittest.main()
