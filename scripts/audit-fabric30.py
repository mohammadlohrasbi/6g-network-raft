"""Read-only audit. Run from any directory. --ledger requests live peer snapshots."""
import argparse
import csv
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def reason(path):
    try:
        text = (path.parent / "job.json").read_text()
    except OSError:
        return "log unavailable"
    for pattern, label in [
        ("MVCC_READ_CONFLICT", "MVCC conflict"),
        ("Cannot convert .*? to bool", "boolean conversion"),
        ("antenna [^ ]+ is not registered", "antenna missing"),
        ("policy [^ ]+ does not exist", "policy missing"),
        ("deadline exceeded|DEADLINE_EXCEEDED", "timeout"),
        ("ENDORSEMENT_POLICY_FAILURE", "endorsement policy"),
    ]:
        if re.search(pattern, text, re.I):
            return label
    return "inspect job.json"

def reports(root):
    totals = Counter()
    for path in sorted(root.glob("*/results.csv")):
        with path.open(encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                if row.get("tool") != "caliper":
                    continue
                try:
                    expected, good, bad = (int(row[k]) for k in ("tx_number","committed","rejected"))
                    if expected <= 0 or min(good,bad) < 0:
                        raise ValueError()
                except (KeyError,TypeError,ValueError):
                    totals["unknown"] += 1
                    print(path.parent.name, "unknown counts")
                    continue
                totals.update(rows=1, committed=good, rejected=bad)
                ok = str(row.get("ok")).lower() == "true"
                if good != expected or bad or not ok:
                    totals["incomplete"] += 1
                    totals["false_positive"] += int(ok)
                    print(path.parent.name, row.get("channel"), row.get("contract"),
                          good, expected, bad, reason(path))
    print(json.dumps(totals,sort_keys=True))
    return totals

def ledger():
    channels = re.findall(r'^\s*\[(\w+channel)\]=', (ROOT/"scripts/channel_contract_map.sh").read_text(), re.M)
    if len(set(channels)) != 20:
        raise ValueError("unexpected channel map")
    for channel in channels:
        tips = {}
        for org in range(1,9):
            host = f"peer0.org{org}.example.com"
            try:
                raw = subprocess.check_output(["docker","exec",host,"peer","channel","getinfo","-c",channel],
                                              timeout=15,stderr=subprocess.PIPE,text=True)
                info = json.loads(raw[raw.index("{"):])
                tip = (int(info["height"]),info["currentBlockHash"])
                if not tip[1] or tip[0]<1:
                    raise ValueError()
                tips[org] = tip
            except (subprocess.SubprocessError, OSError, ValueError, KeyError, TypeError):
                tips[org] = None
        state = "unknown" if None in tips.values() else "aligned" if len(set(tips.values())) == 1 else "recheck when idle"
        print(channel,state,json.dumps(tips),flush=True)
    for n in ("","2","3"):
        host = f"orderer{n}.example.com"
        log = subprocess.run(["docker","logs","--since","1h","--tail","5000",host],capture_output=True,text=True,timeout=20)
        events = [l for l in (log.stdout+log.stderr).splitlines() if re.search(r'leader changed|elected leader|became leader|lost quorum|no leader',l,re.I)]
        print(host,"log unavailable" if log.returncode else "recent Raft events",len(events))
        for line in events[-5:]:
            print(line[:300])

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ledger",action="store_true")
    args=parser.parse_args()
    reports(ROOT/"test-tools/bench-runs")
    if args.ledger:
        ledger()
