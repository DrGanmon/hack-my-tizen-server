'use strict';
// /capture/* for the HyperTizen UI app and tools/tv.py, now served by the ambilight plugin: start/stop enable or
// disable the plugin, hdr/hdr-auto/server change its settings, status combines the runner's status file with them.
var fs=require('fs');
module.exports=function(plugins,statusFile){
 statusFile=statusFile||'/tmp/hypertizen-capture-status.json';
 function settings(){try{return plugins.getSettings('ambilight');}catch(e){return null;}}
 function status(){
  var s={running:false,sent:0,accepted:0};try{s=JSON.parse(fs.readFileSync(statusFile,'utf8'));}catch(e){}
  var p=plugins.list().filter(function(x){return x.id==='ambilight';})[0],cfg=settings();
  var proc=p&&p.processes[0];s.running=!!(s.running&&proc&&proc.running);
  s.enabled=!!(p&&p.enabled);s.plugin=p?{version:p.version,process:proc||null}:null;
  if(cfg){s.url=cfg.hyperhdr_url;s.hdrAutomatic=cfg.hdr_automatic;s.configuredHdrProfile=cfg.hdr_profile;if(!cfg.hdr_automatic)s.hdrEnabled=cfg.hdr_enabled;}
  if(!p)s.error='ambilight plugin not installed';
  return s;
 }
 function need(){if(!settings())throw Error('ambilight plugin not installed');}
 async function handle(method,url,body){
  if(method==='GET'&&url==='/capture/status')return status();
  if(method!=='POST')return null;need();
  if(url==='/capture/start'){await plugins.enable('ambilight',true);return status();}
  if(url==='/capture/stop'){await plugins.enable('ambilight',false);return status();}
  body=body||{};
  if(url==='/capture/server'){plugins.setSettings('ambilight',{hyperhdr_url:String(body.url||'')});return status();}
  if(url==='/capture/hdr-auto'){if(typeof body.enabled!=='boolean')throw Error('Expected boolean automatic HDR setting');plugins.setSettings('ambilight',{hdr_automatic:body.enabled});return status();}
  if(url==='/capture/hdr'){if(typeof body.enabled!=='boolean')throw Error('Expected boolean HDR setting');var change={hdr_enabled:body.enabled,hdr_automatic:false};if(body.profile!==undefined)change.hdr_profile=body.profile;plugins.setSettings('ambilight',change);return status();}
  return null;
 }
 return {status:status,handle:handle};
};
