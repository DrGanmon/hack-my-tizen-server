'use strict';
// Former voice assistant configuration of the helper (its setup page moved into /hmt): Home Assistant URL, long-lived token and pipeline.
// The token is handed to the SDK user (umask 077) so only the voice process (SDK context) and root can read it;
// the helper keeps only non-secret metadata. AI provider keys stay inside Home Assistant.
var fs=require('fs'),path=require('path');
var DIR='/home/owner/share/tmp/sdk_tools/';
var SECRET='ht-assistant.json',INCOMING='ht-assistant-incoming.json',META='ht-assistant-meta.json';
// go2rtc (doorbell live picture): basic-auth user and password, handed over the same way as the token.
var CAMERA_SECRET='ht-go2rtc.json',CAMERA_INCOMING='ht-go2rtc-incoming.json',CAMERA_USER_RE=/^[A-Za-z0-9._-]{1,64}$/;
var URL_RE=/^https?:\/\/[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?$/,TOKEN_RE=/^[A-Za-z0-9._-]{20,512}$/,PIPELINE_RE=/^[A-Za-z0-9]{1,64}$/;
function validate(body,tokenOptional){
 if(!body||typeof body!=='object')throw new Error('invalid body');
 var cfg={ha_url:String(body.ha_url||'').replace(/\/+$/,''),token:String(body.token||''),pipeline_id:String(body.pipeline_id||''),pipeline_name:String(body.pipeline_name||'')};
 if(!URL_RE.test(cfg.ha_url))throw new Error('invalid Home Assistant URL');
 if(!(tokenOptional&&cfg.token==='')&&!TOKEN_RE.test(cfg.token))throw new Error('invalid token');
 if(!PIPELINE_RE.test(cfg.pipeline_id))throw new Error('invalid pipeline');
 cfg.pipeline_name=cfg.pipeline_name.replace(/[^\w ÄÖÜäöüß().,-]/g,'').slice(0,80);
 return cfg;
}
module.exports=function(runSDK,dir){
 dir=dir||DIR;
 function status(){
  try{return JSON.parse(fs.readFileSync(path.join(dir,META),'utf8'));}catch(e){return {configured:false};}
 }
 async function store(body){
  // An empty token keeps the stored one: only address and pipeline (non-secret metadata) change.
  var stored=fs.existsSync(path.join(dir,SECRET)),cfg=validate(body,stored),incoming=path.join(dir,INCOMING);
  if(cfg.token===''){
   var previous=status();
   var kept={configured:true,ha_url:cfg.ha_url,pipeline_id:cfg.pipeline_id,pipeline_name:cfg.pipeline_name,token_hint:previous.token_hint||'gespeichert',updated:new Date().toISOString()};
   fs.writeFileSync(path.join(dir,META),JSON.stringify(kept),{mode:0o644});return kept;
  }
  // The helper (app user) cannot write a file only the SDK user can read, so the SDK user copies it at once
  // into a 0600 file and removes the world-readable hand-over file. The token never appears in a command line.
  fs.writeFileSync(incoming,JSON.stringify({ha_url:cfg.ha_url,token:cfg.token,pipeline_id:cfg.pipeline_id}),{mode:0o644});
  var out;
  try{out=await runSDK("umask 077; cp '"+incoming+"' '"+path.join(dir,SECRET)+".tmp' && mv -f '"+path.join(dir,SECRET)+".tmp' '"+path.join(dir,SECRET)+"' && echo HT_ASSISTANT_STORED; rm -f '"+incoming+"'");}
  finally{try{fs.unlinkSync(incoming);}catch(e){}}
  if(String(out).indexOf('HT_ASSISTANT_STORED')<0)throw new Error('token not stored');
  var meta={configured:true,ha_url:cfg.ha_url,pipeline_id:cfg.pipeline_id,pipeline_name:cfg.pipeline_name,token_hint:'…'+cfg.token.slice(-4),updated:new Date().toISOString()};
  fs.writeFileSync(path.join(dir,META),JSON.stringify(meta),{mode:0o644});
  return meta;
 }
 async function storeCamera(body){
  var user=String(body&&body.user||''),password=String(body&&body.password||'');
  if(!CAMERA_USER_RE.test(user)||password.length<8||password.length>256||/[\u0000-\u001f]/.test(password))throw new Error('invalid go2rtc credentials');
  var incoming=path.join(dir,CAMERA_INCOMING),out;
  fs.writeFileSync(incoming,JSON.stringify({user:user,password:password}),{mode:0o644});
  try{out=await runSDK("umask 077; cp '"+incoming+"' '"+path.join(dir,CAMERA_SECRET)+".tmp' && mv -f '"+path.join(dir,CAMERA_SECRET)+".tmp' '"+path.join(dir,CAMERA_SECRET)+"' && echo HT_CAMERA_STORED; rm -f '"+incoming+"'");}
  finally{try{fs.unlinkSync(incoming);}catch(e){}}
  if(String(out).indexOf('HT_CAMERA_STORED')<0)throw new Error('go2rtc credentials not stored');
  return {stored:true,user:user};
 }
 async function clear(){
  await runSDK("rm -f '"+path.join(dir,SECRET)+"'; echo HT_ASSISTANT_CLEARED");
  try{fs.unlinkSync(path.join(dir,META));}catch(e){}
  return {configured:false};
 }
 return {validate:validate,status:status,store:store,clear:clear,storeCamera:storeCamera};
};
module.exports.validate=validate;
