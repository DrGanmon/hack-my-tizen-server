'use strict';
// hack-my-tizen plugin core (docs/ARCHITECTURE.md): signed plugin packages, manifests, per-plugin settings and
// secrets, a supervisor for plugin processes, the runtime API for registered processes and the admin API.
// No plugin code is ever loaded into this process: plugins are manifests plus their own programs.
var fs=require('fs'),path=require('path'),crypto=require('crypto');
var ID_RE=/^[a-z][a-z0-9-]{1,31}$/,VERSION_RE=/^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$/,FILE_RE=/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}(\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}){0,7}$/;
var ARG_RE=/^[A-Za-z0-9._:\/=-]{1,200}$/,NAME_RE=/^[a-z][a-z0-9_-]{0,31}$/,APP_RE=/^[A-Za-z0-9]{2,20}(\.[A-Za-z0-9_-]{1,40}){1,5}$/;
var MAX_FILE=32*1024*1024,MAX_PACKAGE=48*1024*1024,MAX_FILES=200,API=1;

function fail(message){var e=new Error(message);e.status=400;throw e;}
function isObject(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}

// ---- Manifest ----
function validateField(name,f){
 if(!NAME_RE.test(name)||!isObject(f))fail('setting '+name+' invalid');
 var types=['int','number','string','bool','enum','json'];if(types.indexOf(f.type)<0)fail('setting '+name+': unknown type');
 if(f.label!==undefined&&(typeof f.label!=='string'||f.label.length>80))fail('setting '+name+': label');
 if(f.type==='enum'&&!(Array.isArray(f.values)&&f.values.length>0&&f.values.length<=50&&f.values.every(function(v){return typeof v==='string'&&v.length<=64;})))fail('setting '+name+': values');
 if(f.suggest_upload!==undefined&&!NAME_RE.test(f.suggest_upload))fail('setting '+name+': suggest_upload');
 if(f.suggest!==undefined&&!(Array.isArray(f.suggest)&&f.suggest.length<=20&&f.suggest.every(function(v){return isObject(v)&&typeof v.value==='string'&&typeof v.label==='string'&&v.label.length<=60;})))fail('setting '+name+': suggest');
 if(f.type==='string'&&f.pattern!==undefined){if(typeof f.pattern!=='string'||f.pattern.length>300)fail('setting '+name+': pattern');try{new RegExp(f.pattern);}catch(e){fail('setting '+name+': pattern');}}
 var d=f.default;if(d!==undefined){try{coerce(f,d);}catch(e){fail('setting '+name+': default '+e.message);}}
}
function validateManifest(m){
 if(!isObject(m))fail('manifest must be an object');
 if(!ID_RE.test(m.id||''))fail('manifest id invalid');
 if(m.id==='overlay'||m.id==='core'||m.id==='server')fail('manifest id reserved');
 if(typeof m.name!=='string'||!m.name||m.name.length>60||/[<>\u0000-\u001f]/.test(m.name))fail('manifest name invalid');
 if(!VERSION_RE.test(m.version||''))fail('manifest version invalid');
 if(m.api!==API)fail('manifest api must be '+API);
 var depends=m.depends||[];if(!Array.isArray(depends)||depends.length>8||!depends.every(function(d){return ID_RE.test(d);}))fail('manifest depends invalid');
 var procs=m.processes||[];if(!Array.isArray(procs)||procs.length>4)fail('manifest processes invalid');
 var names={};procs.forEach(function(p){
  if(!isObject(p)||!NAME_RE.test(p.name||'')||names[p.name])fail('process name invalid');names[p.name]=1;
  if(!Array.isArray(p.run)||p.run.length<1||p.run.length>16||!p.run.every(function(a){return typeof a==='string'&&ARG_RE.test(a)&&a.indexOf('..')<0;}))fail('process '+p.name+': run invalid');
  if(p.run[0]!=='dotnet'&&!FILE_RE.test(p.run[0]))fail('process '+p.name+': program must be dotnet or a plugin file');
  if(p.restart!==undefined&&['always','never'].indexOf(p.restart)<0)fail('process '+p.name+': restart');
  if(p.heartbeat!==undefined&&!(Number.isInteger(p.heartbeat)&&p.heartbeat>=5&&p.heartbeat<=600))fail('process '+p.name+': heartbeat 5-600 s');
  // Process name some TV libraries check (the capture library only serves /usr/bin/tzcapturesample, as the helper
  // has always started the runner); only plain names under /usr/bin.
  if(p.argv0!==undefined&&!/^\/usr\/bin\/[a-z0-9_-]{1,40}$/.test(p.argv0))fail('process '+p.name+': argv0');
 });
 var apps=m.apps||[];if(!Array.isArray(apps)||apps.length>2)fail('manifest apps invalid');
 apps.forEach(function(a){if(!isObject(a)||!FILE_RE.test(a.tpk||'')||!/\.tpk$/.test(a.tpk)||!APP_RE.test(a.id||'')||!APP_RE.test(a.package||'')||['with-process','never'].indexOf(a.launch||'never')<0)fail('app invalid');});
 var settings=m.settings||{};if(!isObject(settings)||Object.keys(settings).length>40)fail('manifest settings invalid');
 Object.keys(settings).forEach(function(k){validateField(k,settings[k]);});
 var secrets=m.secrets||{};if(!isObject(secrets)||Object.keys(secrets).length>8)fail('manifest secrets invalid');
 Object.keys(secrets).forEach(function(k){var s=secrets[k];if(!NAME_RE.test(k)||!isObject(s)||(s.pattern!==undefined&&typeof s.pattern!=='string'))fail('secret '+k+' invalid');if(s.pattern)try{new RegExp(s.pattern);}catch(e){fail('secret '+k+': pattern');}});
 var uses=m.uses_secrets||[];if(!Array.isArray(uses)||uses.length>8||!uses.every(function(u){return typeof u==='string'&&/^[a-z][a-z0-9-]{1,31}\/[a-z][a-z0-9_-]{0,31}$/.test(u)&&(m.depends||[]).indexOf(u.split('/')[0])>=0;}))fail('manifest uses_secrets invalid (owner must be a dependency)');
 var uploads=m.uploads||{};if(!isObject(uploads)||Object.keys(uploads).length>4)fail('manifest uploads invalid');
 Object.keys(uploads).forEach(function(k){var u=uploads[k];if(!NAME_RE.test(k)||!isObject(u)||!/^\.[a-z0-9]{1,8}$/.test(u.extension||'')||!(Number.isInteger(u.max_bytes)&&u.max_bytes>0&&u.max_bytes<=16*1024*1024)||!(Number.isInteger(u.max_files)&&u.max_files>=1&&u.max_files<=20)||(u.magic!==undefined&&!/^[A-Za-z0-9]{1,8}$/.test(u.magic))||(u.magic_offset!==undefined&&!(Number.isInteger(u.magic_offset)&&u.magic_offset>=0&&u.magic_offset<=64)))fail('upload '+k+' invalid');});
 var actions=m.actions||[];if(!Array.isArray(actions)||actions.length>16||!actions.every(function(a){return NAME_RE.test(a);}))fail('manifest actions invalid');
 return m;
}
// ---- Plugin UI description (registered at runtime; values are still checked against the signed manifest) ----
// {"sections":[{"title":"…","fields":["setting or secret name",…],"widget":"rules"|undefined,"hint":"…"}],"live":true}
// Report of a plugin for its tab on the setup page (e.g. timings of the last requests): a small table, memory only.
function validateReport(id,body){
 if(!/^[a-z][a-z0-9_-]{0,31}$/.test(id)||!isObject(body))fail('report invalid');
 function cell(v){if(v===null||v===undefined)return '';if(typeof v==='number'&&isFinite(v))return v;if(typeof v!=='string'||v.length>200||/[\u0000-\u001f]/.test(v))fail('report cell invalid');return v;}
 if(typeof body.title!=='string'||!body.title||body.title.length>60||/[<>\u0000-\u001f]/.test(body.title))fail('report title invalid');
 if(body.hint!==undefined&&(typeof body.hint!=='string'||body.hint.length>300||/[<>]/.test(body.hint)))fail('report hint invalid');
 if(!Array.isArray(body.columns)||!body.columns.length||body.columns.length>12||!body.columns.every(function(c){return typeof c==='string'&&c.length&&c.length<=40&&!/[<>]/.test(c);}))fail('report columns invalid');
 if(!Array.isArray(body.rows)||body.rows.length>50||!body.rows.every(function(r){return Array.isArray(r)&&r.length===body.columns.length;}))fail('report rows invalid');
 return {id:id,title:body.title,hint:body.hint||null,columns:body.columns.slice(),rows:body.rows.map(function(r){return r.map(cell);})};
}
function validateUi(m,ui){
 if(!isObject(ui)||!Array.isArray(ui.sections)||ui.sections.length>12||JSON.stringify(ui).length>32768)fail('ui invalid');
 var known=Object.keys(m.settings||{}).concat(Object.keys(m.secrets||{})).concat(Object.keys(m.uploads||{}));
 // Optional choices per setting (e.g. the pipelines of the connected Home Assistant), shown as a selection list.
 var choices={};if(ui.choices!==undefined){if(!isObject(ui.choices))fail('ui choices');Object.keys(ui.choices).forEach(function(k){var list=ui.choices[k];
  if(!m.settings||!m.settings[k]||!Array.isArray(list)||list.length>50||!list.every(function(o){return isObject(o)&&typeof o.value==='string'&&o.value.length<=100&&typeof o.label==='string'&&o.label.length<=80&&!/[<>]/.test(o.label);}))fail('ui choices '+k);
  choices[k]=list.map(function(o){return {value:o.value,label:o.label};});});}
 return {live:ui.live!==false,choices:choices,sections:ui.sections.map(function(sec){
  if(!isObject(sec)||typeof sec.title!=='string'||!sec.title||sec.title.length>60||/[<>]/.test(sec.title))fail('ui section title');
  if(!Array.isArray(sec.fields)||sec.fields.length>20||!sec.fields.every(function(f){return known.indexOf(f)>=0;}))fail('ui fields must be manifest settings or secrets');
  if(sec.widget!==undefined&&['rules'].indexOf(sec.widget)<0)fail('ui widget');
  if(sec.hint!==undefined&&(typeof sec.hint!=='string'||sec.hint.length>300||/[<>]/.test(sec.hint)))fail('ui hint');
  return {title:sec.title,fields:sec.fields,widget:sec.widget,hint:sec.hint};})};
}
// ---- Settings ----
function coerce(f,v){
 if(f.type==='int'){var n=Number(v);if(!Number.isInteger(n))throw Error('must be an integer');if(f.min!==undefined&&n<f.min||f.max!==undefined&&n>f.max)throw Error('out of range');return n;}
 if(f.type==='number'){var x=Number(v);if(!isFinite(x))throw Error('must be a number');if(f.min!==undefined&&x<f.min||f.max!==undefined&&x>f.max)throw Error('out of range');return x;}
 if(f.type==='bool'){if(typeof v!=='boolean')throw Error('must be true or false');return v;}
 if(f.type==='enum'){if(f.values.indexOf(v)<0)throw Error('not allowed');return v;}
 if(f.type==='string'){if(typeof v!=='string'||v.length>(f.maxLength||500)||/[\u0000-\u001f]/.test(v))throw Error('invalid text');if(f.pattern&&v!==''&&!new RegExp(f.pattern).test(v))throw Error('does not match');return v;}
 if(f.type==='json'){var t=JSON.stringify(v);if(t===undefined||t.length>(f.maxBytes||16384))throw Error('too large');return JSON.parse(t);}
 throw Error('unknown type');
}
function defaults(schema){var out={};Object.keys(schema||{}).forEach(function(k){var f=schema[k];out[k]=f.default!==undefined?coerce(f,f.default):f.type==='bool'?false:f.type==='json'?null:f.type==='int'||f.type==='number'?(f.min||0):f.type==='enum'?f.values[0]:'';});return out;}
// Fields missing in a request keep their stored value; unknown fields are rejected.
function mergeSettings(schema,current,body){
 if(!isObject(body))fail('settings must be an object');var out=Object.assign({},defaults(schema),current||{});
 Object.keys(body).forEach(function(k){if(!schema||!schema[k])fail('unknown setting '+k);try{out[k]=coerce(schema[k],body[k]);}catch(e){fail(k+': '+e.message);}});
 return out;
}
// ---- Package ----
function parsePackage(buf,publicKey){
 if(!Buffer.isBuffer(buf)||buf.length>MAX_PACKAGE)fail('package too large');
 if(buf.length<10||buf.slice(0,6).toString('ascii')!=='HMTP1\n')fail('not a hack-my-tizen package');
 var indexLength=buf.readUInt32BE(6);if(indexLength<2||indexLength>1024*1024||10+indexLength>buf.length)fail('package index invalid');
 var index;try{index=JSON.parse(buf.slice(10,10+indexLength).toString('utf8'));}catch(e){fail('package index invalid');}
 if(!isObject(index)||typeof index.signed!=='string'||typeof index.signature!=='string')fail('package index invalid');
 var ok=false;try{ok=crypto.verify(null,Buffer.from(index.signed,'utf8'),publicKey,Buffer.from(index.signature,'base64'));}catch(e){ok=false;}
 if(!ok)fail('package signature invalid');
 var signed;try{signed=JSON.parse(index.signed);}catch(e){fail('package content invalid');}
 var plugin=validateManifest(signed.plugin);
 if(!Array.isArray(signed.files)||signed.files.length>MAX_FILES)fail('package files invalid');
 var at=10+indexLength,seen={},files=[];
 signed.files.forEach(function(f){
  if(!isObject(f)||!FILE_RE.test(f.path||'')||f.path==='plugin.json'||seen[f.path])fail('package path invalid: '+String(f&&f.path));seen[f.path]=1;
  if(!Number.isInteger(f.size)||f.size<0||f.size>MAX_FILE||at+f.size>buf.length)fail('package size invalid: '+f.path);
  if(['0644','0755'].indexOf(f.mode)<0)fail('package mode invalid: '+f.path);
  var data=buf.slice(at,at+f.size);at+=f.size;
  if(crypto.createHash('sha256').update(data).digest('hex')!==f.sha256)fail('package checksum mismatch: '+f.path);
  files.push({path:f.path,mode:f.mode,data:data});
 });
 if(at!==buf.length)fail('package has trailing data');
 // Everything a process or app refers to must be part of the package.
 (plugin.processes||[]).forEach(function(p){if(p.run[0]!=='dotnet'&&!seen[p.run[0]])fail('process program missing: '+p.run[0]);});
 (plugin.apps||[]).forEach(function(a){if(!seen[a.tpk])fail('app package missing: '+a.tpk);});
 return {plugin:plugin,files:files};
}
function quote(s){return "'"+String(s).replace(/'/g,"'\\''")+"'";}

module.exports=function(opts){
 var root=opts.dir,publicKey=opts.publicKey,runSDK=opts.runSDK,now=opts.now||Date.now,server=opts.server||'http://127.0.0.1:8097';
 // Core processes belong to the server (overlay): always on, own directory, same supervision and token scheme.
 // Optional hook before a process starts (e.g. the legacy controller hands its runner over to a plugin).
 var beforeStart=opts.beforeStart||null;
 // Apps a plugin declares (TPK): installed with the package and launched on the plugin's request (server owns sdbd).
 var installApp=opts.installApp||null,launchApp=opts.launchApp||null;
 var core=(opts.core||[]).filter(function(c){return c&&ID_RE.test(c.id)&&c.dir&&Array.isArray(c.run);});
 var pluginsDir=path.join(root,'plugins'),settingsDir=path.join(root,'settings'),secretsDir=path.join(root,'secrets'),runDir=path.join(root,'run'),stateFile=path.join(root,'state.json');
 [root,pluginsDir,settingsDir,runDir].forEach(function(d){try{fs.mkdirSync(d,{recursive:true,mode:0o777});fs.chmodSync(d,0o777);}catch(e){}});
 var state={plugins:{}};try{state=JSON.parse(fs.readFileSync(stateFile,'utf8'));if(!isObject(state.plugins))state={plugins:{}};}catch(e){}
 function saveState(){fs.writeFileSync(stateFile+'.tmp',JSON.stringify(state));fs.renameSync(stateFile+'.tmp',stateFile);}
 function manifest(id){try{return validateManifest(JSON.parse(fs.readFileSync(path.join(pluginsDir,id,'plugin.json'),'utf8')));}catch(e){return null;}}
 // Runtime bookkeeping per plugin process: pid, token, registration, heartbeat, failures.
 var procs={},tokens={},events=[],seq=0,waiters=[],reports={};
 function key(id,name){return id+'/'+name;}
 function publish(source,type,data,target){
  var e={seq:++seq,time:new Date(now()).toISOString(),source:source,type:type,target:target||null,data:data===undefined?null:data};
  events.push(e);if(events.length>300)events.shift();
  var ready=waiters;waiters=[];ready.forEach(function(w){w();});
  // Webhook: registered processes get their events pushed (the long-poll stays available as a fallback).
  Object.keys(procs).forEach(function(k){var r=procs[k],id=k.split('/')[0];if(r.webhook&&r.pid&&e.source!==id&&(e.target===null||e.target===id))deliver(r,e);});
  live.forEach(function(l){if(e.source===l.id||e.target===l.id||(e.target===null&&e.source==='core'))l.send({kind:'event',event:e});});
  return e;
 }
 var live=[];
 // POST to a plugin's local webhook, authenticated with its process token (the plugin checks it).
 function deliver(r,e){
  try{var u=new (require('url').URL)(r.webhook),body=Buffer.from(JSON.stringify(e));
   var q=require('http').request({host:'127.0.0.1',port:Number(u.port),path:u.pathname,method:'POST',timeout:5000,headers:{'Content-Type':'application/json','Content-Length':body.length,'Authorization':'Bearer '+r.token}},function(res){res.resume();r.webhookStatus=res.statusCode;});
   q.on('error',function(err){r.webhookStatus='error '+err.code;});q.on('timeout',function(){q.destroy();});q.end(body);}catch(x){r.webhookStatus='error';}
 }
 function eventsFor(id,since){return events.filter(function(e){return e.seq>since&&e.source!==id&&(e.target===null||e.target===id);});}
 // The firmware limits SDK command lines to roughly 430 characters and only runs signed script files (UEP), so
 // commands stay short: they work relative to the hack-my-tizen directory.
 function inRoot(cmd){return 'cd '+quote(root)+' && '+cmd;}
 // ---- Settings and secrets ----
 function getSettings(id){var m=manifest(id);if(!m)fail('plugin not installed');var cur={};try{cur=JSON.parse(fs.readFileSync(path.join(settingsDir,id+'.json'),'utf8'));}catch(e){}
  var out=defaults(m.settings);Object.keys(cur).forEach(function(k){if(m.settings&&m.settings[k])try{out[k]=coerce(m.settings[k],cur[k]);}catch(e){}});return out;}
 function setSettings(id,body){var m=manifest(id);if(!m)fail('plugin not installed');var merged=mergeSettings(m.settings,getSettings(id),body);
  fs.writeFileSync(path.join(settingsDir,id+'.json'),JSON.stringify(merged),{mode:0o644});publish('core','settings.changed',merged,id);return merged;}
 // Secret broker: secrets live only in the server's private store (owner user, 0600, not readable by the SDK user the
 // plugins run as). A plugin stores its own declared secrets and reads its own or those its manifest lists in
 // uses_secrets (owner/name of a dependency). Values never reach SDK-readable files; every access is audited.
 var secretFile=opts.secretFile||path.join(root,'.secrets-test.json'),audit=[];
 function loadSecrets(){try{return JSON.parse(fs.readFileSync(secretFile,'utf8'));}catch(e){return {};}}
 function saveSecrets(store){fs.mkdirSync(path.dirname(secretFile),{recursive:true,mode:0o700});fs.writeFileSync(secretFile+'.tmp',JSON.stringify(store),{mode:0o600});fs.chmodSync(secretFile+'.tmp',0o600);fs.renameSync(secretFile+'.tmp',secretFile);}
 function record(plugin,owner,name,action){audit.push({time:new Date(now()).toISOString(),plugin:plugin,secret:owner+'/'+name,action:action});if(audit.length>100)audit.shift();}
 function users(owner,name){return Object.keys(state.plugins).filter(function(o){var m=manifest(o);return o===owner||m&&(m.uses_secrets||[]).indexOf(owner+'/'+name)>=0;});}
 function setSecret(id,name,value,by){
  var m=manifest(id);if(!m)fail('plugin not installed');var s=m.secrets&&m.secrets[name];if(!s)fail('unknown secret '+name);
  if(typeof value!=='string'||value.length<1||value.length>1024||/[\u0000-\u001f]/.test(value)||(s.pattern&&!new RegExp(s.pattern).test(value)))fail('secret '+name+' invalid');
  var store=loadSecrets();store[id]=store[id]||{};store[id][name]={value:value,updated:new Date(now()).toISOString()};saveSecrets(store);record(by||'admin',id,name,'set');
  users(id,name).forEach(function(u){publish('core','secrets.changed',{owner:id,name:name},u);});return {stored:true,name:name};
 }
 function getSecret(who,owner,name){
  var m=manifest(owner),own=manifest(who);if(!m||!own||!(m.secrets&&m.secrets[name]))fail('unknown secret');
  if(who!==owner&&(own.uses_secrets||[]).indexOf(owner+'/'+name)<0){record(who,owner,name,'denied');var f=new Error('Forbidden');f.status=403;throw f;}
  var e=(loadSecrets()[owner]||{})[name];record(who,owner,name,e?'read':'missing');if(!e){var n=new Error('not set');n.status=404;throw n;}return {value:e.value,updated:e.updated};
 }
 // ---- Uploads: files a plugin declares (e.g. own wake word models), stored readable for the plugin's processes ----
 var uploadsDir=path.join(root,'uploads');
 function uploadDef(id,name){var m=manifest(id);var u=m&&m.uploads&&m.uploads[name];if(!u)fail('unknown upload area');return u;}
 function listUploads(id,name){var u=uploadDef(id,name),dir=path.join(uploadsDir,id,name);try{return fs.readdirSync(dir).filter(function(f){return f.slice(-u.extension.length)===u.extension;}).sort().map(function(f){var st=fs.statSync(path.join(dir,f));return {file:f,size:st.size,uploaded:st.mtime.toISOString()};});}catch(e){return [];}}
 function storeUpload(id,name,file,data){
  var u=uploadDef(id,name);if(!new RegExp('^[a-z0-9_-]{1,40}'+u.extension.replace('.','\\.')+'$').test(file||''))fail('file name: lower case letters, digits, - and _ with '+u.extension);
  if(!Buffer.isBuffer(data)||!data.length||data.length>u.max_bytes)fail('file size 1..'+u.max_bytes+' bytes');
  if(u.magic&&data.slice(u.magic_offset||0,(u.magic_offset||0)+u.magic.length).toString('ascii')!==u.magic)fail('not a '+u.extension+' file');
  var existing=listUploads(id,name);if(existing.length>=u.max_files&&!existing.some(function(e){return e.file===file;}))fail('at most '+u.max_files+' files');
  var dir=path.join(uploadsDir,id,name);fs.mkdirSync(dir,{recursive:true,mode:0o755});fs.writeFileSync(path.join(dir,file+'.tmp'),data,{mode:0o644});fs.renameSync(path.join(dir,file+'.tmp'),path.join(dir,file));
  publish('core','uploads.changed',{name:name,file:file},id);return {stored:file,size:data.length};
 }
 function deleteUpload(id,name,file){uploadDef(id,name);if(!/^[a-z0-9_-]{1,40}\.[a-z0-9]{1,8}$/.test(file))fail('file name');try{fs.unlinkSync(path.join(uploadsDir,id,name,file));}catch(e){fail('no such file');}publish('core','uploads.changed',{name:name,file:file,deleted:true},id);return {deleted:file};}
 // ---- Processes ----
 async function startProcess(id,p){
  var k=key(id,p.name),token=crypto.randomBytes(24).toString('hex'),coreEntry=core.filter(function(c){return c.id===id;})[0],dir=coreEntry?coreEntry.dir:path.join(pluginsDir,id);
  if(beforeStart)await beforeStart(id,p.name);
  var handover=path.join(runDir,'token-'+crypto.randomBytes(8).toString('hex')),h='run/'+path.basename(handover);
  fs.writeFileSync(handover,token,{mode:0o644});
  // Environment: HMT_ROOT, HMT_PLUGIN, HMT_PROCESS; the working directory is the plugin directory. The token is at
  // $HMT_ROOT/secrets/<plugin>/.token-<process>, secrets at $HMT_ROOT/secrets/<plugin>/<name> (both 0600).
  var program=p.run[0]==='dotnet'?'/usr/bin/dotnet':'./'+p.run[0],args=p.run.slice(1).map(quote).join(' '),launch=p.argv0?'bash -c '+quote('exec -a '+p.argv0+' '+program+(args?' '+args:''))+' x':program+(args?' '+args:''),rel=coreEntry?path.relative(root,dir):'plugins/'+id;
  var out;
  // Two short calls (command length limit): hand over the token, then start the process.
  try{await runSDK(inRoot('umask 077&&mkdir -p secrets/'+id+' data/'+id+'&&cp '+h+' secrets/'+id+'/.token-'+p.name+';rm -f '+h));
   out=await runSDK('cd '+quote(path.join(root,rel))+'&&HMT_ROOT='+quote(root)+' HMT_PLUGIN='+id+' HMT_PROCESS='+p.name+' setsid '+launch+' </dev/null >'+quote(path.relative(path.join(root,rel),path.join(runDir,id+'-'+p.name+'.log')))+' 2>&1 & echo HMT_PID=$!');}
  finally{try{fs.unlinkSync(handover);}catch(e){}}
  var m=/HMT_PID=([0-9]+)/.exec(String(out));if(!m)throw Error('process '+k+' did not start: '+String(out).slice(-300));
  Object.keys(tokens).forEach(function(t){if(tokens[t].key===k)delete tokens[t];});tokens[token]={id:id,name:p.name,key:k,core:!!coreEntry};
  var r=procs[k]=procs[k]||{failures:0};state.pids=state.pids||{};state.pids[k]=Number(m[1]);saveState();r.pid=Number(m[1]);r.started=now();r.registered=null;r.heartbeat=null;r.status=null;r.next=0;r.token=token;r.webhook=null;r.webhookStatus=null;
  return r;
 }
 // The recorded PID can be setsid's waiting parent (TV) with the program as its child: end children and parent.
 function killTree(pids){var list=pids.join(' ');return 'for p in '+list+'; do pkill -TERM -P $p; kill $p; done 2>/dev/null; sleep 1; for p in '+list+'; do pkill -KILL -P $p; kill -9 $p; done 2>/dev/null; true';}
 function alive(pid){try{fs.accessSync('/proc/'+pid);return true;}catch(e){return false;}}
 async function stopProcess(id,name){
  var k=key(id,name),r=procs[k];if(!r||!r.pid)return;
  try{await runSDK(killTree([Number(r.pid)]));}catch(e){}
  r.pid=null;if(state.pids&&state.pids[k]){delete state.pids[k];saveState();}Object.keys(tokens).forEach(function(t){if(tokens[t].key===k)delete tokens[t];});
 }
 async function stopPlugin(id){var m=manifest(id);if(!m)return;for(var p of (m.processes||[]))await stopProcess(id,p.name);}
 // One supervision pass: start enabled plugins' processes, restart dead or silent ones with backoff.
 // Concurrent callers share the pass that is already running.
 var running=null;
 function tick(){if(!running)running=pass().finally(function(){running=null;});return running;}
 async function pass(){
  {
   for(var c of core)await supervise(c.id,{name:c.id,run:c.run,restart:'always',heartbeat:c.heartbeat||60});
   for(var id of Object.keys(state.plugins)){
    var info=state.plugins[id],m=manifest(id);if(!m||!info.enabled)continue;
    var missing=(m.depends||[]).filter(function(d){return !(state.plugins[d]&&state.plugins[d].enabled&&manifest(d));});
    info.blocked=missing.length?'missing '+missing.join(','):null;if(missing.length)continue;
    for(var p of (m.processes||[]))await supervise(id,p);
   }
  }
 }
 async function supervise(id,p){
     var k=key(id,p.name),r=procs[k],t=now();
     var silent=r&&r.pid&&p.heartbeat&&t-(r.heartbeat||r.registered||r.started)>p.heartbeat*1000;
     if(r&&r.pid&&alive(r.pid)&&!silent)return;
     if(r&&r.pid){publish('core','process.lost',{process:p.name,reason:silent?'heartbeat':'exited'},id);if(silent)await stopProcess(id,p.name);r.pid=null;r.failures++;r.next=t+Math.min(60000,5000*Math.pow(2,Math.min(r.failures-1,4)));}
     if(r&&r.started&&p.restart==='never')return;
     if(r&&t<r.next)return;
     try{await startProcess(id,p);}catch(e){r=procs[k]=procs[k]||{failures:0};r.failures++;r.error=e.message;r.next=t+Math.min(60000,5000*Math.pow(2,Math.min(r.failures-1,4)));}
 }
 // ---- Install / remove ----
 async function install(buf){
  var pkg=parsePackage(buf,publicKey),id=pkg.plugin.id,staging=path.join(pluginsDir,'.'+id+'-'+crypto.randomBytes(4).toString('hex')),target=path.join(pluginsDir,id);
  await stopPlugin(id);
  fs.mkdirSync(staging,{recursive:true,mode:0o755});
  try{
   pkg.files.forEach(function(f){var p=path.join(staging,f.path);fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o755});fs.writeFileSync(p,f.data,{mode:parseInt(f.mode,8)});fs.chmodSync(p,parseInt(f.mode,8));});
   fs.writeFileSync(path.join(staging,'plugin.json'),JSON.stringify(pkg.plugin,null,1),{mode:0o644});
   if(fs.existsSync(target))removeTree(target);fs.renameSync(staging,target);
  }catch(e){try{removeTree(staging);}catch(x){}throw e;}
  for(var a of (pkg.plugin.apps||[])){if(!installApp)fail('apps not supported');var out=await installApp(a.package,path.join(target,a.tpk));if(!/install completed|SUCCESS|ok/i.test(String(out)))fail('app '+a.package+' not installed: '+String(out).slice(-200));}
  var info=state.plugins[id]=Object.assign({enabled:false},state.plugins[id],{version:pkg.plugin.version,installed:new Date(now()).toISOString()});saveState();
  publish('core','plugin.installed',{id:id,version:pkg.plugin.version});
  return {id:id,version:pkg.plugin.version,enabled:info.enabled,files:pkg.files.length};
 }
 function removeTree(p){var st=fs.lstatSync(p);if(st.isDirectory()){fs.readdirSync(p).forEach(function(n){removeTree(path.join(p,n));});fs.rmdirSync(p);}else fs.unlinkSync(p);}
 async function uninstall(id){
  if(!ID_RE.test(id)||!state.plugins[id])fail('plugin not installed');
  var dependents=Object.keys(state.plugins).filter(function(o){var m=manifest(o);return o!==id&&m&&(m.depends||[]).indexOf(id)>=0&&state.plugins[o].enabled;});
  if(dependents.length)fail('needed by '+dependents.join(','));
  await stopPlugin(id);try{removeTree(path.join(pluginsDir,id));}catch(e){}
  try{await runSDK(inRoot('rm -rf secrets/'+id));}catch(e){}
  var st=loadSecrets();if(st[id]){delete st[id];saveSecrets(st);}
  try{removeTree(path.join(uploadsDir,id));}catch(e){}delete reports[id];
  try{fs.unlinkSync(path.join(settingsDir,id+'.json'));}catch(e){}
  delete state.plugins[id];saveState();publish('core','plugin.removed',{id:id});return {removed:id};
 }
 async function enable(id,on){if(!state.plugins[id]||!manifest(id))fail('plugin not installed');state.plugins[id].enabled=!!on;saveState();if(!on)await stopPlugin(id);else tick();return list().filter(function(p){return p.id===id;})[0];}
 function list(){
  var store=loadSecrets();
  return Object.keys(state.plugins).sort().map(function(id){
   var m=manifest(id)||{},info=state.plugins[id];
   return {id:id,name:m.name||id,version:m.version||info.version,enabled:!!info.enabled,blocked:info.blocked||null,depends:m.depends||[],actions:m.actions||[],
    settings:m.settings||{},secrets:Object.keys(m.secrets||{}).map(function(n){var e=(store[id]||{})[n];return {name:n,label:(m.secrets[n].label||n),stored:!!e,updated:e?e.updated:null};}),uses_secrets:m.uses_secrets||[],
    uploads:Object.keys(m.uploads||{}).map(function(n){var u=m.uploads[n];return {name:n,label:u.label||n,extension:u.extension,max_bytes:u.max_bytes,files:listUploads(id,n)};}),
    ui:info.ui||null,reports:Object.keys(reports[id]||{}).sort().map(function(k){return reports[id][k];}),processes:(m.processes||[]).map(function(p){var r=procs[key(id,p.name)]||{};return {name:p.name,webhook:!!r.webhook,webhookStatus:r.webhookStatus||null,pid:r.pid||null,running:!!(r.pid&&alive(r.pid)),registered:r.registered?new Date(r.registered).toISOString():null,heartbeat:r.heartbeat?new Date(r.heartbeat).toISOString():null,status:r.status||null,failures:r.failures||0,error:r.error||null};})};
  });
 }
 // ---- Overlay commands (validated here, delivered to the overlay core by long-poll) ----
 var ICONS=['info','lock','unlock','fish','washer','dryer','dishwasher','oven','bell','alarm','warning','water','package','vacuum','door','trash'];
 var STATES=['hidden','listening','thinking','answering','error'],overlayQueue=[],overlaySeq=0,overlayWaiters=[];
 function text(v,max,name,required){if(v===undefined||v===null)v='';if(typeof v!=='string'||v.length>max||/[\u0000-\u001f]/.test(v)||(required&&!v))fail(name+' invalid');return v;}
 function overlayCommand(kind,body,source){
  if(!isObject(body))fail('body');var d;
  if(kind==='state'){if(STATES.indexOf(body.state)<0)fail('state invalid');d={state:body.state};}
  else if(kind==='card'){d={title:text(body.title,60,'title',true),text:text(body.text,100,'text'),icon:ICONS.indexOf(body.icon)>=0?body.icon:'info',seconds:body.seconds===undefined?8:Number(body.seconds)};if(!(Number.isInteger(d.seconds)&&d.seconds>=3&&d.seconds<=60))fail('seconds 3-60');}
  else if(kind==='panel'){
   var id=String(body.id||'');if(!/^[a-z0-9-]{1,32}$/.test(id))fail('panel id invalid');
   if(body.hide===true)d={id:id,hide:true};
   else{
    var m=body.mjpeg;if(!isObject(m)||typeof m.url!=='string'||!/^https?:\/\/[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?\/[A-Za-z0-9._~\/?&=%-]{0,400}$/.test(m.url))fail('mjpeg url invalid');
    var auth=null;if(m.auth!==undefined){var a=m.auth;if(!isObject(a)||['basic','bearer'].indexOf(a.type)<0)fail('auth invalid');auth={type:a.type,user:a.type==='basic'?text(a.user,64,'user',true):undefined,secret:text(a.secret,1024,'secret',true)};}
    d={id:id,title:text(body.title,60,'title',true),subtitle:text(body.subtitle,100,'subtitle'),icon:ICONS.indexOf(body.icon)>=0?body.icon:'bell',seconds:body.seconds===undefined?60:Number(body.seconds),mjpeg:{url:m.url,auth:auth}};
    if(!(Number.isInteger(d.seconds)&&d.seconds>=5&&d.seconds<=300))fail('seconds 5-300');
   }
  }else fail('unknown overlay command');
  // Commands are kept briefly in memory only (credentials included) and never written anywhere.
  var c={seq:++overlaySeq,kind:kind,source:source,data:d,time:now()};overlayQueue.push(c);while(overlayQueue.length>50||overlayQueue.length&&now()-overlayQueue[0].time>60000)overlayQueue.shift();
  var ready=overlayWaiters;overlayWaiters=[];ready.forEach(function(w){w();});
  var r=procs[key('overlay','overlay')];return {queued:true,seq:c.seq,overlay:!!(r&&r.registered&&r.pid)};
 }
 // ---- HTTP: runtime API (/hmt/v1/*, process token) ----
 function caller(req){var a=String(req.headers.authorization||'');var t=a.indexOf('Bearer ')===0?a.slice(7):'';return Object.prototype.hasOwnProperty.call(tokens,t)?tokens[t]:null;}
 async function runtime(req,url,body){
  var who=caller(req);if(!who){var e=new Error('Unauthorized');e.status=401;throw e;}
  var r=procs[who.key];
  if(req.method==='POST'&&url==='/hmt/v1/register'){if(!isObject(body))fail('body');r.registered=now();r.heartbeat=now();
   // Optional: a local webhook for pushed settings/events and the plugin's UI description for the setup page.
   if(body.webhook!==undefined){if(typeof body.webhook!=='string'||!/^http:\/\/127\.0\.0\.1:[0-9]{2,5}\/[A-Za-z0-9\/_-]{0,40}$/.test(body.webhook))fail('webhook must be http://127.0.0.1:<port>/<path>');r.webhook=body.webhook;}
   if(body.ui!==undefined&&!who.core){var ui=validateUi(manifest(who.id),body.ui);state.plugins[who.id].ui=ui;saveState();}
   r.version=String(body.version||'').slice(0,20);r.capabilities=Array.isArray(body.capabilities)?body.capabilities.slice(0,16).map(String):[];publish(who.id,who.id+'.registered',{process:who.name});return who.core?{ok:true,core:who.id,since:seq,overlaySince:overlaySeq}:{ok:true,plugin:who.id,process:who.name,settings:getSettings(who.id),since:seq};}
  if(req.method==='POST'&&url==='/hmt/v1/heartbeat'){var s=JSON.stringify(body&&body.status!==undefined?body.status:null);if(s.length>4096)fail('status too large');r.heartbeat=now();r.failures=0;r.status=JSON.parse(s);return {ok:true};}
  // Overlay core: long-poll for the commands plugins queued.
  var oc=/^\/hmt\/v1\/core\/overlay\/commands\?since=([0-9]{1,12})(?:&wait=([0-9]{1,2}))?$/.exec(url);
  if(req.method==='GET'&&oc){if(!who.core||who.id!=='overlay'){var f=new Error('Forbidden');f.status=403;throw f;}
   var osince=Number(oc[1]),owait=Math.min(Number(oc[2]||0),30)*1000,pending=function(){return overlayQueue.filter(function(c){return c.seq>osince;});};
   if(!pending().length&&owait>0)await new Promise(function(resolve){var timer=setTimeout(done,owait);function done(){clearTimeout(timer);resolve();}overlayWaiters.push(done);});
   return {commands:pending().map(function(c){return {seq:c.seq,kind:c.kind,source:c.source,data:c.data};}),last:overlaySeq};}
  if(who.core){var f2=new Error('Forbidden');f2.status=403;throw f2;}
  if(req.method==='GET'&&url==='/hmt/v1/settings')return getSettings(who.id);
  // Settings of a plugin this one depends on (e.g. voice reads the Home Assistant address of homeassistant).
  var ds=/^\/hmt\/v1\/settings\/([a-z][a-z0-9-]{1,31})$/.exec(url);
  if(req.method==='GET'&&ds){var own=manifest(who.id);if(!own||(own.depends||[]).indexOf(ds[1])<0){var f3=new Error('Forbidden');f3.status=403;throw f3;}return getSettings(ds[1]);}
  // Secrets: store an own declared secret, read an own or granted one (value only in the plugin's memory).
  var so=/^\/hmt\/v1\/secrets\/([a-z][a-z0-9_-]{0,31})$/.exec(url);
  if(req.method==='POST'&&so){if(!isObject(body))fail('body');return setSecret(who.id,so[1],body.value,who.id);}
  var sg=/^\/hmt\/v1\/secrets\/([a-z][a-z0-9-]{1,31})\/([a-z][a-z0-9_-]{0,31})$/.exec(url);
  if(req.method==='GET'&&sg)return getSecret(who.id,sg[1],sg[2]);
  // Launch an app the plugin declares (e.g. the wake word app after it stopped).
  if(req.method==='POST'&&url==='/hmt/v1/apps/launch'){var man2=manifest(who.id),app=isObject(body)&&(man2.apps||[]).filter(function(a){return a.id===body.id;})[0];if(!app||!launchApp)fail('app not declared');await launchApp(app.id);publish(who.id,who.id+'.app-launched',{id:app.id});return {launched:app.id};}
  if(req.method==='POST'&&url==='/hmt/v1/events'){if(!isObject(body)||typeof body.type!=='string'||body.type.indexOf(who.id+'.')!==0||body.type.length>64)fail('event type must start with the plugin id');var d=JSON.stringify(body.data===undefined?null:body.data);if(d.length>8192)fail('event too large');return publish(who.id,body.type,JSON.parse(d),null);}
  var m=/^\/hmt\/v1\/events\?since=([0-9]{1,12})(?:&wait=([0-9]{1,2}))?$/.exec(url);
  if(req.method==='GET'&&m){var since=Number(m[1]),wait=Math.min(Number(m[2]||0),30)*1000,found=eventsFor(who.id,since);
   if(!found.length&&wait>0)await new Promise(function(resolve){var timer=setTimeout(done,wait);function done(){clearTimeout(timer);resolve();}waiters.push(done);});
   return {events:eventsFor(who.id,since),last:seq};}
  var rp=/^\/hmt\/v1\/reports\/([a-z][a-z0-9_-]{0,31})$/.exec(url);
  if(req.method==='POST'&&rp){var rep=validateReport(rp[1],body),mine=reports[who.id]=reports[who.id]||{};if(!mine[rp[1]]&&Object.keys(mine).length>=5)fail('at most 5 reports');rep.time=new Date(now()).toISOString();if(JSON.stringify(rep).length>32768)fail('report too large');mine[rp[1]]=rep;return {ok:true};}
  var o=/^\/hmt\/v1\/overlay\/(state|card|panel)$/.exec(url);
  if(req.method==='POST'&&o)return overlayCommand(o[1],body,who.id);
  var e2=new Error('Not found');e2.status=404;throw e2;
 }
 // ---- HTTP: admin API (/plugins*, TV key checked by the caller) ----
 async function admin(req,url,body){
  if(req.method==='GET'&&url==='/plugins/audit')return {secretAccess:audit.slice().reverse()};
  if(req.method==='GET'&&url==='/plugins')return {plugins:list(),api:API,core:core.map(function(c){var r=procs[key(c.id,c.id)]||{};return {id:c.id,pid:r.pid||null,running:!!(r.pid&&alive(r.pid)),registered:r.registered?new Date(r.registered).toISOString():null,heartbeat:r.heartbeat?new Date(r.heartbeat).toISOString():null,failures:r.failures||0,error:r.error||null};})};
  // Overlay test from the setup page or tools (TV key): same validation as for plugins.
  var ot=/^\/overlay\/(state|card|panel)$/.exec(url);if(req.method==='POST'&&ot)return overlayCommand(ot[1],body,'core');
  if(req.method==='POST'&&url==='/plugins/install')return await install(body);
  var up=/^\/plugins\/([a-z][a-z0-9-]{1,31})\/uploads\/([a-z][a-z0-9_-]{0,31})(?:\/([a-z0-9_.-]{1,60})|\?file=([a-z0-9_.-]{1,60}))?$/.exec(url);
  if(up){if(req.method==='GET'&&!up[3]&&!up[4])return listUploads(up[1],up[2]);if(req.method==='POST'&&up[4])return storeUpload(up[1],up[2],up[4],body);if(req.method==='DELETE'&&up[3])return deleteUpload(up[1],up[2],up[3]);var e4=new Error('Not found');e4.status=404;throw e4;}
  var m=/^\/plugins\/([a-z][a-z0-9-]{1,31})(\/(enable|disable|settings|secrets|reports|actions\/([a-z][a-z0-9_-]{0,31})))?$/.exec(url);if(!m){var e=new Error('Not found');e.status=404;throw e;}
  var id=m[1],what=m[3];
  if(req.method==='DELETE'&&!what)return await uninstall(id);
  if(req.method==='GET'&&what==='reports'){if(!state.plugins[id])fail('plugin not installed');return Object.keys(reports[id]||{}).sort().map(function(k){return reports[id][k];});}
  if(req.method==='POST'&&what==='enable')return await enable(id,true);
  if(req.method==='POST'&&what==='disable')return await enable(id,false);
  if(what==='settings'&&req.method==='GET')return getSettings(id);
  if(what==='settings'&&req.method==='POST')return setSettings(id,body);
  if(what==='secrets'&&req.method==='POST'){if(!isObject(body))fail('body');return setSecret(id,String(body.name||''),body.value,'admin');}
  if(req.method==='POST'&&m[4]){var man=manifest(id);if(!man||(man.actions||[]).indexOf(m[4])<0)fail('unknown action');return publish('core','action',{name:m[4],data:isObject(body)?body:null},id);}
  var e3=new Error('Not found');e3.status=404;throw e3;
 }
 // Live view for the setup page (websocket relayed by the server): the plugin's events and the tail of its process
 // logs. Returns a function that ends the subscription.
 function subscribe(id,send){
  var m=id==='core'?{processes:[]}:manifest(id);if(!m)fail('plugin not installed');
  var l={id:id,send:send},offsets={};live.push(l);
  var files=id==='core'?core.map(function(c){return path.join(runDir,c.id+'-'+c.id+'.log');}):(m.processes||[]).map(function(p){return path.join(runDir,id+'-'+p.name+'.log');});
  function poll(first){files.forEach(function(f){try{var size=fs.statSync(f).size,from=offsets[f]===undefined?Math.max(0,size-4000):offsets[f];if(size<from)from=0;
   if(size>from){var fd=fs.openSync(f,'r'),buf=Buffer.alloc(Math.min(size-from,65536));fs.readSync(fd,buf,0,buf.length,from);fs.closeSync(fd);offsets[f]=from+buf.length;
    buf.toString('utf8').split('\n').filter(function(x){return x&&!/^ERR<|ecore_wl2|efl_ui_win/.test(x);}).slice(first?-40:-200).forEach(function(line){send({kind:'log',file:path.basename(f),line:line.slice(0,500)});});}
   else offsets[f]=size;}catch(e){}});}
  poll(true);var t=setInterval(function(){poll(false);},1000);
  return function(){clearInterval(t);var i=live.indexOf(l);if(i>=0)live.splice(i,1);};
 }
 var timer=null;
 // Processes of a previous server instance (server update or restart): their tokens are gone, and the overlay core's
 // files may be replaced, so they are ended before anything is started again. Only PIDs this server recorded.
 async function cleanupPrevious(){
  var old=state.pids||{},pids=Object.keys(old).map(function(k){return old[k];}).filter(function(pid){return Number.isInteger(pid)&&pid>1&&alive(pid);});
  state.pids={};saveState();
  // Core processes are ours alone and also matched by program name (covers servers that did not record PIDs yet).
  var named=core.filter(function(c){return c.match&&/^\[[A-Za-z]\][A-Za-z0-9.]{1,40}$/.test(c.match);}).map(function(c){return c.match;});
  if(named.length)try{await runSDK(named.map(function(m){return "pkill -f '"+m+"'";}).join('; ')+'; true');}catch(e){}
  if(!pids.length)return [];
  try{await runSDK(killTree(pids));}catch(e){}
  publish('core','core.cleanup',{pids:pids});return pids;
 }
 function autoStart(intervalMs){if(timer)return;timer=setInterval(function(){tick().catch(function(){});},intervalMs||5000);setTimeout(function(){tick().catch(function(){});},1000);}
 function enabled(id){return !!(state.plugins[id]&&state.plugins[id].enabled&&manifest(id));}
 // Recorded process PIDs (setsid parents) with their owner, for the task manager.
 function ownProcesses(){var out=[];Object.keys(procs).forEach(function(k){var r=procs[k],id=k.split('/')[0];if(r.pid)out.push({pid:r.pid,owner:core.some(function(c){return c.id===id;})?'core':'plugin:'+id,label:k});});return out;}
 function secretStored(id,name){var e=(loadSecrets()[id]||{})[name];return !!e;}
 return {ownProcesses:ownProcesses,secretStored:secretStored,cleanupPrevious:cleanupPrevious,subscribe:subscribe,enabled:enabled,overlayCommand:overlayCommand,install:install,uninstall:uninstall,enable:enable,list:list,getSettings:getSettings,setSettings:setSettings,setSecret:setSecret,tick:tick,runtime:runtime,admin:admin,autoStart:autoStart,publish:publish,
  _tokens:tokens,_procs:procs};
};
module.exports.parsePackage=parsePackage;
module.exports.validateManifest=validateManifest;
module.exports.mergeSettings=mergeSettings;
