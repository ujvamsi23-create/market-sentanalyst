"""Prepare a local React bundle from npm or the installed JupyterLab distribution."""
from pathlib import Path
import shutil

root = Path(__file__).resolve().parent
dest = root / 'public'
dest.mkdir(exist_ok=True)
modules = root / 'node_modules'
react = modules / 'react/umd/react.production.min.js'
dom = modules / 'react-dom/umd/react-dom.production.min.js'
if react.exists() and dom.exists():
    bundle = react.read_text('utf8') + '\n' + dom.read_text('utf8')
    license_text = (modules / 'react/LICENSE').read_text('utf8')
else:
    import jupyterlab
    static = Path(jupyterlab.__file__).parent / 'static'
    files = [static / '6540.51c00e890179a4832552.js', static / '961.29c067b15a524e556eed.js']
    bundle = 'window.webpackChunk_jupyterlab_application_top=[];\n' + '\n'.join(f.read_text('utf8') for f in files)
    bundle += '''
;(function(){
const modules=Object.assign({},...self.webpackChunk_jupyterlab_application_top.map(chunk=>chunk[1]));
const cache={};
function get(id){
 if(id===44914)id=96540;
 if(cache[id])return cache[id].exports;
 const mod=cache[id]={exports:{}};
 modules[id](mod,mod.exports,get);
 return mod.exports;
}
window.React=get(96540);
window.ReactDOM=get(22551);
delete window.webpackChunk_jupyterlab_application_top;
}());'''
    license_text = '\n'.join(Path(str(f)+'.LICENSE.txt').read_text('utf8') for f in files)
    licenses = static / 'third-party-licenses.json'
    if licenses.exists():
        import json
        for item in json.loads(licenses.read_text('utf8')).get('packages', []):
            if item.get('name') in ('react', 'react-dom', 'scheduler'):
                license_text += '\n' + item.get('extractedText','')
(dest/'react-runtime.js').write_text(bundle,encoding='utf8')
(dest/'react-licenses.txt').write_text(license_text,encoding='utf8')
