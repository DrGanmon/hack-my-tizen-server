'use strict';
// Supervises the persistent voice service like the capture runner: EchoProbe --service (microphone, AEC,
// Home Assistant requests, answers) in the SDK context and the wake word app that follows its FIFO.
// The desired state survives restarts; failures are retried with backoff. Settings are non-secret.
var fs=require('fs'),path=require('path');
module.exports=function(runSDK,launchApp){
 var stage='/home/owner/share/tmp/sdk_tools',statusFile='/tmp/hypertizen-voice-status.json',stopFile='/tmp/hypertizen-voice.stop';
 var sharedStopFile=stage+'/ht-voice.stop',configFile=stage+'/ht-voice-config.json',settingsFile=stage+'/ht-voice-settings.json',heartbeatFile=stage+'/ht-wake-heartbeat.txt',metaFile=stage+'/ht-assistant-meta.json';
 var APP='org.example.htwake.Probe',config={enabled:false},settings={duck:true,duck_ratio:0.3,follow_up:'auto',answer_volume:0.75,doorbell_enabled:false,doorbell_event:'',doorbell_camera:'',doorbell_seconds:60,doorbell_mjpeg:'',notifications:[]},busy=false,monitorStarted=false;
 var auto={attempts:0,consecutiveFailures:0,lastError:'',events:[],nextRetryMs:0};
 // While the hack-my-tizen plugin "voice" is enabled, its supervisor owns the service and this controller stands by.
 var managed=function(){return false;};
 // Declared before the settings are loaded below: validSettings needs it (a later "var" would still be undefined).
 var ICONS=['info','lock','unlock','fish','washer','dryer','dishwasher','oven','bell','alarm','warning','water','package','vacuum','door','trash'];
 try{var saved=JSON.parse(fs.readFileSync(configFile,'utf8'));if(typeof saved.enabled==='boolean')config.enabled=saved.enabled;}catch(e){}
 // A stored file that cannot be read or validated is kept as a backup and never overwritten silently.
 var settingsError='';
 try{settings=validSettings(JSON.parse(fs.readFileSync(settingsFile,'utf8')));}
 catch(e){if(e.code!=='ENOENT'){settingsError=String(e.message||e);try{fs.copyFileSync(settingsFile,settingsFile+'.unreadable');}catch(x){}}}
 function event(kind,message){auto.events.push({uptimeSeconds:Math.round(process.uptime()),kind:kind,message:String(message||'').slice(-500)});if(auto.events.length>10)auto.events.shift();}
 function validSettings(s){
  if(!s||typeof s.duck!=='boolean')throw Error('Expected boolean duck setting');
  var ratio=Number(s.duck_ratio);if(!(ratio>=0.05&&ratio<=0.9))throw Error('Duck level must be between 5 and 90 percent');
  var follow=s.follow_up===undefined?'auto':s.follow_up;if(['auto','always','off'].indexOf(follow)<0)throw Error('Follow-up must be auto, always or off');
  var volume=s.answer_volume===undefined?0.75:Number(s.answer_volume);if(!(volume>=0.2&&volume<=1))throw Error('Answer volume must be between 20 and 100 percent');
  // Doorbell camera picture: entity ids are checked here and again in the service (non-secret settings).
  var bell=s.doorbell_enabled===undefined?false:s.doorbell_enabled;if(typeof bell!=='boolean')throw Error('Expected boolean doorbell switch');
  var ev=String(s.doorbell_event||''),cam=String(s.doorbell_camera||''),seconds=s.doorbell_seconds===undefined?60:Number(s.doorbell_seconds);
  if(ev&&!/^(event|binary_sensor)\.[a-z0-9_]{1,100}$/.test(ev))throw Error('Doorbell entity must be event.* or binary_sensor.*');
  if(cam&&!/^camera\.[a-z0-9_]{1,100}$/.test(cam))throw Error('Camera entity must be camera.*');
  if(bell&&(!ev||!cam))throw Error('Doorbell needs a doorbell and a camera entity');
  if(!(Number.isInteger(seconds)&&seconds>=15&&seconds<=300))throw Error('Doorbell display must be 15 to 300 seconds');
  var mjpeg=String(s.doorbell_mjpeg||'');if(mjpeg&&!/^http:\/\/[A-Za-z0-9.-]{1,253}:[0-9]{1,5}\/api\/stream\.mjpeg\?src=[A-Za-z0-9_]{1,64}$/.test(mjpeg))throw Error('go2rtc address must look like http://host:1984/api/stream.mjpeg?src=name');
  return {duck:s.duck,duck_ratio:Math.round(ratio*100)/100,follow_up:follow,answer_volume:Math.round(volume*100)/100,doorbell_enabled:bell,doorbell_event:ev,doorbell_camera:cam,doorbell_seconds:seconds,doorbell_mjpeg:mjpeg,notifications:validNotifications(s.notifications)};
 }
 // Notification rules (shown as cards on the TV): entity, target state or "attr:<name>", title, text, symbol, seconds.
 function validNotifications(list){
  if(list===undefined)return [];if(!Array.isArray(list)||list.length>30)throw Error('At most 30 notification rules');
  return list.map(function(r,i){
   var n='Rule '+(i+1)+': ',rule={entity:String(r&&r.entity||''),to:String(r&&r.to||''),title:String(r&&r.title||''),text:String(r&&r.text||''),icon:String(r&&r.icon||'info'),seconds:r&&r.seconds!==undefined?Number(r.seconds):8};
   if(!/^[a-z_]{1,32}\.[a-z0-9_]{1,100}$/.test(rule.entity))throw Error(n+'entity must look like domain.name');
   if(!/^(attr:[a-z0-9_]{1,64}|[A-Za-z0-9_ .:-]{1,64})$/.test(rule.to))throw Error(n+'state must be a state value or attr:<attribute>');
   if(!rule.title||rule.title.length>60||rule.text.length>100||/[<>\u0000-\u001f]/.test(rule.title+rule.text))throw Error(n+'title (1-60) and text (0-100) without < > or control characters');
   if(ICONS.indexOf(rule.icon)<0)throw Error(n+'unknown symbol');if(!(Number.isInteger(rule.seconds)&&rule.seconds>=3&&rule.seconds<=60))throw Error(n+'display 3-60 seconds');
   return rule;});
 }
 function alive(pid){try{return /EchoProbe\.dll/.test(fs.readFileSync('/proc/'+pid+'/cmdline','utf8'));}catch(e){return false;}}
 function detectorAlive(){try{return Date.now()-fs.statSync(heartbeatFile).mtimeMs<20000;}catch(e){return false;}}
 function status(){
  var s={};try{s=JSON.parse(fs.readFileSync(statusFile,'utf8'));}catch(e){}
  return {enabled:config.enabled,running:!!s.running&&Number.isInteger(s.pid)&&alive(s.pid),detector:detectorAlive(),aligned:!!s.aligned,lagMs:s.lagMs,
   hits:s.hits||0,requests:s.requests||0,failures:s.failures||0,overruns:s.overruns||0,lastError:s.lastError||auto.lastError||'',startedUtc:s.startedUtc||null,settings:settings,settingsError:settingsError,
   supervision:{monitoring:monitorStarted,attempts:auto.attempts,consecutiveFailures:auto.consecutiveFailures,nextRetryMs:auto.nextRetryMs,events:auto.events.slice()}};
 }
 function haHost(){try{var m=JSON.parse(fs.readFileSync(metaFile,'utf8'));var h=String(m.ha_url||'').replace(/^https?:\/\//,'').split(':')[0];return /^[A-Za-z0-9.-]{1,253}$/.test(h)?h:'';}catch(e){return '';}}
 function stagePayload(){
  ['EchoProbe.dll','EchoProbe.deps.json','EchoProbe.runtimeconfig.json'].forEach(function(name){var source=path.join(__dirname,'../payload',name);if(!fs.existsSync(source))throw Error('Voice service payload missing: '+name);fs.writeFileSync(stage+'/'+name,fs.readFileSync(source));});
  fs.writeFileSync(settingsFile,JSON.stringify(settings),{mode:0o644});
 }
 function wait(ms){return new Promise(function(resolve){setTimeout(resolve,ms);});}
 async function startService(){
  stagePayload();[stopFile,sharedStopFile].forEach(function(f){try{fs.unlinkSync(f);}catch(e){}});
  // The dotnet process cannot resolve local names itself; the shell passes the address (non-secret).
  var host=haHost(),address=host?'HT_HA_ADDRESS=$(getent hosts '+host+' | cut -d" " -f1) ':'';
  await runSDK('rm -f '+stopFile+' '+sharedStopFile+'; setsid /bin/bash -c \''+address+'exec /usr/bin/dotnet '+stage+'/EchoProbe.dll --service\' </dev/null >'+stage+'/ht-voice-service.log 2>&1 &');
  for(var n=0;n<60;n++){if(status().running)return;await wait(250);}
  var message='Voice service did not start';try{message+=': '+fs.readFileSync(stage+'/ht-voice-service.log','utf8').slice(-600);}catch(e){}
  throw Error(message);
 }
 async function startDetector(){await launchApp(APP);for(var n=0;n<40;n++){if(detectorAlive())return;await wait(250);}throw Error('Wake word app did not report a heartbeat');}
 async function start(persist){
  if(persist!==false){config.enabled=true;fs.writeFileSync(configFile,JSON.stringify(config));}
  if(managed())throw Error('Voice is managed by the voice plugin');
  if(busy)throw Error('Voice service start already in progress');busy=true;
  try{if(!status().running)await startService();if(!detectorAlive())await startDetector();auto.lastError='';return status();}
  catch(e){auto.lastError=e.message;throw e;}
  finally{busy=false;}
 }
 async function stop(persist){
  if(persist!==false){config.enabled=false;fs.writeFileSync(configFile,JSON.stringify(config));}
  // Both stop files: the service checks /tmp, the wake word app only sees sdk_tools. A stale heartbeat must not
  // make the next start believe the old detector is still alive.
  fs.writeFileSync(stopFile,'stop');fs.writeFileSync(sharedStopFile,'stop');
  for(var n=0;n<60;n++){if(!status().running){await wait(2500);try{fs.unlinkSync(heartbeatFile);}catch(e){}return status();}await wait(250);}
  throw Error('Voice service did not stop within 15 seconds');
 }
 // Pipeline list for the setup page using the stored token in the SDK context (the browser needs no token).
 // Uses the staged EchoProbe; it is only staged when missing, never overwritten while the service may run it.
 async function listPipelines(){
  if(!fs.existsSync(stage+'/EchoProbe.dll'))stagePayload();
  var host=haHost(),address=host?'HT_HA_ADDRESS=$(getent hosts '+host+' | cut -d" " -f1) ':'';
  var out=String(await runSDK(address+'/usr/bin/dotnet '+stage+'/EchoProbe.dll --list-pipelines 2>/dev/null'));
  var line=out.split('\n').filter(function(l){return l.indexOf('HT_PIPELINES ')===0;})[0];
  if(!line){var err=out.split('\n').filter(function(l){return l.indexOf('HT_PIPELINES_ERROR')===0;})[0];throw Error(err?err.slice(19):'Pipelines not available');}
  return JSON.parse(line.slice(13));
 }
 async function restart(){if(!config.enabled)return status();await stop(false);await wait(1500);return await start(false);}
 // Fields missing in a request keep their stored value: an older, still open setup page must not wipe newer
 // settings such as the notification rules.
 async function updateSettings(body){settings=validSettings(Object.assign({},settings,body));fs.writeFileSync(settingsFile,JSON.stringify(settings),{mode:0o644});return status();}
 function autoStart(){
  if(monitorStarted)return;monitorStarted=true;event('monitor-started','Voice service supervision enabled');
  function schedule(ms){auto.nextRetryMs=ms;setTimeout(tick,ms);}
  async function tick(){
   auto.nextRetryMs=0;
   if(!config.enabled||busy||managed()){schedule(10000);return;}
   var s=status();if(s.running&&s.detector){auto.consecutiveFailures=0;schedule(10000);return;}
   auto.attempts++;event('start-attempt',(s.running?'detector':'service')+' attempt '+auto.attempts);
   try{await start(false);auto.consecutiveFailures=0;event('started','Voice service and detector running');schedule(10000);}
   catch(e){auto.consecutiveFailures++;event('retry',e.message);schedule(Math.min(60000,10000*Math.pow(2,Math.min(auto.consecutiveFailures-1,3))));}
  }
  // Start after the capture runner's own boot attempts.
  schedule(20000);
 }
 // Hands the service over to the plugin: stop the legacy service (the wake word app stops too) and remove both stop
 // files, which the plugin's processes could not delete.
 async function handOver(){if(status().running){try{await stop(false);}catch(e){}}[stopFile,sharedStopFile].forEach(function(f){try{fs.unlinkSync(f);}catch(e){}});}
 function setManaged(fn){managed=fn;}
 return {handOver:handOver,setManaged:setManaged,status:status,start:start,stop:stop,restart:restart,updateSettings:updateSettings,autoStart:autoStart,validSettings:validSettings,listPipelines:listPipelines};
};
