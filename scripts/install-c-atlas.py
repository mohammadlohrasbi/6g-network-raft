#!/usr/bin/env python3
"""Install the map renderer on top of the server's existing Scenario C UI."""
import fcntl
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

base = '68657238f365e80539b5347f217f69d77e6075ae'
release = 'd3171e9734b8c052233df03f75606b27512b0a54'
js, html = Path('public/dynamic-c.js'), Path('public/dynamic-c.html')
if not Path('.git').is_dir() or js.parent.is_symlink() or any(p.is_symlink() or not p.is_file() for p in (js, html)):
    raise SystemExit('STOP: check dashboard project root and files')
lock = open('/run/lock/6g-dynamic-install.lock','a')
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

def read(rev):
    return subprocess.check_output(['git','show',rev+':'+str(js)]).decode()

original = {p:p.read_bytes() for p in (js,html)}
local, page = original[js].decode(), original[html].decode()
old, new = read(base), read(release)
start = old.index(' const devices=new Map(run.rows')
block = old[start:old.index('\n}',start)]
module = new[len(old.replace(block,' drawAtlas(run);')):]
if not module.startswith('\n// BEGIN C ATLAS 1') or old.replace(block,' drawAtlas(run);')+module != new:
    raise SystemExit('STOP: unexpected release diff')
if local.count(block)==1 and 'drawAtlas(' not in local and 'function atlasFrame(' not in local:
    local = local.replace(block,' drawAtlas(run);') + module
elif not (local.endswith(module) and local.count(' drawAtlas(run);')==1 and block not in local):
    raise SystemExit('STOP: customized map preserved')
if not all(k in page for k in ['id="map"','id="preview"','class="pair"']):
    raise SystemExit('STOP: unknown Scenario C layout')
page, count = re.subn(r'<script src="dynamic-c\.js(?:\?[^"]*)?"', '<script src="dynamic-c.js?v=atlas1"', page)
if count != 1:
    raise SystemExit('STOP: no unique Scenario C script tag')
wanted={js:local.encode(),html:page.encode()}
subprocess.run(['node','--check','-'], input=wanted[js],check=True)
backup=Path(tempfile.mkdtemp(prefix='atlas-backup.',dir=Path.home()))
print('Backup:',backup,flush=True)
for p in original:
    shutil.copy2(p,backup/p.name)

def publish(p,b):
    st=p.stat()
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as f:
        tmp=Path(f.name)
        try:
            f.write(b)
            f.flush()
            os.fsync(f.fileno())
            os.fchown(f.fileno(),st.st_uid,st.st_gid)
            os.fchmod(f.fileno(),st.st_mode & 0o777)
            os.replace(tmp,p)
        finally:
            tmp.unlink(missing_ok=True)

changed=[]
try:
    for p,b in wanted.items():
        if p.is_symlink() or p.read_bytes()!=original[p]:
            raise RuntimeError('Concurrent edit: '+str(p))
        if b!=original[p]:
            publish(p,b)
            changed.append(p)
    for p,b in wanted.items():
        url='http://127.0.0.1:3000/'+p.name+'?v=atlas1'
        served=subprocess.check_output(['curl','--noproxy','*','-fsS','--max-time','25','--retry','2',url])
        if served!=b:
            raise RuntimeError('Unexpected local response for '+str(p))
        print('LOCAL_HTTP_OK',p)
except BaseException:
    for p in reversed(changed):
        if not p.is_symlink() and p.read_bytes()==wanted[p]:
            publish(p,original[p])
    print('ROLLBACK: check backup',backup)
    raise
print('PASS_C_ATLAS_INSTALLED changed=',len(changed))
