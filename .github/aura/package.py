"""Package the matching fork backend and UI after checks, in CI only."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile
from email.parser import Parser

from sync import git, artifact_folder


def package_files(folder, data, wheels):
    name = data['release_tag'] + '-update.zip'
    templates = Path(__file__).parent
    build = {**data, 'wheel_sha256': {wheel.name: hashlib.sha256(wheel.read_bytes()).hexdigest() for wheel in wheels}}
    readme = (f'浮光安装与更新 · {data["upstream_tag"]}\n\n'
              '1. 先安装对应版本的上游 WhisperJAV。\n'
              '2. 将本压缩包全部解压，双击「安装浮光.cmd」。\n'
              '3. 安装完成后，双击桌面的「WhisperJAV 浮光」。\n\n'
              '安装入口会自动查找上游安装位置；找到多个位置或未找到时会请你选择。\n'
              '有运行中的程序或任务时，会询问是否帮你关闭；确认后中断处理并继续安装。\n'
              '以后更新同样双击安装入口。若上游版本不同，会提示先更新上游程序。\n'
              '本包复用现有推理环境，不重新下载模型。安装失败时请保留窗口中的错误信息。\n\n'
              'Advanced: install.ps1 -Python <installed Python path>\n'
              f'Fork commit: {data["candidate"]}\n')
    with zipfile.ZipFile(folder / name, 'w', zipfile.ZIP_DEFLATED) as archive:
        for wheel in wheels:
            archive.write(wheel, wheel.name)
        archive.writestr('install.ps1', templates.joinpath('install.ps1').read_text(encoding='utf-8-sig').encode('utf-8-sig'))
        archive.writestr('安装浮光.cmd', templates.joinpath('install.cmd').read_text(encoding='utf-8-sig').replace('\r\n', '\n').replace('\n', '\r\n').encode('utf-8'))
        archive.writestr('README.txt', readme.encode('utf-8-sig'))
        archive.writestr('build.json', json.dumps(build, indent=2))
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
    for wheel in files:
        with zipfile.ZipFile(wheel) as archive:
            metadata = Parser().parsestr(archive.read(next(name for name in archive.namelist() if name.endswith('.dist-info/METADATA'))).decode())
        if metadata['Name'] == 'whisperjav':
            data['backend_version'] = metadata['Version']
    if not data.get('backend_version'):
        raise RuntimeError('Backend wheel metadata was not found')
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
