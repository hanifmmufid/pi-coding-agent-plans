#!/usr/bin/env python3
"""Report available reverse-engineering capabilities without installing anything."""
import json, shutil, subprocess

tools=['node','python3','chrome','chromium','docker','adb','java','jadx','apktool','ghidraAnalyzeHeadless','radare2','rizin','mitmproxy']
result={}
for t in tools:
    path=shutil.which(t)
    version=''
    if path:
        for args in ([t,'--version'],[t,'-version'],[t,'version']):
            try:
                p=subprocess.run(args,capture_output=True,text=True,timeout=4)
                version=(p.stdout or p.stderr).strip().splitlines()[0] if (p.stdout or p.stderr).strip() else ''
                if version: break
            except Exception: pass
    result[t]={'available':bool(path),'path':path,'version':version}
print(json.dumps(result,indent=2))
