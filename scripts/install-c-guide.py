#!/usr/bin/env python3
"""Publish only the C field guide and links, preserving locally deployed engines."""
import fcntl
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

release = "d944d7e9e4fbe84b8284ceed109425aa676bbbcf"
fourth = "40bcad600d15ab8abf4ab8ad21dd5bb4e10f4704"
third = "0758845f3ad73aa25bd154f8727025ed679c0195"
previous = "b55842306259712646abcbdd35813f83fe045738"
base = "ea883580a362a51a1eb2d84bec4cbc22c545a415"
public = Path("public")
guide = public / "c-lab-guide.html"
form = public / "dynamic-c.html"
book = public / "test-guide-fa.html"
if public.is_symlink() or not public.is_dir() or not Path(".git").is_dir():
    raise SystemExit("STOP: run from the project root")
lock = open("/run/lock/6g-dynamic-install.lock", "a")
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

def source(rev, path):
    return subprocess.check_output(["git", "show", f"{rev}:{path}"]).decode()

def linked(path, text):
    new = source(release, path)
    if path == guide:
        if text is not None and text != new and text != source(fourth, path) and text != source(third, path) and text != source(previous, path):
            raise SystemExit("STOP: existing custom c-lab-guide.html")
        return new
    if text == new or text == source(base, path):
        return new
    # Older or customized dashboard: insert links only. Never replace controls.
    if 'href="c-lab-guide.html' in text:
        return text
    start = text.find('id="dynamic-c"' if path == book else 'id="plan"')
    if start < 0:
        start = text.find("<h2")
    pos = text.find("</h2>", start) if start >= 0 else -1
    if pos < 0:
        raise SystemExit(f"STOP: missing heading in {path}")
    block = ('<p><strong><a href="c-lab-guide.html" target="_blank" rel="noopener">'
             'راهنمای تصویری سناریوی C</a></strong>'
             ' · <a href="c-lab-guide.html#inputs" target="_blank" rel="noopener">ورودی‌ها و حسابگر</a>'
             ' · <a href="c-lab-guide.html#outputs" target="_blank" rel="noopener">تفسیر خروجی‌ها</a>'
             ' · <a href="c-lab-guide.html#menu" target="_blank" rel="noopener">تحلیل ۱۶ آزمون</a></p>')
    pos += len("</h2>")
    text = text[:pos] + block + text[pos:]
    if path == form and 'id="pairName"' in text and 'id="labHelp"' not in text and "</html>" in text:
        link = new.split('<p><a id="labHelp"', 1)[1].split("</p>", 1)[0]
        script = new.rsplit("<script>", 1)[1].split("</script>", 1)[0]
        end = text.find("</select>", text.index('id="pairName"'))
        if end >= 0:
            end += len("</select>")
            if text[end:].lstrip().startswith("</label>"):
                end = text.index("</label>", end) + len("</label>")
            text = text[:end] + '<p><a id="labHelp"' + link + "</p>" + text[end:]
            text = text.replace("</html>", "<script>" + script + "</script></html>", 1)
    print("PRESERVED_LOCAL_HTML", path)
    return text

