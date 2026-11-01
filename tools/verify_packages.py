#!/usr/bin/env python3
import base64,json,hashlib,subprocess,ssl,zipfile,xml.etree.ElementTree as ET
from common import ROOT,settings,secret
from hdr_manifest import validate
NS={'ds':'http://www.w3.org/2000/09/xmldsig#'}
def public_certificate(path,password):
 r=subprocess.run(['openssl','pkcs12','-in',str(ROOT/path),'-passin','file:'+str(ROOT/password),'-clcerts','-nokeys'],capture_output=True,text=True)
 if r.returncode:r=subprocess.run(['openssl','pkcs12','-legacy','-in',str(ROOT/path),'-passin','file:'+str(ROOT/password),'-clcerts','-nokeys'],capture_output=True,text=True)
 if r.returncode:raise RuntimeError('Zertifikat lässt sich nicht lesen; keine Kennwortausgabe')
 p=r.stdout.index('-----BEGIN CERTIFICATE-----');return ssl.PEM_cert_to_DER_cert(r.stdout[p:])
def main():
 all_settings=settings();cfg=all_settings['signing'];author=public_certificate(cfg['author'],cfg['author_password_file'])
 for name,file in [('helper','HyperTizen-Starthelfer.wgt'),('ui','HyperTizen-Tizen6-UI.wgt')]:
  dist=public_certificate(cfg[name+'_distributor'],cfg[name+'_distributor_password_file'])
  with zipfile.ZipFile(ROOT/'dist'/file) as z:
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
    manifest=ROOT/'.local/hdr-separated-lut/profile.json'
    if manifest.exists():
     expected=validate(json.loads(manifest.read_text()));assert json.loads(z.read('payload/hdr-tables.json'))==expected,'HDR table binding differs'
    for name2 in ['HyperTizenRunner.dll','SamsungTvArchiveRoot.dll','SamsungTvRootAgent.dll']:assert 'payload/'+name2 in z.namelist()
  print('PASS:',file,'– Signaturidentitäten und Schlüsseltrennung geprüft.')
 manifest=json.loads((ROOT/'dist/SHA256SUMS.json').read_text())
 for file,digest in manifest.items():assert hashlib.sha256((ROOT/'dist'/file).read_bytes()).hexdigest()==digest
 print('PASS: Paket-Prüfsummen stimmen.')
if __name__=='__main__':main()
