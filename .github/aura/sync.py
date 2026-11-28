"""Prepare a tested merge, then publish it without overwriting concurrent work."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

UPSTREAM = 'meizhong986/WhisperJAV'


def artifact_folder():
    return Path(os.environ['AURA_OUTPUT']) if os.getenv('AURA_OUTPUT') else Path(os.environ['RUNNER_TEMP']) / 'aura-sync'


def run(*args, check=True, env=None):
    result = subprocess.run(args, text=True, encoding='utf-8', capture_output=True, env=env)
    if check and result.returncode:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip() or f'{args[0]} failed')
    return result


def git(*args):
    return run('git', *args).stdout.strip()


def api(endpoint, optional=False):
    result = run('gh', 'api', endpoint, check=False)
    if result.returncode:
        if optional and 'HTTP 404' in result.stderr:
            return None
        raise RuntimeError(result.stderr.strip())
    return json.loads(result.stdout)


def ancestor(older, newer):
    result = run('git', 'merge-base', '--is-ancestor', older, newer, check=False)
    if result.returncode not in (0, 1):
        raise RuntimeError(result.stderr)
    return result.returncode == 0


def merge_candidate(target):
    """Never resolve conflicts automatically; the caller is a disposable CI checkout."""
    if git('status', '--porcelain', '--untracked-files=no'):
        raise RuntimeError('Candidate checkout must be clean')
    result = run('git', 'merge', '--no-edit', '--no-ff', target, check=False)
    if result.returncode:
        conflicts = git('diff', '--name-only', '--diff-filter=U')
        if Path(git('rev-parse', '--git-path', 'MERGE_HEAD')).exists():
            git('merge', '--abort')
        raise RuntimeError('Upstream merge failed. Conflicting paths:\n' + conflicts + '\n' + result.stderr)


def output(name, value):
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as stream:
        stream.write(f'{name}={value}\n')


def summary(text):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as stream:
        stream.write(text + '\n')


def prepare():
    folder = artifact_folder()
    folder.mkdir(parents=True, exist_ok=True)
    repo, branch = os.environ['GITHUB_REPOSITORY'], os.environ['AURA_BRANCH']
    release = api(f'repos/{UPSTREAM}/releases/latest')
    if release['draft'] or release['prerelease']:
        raise RuntimeError('Expected a published stable upstream release')
    tag = release['tag_name']
    git('check-ref-format', 'refs/tags/' + tag)
    git('fetch', '--no-tags', f'https://github.com/{UPSTREAM}.git', 'refs/tags/' + tag)
    target, base = git('rev-parse', 'FETCH_HEAD^{commit}'), git('rev-parse', 'HEAD')
    receipt = Path('aura_gui/upstream-release.json')
    previous = json.loads(receipt.read_text(encoding='utf-8')) if receipt.exists() else {}
    if previous.get('upstream_sha') == target and os.getenv('AURA_REBUILD') != 'true':
        existing = api(f'repos/{repo}/releases/tags/{quote(previous["release_tag"], safe="")}', optional=True)
        if existing and not existing['draft'] and ancestor(target, base):
            summary(f'Up to date: {tag}. Existing Aura release: {existing["html_url"]}')
            output('changed', 'false')
            return
    release_tag = f'aura-r{release["id"]}-{target[:10]}-run{os.environ["GITHUB_RUN_ID"]}-{os.environ.get("GITHUB_RUN_ATTEMPT", "1")}'
    git('config', 'user.name', 'github-actions[bot]')
    git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    git('switch', '-c', 'aura-candidate')
    merge_candidate(target)
    # CI policy belongs to the fork. Never execute newly merged upstream workflow scripts.
    git('restore', '--source=' + base, '--staged', '--worktree', '--', '.github/workflows', '.github/aura')
    receipt.write_text(json.dumps({'upstream_sha': target, 'upstream_tag': tag, 'release_tag': release_tag}, indent=2) + '\n', encoding='utf-8')
    git('add', '--', str(receipt))
    git('commit', '-m', 'ci(aura): track upstream ' + tag)
    metadata = dict(repository=repo, branch=branch, base=base, upstream_sha=target,
                    upstream_tag=tag, upstream_url=release['html_url'], release_tag=release_tag)
    (folder / 'metadata.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
    summary(f'Candidate prepared for **{tag}** (`{target}`). The fork has not been pushed.')
    output('changed', 'true')


def push_candidate(remote, branch, base, candidate, env=None):
    current = run('git', 'ls-remote', remote, 'refs/heads/' + branch, env=env).stdout.split()
    if current and current[0] == candidate:
        return  # Rerun publication after a release-upload failure.
    if not current or current[0] != base:
        raise RuntimeError('Fork branch changed while CI ran; rerun to test the new base. No force push.')
    if not ancestor(base, candidate):
        raise RuntimeError('Candidate is not a descendant of the tested fork base')
    run('git', 'push', remote, f'{candidate}:refs/heads/{branch}', env=env)


def publish():
    folder = artifact_folder()
    data = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
    repo, branch = os.environ['GITHUB_REPOSITORY'], os.environ['AURA_BRANCH']
    if data['repository'] != repo or data['branch'] != branch:
        raise RuntimeError('Candidate repository/branch mismatch')
    for key in ('base', 'candidate', 'upstream_sha'):
        if not re.fullmatch(r'[0-9a-f]{40}', data[key]):
            raise RuntimeError('Invalid commit in candidate metadata')
    git('fetch', str(folder / 'candidate.bundle'), 'refs/heads/aura-candidate:refs/heads/aura-publish')
    if git('rev-parse', 'aura-publish') != data['candidate'] or not ancestor(data['upstream_sha'], data['candidate']):
        raise RuntimeError('Candidate bundle does not match metadata')
    if git('diff', '--name-only', data['base'], data['candidate'], '--', '.github/workflows', '.github/aura'):
        raise RuntimeError('Automatic candidates must preserve the fork CI policy')
    import hashlib
    for name, digest in data['checksums'].items():
        if Path(name).name != name or hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise RuntimeError('Package checksum mismatch')
    token = os.environ['GH_TOKEN']
    auth = base64.b64encode(('x-access-token:' + token).encode()).decode()
    # Credentials are scoped to git subprocesses, never written into the repository.
    env = {**os.environ, 'GIT_CONFIG_COUNT': '1', 'GIT_CONFIG_KEY_0': 'http.https://github.com/.extraheader',
           'GIT_CONFIG_VALUE_0': 'AUTHORIZATION: basic ' + auth}
    push_candidate(f'https://github.com/{repo}.git', branch, data['base'], data['candidate'], env)
    tag = data['release_tag']
    existing = api(f'repos/{repo}/releases/tags/{tag}', optional=True)
    if existing and not existing['draft']:
        raise RuntimeError('Release is already public; refusing to replace its assets')
    if existing and existing['target_commitish'] != data['candidate']:
        raise RuntimeError('An older draft exists for a different candidate; use manual rebuild or resolve the draft')
    notes = folder / 'release-notes.md'
    notes.write_text(f'Aura update for [{data["upstream_tag"]}]({data["upstream_url"]}).\n\n'
                     f'Tested fork commit: `{data["candidate"]}`.\n\n'
                     'Windows: extract the update ZIP and double-click 安装浮光.cmd; confirm when asked to close running apps/tasks. '
                     'The installer finds your existing installation and creates an Aura desktop shortcut. '
                     'Includes matching backend and Aura UI wheels, source and SHA256 manifest. '
                     'Requires an existing compatible Python 3.13 inference environment; models and GPU runtimes '
                     'are not bundled. GUI/config regression passed; real model inference was not run in CI.\n', encoding='utf-8')
    if not existing:
        run('gh', 'release', 'create', tag, '--repo', repo, '--target', data['candidate'], '--draft',
            '--title', f'Aura · {data["upstream_tag"]}', '--notes-file', str(notes))
    run('gh', 'release', 'upload', tag, *[str(folder / name) for name in data['checksums']], '--repo', repo, '--clobber')
    run('gh', 'release', 'edit', tag, '--repo', repo, '--draft=false')
    summary(f'Published: https://github.com/{repo}/releases/tag/{tag}')


if __name__ == '__main__':
    try:
        {'prepare': prepare, 'publish': publish}[sys.argv[1]]()
    except Exception as exc:
        summary(f'**Failed:** {exc}')
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