def promote(path, text):
    if path == guide:
        return text
    if 'id="c-guide-entry"' in text:
        text = text.replace("c-lab-guide.html?v=c16-4", "c-lab-guide.html?v=c16-5")
        text = text.replace("راهنمای تصویری سناریوی C · ویرایش چهارم · ۱۶ آزمون",
                            "راهنمای تصویری سناریوی C · ویرایش پنجم · ۱۶ آزمون")
        text = text.replace("c-lab-guide.html?v=c16-3", "c-lab-guide.html?v=c16-5")
        text = text.replace("راهنمای تصویری سناریوی C · ویرایش سوم · ۱۶ آزمون",
                            "راهنمای تصویری سناریوی C · ویرایش پنجم · ۱۶ آزمون")
        text = text.replace("c-lab-guide.html?v=c16-2", "c-lab-guide.html?v=c16-5")
        return text.replace("راهنمای تصویری سناریوی C · ۱۶ آزمون",
                            "راهنمای تصویری سناریوی C · ویرایش پنجم · ۱۶ آزمون")
    url = "c-lab-guide.html?v=c16-5"
    if path == form:
        for anchor, target in (("dynamic-c", "start"), ("dc-tests", "menu")):
            text = text.replace(f'href="test-guide-fa.html#{anchor}"',
                                f'href="{url}#{target}" target="_blank" rel="noopener"')
    banner = """<div id="c-guide-entry" dir="rtl" style="margin:16px 0;padding:18px;border:1px solid #77cbb9;border-radius:16px;background:#e4f7f3;color:#13384a;line-height:1.9">
<strong style="display:block;color:#11384d;font-size:1.15rem">راهنمای تصویری سناریوی C · ویرایش پنجم · ۱۶ آزمون</strong>
<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px">"""
    for anchor, label in (("menu","انتخاب و تحلیل ۱۶ آزمون"), ("inputs","ورودی‌ها و حسابگر"),
                          ("outputs","تفسیر خروجی‌ها"), ("recovery","رفع خطا")):
        style = "background:#076861;color:white!important" if anchor == "menu" else "background:white;color:#084e52!important"
        banner += (f'<a href="{url}#{anchor}" target="_blank" rel="noopener" '
                   f'style="{style};padding:6px 12px;border-radius:9px;font-size:1rem">{label}</a>')
    banner += '</div><a href="test-guide-fa.html#dynamic-c" style="color:#155489!important">پیوست قبلی سناریوی C</a></div>'
    if path == book:
        banner = banner.replace('href="test-guide-fa.html#dynamic-c"', 'href="#dynamic-c"')
    start = text.find('<main') if path == book else 0
    end = text.find('</header>', max(start, 0))
    pos = end + len('</header>') if end >= 0 else text.find('<h2')
    if pos < 0:
        raise SystemExit(f"STOP: no safe insertion point in {path}")
    return text[:pos] + '\n' + banner + '\n' + text[pos:]

old, wanted = {}, {}
for path in (guide, form, book):
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise SystemExit(f"STOP: unexpected path {path}")
    old[path] = None if path == guide and not path.exists() else path.read_bytes()
    wanted[path] = promote(path, linked(path, None if old[path] is None else old[path].decode())).encode()

backup = Path(tempfile.mkdtemp(prefix="c-guide-backup.", dir=Path.home()))
print("Backup:", backup, flush=True)
for path in wanted:
    if old[path] is not None:
        shutil.copy2(path, backup / path.name)

def publish(path, content):
    with tempfile.NamedTemporaryFile(dir=public, delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
            if path.exists():
                st = path.stat()
                os.fchown(f.fileno(), st.st_uid, st.st_gid)
                os.fchmod(f.fileno(), st.st_mode & 0o777)
            else:
                os.fchmod(f.fileno(), 0o644)
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)

changed = []
try:
    for path, data in wanted.items():
        if old[path] == data:
            continue
        if path.is_symlink() or (path.read_bytes() if path.exists() else None) != old[path]:
            raise RuntimeError(f"STOP: concurrent change in {path}")
        publish(path, data)
        changed.append(path)
    for path, data in wanted.items():
        served = subprocess.check_output(["curl", "--noproxy", "*", "-fsS", "--max-time", "30",
                                          "--retry", "2", "--retry-connrefused",
                                          "http://127.0.0.1:3000/" + path.name])
        if served != data:
            raise RuntimeError(f"Unexpected dashboard response for {path}")
        if path != guide and b'id="c-guide-entry"' not in served:
            raise RuntimeError(f"Missing guide entry in {path}")
        print("LOCAL_HTTP_OK", path)
except BaseException:
    for path in reversed(changed):
        if not path.is_symlink() and path.read_bytes() == wanted[path]:
            if old[path] is None:
                path.unlink()
            else:
                publish(path, old[path])
    print("ROLLBACK: check backup", backup)
    raise
print("PASS_C_GUIDE_INSTALLED", "changed=", len(changed))
