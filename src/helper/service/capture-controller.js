'use strict';
var fs=require('fs'),path=require('path');
module.exports=function(runSDK){
 var stage='/home/owner/share/tmp/sdk_tools',statusFile='/tmp/hypertizen-capture-status.json',stopFile='/tmp/hypertizen-capture.stop',configFile=stage+'/ht-capture-config.json';
 var config={enabled:false,url:'ws://192.168.1.20:8090'},busy=false,lastError='';
 try{var saved=JSON.parse(fs.readFileSync(configFile,'utf8'));if(typeof saved.enabled==='boolean')config.enabled=saved.enabled;if(validUrl(saved.url))config.url=saved.url;}catch(e){}
 function validUrl(value){
  if(typeof value!=='string'||!/^ws:\/\/[0-9.]+:[0-9]+\/?$/.test(value))return false;
  try{var u=new (require('url').URL)(value),p=u.hostname.split('.').map(Number);return p.length===4&&p.every(function(n){return n>=0&&n<=255})&&(p[0]===10||p[0]===192&&p[1]===168||p[0]===172&&p[1]>=16&&p[1]<=31)&&Number(u.port)>0&&Number(u.port)<=65535;}catch(e){return false;}
 }
 function save(){fs.writeFileSync(configFile,JSON.stringify(config));}
 function alive(pid){try{return /HyperTizenRunner\.dll/.test(fs.readFileSync('/proc/'+pid+'/cmdline','utf8'));}catch(e){return false;}}
 function status(){
  var result={running:false,sent:0,accepted:0};try{result=JSON.parse(fs.readFileSync(statusFile,'utf8'));}catch(e){}
  result.running=!!result.running&&Number.isInteger(result.pid)&&alive(result.pid);
  result.enabled=config.enabled;result.url=config.url;
  if(lastError)result.error=lastError;
  return result;
 }
 function stageRunner(){['HyperTizenRunner.dll','HyperTizenRunner.deps.json','HyperTizenRunner.runtimeconfig.json'].forEach(function(name){var source=path.join(__dirname,'../payload',name);if(fs.existsSync(source))fs.writeFileSync(stage+'/'+name,fs.readFileSync(source));});}
 async function stop(persist){
  if(persist!==false){config.enabled=false;save();}
  fs.writeFileSync(stopFile,'stop');
  for(var n=0;n<25;n++){if(!status().running)return status();await new Promise(function(resolve){setTimeout(resolve,100)});}
  throw Error('Capture process did not stop within 2.5 seconds');
 }
 async function start(persist){
  if(busy)throw Error('Capture startup already in progress');busy=true;
  try{
   if(status().running){if(persist!==false){config.enabled=true;save();}return status();}
   stageRunner();try{fs.unlinkSync(stopFile)}catch(e){}
   lastError='';
   var script='setsid /bin/bash -c \'exec -a /usr/bin/tzcapturesample /usr/bin/dotnet '+stage+'/HyperTizenRunner.dll '+config.url+'\' </dev/null >'+stage+'/ht-capture-runner.log 2>&1 &';
   await runSDK(script);
   for(var n=0;n<30;n++){var s=status();if(s.running){if(persist!==false){config.enabled=true;save();}return status();}await new Promise(function(resolve){setTimeout(resolve,100)});}
   var message='Capture startup failed';try{message+=': '+fs.readFileSync(stage+'/ht-capture-runner.log','utf8').slice(-1000);}catch(e){}
   lastError=message;if(persist!==false){config.enabled=false;save();}throw Error(message);
  }finally{busy=false;}
 }
 async function server(url){if(!validUrl(url))throw Error('Expected a private IPv4 HyperHDR ws://address:port URL');if(config.url===url)return status();var was=status().running;if(was)await stop(false);config.url=url;save();if(was)return start(false);return status();}
 function autoStart(){if(!config.enabled)return;var attempt=0;function run(){start(false).catch(function(e){lastError=e.message;if(++attempt<4)setTimeout(run,8000);});}setTimeout(run,4000);}
 return {status:status,start:start,stop:stop,server:server,autoStart:autoStart};
};
