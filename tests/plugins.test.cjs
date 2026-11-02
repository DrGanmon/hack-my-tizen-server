// hack-my-tizen plugin core: packages, signatures, manifests, settings, secrets, runtime and admin API, supervisor.
const fs=require('fs'),path=require('path'),assert=require('assert'),crypto=require('crypto'),{execSync,execFileSync}=require('child_process');
const core=require('../src/helper/service/plugins.js');
const dir=fs.mkdtempSync(path.join(require('../sdk/tools/workspace.cjs').local,'plugins-test-'));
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
 execFileSync('python3',['sdk/tools/build_plugin.py',src,'-o',path.join(dir,'demo.hmtp'),'--key',path.join(dir,'key.pem')],{encoding:'utf8'});
 const built=core.parsePackage(fs.readFileSync(path.join(dir,'demo.hmtp')),keys.publicKey);assert.equal(built.files.find(f=>f.path==='bin/run.sh').mode,'0755');
 // Install, list, settings.
 const inst=await p.admin({method:'POST'},'/plugins/install',fs.readFileSync(path.join(dir,'demo.hmtp')));assert.deepEqual([inst.id,inst.enabled],['demo',false]);
 assert.equal(fs.statSync(path.join(dir,'plugins/demo/bin/run.sh')).mode&0o777,0o755);
 assert.deepEqual(p.getSettings('demo'),{fps:20,url:'',on:true,mode:'a',rules:null});
 assert.deepEqual(await p.admin({method:'POST'},'/plugins/demo/settings',{fps:30}),{fps:30,url:'',on:true,mode:'a',rules:null});
 assert.equal((await p.admin({method:'POST'},'/plugins/demo/settings',{mode:'b'})).fps,30,'missing fields keep their value');
 for(const bad of [{fps:61},{fps:'x'},{url:'http://x'},{on:'yes'},{mode:'c'},{rules:'x'.repeat(300)},{unknown:1}])await assert.rejects(p.admin({method:'POST'},'/plugins/demo/settings',bad));
 // Secrets: only in the server's 0600 store, never in a command line or an SDK-readable file, never listed.
 const secret='Abcdef123456';await p.admin({method:'POST'},'/plugins/demo/secrets',{name:'token',value:secret});
 assert(scripts.every(s=>s.indexOf(secret)<0));const storeFile=path.join(dir,'.secrets-test.json');assert.equal(JSON.parse(fs.readFileSync(storeFile,'utf8')).demo.token.value,secret);assert.equal(fs.statSync(storeFile).mode&0o777,0o600);assert(!fs.existsSync(path.join(dir,'secrets/demo/token')));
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
 let reg=await p.runtime(req('POST'),'/hmt/v1/register',{pid:proc.pid,version:'1.0.0'});assert.equal(reg.plugin,'demo');
 assert.equal((await p.runtime(req('GET'),'/hmt/v1/settings')).fps,30);
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/events',{type:'other.x'}),/plugin id/);
 // Reports: a small table per plugin for its tab, validated and readable through the admin API.
 await p.runtime(req('POST'),'/hmt/v1/reports/requests',{title:'Letzte Anfragen',columns:['Zeit','Dauer'],rows:[['20:01:02',1.5],['20:00:00',null]]});
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/reports/x',{title:'<b>',columns:['a'],rows:[]}),/title/);
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/reports/x',{title:'X',columns:['a'],rows:[['a','b']]}),/rows/);
 const rep=await p.admin(req('GET'),'/plugins/demo/reports');assert.equal(rep.length,1);assert.deepEqual(rep[0].rows[1],['20:00:00','']);
 assert.equal(p.list().filter(x=>x.id==='demo')[0].reports[0].title,'Letzte Anfragen');
 // UI description and webhook: settings changes are pushed to the plugin's local endpoint with its token.
 const pushed=[];const hook=require('http').createServer((rq,rs)=>{let b='';rq.on('data',c=>b+=c);rq.on('end',()=>{pushed.push({auth:rq.headers.authorization,body:JSON.parse(b)});rs.end('{}');});});
 await new Promise(r=>hook.listen(0,'127.0.0.1',r));const port=hook.address().port;
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/register',{webhook:'http://evil.example:80/x'}),/webhook/);
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/register',{ui:{sections:[{title:'X',fields:['nope']}]}}),/ui fields/);
 await p.runtime(req('POST'),'/hmt/v1/register',{webhook:'http://127.0.0.1:'+port+'/hmt',ui:{sections:[{title:'Verbindung',fields:['url','token']},{title:'Regeln',fields:['rules'],widget:'rules'}]}});
 assert.equal(p.list()[0].ui.sections[1].widget,'rules');
 await p.runtime(req('POST'),'/hmt/v1/register',{ui:{sections:[{title:'V',fields:['mode']}],choices:{mode:[{value:'a',label:'Pipeline A'}]}}});assert.equal(p.list()[0].ui.choices.mode[0].label,'Pipeline A');
 await assert.rejects(p.runtime(req('POST'),'/hmt/v1/register',{ui:{sections:[],choices:{nope:[]}}}),/choices/);
 const lines=[];const stop=p.subscribe('demo',m=>lines.push(m));
 await p.admin({method:'POST'},'/plugins/demo/settings',{fps:31});await new Promise(r=>setTimeout(r,300));
 assert(pushed.some(x=>x.auth==='Bearer '+token&&x.body.type==='settings.changed'&&x.body.data.fps===31),'settings pushed to webhook');
 assert(lines.some(m=>m.kind==='log'&&/demo main/.test(m.line))&&lines.some(m=>m.kind==='event'&&m.event.type==='settings.changed'),'live view gets log and events');
 stop();hook.close();reg={since:(await p.runtime(req('GET'),'/hmt/v1/events?since=0')).last};
 await p.runtime(req('POST'),'/hmt/v1/heartbeat',{status:{ok:1}});
 assert((await p.runtime(req('GET'),'/hmt/v1/events?since=0')).events.some(e=>e.type==='settings.changed'),'earlier events kept');
 const waiting=p.runtime(req('GET'),'/hmt/v1/events?since='+reg.since+'&wait=5');
 await p.admin({method:'POST'},'/plugins/demo/actions/test',{x:1});
 const got=await waiting;assert(got.events.some(e=>e.type==='action'&&e.data.name==='test'),'action delivered by long-poll');
 await assert.rejects(p.admin({method:'POST'},'/plugins/demo/actions/nope',{}),/unknown action/);
 assert.deepEqual(await p.runtime(req('POST'),'/hmt/v1/overlay/card',{title:'x'}).then(r=>[r.queued,r.overlay]),[true,false],'queued, no overlay core in this instance');
 await assert.rejects(p.runtime(req('GET'),'/hmt/v1/core/overlay/commands?since=0'),/Forbidden/,'plugins cannot read overlay commands');
 // Heartbeat timeout: the silent process is restarted (after backoff) with a new token.
 const firstPid=proc.pid;clock+=31000;await p.tick();assert.equal(p._procs['demo/main'].failures,1);clock+=6000;await p.tick();
 assert(p._procs['demo/main'].pid&&p._procs['demo/main'].pid!==firstPid,'restarted');await assert.rejects(p.runtime(req('GET'),'/hmt/v1/settings'),/Unauthorized/,'old token revoked');
 // A new server instance ends the processes the previous one recorded (tokens gone, files may be replaced).
 const leftover=p._procs['demo/main'].pid;const again=core({dir,publicKey:keys.publicKey,runSDK,now:()=>clock});
 // On the TV setsid stays as the waiting parent of the program (the recorded PID); on this computer it may exit at
 // once. Where the parent is alive, cleanup must end it together with the program.
 const parentAlive=fs.existsSync('/proc/'+leftover);await again.cleanupPrevious();await new Promise(r=>setTimeout(r,1500));
 if(parentAlive)assert(!fs.existsSync('/proc/'+leftover)||/ Z /.test(fs.readFileSync('/proc/'+leftover+'/stat','utf8')),'previous process ended');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'state.json'),'utf8')).pids,{},'recorded PIDs cleared');
 await runSDK("pkill -f '[b]in/run.sh --fast'; true");
 // Disable and uninstall stop the process and remove files, settings and secrets.
 await p.admin({method:'POST'},'/plugins/demo/disable',{});assert.equal(p._procs['demo/main'].pid,null);
 await p.admin({method:'DELETE'},'/plugins/demo');assert(!fs.existsSync(path.join(dir,'plugins/demo'))&&!fs.existsSync(path.join(dir,'secrets/demo'))&&p.list().length===0);
 // Dependencies and apps: a plugin reads its dependency's settings, installs and launches only its declared app.
 const installs=[],launches=[];
 const r=core({dir:path.join(dir,'third'),publicKey:keys.publicKey,runSDK,now:()=>clock,installApp:async(pkg,file)=>{installs.push([pkg,path.basename(file)]);return 'app_id[x] install completed';},launchApp:async id=>{launches.push(id);}});
 const base={...demo,id:'base',processes:[]};const user={...demo,id:'user',depends:['base'],processes:[{name:'main',run:['bin/run.sh'],restart:'always'}],apps:[{tpk:'app/x.tpk',id:'org.example.x.Probe',package:'org.example.x',launch:'never'}]};
 await r.install(pack(base,[]));await r.install(pack(user,[...files,{path:'app/x.tpk',data:Buffer.from('tpk')}]));assert.deepEqual(installs,[['org.example.x','x.tpk']]);
 await r.enable('base',true);await r.setSettings('base',{fps:42});await r.enable('user',true);await r.tick();
 const utoken=fs.readFileSync(path.join(dir,'third/secrets/user/.token-main'),'utf8'),ureq=m=>({method:m,headers:{authorization:'Bearer '+utoken}});
 assert.equal((await r.runtime(ureq('GET'),'/hmt/v1/settings/base')).fps,42);await assert.rejects(r.runtime(ureq('GET'),'/hmt/v1/settings/demo'),/Forbidden/);
 assert.deepEqual(await r.runtime(ureq('POST'),'/hmt/v1/apps/launch',{id:'org.example.x.Probe'}),{launched:'org.example.x.Probe'});await assert.rejects(r.runtime(ureq('POST'),'/hmt/v1/apps/launch',{id:'com.samsung.tv.cobalt-yt'}),/not declared/);
 assert.deepEqual(launches,['org.example.x.Probe']);await assert.rejects(r.uninstall('base'),/needed by user/);
 // Secret broker: the owner stores its secret, a granted dependent reads it, others are denied, accesses are audited.
 await r.install(pack({...base,version:'1.0.1',processes:[{name:'main',run:['bin/run.sh'],restart:'never'}]},files));await r.tick();
 const btoken=fs.readFileSync(path.join(dir,'third/secrets/base/.token-main'),'utf8'),breq=m=>({method:m,headers:{authorization:'Bearer '+btoken}});
 assert.deepEqual(await r.runtime(breq('POST'),'/hmt/v1/secrets/token',{value:'Base12345678'}),{stored:true,name:'token'});
 await assert.rejects(r.runtime(ureq('GET'),'/hmt/v1/secrets/base/token'),/Forbidden/,'not granted');
 await r.install(pack({...user,version:'1.0.1',uses_secrets:['base/token']},[...files,{path:'app/x.tpk',data:Buffer.from('tpk')}]));await r.enable('user',true);await r.tick();
 const u2=fs.readFileSync(path.join(dir,'third/secrets/user/.token-main'),'utf8'),u2req=m=>({method:m,headers:{authorization:'Bearer '+u2}});
 assert.equal((await r.runtime(u2req('GET'),'/hmt/v1/secrets/base/token')).value,'Base12345678');
 const ev=r.runtime(u2req('GET'),'/hmt/v1/events?since='+(await r.runtime(u2req('POST'),'/hmt/v1/register',{})).since+'&wait=5');
 await r.admin({method:'POST'},'/plugins/base/secrets',{name:'token',value:'Rotated12345'});assert((await ev).events.some(e=>e.type==='secrets.changed'&&e.data.owner==='base'),'grantee told about rotation');
 assert.throws(()=>core.validateManifest({...user,uses_secrets:['other/token']}),/uses_secrets/);
 const auditLog=(await r.admin({method:'GET'},'/plugins/audit')).secretAccess;assert(auditLog.some(a=>a.action==='denied')&&auditLog.some(a=>a.plugin==='user'&&a.action==='read')&&JSON.stringify(auditLog).indexOf('Base12345678')<0);
 assert.equal(fs.statSync(path.join(dir,'third/.secrets-test.json')).mode&0o777,0o600);
 await r.enable('base',false);
 await r.enable('user',false);
 // Upload areas: name, size, type marker and count are checked; files are listed and can be deleted.
 const fp={...demo,id:'files',processes:[],uploads:{models:{label:'Modelle',extension:'.tflite',max_bytes:64,max_files:2,magic:'TFL3',magic_offset:4}},settings:{word:{type:'string',default:'a',suggest:[{value:'a',label:'A'}],suggest_upload:'models'}}};
 await r.install(pack(fp,[]));const good=Buffer.concat([Buffer.from('xxxxTFL3'),Buffer.alloc(8)]);
 assert.deepEqual(await r.admin({method:'POST'},'/plugins/files/uploads/models?file=hey_pixel.tflite',good),{stored:'hey_pixel.tflite',size:16});
 for(const [file,data,msg] of [['bad.tflite',Buffer.from('xxxxNOPE0000'),/not a/],['Hey Pixel.tflite',good,/Not found|file name/],['x.onnx',good,/file name/],['big.tflite',Buffer.concat([good,Buffer.alloc(100)]),/size/]])
  await assert.rejects(r.admin({method:'POST'},'/plugins/files/uploads/models?file='+encodeURIComponent(file),data),msg);
 assert.deepEqual((await r.admin({method:'GET'},'/plugins/files/uploads/models')).map(f=>f.file),['hey_pixel.tflite']);
 assert.equal(r.list().find(x=>x.id==='files').uploads[0].files.length,1);
 await r.admin({method:'POST'},'/plugins/files/uploads/models?file=two.tflite',good);await assert.rejects(r.admin({method:'POST'},'/plugins/files/uploads/models?file=three.tflite',good),/at most 2/);
 await r.admin({method:'DELETE'},'/plugins/files/uploads/models/two.tflite');assert.equal((await r.admin({method:'GET'},'/plugins/files/uploads/models')).length,1);
 assert.throws(()=>core.validateManifest({...fp,uploads:{models:{extension:'tflite',max_bytes:1,max_files:1}}}),/upload/);
 // Overlay core: a server-owned process registers as core, receives validated commands queued by plugins.
 const coreDir=path.join(dir,'core-overlay');fs.mkdirSync(coreDir,{recursive:true});fs.writeFileSync(path.join(coreDir,'core.sh'),'#!/bin/sh\nsleep 30\n',{mode:0o755});
 const q=core({dir:path.join(dir,'second'),publicKey:keys.publicKey,runSDK,now:()=>clock,core:[{id:'overlay',dir:coreDir,run:['core.sh'],heartbeat:60}]});
 await q.tick();const coreToken=fs.readFileSync(path.join(dir,'second/secrets/overlay/.token-overlay'),'utf8');
 const creq=(method)=>({method,headers:{authorization:'Bearer '+coreToken}});
 const creg=await q.runtime(creq('POST'),'/hmt/v1/register',{version:'1.0.0'});assert.equal(creg.core,'overlay');
 await assert.rejects(q.runtime(creq('GET'),'/hmt/v1/settings'),/Forbidden/,'core token only for core routes');
 const poll=q.runtime(creq('GET'),'/hmt/v1/core/overlay/commands?since='+creg.overlaySince+'&wait=5');
 assert.equal((await q.admin({method:'POST'},'/overlay/card',{title:'Test',text:'Hallo',icon:'trash',seconds:5})).overlay,true);
 const cmds=await poll;assert.deepEqual(cmds.commands.map(c=>[c.kind,c.data.title,c.data.icon]),[['card','Test','trash']]);
 const panel={id:'doorbell',title:'Es klingelt',mjpeg:{url:'http://192.168.1.5:1984/api/stream.mjpeg?src=haustuer_tv',auth:{type:'basic',user:'tv',secret:'pw-123456'}},seconds:60};
 assert.equal((await q.admin({method:'POST'},'/overlay/panel',panel)).queued,true);
 for(const [kind,bad] of [['card',{title:''}],['card',{title:'x',seconds:1}],['state',{state:'dance'}],['panel',{id:'x',title:'t',mjpeg:{url:'file:///etc/passwd'}}],['panel',{id:'Bad id',hide:true}],['panel',{...panel,mjpeg:{...panel.mjpeg,auth:{type:'digest',secret:'x'}}}],['nope',{}]])
  await assert.rejects(q.admin({method:'POST'},'/overlay/'+kind,bad));
 assert.equal(q.list().length,0);assert.equal((await q.admin({method:'GET'},'/plugins')).core[0].id,'overlay');
 await runSDK('kill '+q._procs['overlay/overlay'].pid+' 2>/dev/null; true');
 fs.rmSync(dir,{recursive:true,force:true});
 console.log('PASS plugin core: signed packages (python builder), manifest/path checks, settings merge, 0600 secrets, supervisor with token and heartbeat restart, runtime/admin API, uninstall, overlay core with validated command queue, dependency settings, declared apps, secret broker with grants, rotation and audit, UI registration, webhook push, live view, cleanup after server restart, upload areas.');
})().catch(e=>{console.error(e);fs.rmSync(dir,{recursive:true,force:true});process.exitCode=1;});
