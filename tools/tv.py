#!/usr/bin/env python3
import argparse,json,base64,time,urllib.request,urllib.error,http.client,shlex,os
from common import ROOT,settings,secret,redact
os.umask(0o077)
def api(action,data=None,method=None):
 cfg=settings();q=urllib.request.Request('http://'+cfg['tv_ip']+':8097/'+action,headers={'Authorization':'Bearer '+secret('control-token.txt'),'Content-Type':'application/json'},data=json.dumps(data).encode() if data is not None else None,method=method or ('GET' if action.endswith('status') else 'POST'))
 try:
  with urllib.request.urlopen(q,timeout=60) as r:return json.load(r)
 except urllib.error.HTTPError as e:raise RuntimeError(redact(e.read().decode())) from None
def upload(path):return api('stage',{'name':path.name,'data':base64.b64encode(path.read_bytes()).decode()})
def configure():
 cfg=settings();mode=int(cfg['capture_mode']);fps=int(cfg['capture_fps']);w=int(cfg['capture_width']);h=int(cfg['capture_height'])
 if mode not in range(5) or not 5<=fps<=60 or not 64<=w<=960 or not 36<=h<=540:raise ValueError('Ungültiges Capture-Profil')
 api('capture/stop')
 directory='/home/owner/share/tmp/sdk_tools/'
 values={'ht-capture-mode.txt':str(mode),'ht-capture-fps.txt':str(fps),'ht-capture-size.txt':f'{w} {h}','ht-direct-wled.json':'{"enabled":false}'}
 script='; '.join('printf %s '+shlex.quote(v)+' > '+shlex.quote(directory+k) for k,v in values.items())
 result=api('sdk-exec',{'command':script+'; printf HT_PROFILE_READY'})
 if 'HT_PROFILE_READY' not in result.get('output',''):raise RuntimeError('TV-Profil wurde nicht bestätigt; configure erneut ausführen und Status prüfen')
 api('capture/server',{'url':cfg['hyperhdr_url']})
 api('capture/hdr',{'enabled':bool(cfg.get('hdr_enabled',False)),'profile':cfg.get('hdr_profile','pq')})
 api('capture/hdr-auto',{'enabled':bool(cfg.get('hdr_automatic',False))})
 return api('capture/start') if cfg['capture_enabled'] else api('capture/status')
def update(helper=True,ui=True):
 if helper:
  upload(ROOT/'dist/HyperTizen-Starthelfer.wgt')
  try:r=api('install-helper-update')
  except (http.client.RemoteDisconnected,ConnectionResetError):r=None
  if r is not None and 'install completed' not in r.get('output',''):raise RuntimeError('Helper-Installation nicht bestätigt')
  deadline=time.monotonic()+60
  while True:
   try:api('status');break
   except Exception:
    if time.monotonic()>deadline:raise
    time.sleep(2)
 if ui:
  upload(ROOT/'dist/HyperTizen-Tizen6-UI.wgt');r=api('install-ui-update')
  if 'install completed' not in r.get('output',''):raise RuntimeError('UI-Installation nicht bestätigt')
 return configure()
def update_helper():
 # Helper only: no UI install and no capture profile change; the helper restarts and resumes capture itself.
 before=api('capture/status');upload(ROOT/'dist/HyperTizen-Starthelfer.wgt')
 try:r=api('install-helper-update')
 except (http.client.RemoteDisconnected,ConnectionResetError):r=None
 if r is not None and 'install completed' not in r.get('output',''):raise RuntimeError('Helper-Installation nicht bestätigt')
 deadline=time.monotonic()+90
 while True:
  try:api('status');break
  except Exception:
   if time.monotonic()>deadline:raise
   time.sleep(2)
 after=api('capture/status')
 return {'helper_installed':True,'capture_before':{'pid':before.get('pid'),'connected':before.get('connected')},'capture_after':{'pid':after.get('pid'),'running':after.get('running'),'connected':after.get('connected')}}
def main():
 p=argparse.ArgumentParser(description='Lokaler TV-Starthelfer; verwendet nur private Einstellungen/Zugriffsschlüssel.');p.add_argument('action',choices=['status','start','stop','configure','update','update-helper','open-ui']);a=p.parse_args()
 r=configure() if a.action=='configure' else update() if a.action=='update' else update_helper() if a.action=='update-helper' else api('open-ui') if a.action=='open-ui' else api('capture/'+a.action)
 print(redact(json.dumps(r,indent=2,ensure_ascii=False)))
if __name__=='__main__':main()
