"""Generate public-schema browser fixture under isolated settings folders."""
import json
import os
from pathlib import Path
import sys
import tempfile

repo = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(repo))
with tempfile.TemporaryDirectory(prefix='aura-catalog-') as folder:
    for name in ('HOME', 'USERPROFILE', 'APPDATA'):
        os.environ[name] = folder
    from aura_gui.api import DesktopAPI
    api = DesktopAPI()
    catalog = api.get_desktop_catalog()
    catalog['language'] = {'language': 'zh-CN'}
    schemas = {}
    for option in catalog['options']['pass1-pipeline']:
        pipeline = option['id']
        values = catalog['defaults'].get(pipeline, {})
        schemas[pipeline] = api.get_desktop_pass_schema({'pipeline': pipeline, 'sensitivity': values.get('sensitivity', 'balanced'), 'speechSegmenter': values.get('segmenter', 'whisperseg'), 'sceneDetector': 'semantic'})
    (Path(__file__).parent / 'desktop-schemas.json').write_text(json.dumps(schemas, ensure_ascii=False), encoding='utf-8')
    destination = Path(__file__).parent / 'desktop-catalog.json'
    destination.write_text(json.dumps(catalog, ensure_ascii=False), encoding='utf-8')
