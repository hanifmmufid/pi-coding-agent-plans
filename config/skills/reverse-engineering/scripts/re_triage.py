#!/usr/bin/env python3
"""Safe target triage: metadata and hash only; never executes the target."""
import argparse, hashlib, json, os, pathlib, subprocess, sys, time

def sha256(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()

p=argparse.ArgumentParser()
p.add_argument('target')
p.add_argument('--case', required=True)
a=p.parse_args()
t=pathlib.Path(a.target).expanduser()
case=pathlib.Path(a.case).expanduser(); (case/'evidence').mkdir(parents=True,exist_ok=True)
if not t.exists(): raise SystemExit(f'target not found: {t}')
if t.is_file():
    record={'target':str(t.resolve()),'type':'file','size':t.stat().st_size,'sha256':sha256(t),'timestamp':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
else:
    record={'target':str(t.resolve()),'type':'directory','timestamp':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
out=case/'evidence'/'triage.json'; out.write_text(json.dumps(record,indent=2)+'\n')
(case/'target.sha256').write_text((record.get('sha256','directory-not-hashed')+'  '+str(t)+'\n'))
print(json.dumps(record,indent=2))
