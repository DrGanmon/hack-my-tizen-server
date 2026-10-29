'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const stage='/home/owner/share/tmp/sdk_tools',configFile=stage+'/ht-capture-config.json';
function fixture(enabled,failures){
 let now=0,jobs=[],calls=0,pid=100,running=false,detection=null;const files=new Map([[configFile,JSON.stringify({enabled,url:'ws://192.168.1.20:8090'})],['/fixture/payload/hdr-tables.json',JSON.stringify({version:3,sections:{pq:0,hlg:1},raw_sha256:'0'.repeat(64)})]]);
 const mockFs={
  readFileSync(p){if(p==='/tmp/hypertizen-capture-status.json')return JSON.stringify({pid,running,sent:0,accepted:0,hdrDetection:detection});if(p==='/proc/'+pid+'/cmdline'&&running)return 'dotnet HyperTizenRunner.dll';if(files.has(p))return files.get(p);throw Error('ENOENT');},
  existsSync(p){return files.has(p);},
  writeFileSync(p,v){files.set(p,String(v));if(p==='/tmp/hypertizen-capture.stop')running=false;},
  unlinkSync(p){files.delete(p);},
  appendFileSync(p,v){files.set(p,(files.get(p)||'')+v);},
  statSync(p){return {size:(files.get(p)||'').length};}
 };
 const ctx={module:{exports:{}},__dirname:'/fixture/service',process:{uptime:()=>now/1000},setTimeout(fn,ms){jobs.push({fn,due:now+ms});},require(name){if(name==='fs')return mockFs;if(name==='path')return path;if(name==='url')return require('url');throw Error(name);}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('src/helper/service/capture-controller.js','utf8'),ctx);
 const api=ctx.module.exports(async()=>{calls++;if(calls<=failures)throw Error('SDB not ready at boot');pid++;running=true;});
 async function flush(){for(let i=0;i<15;i++)await Promise.resolve();}
 async function advance(ms){let end=now+ms;await flush();while(true){jobs.sort((a,b)=>a.due-b.due);if(!jobs.length||jobs[0].due>end)break;let job=jobs.shift();now=job.due;job.fn();await flush();}now=end;await flush();}
 return {api,advance,reportHdr(confirmed,available=true,ageMs=0,format=confirmed?'pq':'sdr'){detection={source:'avoc_get_hdr_status',confirmed,available,formatAvailable:available,confirmedFormat:format,lastSampleUtc:new Date(Date.now()-ageMs).toISOString()};},get saved(){return JSON.parse(files.get(configFile));},get calls(){return calls;},get enabled(){return JSON.parse(files.get(configFile)).enabled;},die(){running=false;}};
}
(async()=>{
 const boot=fixture(true,6);boot.api.autoStart();boot.api.autoStart();await boot.advance(200000);
 assert.equal(boot.calls,7,'boot recovery must continue after more than four failures');assert(boot.enabled);assert(boot.api.status().running);assert(boot.api.status().autostart.monitoring);assert.equal(boot.api.status().autostart.consecutiveFailures,0);
 const previous=boot.calls;boot.die();await boot.advance(6000);assert.equal(boot.calls,previous+1,'dead process must restart');assert(boot.api.status().running);
 await boot.api.stop();assert(!boot.enabled);await boot.advance(120000);assert.equal(boot.calls,previous+1,'manual disable must prevent restarts');
 const manual=fixture(false,1);manual.api.autoStart();await manual.advance(30000);assert.equal(manual.calls,0);
 await assert.rejects(manual.api.start(),/SDB not ready/);assert(manual.enabled,'failed manual enable must retain user intent');await manual.advance(20000);assert(manual.api.status().running);
 await manual.api.server('ws://192.168.1.30:8090');assert.equal(manual.api.status().url,'ws://192.168.1.30:8090');assert(manual.enabled);
 const beforeHdr=manual.calls;await manual.api.hdr(true);assert(manual.api.status().hdrEnabled);assert(manual.enabled);assert.equal(manual.calls,beforeHdr+1,'HDR switch must restart running capture');
 await manual.api.stop();const stoppedCalls=manual.calls;await manual.api.hdr(false);assert(!manual.api.status().hdrEnabled);assert(!manual.enabled);assert.equal(manual.calls,stoppedCalls,'HDR switch must not enable a stopped capture');
 await assert.rejects(manual.api.hdr('true'),/boolean/);
 const automatic=fixture(true,0);automatic.api.autoStart();await automatic.advance(5000);automatic.api.hdrAutomatic(true);automatic.reportHdr(true);await automatic.advance(6000);
 assert(automatic.api.status().hdrEnabled);assert(automatic.api.status().hdrAutomatic);assert(automatic.enabled);let autoCalls=automatic.calls;
 await automatic.advance(4000);assert.equal(automatic.calls,autoCalls,'unchanged HDR must not restart');
 automatic.reportHdr(true,true,0,'hlg');await automatic.advance(2000);assert.equal(automatic.api.status().configuredHdrProfile,'hlg');assert.equal(automatic.calls,autoCalls+1,'PQ to HLG must restart and select a different table');autoCalls=automatic.calls;
 automatic.reportHdr(true,true,0,'pq');await automatic.advance(2000);assert.equal(automatic.api.status().configuredHdrProfile,'pq');assert.equal(automatic.calls,autoCalls+1);autoCalls=automatic.calls;

 automatic.reportHdr(false);await automatic.advance(2000);assert(!automatic.api.status().hdrEnabled);assert(automatic.enabled);assert.equal(automatic.calls,autoCalls+1,'SDR must switch back');
 automatic.reportHdr(true,true,60000);await automatic.advance(2000);assert(!automatic.api.status().hdrEnabled,'stale reports must not switch');
 automatic.reportHdr(true,false);await automatic.advance(2000);assert(!automatic.api.status().hdrEnabled,'unavailable HDR must not enable');
 automatic.reportHdr(true);await automatic.advance(2000);assert(automatic.api.status().hdrEnabled);automatic.reportHdr(false,false);await automatic.advance(2000);assert(!automatic.api.status().hdrEnabled,'detector fallback must disable HDR');
 automatic.api.hdrAutomatic(false);autoCalls=automatic.calls;automatic.reportHdr(true);await automatic.advance(6000);assert.equal(automatic.calls,autoCalls,'manual mode ignores detected changes');
 assert.equal(automatic.saved.hdrAutomatic,false,'mode must persist');await assert.rejects(Promise.resolve().then(()=>automatic.api.hdrAutomatic('true')),/boolean/);
 console.log('PASS delayed boot readiness, unlimited supervised retry, duplicate-monitor prevention, crash recovery, persistent manual enable and explicit disable.');
})().catch(e=>{console.error(e);process.exitCode=1;});
