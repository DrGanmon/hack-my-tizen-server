const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const temp=fs.mkdtempSync(path.join(require('../sdk/tools/workspace.cjs').local,'test-output-'));
let source=fs.readFileSync('src/helper/service/main.js','utf8');
source=source.slice(source.indexOf('function runSDK('),source.indexOf('\nfunction reply')).replace('/home/owner/share/tmp/sdk_tools/',temp+'/');
let closed=false;
const sdb={connect:async()=>({}),close(){closed=true;},exec:async(c,cmd)=>{
 const b64=cmd.split('printf${IFS}%s${IFS}')[1].split('|base64')[0];
 const script=require('zlib').gunzipSync(Buffer.from(b64,'base64')).toString('utf8');
 const match=script.match(/mkdir (\/tmp\/ht-sdk-gate-[a-f0-9]+)/);if(match)ctx.lastGate=match[1];
 const job=process.argv[2];fs.writeFileSync(path.join(job,'job.sh'),script);
 while(!fs.existsSync(path.join(job,'done')))await new Promise(resolve=>setTimeout(resolve,10));
 return ''; // Real SDB can return an empty stream for a substitution.
}};
const ctx={fs,require,crypto:require('crypto'),sdb,Buffer};vm.createContext(ctx);vm.runInContext(source,ctx);
const counter=path.join(temp,'counter');
ctx.runSDK("printf 'HT_PREFLIGHT_OK\\n'; printf x >> '"+counter+"'").then(output=>{
 assert.equal(output,'HT_PREFLIGHT_OK\n');assert.equal(fs.readFileSync(counter,'utf8'),'x');fs.unlinkSync(counter);assert(closed);assert.deepEqual(fs.readdirSync(temp),[]);fs.rmdirSync(temp);if(ctx.lastGate)fs.rmdirSync(ctx.lastGate);
 console.log('PASS preflight output survives empty SDB response and its temporary file is removed.');
}).catch(e=>{console.error(e);process.exitCode=1;});
