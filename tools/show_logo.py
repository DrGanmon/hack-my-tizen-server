#!/usr/bin/env python3
"""Shows the animated assistant symbol (OverlayProbe --logo) once on the TV for 6 s, then cleans up.

Stages only the three probe files, starts the overlay in the background, waits, prints the log and removes
the staged files. No microphone, no app launch, no volume change. Run only with the user's approval.
"""
import json,time,hashlib
from common import ROOT
from tv import api,upload
R='/home/owner/share/tmp/sdk_tools/';NAMES=['OverlayProbe.dll','OverlayProbe.runtimeconfig.json','OverlayProbe.deps.json']
def main():
 d=ROOT/'.private/backups'/time.strftime('overlay-logo-%Y%m%d-%H%M%S');d.mkdir(parents=True)
 st=api('capture/status');(d/'before.json').write_text(json.dumps(st));print('CAPTURE before pid',st['pid'],'connected',st['connected'])
 out=ROOT/'.local/build/overlay'
 for n in NAMES:
  r=upload(out/n)
  if r.get('sha256')!=hashlib.sha256((out/n).read_bytes()).hexdigest():raise RuntimeError('upload not confirmed '+n)
 print(api('sdk-exec',{'command':'(/usr/bin/dotnet '+R+'OverlayProbe.dll --logo; echo LOGO_EXIT=$?) </dev/null >'+R+'ht-logo.log 2>&1 & echo LOGO_PID=$!'})['output'].strip())
 time.sleep(10)
 o=api('sdk-exec',{'command':'grep -v -i warn '+R+'ht-logo.log | tail -6; rm -f '+' '.join(R+n for n in NAMES)+' '+R+'ht-logo.log; ls '+R+' | grep -c -E "OverlayProbe|ht-logo"'})['output']
 (d/'result.json').write_text(json.dumps({'output':o}));print(o.strip())
 st=api('capture/status');(d/'after.json').write_text(json.dumps(st));print('CAPTURE after pid',st['pid'],'connected',st['connected'])
if __name__=='__main__':main()
