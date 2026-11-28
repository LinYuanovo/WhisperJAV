"""Package the matching fork backend and UI after checks, in CI only."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

from sync import git, artifact_folder


def package_files(folder, data, wheels):
    name = data['release_tag'] + '-update.zip'
    install = '''param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
$wheels = @(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.whl' | Select-Object -ExpandProperty FullName)
if ($wheels.Count -ne 2) { throw 'Expected the matching backend and Aura wheels.' }
& $Python -m pip install --no-deps --force-reinstall @wheels
if ($LASTEXITCODE -ne 0) { throw 'Installation failed.' }
& $Python -m aura_gui.compatibility
if ($LASTEXITCODE -ne 0) { throw 'Compatibility check failed.' }
Write-Output 'Start with: python -m aura_gui'
'''
    readme = ('Aura update package\n\n'
              f'Upstream: {data["upstream_tag"]}\nFork commit: {data["candidate"]}\n\n'
              'Use an existing Python 3.13 environment with the dependencies required by this upstream release. '
              'Close the GUI and all tasks first. Run install.ps1 -Python <full path to python.exe>. '
              'Both wheels must be installed together: the backend contains the Aura extension hook. '
              'This package does not include models, FFmpeg, GPU libraries or an inference environment.\n')
    with zipfile.ZipFile(folder / name, 'w', zipfile.ZIP_DEFLATED) as archive:
        for wheel in wheels:
            archive.write(wheel, wheel.name)
        archive.writestr('install.ps1', install)
        archive.writestr('README.txt', readme)
        archive.writestr('build.json', json.dumps(data, indent=2))
    return name


def main():
    if os.getenv('GITHUB_ACTIONS') != 'true' or git('branch', '--show-current') != 'aura-candidate':
        raise SystemExit('This command commits only in the disposable Actions candidate checkout.')
    folder = artifact_folder().resolve()
    data = json.loads((folder / 'metadata.json').read_text(encoding='utf-8'))
    wheels = folder / 'wheels'
    wheels.mkdir()
    for project in ('.', './aura_gui'):
        subprocess.run([sys.executable, '-m', 'pip', 'wheel', project, '--no-deps', '--no-build-isolation',
                        '-w', str(wheels)], check=True)
    files = list(wheels.glob('*.whl'))
    if len(files) != 2:
        raise RuntimeError('Expected one backend and one UI wheel')
    git('add', '--all', '--', 'aura_gui/assets')
    git('commit', '--allow-empty', '-m', 'build(aura): package upstream ' + data['upstream_tag'])
    data['candidate'] = git('rev-parse', 'HEAD')
    git('bundle', 'create', str(folder / 'candidate.bundle'), 'refs/heads/aura-candidate', '^' + data['base'])
    source = data['release_tag'] + '-source.zip'
    git('archive', '--format=zip', '--output=' + str(folder / source), data['candidate'])
    update = package_files(folder, data, files)
    data['checksums'] = {name: hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in (source, update)}
    (folder / 'SHA256SUMS.txt').write_text(''.join(f'{digest}  {name}\n' for name, digest in data['checksums'].items()), encoding='utf-8')
    data['checksums']['SHA256SUMS.txt'] = hashlib.sha256((folder / 'SHA256SUMS.txt').read_bytes()).hexdigest()
    (folder / 'metadata.json').write_text(json.dumps(data, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
