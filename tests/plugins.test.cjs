// hack-my-tizen plugin core: packages, signatures, manifests, settings, secrets, runtime and admin API, supervisor.
const fs=require('fs'),path=require('path'),assert=require('assert'),crypto=require('crypto'),{execSync,execFileSync}=require('child_process');
const core=require('../src/helper/service/plugins.js');
const dir=fs.mkdtempSync(path.join(process.cwd(),'.local/plugins-test-'));
const keys=crypto.generateKeyPairSync('ed25519'),other=crypto.generateKeyPairSync('ed25519');
function pack(plugin,files,key,tamper){
 const list=files.map(f=>({path:f.path,size:f.data.length,sha256:crypto.createHash('sha256').update(f.data).digest('hex'),mode:f.mode||'0644'}));
 const signed=JSON.stringify({plugin,files:list});const index=Buffer.from(JSON.stringify({signed,signature:crypto.sign(null,Buffer.from(signed),(key||keys).privateKey).toString('base64')}));
 const len=Buffer.alloc(4);len.writeUInt32BE(index.length);const buf=Buffer.concat([Buffer.from('HMTP1\n'),len,index,...files.map(f=>f.data)]);
 if(tamper)buf[buf.length-1]^=1;return buf;
}
const demo={id:'demo',name:'Demo',version:'1.0.0',api:1,processes:[{name:'main',run:['bin/run.sh','--fast'],restart:'always',heartbeat:30}],
 settings:{fps:{type:'int',min:5,max:60,default:20},url:{type:'string',pattern:'^ws://[a-z0-9.:]+$',default:''},on:{type:'bool',default:true},mode:{type:'enum',values:['a','b']},rules:{type:'json',maxBytes:200}},
 secrets:{token:{label:'Token',pattern:'^[A-Za-z0-9]{8,64}$'}},actions:['test']};
