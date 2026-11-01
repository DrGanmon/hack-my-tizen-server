'use strict';
var http=require('http'), fs=require('fs'), path=require('path'), crypto=require('crypto');
var platform=require('./platform.js'), sdb=require('./sdb.js');
var token=fs.readFileSync(path.join(__dirname,'control-token.txt'),'utf8').trim();
var preflight=null;
var captureToken=fs.readFileSync(path.join(__dirname,'capture-token.txt'),'utf8').trim();
// Launches only the wake word app through sdbd (same mechanism as open-ui).
// Only our own apps (org.example.*), through the same sdbd queue as all SDK commands.
async function launchApp(appId){
 if(!/^org\.example\.[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(appId))throw Error('App not allowed');
 return sdbQueued(async function(){var client=await sdb.connect({host:'127.0.0.1',timeout:8000});
  try{return await sdb.exec(client,'shell:0 was_execute '+appId,{timeout:10000});}finally{sdb.close(client);}});
}
// TPK of a signed plugin package (installed by the plugin core): own package ids and plugin files only.
async function installApp(pkg,file){
 if(!/^org\.example\.[a-z0-9]+$/.test(pkg)||!/^\/home\/owner\/share\/tmp\/sdk_tools\/hmt\/plugins\/[a-z][a-z0-9-]{1,31}\/[A-Za-z0-9_\/.-]+\.tpk$/.test(file)||file.indexOf('..')>=0)throw Error('App package not allowed');
 return sdbQueued(async function(){var client=await sdb.connect({host:'127.0.0.1',timeout:8000});
  try{return await sdb.exec(client,'shell:0 vd_appinstall '+pkg+' '+file,{timeout:120000});}finally{sdb.close(client);}});
}
function sdbQueued(fn){var run=(runSDK.queue||Promise.resolve()).then(fn);runSDK.queue=run.catch(function(){});return run;}
// hack-my-tizen plugin core (docs/ARCHITECTURE.md). Without the bundled public key no package can be installed.
var pluginKey=null;try{pluginKey=crypto.createPublicKey(fs.readFileSync(path.join(__dirname,'plugin-signing.pub')));}catch(e){}
// Overlay core (server-owned process): staged from the payload into the SDK area whenever its files changed.
var overlayDir='/home/owner/share/tmp/sdk_tools/hmt/core/overlay';
// Staged after leftover processes of a previous server instance are ended (a running overlay core must not have
// its files replaced underneath it).
function stageOverlay(){try{fs.mkdirSync(overlayDir,{recursive:true,mode:0o777});['OverlayCore.dll','OverlayCore.deps.json','OverlayCore.runtimeconfig.json'].forEach(function(n){var src=path.join(__dirname,'../payload',n),dst=path.join(overlayDir,n);var data=fs.readFileSync(src);var same=false;try{same=fs.readFileSync(dst).equals(data);}catch(e){}if(!same)fs.writeFileSync(dst,data,{mode:0o644});});}catch(e){}}
// Secret broker store: the helper's private data area (owner, 0600), not readable by the SDK user plugins run as.
var plugins=require('./plugins.js')({dir:'/home/owner/share/tmp/sdk_tools/hmt',secretFile:'/opt/usr/home/owner/apps_rw/Ht6RtLocal/data/hmt/secrets.json',publicKey:pluginKey,runSDK:runSDK,installApp:installApp,launchApp:launchApp,core:fs.existsSync(path.join(__dirname,'../payload/OverlayCore.dll'))?[{id:'overlay',dir:overlayDir,run:['dotnet','OverlayCore.dll'],heartbeat:60,match:'[O]verlayCore.dll'}]:[]});
var captureCompat=require('./capture-compat.js')(plugins);
// Task manager (read-only /proc): own processes = server, overlay core, plugin programs and the wake word app.
var tasks=require('./tasks.js')({own:function(){
 var list=plugins.ownProcesses().concat([{pid:process.pid,owner:'server',label:'hack-my-tizen server'}]);
 try{fs.readdirSync('/proc').forEach(function(n){if(/^[0-9]+$/.test(n))try{if(/org\.example\.htwake/.test(fs.readFileSync('/proc/'+n+'/cmdline','utf8')))list.push({pid:Number(n),owner:'plugin:voice',label:'Wake-Word-App'});}catch(e){}});}catch(e){}
 return list;}});
plugins.cleanupPrevious().catch(function(){}).then(cleanupLegacy).catch(function(){}).then(function(){stageOverlay();plugins.autoStart(5000);});
// Leftovers of the former built-in capture and voice controllers (before hack-my-tizen plugins): stop files that
// would stop the plugin processes, and, once the homeassistant plugin holds its token in the secret broker, the
// former secret and settings files in the SDK area (the last copies of the HA token and go2rtc password there).
async function cleanupLegacy(){
 ['/tmp/hypertizen-capture.stop','/tmp/hypertizen-voice.stop','/home/owner/share/tmp/sdk_tools/ht-voice.stop'].forEach(function(f){try{fs.unlinkSync(f);}catch(e){}});
 if(!plugins.secretStored('homeassistant','token'))return;
 var stage='/home/owner/share/tmp/sdk_tools/';
 var files=['ht-assistant.json','ht-assistant-incoming.json','ht-go2rtc.json','ht-go2rtc-incoming.json','ht-assistant-meta.json','ht-voice-config.json','ht-voice-settings.json','ht-capture-config.json','ht-hdr-mode.txt','ht-hdr-profile.txt','ht-hdr-auto.txt','ht-capture-mode.txt','ht-capture-fps.txt','ht-capture-size.txt','ht-autostart.log'];
 await runSDK('cd '+stage+' && rm -f '+files.join(' ')+'; echo HT_LEGACY_REMOVED');
 files.forEach(function(f){try{fs.unlinkSync(stage+f);}catch(e){}});
}
function readBody(req,limit,raw){return new Promise(function(resolve,reject){var parts=[],size=0;req.on('data',function(c){size+=c.length;if(size>limit){reject(Object.assign(new Error('Too large'),{status:413}));req.destroy();return;}parts.push(c);});req.on('end',function(){var b=Buffer.concat(parts);if(raw){resolve(b);return;}if(!b.length){resolve(null);return;}try{resolve(JSON.parse(b.toString('utf8')));}catch(e){reject(Object.assign(new Error('Invalid JSON'),{status:400}));}});req.on('error',reject);});}
// sdbd accepts only one connection at a time: all SDK commands of capture, voice and the plugin supervisor run one
// after another instead of failing with "closed before handshake".
// A connection right after the previous one can still be refused while sdbd tears the old one down: retry those.
function runSDK(script){var run=(runSDK.queue||Promise.resolve()).then(function(){return attempt(3);});runSDK.queue=run.catch(function(){});return run;
 function attempt(left){return runSDKNow(script).catch(function(e){if(left>1&&/closed before handshake|reset|ECONNRESET|ECONNREFUSED/i.test(String(e&&e.message||e)))return new Promise(function(r){setTimeout(r,1000);}).then(function(){return attempt(left-1);});throw e;});}}
function runSDKNow(script){
 var id=crypto.randomBytes(8).toString('hex');
 var report='/home/owner/share/tmp/sdk_tools/ht-sdk-'+id+'.log';
 fs.writeFileSync(report,'',{mode:0o666});fs.chmodSync(report,0o666);
 var gate='/tmp/ht-sdk-gate-'+id;
 var wrapped='if /bin/mkdir '+gate+' 2>/dev/null; then ('+script+') >'+report+' 2>&1; fi';
 // Inline execution works under SDK; compress repeated paths to stay below the firmware argument limit.
 var encoded=require('zlib').gzipSync(Buffer.from(wrapped,'utf8')).toString('base64');
 var injection='new2.tpk`printf${IFS}%s${IFS}'+encoded+'|base64${IFS}-d|gzip${IFS}-d|bash`.tpk';
 function clean(){try{fs.unlinkSync(report)}catch(e){}}
 return sdb.connect({host:'127.0.0.1',timeout:8000}).then(function(c){
  return sdb.exec(c,'shell:0 appinstall tpk '+injection,{timeout:12000}).then(function(out){
   var captured=fs.readFileSync(report,'utf8');return captured||('NO_CAPTURED_OUTPUT; SDB: '+out);
  }).finally(function(){sdb.close(c);clean();});
 }).catch(function(e){clean();throw e;});
}

function reply(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'});res.end(JSON.stringify(value));}
http.createServer(async function(req,res){
 if(req.method==='OPTIONS'){reply(res,204,{});return;}
 // hack-my-tizen setup page (static, no secrets): tabs for the core and every installed plugin.
 if(req.method==='GET'&&(req.url==='/hmt'||req.url==='/hmt/')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self' ws: wss:; img-src 'self' blob: data:"});res.end(fs.readFileSync(path.join(__dirname,'hmt-ui.html')));return;}
 // Plugin runtime API: authenticated by the per-process token the supervisor handed to the plugin.
 if(req.url.indexOf('/hmt/v1/')===0){
  try{var rbody=req.method==='POST'?await readBody(req,65536,false):null;reply(res,200,await plugins.runtime(req,req.url,rbody));}
  catch(e){reply(res,e.status||500,{error:String(e.message||e)});}
  return;
 }
 // Plugin administration (TV key): list, install signed packages, enable/disable, settings, secrets, actions.
 // Task manager for the setup page (TV key): own processes, with ?all=1 every process on the TV.
 if(req.method==='GET'&&(req.url==='/tasks'||req.url==='/tasks?all=1')){var tauth=req.headers.authorization||'';if(tauth!=='Bearer '+captureToken&&tauth!=='Bearer '+token){reply(res,401,{error:'Unauthorized'});return;}reply(res,200,tasks.sample(req.url==='/tasks?all=1'));return;}
 if(req.url==='/plugins'||req.url.indexOf('/plugins/')===0||req.url.indexOf('/overlay/')===0){
  var pauth=req.headers.authorization||'';
  if(pauth!=='Bearer '+captureToken&&pauth!=='Bearer '+token){reply(res,401,{error:'Unauthorized'});return;}
  try{var install=req.url==='/plugins/install',upload=/\/uploads\/[a-z0-9_-]+\?file=/.test(req.url),raw=install||upload;var pbody=req.method==='POST'?await readBody(req,install?48*1024*1024:upload?16*1024*1024:65536,raw):null;reply(res,200,await plugins.admin(req,req.url,pbody));}
  catch(e){reply(res,e.status||500,{error:String(e.message||e)});}
  return;
 }
 // The former voice setup page moved into the hack-my-tizen page (plugin tabs); old bookmarks are redirected.
 if(req.method==='GET'&&(req.url==='/assistant'||req.url==='/assistant/')){res.writeHead(302,{'Location':'/hmt','Cache-Control':'no-store'});res.end();return;}
 // /capture/* for the HyperTizen UI app and tools: served by the ambilight plugin (capture-compat.js).
 if(req.url.indexOf('/capture/')===0){
  var credential=req.headers.authorization||'';
  if(credential!=='Bearer '+captureToken&&credential!=='Bearer '+token){reply(res,401,{error:'Unauthorized'});return;}
  try{var cbody=req.method==='POST'?await readBody(req,2048,false):null;var out=await captureCompat.handle(req.method,req.url,cbody);if(out===null){reply(res,404,{error:'Not found'});return;}reply(res,200,out);}
  catch(e){reply(res,e.status||500,{error:String(e.message||e)});}return;
 }
 if(req.method==='GET'&&req.url==='/health'){reply(res,200,{ready:true,root:platform.status().agent.connected});return;}
 var auth=req.headers.authorization||'';
 if(auth!=='Bearer '+token){reply(res,401,{error:'Unauthorized'});return;}
 try{
  if(req.method==='GET'&&req.url==='/status'){
   var info='';try{info=fs.readFileSync('/etc/info','utf8')}catch(e){}
   var readable=false;try{var fd=fs.openSync('/usr/lib/libtzcapturec.so','r');fs.closeSync(fd);readable=true}catch(e){}
   reply(res,200,{state:platform.status(),firmware:info,preflight:preflight,tzCaptureReadable:readable});return;
  }
  if(req.method==='POST'&&req.url==='/stage'){
   var input='';for await(var chunk of req){input+=chunk;if(input.length>24*1024*1024){reply(res,413,{error:'Too large'});return;}}
   var upload=JSON.parse(input);
   if(!/^[A-Za-z0-9_.-]{1,120}\.(dll|json|so|wgt|tpk)$/.test(upload.name)||upload.name.indexOf('..')>=0){reply(res,400,{error:'Invalid payload name'});return;}
   var dest='/home/owner/share/tmp/sdk_tools/'+upload.name,bytes=Buffer.from(upload.data,'base64');
   fs.writeFileSync(dest,bytes);reply(res,200,{path:dest,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});return;
  }
  if(req.method==='POST'&&req.url==='/sdk-exec'){
   var input='';for await(var chunk of req){input+=chunk;if(input.length>32768){reply(res,413,{error:'Too large'});return;}}
   var request=JSON.parse(input);if(typeof request.command!=='string'){reply(res,400,{error:'Missing command'});return;}
   reply(res,200,{output:await runSDK(request.command)});return;
  }
  if(req.method==='POST'&&req.url==='/install-ui-update'){
   var client=await sdb.connect({host:'127.0.0.1',timeout:8000});
   try{var result=await sdb.exec(client,'shell:0 vd_appinstall Ht6UiLocal /home/owner/share/tmp/sdk_tools/HyperTizen-Tizen6-UI.wgt',{timeout:60000});reply(res,200,{output:result});}
   finally{sdb.close(client);}return;
  }
  if(req.method==='POST'&&req.url==='/open-ui'){
   var client=await sdb.connect({host:'127.0.0.1',timeout:8000});
   try{var result=await sdb.exec(client,'shell:0 was_execute Ht6UiLocal.HyperTizenUI',{timeout:10000});reply(res,200,{output:result});}
   finally{sdb.close(client);}return;
  }
  if(req.method==='POST'&&req.url==='/install-helper-update'){
   var client=await sdb.connect({host:'127.0.0.1',timeout:8000});
   // Only this helper can be updated through this endpoint; its author signature must match.
   try{var result=await sdb.exec(client,'shell:0 vd_appinstall Ht6RtLocal /home/owner/share/tmp/sdk_tools/HyperTizen-Starthelfer.wgt',{timeout:60000});reply(res,200,{output:result});}
   finally{sdb.close(client);}return;
  }
  if(req.method==='POST'&&req.url==='/direct-preflight'){
   var cp=require('child_process');
   try{var result=cp.execFileSync('/bin/sh',['-c',"id; getcap /usr/bin/dotnet /usr/sbin/sdbd-tarlauncher; cat /etc/info.ini 2>/dev/null | head -30"],{timeout:5000,encoding:'utf8'});reply(res,200,{direct:true,output:result});}
   catch(e){reply(res,200,{direct:false,error:String(e.message||e)});}return;
  }
  if(req.method==='POST'&&req.url==='/preflight'){
   var command="printf 'HT_BEGIN\\n'; id; cat /etc/info; getcap /usr/bin/dotnet /usr/sbin/sdbd-tarlauncher; ls /usr/share/dotnet/shared/Microsoft.NETCore.App; /usr/bin/tar --help | grep -- --to-command; printf 'HT_END\\n'";
   var output=await runSDK(command);preflight={output:output};
   preflight.passed=output.indexOf('HT_BEGIN')>=0&&output.indexOf('cap_sys_admin')>=0&&output.indexOf('cap_setgid')>=0&&output.indexOf('cap_setuid')>=0&&output.indexOf('--to-command')>=0&&output.indexOf('3.1.')>=0;
   reply(res,200,preflight);return;
  }
  if(req.method==='POST'&&req.url==='/start'){
   if(!preflight||!preflight.passed){reply(res,409,{error:'Preflight must pass first'});return;}
   platform.start();reply(res,202,{started:true});return;
  }
  if(req.method==='POST'&&req.url==='/stop'){platform.stop();reply(res,200,{stopped:true});return;}
  if(req.method==='POST'&&req.url==='/exec'){
   if(!platform.status().agent.connected){reply(res,409,{error:'No authenticated root agent'});return;}
   var data='';for await(var chunk of req){data+=chunk;if(data.length>32768){reply(res,413,{error:'Too large'});return;}}
   var body=JSON.parse(data);if(typeof body.command!=='string'){reply(res,400,{error:'Missing command'});return;}
   var cmd='echo '+Buffer.from(body.command,'utf8').toString('base64')+' | base64 -d | sh';
   reply(res,200,await platform.execute(cmd,Math.min(Number(body.timeout)||15000,60000)));return;
  }
  reply(res,404,{error:'Not found'});
 }catch(e){reply(res,500,{error:String(e.message||e)});}
}).listen(8097,'0.0.0.0').on('upgrade',function(req,socket){
 // Live view websocket: /plugins/<id>/live or /plugins/core/live; the TV key comes as subprotocol "hmt.<key>",
 // since browsers cannot set headers on websockets.
 var m=/^\/plugins\/([a-z][a-z0-9-]{1,31})\/live$/.exec(req.url||'');
 var offered=String(req.headers['sec-websocket-protocol']||'').split(',').map(function(x){return x.trim();});
 var granted=offered.filter(function(x){return x==='hmt.'+captureToken||x==='hmt.'+token;})[0];
 if(!m||!granted){socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');return;}
 var conn=require('./ws.js').accept(req,socket,granted);if(!conn)return;
 try{var stop=plugins.subscribe(m[1],conn.send);conn.onClose(stop);}catch(e){conn.send({kind:'error',error:String(e.message||e)});conn.close();}
});
