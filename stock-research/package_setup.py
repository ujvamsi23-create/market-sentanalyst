"""Create the portable setup bundle and copy it into the user's stocks project."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import shutil

root = Path(__file__).resolve().parent
files = sorted(p for p in root.iterdir() if p.is_file() and p.suffix in {'.html', '.md', '.py', '.cjs', '.txt', '.cmd', '.json'} and p.name != 'market-data.json')
archive = root.parent / 'stock-research-setup.zip'
with ZipFile(archive, 'w', ZIP_DEFLATED) as z:
    for p in files:
        z.write(p, 'stock-research/' + p.name)
target = Path.cwd() / 'stock-research'
if target.resolve() != root:
    target.mkdir(exist_ok=True)
    for p in files:
        shutil.copy2(p, target / p.name)
print(str(archive))
print('Packaged', len(files), 'files;', archive.stat().st_size, 'bytes')
print('Project copy:', target)
