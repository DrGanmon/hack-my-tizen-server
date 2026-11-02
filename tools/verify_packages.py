#!/usr/bin/env python3
import base64,json,hashlib,subprocess,ssl,zipfile,xml.etree.ElementTree as ET
import sys as _sys,pathlib as _pathlib;_sys.path.insert(0,str(_pathlib.Path(__file__).resolve().parents[1]/'sdk/tools'))
from common import settings,secret,DIST,WORKSPACE
NS={'ds':'http://www.w3.org/2000/09/xmldsig#'}
def public_certificate(path,password):
 r=subprocess.run(['openssl','pkcs12','-in',str(WORKSPACE/path),'-passin','file:'+str(WORKSPACE/password),'-clcerts','-nokeys'],capture_output=True,text=True)
 if r.returncode:r=subprocess.run(['openssl','pkcs12','-legacy','-in',str(WORKSPACE/path),'-passin','file:'+str(WORKSPACE/password),'-clcerts','-nokeys'],capture_output=True,text=True)
 if r.returncode:raise RuntimeError('Zertifikat lässt sich nicht lesen; keine Kennwortausgabe')
 p=r.stdout.index('-----BEGIN CERTIFICATE-----');return ssl.PEM_cert_to_DER_cert(r.stdout[p:])
def main():
 all_settings=settings();cfg=all_settings['signing'];author=public_certificate(cfg['author'],cfg['author_password_file'])
 for name,file in [('helper','HyperTizen-Starthelfer.wgt'),('ui','HyperTizen-Tizen6-UI.wgt')]:
  dist=public_certificate(cfg[name+'_distributor'],cfg[name+'_distributor_password_file'])
  with zipfile.ZipFile(DIST/file) as z:
   for signature,expected in [('author-signature.xml',author),('signature1.xml',dist)]:
    doc=ET.fromstring(z.read(signature));certs=[base64.b64decode(e.text) for e in doc.findall('.//ds:X509Certificate',NS)];assert expected in certs,'Zertifikatsidentität weicht ab'
   if name=='ui':
    assert all_settings['hyperhdr_url'].encode() in z.read('js/wsClient.js')
    assert all_settings['tv_ip'].encode() in z.read('js/navigation.js')
    assert secret('capture-token.txt').encode() in z.read('js/runner-config.js')
    assert not any(secret('control-token.txt').encode() in z.read(n) for n in z.namelist() if not n.endswith('/'))
   else:
    assert b'captureCompat' in z.read('service/main.js'),'capture routes served by the ambilight plugin'
    for kind in ['control','capture']:assert z.read('service/'+kind+'-token.txt').decode().strip()==secret(kind+'-token.txt')
    for name2 in ['OverlayCore.dll','SamsungTvArchiveRoot.dll','SamsungTvRootAgent.dll']:assert 'payload/'+name2 in z.namelist()
    assert not any(n.startswith('payload/'+x) for n in z.namelist() for x in ('HyperTizenRunner','EchoProbe','hdr-tables')),'runner, voice service and HDR tables belong to the plugin packages'
  print('PASS:',file,'– Signaturidentitäten und Schlüsseltrennung geprüft.')
 manifest=json.loads((DIST/'SHA256SUMS.json').read_text())
 for file,digest in manifest.items():assert hashlib.sha256((DIST/file).read_bytes()).hexdigest()==digest
 print('PASS: Paket-Prüfsummen stimmen.')
if __name__=='__main__':main()
