"""Remove only redundant regular staging copies. Keep all rollback data."""
import filecmp
from pathlib import Path
import re

repo = Path('/root/6g-network-raft')
count = size = 0
for backup in repo.parent.iterdir():
    if not re.fullmatch(r'(compare30|causes31|matrix32)-backup\.[a-zA-Z0-9]{8}', backup.name):
        continue
    staging = backup / 'new'
    if backup.is_symlink() or staging.is_symlink() or not staging.is_dir():
        continue
    for area in ('server', 'public', 'scripts'):
        folder = staging / area
        if folder.is_symlink() or not folder.is_dir() or (repo / area).is_symlink():
            continue
        for p in folder.iterdir():
            original = repo / area / p.name
            if p.suffix not in ('.js', '.html', '.py') or p.is_symlink() or original.is_symlink():
                continue
            if p.is_file() and original.is_file() and filecmp.cmp(p, original, shallow=False):
                n = p.stat().st_size
                p.unlink()
                size += n
                count += 1
print('CLEANED_STAGING', count, 'files', size, 'bytes')
