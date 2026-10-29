'use strict';
var fs=require('fs'),path=require('path');
module.exports=function(runSDK){
 var stage='/home/owner/share/tmp/sdk_tools',statusFile='/tmp/hypertizen-capture-status.json',stopFile='/tmp/hypertizen-capture.stop',configFile=stage+'/ht-capture-config.json';
 var config={enabled:false,hdrEnabled:false,hdrAutomatic:false,url:'ws://192.168.1.20:8090'},busy=false,transition=false,lastError='',monitorStarted=false;
 var auto={attempts:0,consecutiveFailures:0,nextRetryMs:0,lastError:'',lastSuccessUptime:null,events:[]};
 try{var saved=JSON.parse(fs.readFileSync(configFile,'utf8'));if(typeof saved.enabled==='boolean')config.enabled=saved.enabled;if(typeof saved.hdrEnabled==='boolean')config.hdrEnabled=saved.hdrEnabled;if(typeof saved.hdrAutomatic==='boolean')config.hdrAutomatic=saved.hdrAutomatic;if(validUrl(saved.url))config.url=saved.url;}catch(e){}
 function validUrl(value){
  if(typeof value!=='string'||!/^ws:\/\/[0-9.]+:[0-9]+\/?$/.test(value))return false;
  try{var u=new (require('url').URL)(value),p=u.hostname.split('.').map(Number);return p.length===4&&p.every(function(n){return n>=0&&n<=255})&&(p[0]===10||p[0]===192&&p[1]===168||p[0]===172&&p[1]>=16&&p[1]<=31)&&Number(u.port)>0&&Number(u.port)<=65535;}catch(e){return false;}
 }
 function save(){fs.writeFileSync(configFile,JSON.stringify(config));}
 function alive(pid){try{return /HyperTizenRunner\.dll/.test(fs.readFileSync('/proc/'+pid+'/cmdline','utf8'));}catch(e){return false;}}
 function event(kind,message){
  var record={uptimeSeconds:Math.round(process.uptime()),kind:kind,message:String(message||'').slice(-1000)};
  auto.events.push(record);if(auto.events.length>10)auto.events.shift();
  try{var log=stage+'/ht-autostart.log';if(fs.existsSync(log)&&fs.statSync(log).size>65536)fs.writeFileSync(log,'',{mode:0o600});fs.appendFileSync(log,JSON.stringify(record)+'\n',{mode:0o600});}catch(e){}
 }
 function status(){
  var result={running:false,sent:0,accepted:0};try{result=JSON.parse(fs.readFileSync(statusFile,'utf8'));}catch(e){}
  result.running=!!result.running&&Number.isInteger(result.pid)&&alive(result.pid);
  result.hdrAutomatic=config.hdrAutomatic;result.enabled=config.enabled;result.hdrEnabled=config.hdrEnabled;result.url=config.url;
  result.autostart={monitoring:monitorStarted,attempts:auto.attempts,consecutiveFailures:auto.consecutiveFailures,nextRetryMs:auto.nextRetryMs,lastError:auto.lastError,lastSuccessUptime:auto.lastSuccessUptime,events:auto.events.slice()};
  if(lastError)result.error=lastError;
  return result;
 }
 function stageRunner(){fs.writeFileSync(stage+'/ht-hdr-mode.txt',config.hdrEnabled?'1':'0');['HyperTizenRunner.dll','HyperTizenRunner.deps.json','HyperTizenRunner.runtimeconfig.json'].forEach(function(name){var source=path.join(__dirname,'../payload',name);if(fs.existsSync(source))fs.writeFileSync(stage+'/'+name,fs.readFileSync(source));});}
 async function stop(persist){
  if(persist!==false){config.enabled=false;save();}
  fs.writeFileSync(stopFile,'stop');
  for(var n=0;n<80;n++){if(!status().running)return status();await new Promise(function(resolve){setTimeout(resolve,100)});}
  throw Error('Capture process did not stop within 8 seconds');
 }
 async function start(persist){
  // Persist the user's intent before trying SDB. A transient boot error must not disable autostart.
  if(persist!==false){config.enabled=true;save();}
  if(busy)throw Error('Capture startup already in progress');busy=true;
  try{
   if(status().running){lastError='';return status();}
   stageRunner();try{fs.unlinkSync(stopFile)}catch(e){}
   lastError='';
   var script='setsid /bin/bash -c \'exec -a /usr/bin/tzcapturesample /usr/bin/dotnet '+stage+'/HyperTizenRunner.dll '+config.url+'\' </dev/null >'+stage+'/ht-capture-runner.log 2>&1 &';
   await runSDK(script);
   for(var n=0;n<30;n++){var s=status();if(s.running)return status();await new Promise(function(resolve){setTimeout(resolve,100)});}
   var message='Capture startup failed';try{message+=': '+fs.readFileSync(stage+'/ht-capture-runner.log','utf8').slice(-1000);}catch(e){}
   throw Error(message);
  }catch(e){lastError=e.message;throw e;}
  finally{busy=false;}
 }
 async function server(url){
  if(!validUrl(url))throw Error('Expected a private IPv4 HyperHDR ws://address:port URL');
  if(config.url===url)return status();if(busy||transition)throw Error('Capture startup already in progress');
  transition=true;
  try{var was=status().running;if(was)await stop(false);config.url=url;save();if(was)return await start(false);return status();}
  finally{transition=false;}
 }
 async function hdr(enabled){
  if(typeof enabled!=='boolean')throw Error('Expected boolean HDR setting');
  if(config.hdrEnabled===enabled&&!config.hdrAutomatic)return status();if(busy||transition)throw Error('Capture startup already in progress');
  transition=true;
  try{var was=status().running;if(was)await stop(false);config.hdrEnabled=enabled;config.hdrAutomatic=false;save();if(was)return await start(false);return status();}
  finally{transition=false;}
 }
 function hdrAutomatic(enabled){
  if(typeof enabled!=='boolean')throw Error('Expected boolean automatic HDR setting');
  if(busy||transition)throw Error('Capture startup already in progress');
  config.hdrAutomatic=enabled;save();return status();
 }
 async function followHdrStatus(s){
  var d=s.hdrDetection;
  if(!config.hdrAutomatic||!d||d.source!=='avoc_get_hdr_status'||typeof d.confirmed!=='boolean')return;
  var age=Date.now()-Date.parse(d.lastSampleUtc);
  if(!Number.isFinite(age)||age< -5000||age>5000)return;
  if(d.confirmed&&!d.available)return;
  if(config.hdrEnabled===d.confirmed)return;
  transition=true;
  try{
   await stop(false);config.hdrEnabled=d.confirmed;save();event('hdr-switch',config.hdrEnabled?'TV reports HDR':'TV reports SDR or unavailable');await start(false);
  }finally{transition=false;}
 }
 function autoStart(){
  if(monitorStarted)return;monitorStarted=true;event('monitor-started','Persistent capture supervision enabled');
  function schedule(ms){auto.nextRetryMs=ms;setTimeout(tick,ms);}
  async function tick(){
   auto.nextRetryMs=0;
   if(!config.enabled||busy||transition){schedule(5000);return;}
   var current=status();
   if(current.running){
    try{await followHdrStatus(current);lastError='';auto.lastError='';auto.consecutiveFailures=0;}
    catch(e){lastError=e.message;auto.lastError=e.message;event('hdr-retry',e.message);}
    schedule(config.hdrAutomatic?1000:5000);return;
   }
   auto.attempts++;event('start-attempt','Attempt '+auto.attempts);
   try{
    await start(false);auto.consecutiveFailures=0;auto.lastError='';auto.lastSuccessUptime=Math.round(process.uptime());event('started','Capture process is running');schedule(5000);
   }catch(e){
    auto.consecutiveFailures++;auto.lastError=e.message;event('retry',e.message);
    schedule(Math.min(30000,5000*Math.pow(2,Math.min(auto.consecutiveFailures-1,3))));
   }
  }
  schedule(4000);
 }
 return {status:status,start:start,stop:stop,server:server,hdr:hdr,hdrAutomatic:hdrAutomatic,autoStart:autoStart};
};
