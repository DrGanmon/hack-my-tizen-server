// /capture/* compatibility for the HyperTizen UI app and tools: served by the ambilight plugin.
const fs=require('fs'),path=require('path'),assert=require('assert');
const compat=require('../src/helper/service/capture-compat.js');
const dir=fs.mkdtempSync(path.join(require('../sdk/tools/workspace.cjs').local,'capture-compat-'));const statusFile=path.join(dir,'status.json');
let enabled=true,settings={hyperhdr_url:'ws://192.168.1.20:8090',hdr_automatic:true,hdr_enabled:false,hdr_profile:'pq'};const calls=[];
const plugins={list:()=>[{id:'ambilight',version:'1.1.1',enabled,processes:[{name:'runner',running:true}]}],getSettings:()=>settings,
 setSettings:(id,c)=>{calls.push(['set',c]);settings={...settings,...c};return settings;},enable:async(id,on)=>{calls.push(['enable',on]);enabled=on;}};
const c=compat(plugins,statusFile);
(async()=>{
 fs.writeFileSync(statusFile,JSON.stringify({running:true,connected:true,width:960,height:540,activeHdrProfile:'sdr'}));
 let s=await c.handle('GET','/capture/status');assert.deepEqual([s.running,s.connected,s.enabled,s.url,s.hdrAutomatic],[true,true,true,'ws://192.168.1.20:8090',true]);
 s=await c.handle('POST','/capture/stop');assert.equal(s.enabled,false);await c.handle('POST','/capture/start');assert.equal(enabled,true);
 await c.handle('POST','/capture/server',{url:'ws://192.168.1.30:8090'});assert.equal(settings.hyperhdr_url,'ws://192.168.1.30:8090');
 await c.handle('POST','/capture/hdr',{enabled:true,profile:'hlg'});assert.deepEqual([settings.hdr_enabled,settings.hdr_profile,settings.hdr_automatic],[true,'hlg',false]);
 await c.handle('POST','/capture/hdr-auto',{enabled:true});assert.equal(settings.hdr_automatic,true);
 await assert.rejects(c.handle('POST','/capture/hdr-auto',{enabled:'yes'}));assert.equal(await c.handle('POST','/capture/nope',{}),null);
 const none=compat({list:()=>[],getSettings:()=>{throw Error('x');}},statusFile);assert.equal((await none.handle('GET','/capture/status')).error,'ambilight plugin not installed');await assert.rejects(none.handle('POST','/capture/start'));
 fs.rmSync(dir,{recursive:true,force:true});
 console.log('PASS capture compatibility: status from runner file and ambilight settings, start/stop/server/hdr/hdr-auto change the plugin.');
})().catch(e=>{console.error(e);process.exitCode=1;});
