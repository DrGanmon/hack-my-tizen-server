#!/usr/bin/env python3
import os,shutil,json,html,hashlib
from pathlib import Path
from hdr_manifest import validate
from common import ROOT,settings,secret,environment,dotnet,run
os.umask(0o077)
def main():
 cfg=settings();env=environment();stage=ROOT/'.local/stage';stage.mkdir(parents=True,exist_ok=True);dist=ROOT/'dist';dist.mkdir(exist_ok=True)
 # All generated or signed files stay outside the public source tree.
 for name,src in [('helper','helper'),('ui','ui')]:
  dst=stage/name
  if dst.exists():shutil.rmtree(dst)
  shutil.copytree(ROOT/'src'/src,dst)
 build_specs=[('src/runner/HyperTizenRunner.csproj','runner'),('src/optional-root/SamsungTvArchiveRoot.csproj','archive-root'),('src/optional-root/SamsungTvRootAgent.csproj','root-agent'),('src/core/overlay/OverlayCore.csproj','overlay-core'),('src/diagnostics/echo/EchoProbe.csproj','echo')]
 payload=stage/'helper/payload';payload.mkdir(exist_ok=True)
 for project,name in build_specs:
  out=ROOT/'.local/build'/name
  run([dotnet(),'build',ROOT/project,'-c','Release','-o',out,'--disable-build-servers','-p:RestoreConfigFile='+str(ROOT/'config/NuGet.offline.config')],env,'build-'+name+'.log')
  for p in out.iterdir():
   if p.suffix=='.dll' or p.name.endswith(('.deps.json','.runtimeconfig.json')):shutil.copy2(p,payload/p.name)
 manifest=ROOT/'.local/hdr-separated-lut/profile.json'
 if manifest.exists():
  validate(json.loads(manifest.read_text()))
  raw=manifest.parent/'lut_lin_tables.3d'
  if hashlib.sha256(raw.read_bytes()).hexdigest()!=json.loads(manifest.read_text())['raw_sha256']:raise ValueError('HDR table hash differs from manifest')
  shutil.copy2(manifest,payload/'hdr-tables.json')
 for source,target in [('LICENSE','LICENSE'),('licenses/VETRO-LICENSE','VETRO-LICENSE'),('licenses/ROOT-UNLICENSE','ROOT-UNLICENSE')]:shutil.copy2(ROOT/source,stage/'helper'/target)
 shutil.copy2(ROOT/'LICENSE',stage/'ui/LICENSE')
 (stage/'helper/service/control-token.txt').write_text(secret('control-token.txt'))
 (stage/'helper/service/capture-token.txt').write_text(secret('capture-token.txt'))
 # Public key for hack-my-tizen plugin packages (tools/build_plugin.py --init-key); private key stays local.
 pub=ROOT/'.private/signing/plugin-signing.pub'
 if pub.exists():shutil.copy2(pub,stage/'helper/service/plugin-signing.pub')
 # Keep UI and helper defaults consistent with the private, device-specific profile.
 controller=stage/'helper/service/capture-controller.js';s=controller.read_text().replace('ws://192.168.1.20:8090',cfg['hyperhdr_url']);controller.write_text(s)
 ui=stage/'ui/js/wsClient.js';s=ui.read_text().replace('ws://192.168.1.20:8090',cfg['hyperhdr_url']).replace('HyperHDR 192.168.1.20:8090','HyperHDR '+cfg['hyperhdr_url'][5:]);ui.write_text(s)
 navigation=stage/'ui/js/navigation.js';navigation.write_text(navigation.read_text().replace('192.0.2.10',cfg['tv_ip']))
 (stage/'ui/js/runner-config.js').write_text('window.HYPERTIZEN_CAPTURE_TOKEN='+json.dumps(secret('capture-token.txt'))+';\n')
 sign=cfg['signing'];assembly=ROOT/'.local/nuget/tizen.net.sdk/1.1.9/tools/netstandard1.6/Tizen.NET.Build.Tasks.dll'
 if not assembly.exists():raise RuntimeError('Tizen.NET SDK 1.1.9 fehlt im lokalen NuGet-Cache')
 for name,target in [('helper','HyperTizen-Starthelfer.wgt'),('ui','HyperTizen-Tizen6-UI.wgt')]:
  author=ROOT/sign['author'];distributor=ROOT/sign[name+'_distributor']
  values={'AuthorSigningPassword':(ROOT/sign['author_password_file']).read_text().strip(),'DistributorSigningPassword':(ROOT/sign[name+'_distributor_password_file']).read_text().strip()}
  signenv={**env,**values};project=stage/('sign-'+name+'.proj')
  esc=lambda p:html.escape(str(p),quote=True)
  project.write_text('<Project><UsingTask AssemblyFile="'+esc(assembly)+'" TaskName="Tizen.NET.Build.Tasks.Sign"/><Target Name="Sign"><Sign RootDir="'+esc(stage/name)+'" AuthorFile="'+esc(author)+'" AuthorPassword="$(AuthorSigningPassword)" DistFile="'+esc(distributor)+'" DistPassword="$(DistributorSigningPassword)" OutputSignedTpk="'+esc(dist/target)+'"/></Target></Project>')
  run([dotnet(),'msbuild',project,'-t:Sign'],signenv,'sign-'+name+'.log')
  print('Gebaut und signiert:',target)
 profile=stage/'profile';profile.mkdir(exist_ok=True)
 for name,value in [('ht-capture-mode.txt',str(cfg['capture_mode'])),('ht-capture-fps.txt',str(cfg['capture_fps'])),('ht-capture-size.txt',f"{cfg['capture_width']} {cfg['capture_height']}")]:(profile/name).write_text(value+'\n')
 (profile/'ht-capture-config.json').write_text(json.dumps({'enabled':cfg['capture_enabled'],'url':cfg['hyperhdr_url']}))
 (profile/'ht-direct-wled.json').write_text('{"enabled":false}\n')
 manifest={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in dist.glob('*.wgt')};(dist/'SHA256SUMS.json').write_text(json.dumps(manifest,indent=2))
 print('Fertig. Signierte WGT-Dateien enthalten lokale Zugriffsschlüssel und bleiben Git-ignoriert.')
if __name__=='__main__':main()
