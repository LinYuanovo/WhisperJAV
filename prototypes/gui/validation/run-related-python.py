"""Run related GUI regressions using existing pytest, with isolated settings."""
import os
from pathlib import Path
import sys
import tempfile

root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(root))
sys.path.append(str(Path(os.environ['USERPROFILE']) / '.vsm/installs/python/3.13.1/Lib/site-packages'))
with tempfile.TemporaryDirectory(prefix='aura-related-') as folder:
    for key in ('APPDATA', 'HOME', 'USERPROFILE'):
        os.environ[key] = folder
    os.environ['PYTEST_DISABLE_PLUGIN_AUTOLOAD'] = '1'
    import pytest
    raise SystemExit(pytest.main(['-q', '--tb=short', '--basetemp', str(Path(folder) / 'pytest'), '-o', 'addopts=',
        str(root / 'tests/test_gui_run_summary.py'), str(root / 'tests/test_gui_settings.py'),
        str(root / 'tests/test_gui_finish_each_file_default.py')]))