const files=[{path:'bin/run.sh',data:Buffer.from('#!/bin/sh\necho "$HMT_PLUGIN $HMT_PROCESS $1"; sleep 30\n'),mode:'0755'},{path:'res/data.txt',data:Buffer.from('x')}];
const scripts=[];
const runSDK=async s=>{scripts.push(s);return execSync(s,{shell:'/bin/bash',encoding:'utf8'});};
let clock=1e12;
const p=core({dir,publicKey:keys.publicKey,runSDK,now:()=>clock});
(async()=>{
 // Package checks.
 assert.equal(core.parsePackage(pack(demo,files),keys.publicKey).plugin.id,'demo');
 for(const [buf,msg] of [[pack(demo,files,other),/signature/],[pack(demo,files,null,true),/checksum/],[Buffer.from('nope'),/not a hack-my-tizen/],
  [pack(demo,[{path:'../evil',data:Buffer.from('x')}]),/path invalid/],[pack(demo,[{path:'res/data.txt',data:Buffer.from('x')}]),/program missing/],
  [pack({...demo,id:'overlay'},files),/reserved/],[pack({...demo,processes:[{name:'m',run:['dotnet','x;rm -rf /']}]},files),/run invalid/],
  [pack({...demo,api:2},files),/api/],[pack({...demo,settings:{x:{type:'nope'}}},files),/unknown type/]])
  assert.throws(()=>core.parsePackage(buf,keys.publicKey),msg);
 // Python builder produces packages the server accepts (same format and signature).
 const src=path.join(dir,'src');fs.mkdirSync(path.join(src,'bin'),{recursive:true});fs.writeFileSync(path.join(src,'plugin.json'),JSON.stringify(demo));for(const f of files){fs.mkdirSync(path.dirname(path.join(src,f.path)),{recursive:true});fs.writeFileSync(path.join(src,f.path),f.data);}
 fs.writeFileSync(path.join(dir,'key.pem'),keys.privateKey.export({type:'pkcs8',format:'pem'}));
 execFileSync('python3',['tools/build_plugin.py',src,'-o',path.join(dir,'demo.hmtp'),'--key',path.join(dir,'key.pem')],{encoding:'utf8'});
 const built=core.parsePackage(fs.readFileSync(path.join(dir,'demo.hmtp')),keys.publicKey);assert.equal(built.files.find(f=>f.path==='bin/run.sh').mode,'0755');
 // Install, list, settings.
 const inst=await p.admin({method:'POST'},'/plugins/install',fs.readFileSync(path.join(dir,'demo.hmtp')));assert.deepEqual([inst.id,inst.enabled],['demo',false]);
 assert.equal(fs.statSync(path.join(dir,'plugins/demo/bin/run.sh')).mode&0o777,0o755);
 assert.deepEqual(p.getSettings('demo'),{fps:20,url:'',on:true,mode:'a',rules:null});
 assert.deepEqual(await p.admin({method:'POST'},'/plugins/demo/settings',{fps:30}),{fps:30,url:'',on:true,mode:'a',rules:null});
 assert.equal((await p.admin({method:'POST'},'/plugins/demo/settings',{mode:'b'})).fps,30,'missing fields keep their value');
 for(const bad of [{fps:61},{fps:'x'},{url:'http://x'},{on:'yes'},{mode:'c'},{rules:'x'.repeat(300)},{unknown:1}])await assert.rejects(p.admin({method:'POST'},'/plugins/demo/settings',bad));
 // Secrets: stored 0600, never in a command line, never returned.
 const secret='Abcdef123456';await p.admin({method:'POST'},'/plugins/demo/secrets',{name:'token',value:secret});
 assert(scripts.every(s=>s.indexOf(secret)<0));assert.equal(fs.readFileSync(path.join(dir,'secrets/demo/token'),'utf8'),secret);assert.equal(fs.statSync(path.join(dir,'secrets/demo/token')).mode&0o777,0o600);
 assert(JSON.stringify(p.list()).indexOf(secret)<0&&p.list()[0].secrets[0].stored);
 await assert.rejects(p.admin({method:'POST'},'/plugins/demo/secrets',{name:'token',value:'bad value!'}));
 // Supervisor starts the enabled plugin; the process gets its token file and environment.
 await p.admin({method:'POST'},'/plugins/demo/enable',{});await p.tick();
 const proc=p._procs['demo/main'];assert(proc&&proc.pid,'process started');
 const token=fs.readFileSync(path.join(dir,'secrets/demo/.token-main'),'utf8');assert.equal(fs.statSync(path.join(dir,'secrets/demo/.token-main')).mode&0o777,0o600);
 assert(scripts.every(s=>s.indexOf(token)<0),'process token never in a command line');
 await new Promise(r=>setTimeout(r,300));assert.equal(fs.readFileSync(path.join(dir,'run/demo-main.log'),'utf8').trim(),'demo main --fast');
 // Runtime API with the process token.
 const req=(method,t)=>({method,headers:{authorization:'Bearer '+(t||token)}});
 await assert.rejects(p.runtime(req('GET','wrong'),'/hmt/v1/settings'),/Unauthorized/);
 const reg=await p.runtime(req('POST'),'/hmt/v1/register',{pid:proc.pid,version:'1.0.0'});assert.equal(reg.plugin,'demo');
 assert.equal((await p.runtime(req('GET'),'/hmt/v1/settings')).fps,30);
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/events',{type:'other.x'}),/plugin id/);
 await p.runtime(req('POST'),'/hmt/v1/heartbeat',{status:{ok:1}});
 assert((await p.runtime(req('GET'),'/hmt/v1/events?since=0')).events.some(e=>e.type==='settings.changed'),'earlier events kept');
 const waiting=p.runtime(req('GET'),'/hmt/v1/events?since='+reg.since+'&wait=5');
 await p.admin({method:'POST'},'/plugins/demo/actions/test',{x:1});
 const got=await waiting;assert(got.events.some(e=>e.type==='action'&&e.data.name==='test'),'action delivered by long-poll');
 await assert.rejects(p.admin({method:'POST'},'/plugins/demo/actions/nope',{}),/unknown action/);
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/overlay/card',{title:'x'}),/overlay not available/);
 // Heartbeat timeout: the silent process is restarted (after backoff) with a new token.
 const firstPid=proc.pid;clock+=31000;await p.tick();assert.equal(p._procs['demo/main'].failures,1);clock+=6000;await p.tick();
 assert(p._procs['demo/main'].pid&&p._procs['demo/main'].pid!==firstPid,'restarted');await assert.rejects(p.runtime(req('GET'),'/hmt/v1/settings'),/Unauthorized/,'old token revoked');
 // Disable and uninstall stop the process and remove files, settings and secrets.
 await p.admin({method:'POST'},'/plugins/demo/disable',{});assert.equal(p._procs['demo/main'].pid,null);
 await p.admin({method:'DELETE'},'/plugins/demo');assert(!fs.existsSync(path.join(dir,'plugins/demo'))&&!fs.existsSync(path.join(dir,'secrets/demo'))&&p.list().length===0);
 fs.rmSync(dir,{recursive:true,force:true});
 console.log('PASS plugin core: signed packages (python builder), manifest/path checks, settings merge, 0600 secrets, supervisor with token and heartbeat restart, runtime/admin API, uninstall.');
})().catch(e=>{console.error(e);fs.rmSync(dir,{recursive:true,force:true});process.exitCode=1;});
