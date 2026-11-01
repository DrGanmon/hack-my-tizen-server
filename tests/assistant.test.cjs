const fs=require('fs'),path=require('path'),assert=require('assert'),os=require('os'),{execSync}=require('child_process');
const factory=require('../src/helper/service/assistant.js');
const dir=fs.mkdtempSync(path.join(process.cwd(),'.local/assistant-test-'))+'/';
const token='abcDEF0123456789.secret_token-XYZ';const scripts=[];
const runSDK=async script=>{scripts.push(script);return execSync(script,{shell:'/bin/sh',encoding:'utf8'});};
const a=factory(runSDK,dir);
const good={ha_url:'http://192.168.69.182:8123/',token,pipeline_id:'01kg7e3efb2t8kbtme3xvpv6j7',pipeline_name:'Vollständiger lokaler Assistent'};
assert.equal(a.validate(good).ha_url,'http://192.168.69.182:8123');
for(const bad of [{...good,ha_url:'http://x/;rm -rf /'},{...good,ha_url:'file:///etc/passwd'},{...good,token:'short'},{...good,token:"a'; rm -rf / #aaaaaaaaaaaaaaaaaaa"},{...good,pipeline_id:'../x'},null])
 assert.throws(()=>a.validate(bad));
assert.equal(a.validate({...good,pipeline_name:'<script>x</script>'}).pipeline_name.indexOf('<'),-1);
(async()=>{
 const meta=await a.store(good);
 assert(scripts.every(s=>s.indexOf(token)<0),'token must not appear in a command line');
 const secret=path.join(dir,'ht-assistant.json');
 assert.equal(JSON.parse(fs.readFileSync(secret,'utf8')).token,token);
 assert.equal(fs.statSync(secret).mode&0o777,0o600);
 assert(!fs.existsSync(path.join(dir,'ht-assistant-incoming.json')));
 assert.equal(meta.token_hint,'…-XYZ');assert(JSON.stringify(a.status()).indexOf(token)<0);
 assert(a.page().indexOf(token)<0&&a.page().indexOf('assist_pipeline/pipeline/list')>0);
 // Empty token keeps the stored one and only changes the non-secret metadata.
 const kept=await a.store({ha_url:'http://homeassistant.local:8123',token:'',pipeline_id:'01jc112abpap2mve67m0n8fkxt',pipeline_name:'Zuhause'});
 assert.equal(JSON.parse(fs.readFileSync(secret,'utf8')).token,token);assert.equal(kept.pipeline_name,'Zuhause');assert.equal(kept.token_hint,'…-XYZ');
 assert.equal(a.status().ha_url,'http://homeassistant.local:8123');
 assert.deepEqual(await a.clear(),{configured:false});assert(!fs.existsSync(secret));assert.equal(a.status().configured,false);
 await assert.rejects(a.store({...good,token:''}),/invalid token/);
 fs.rmSync(dir,{recursive:true});
 console.log('PASS assistant config: validation, token only in 0600 file, never in commands, kept when left empty, metadata and page without secrets.');
})().catch(e=>{console.error(e);process.exitCode=1;});
// Voice service settings: duck level bounds and types.
{
 const voice=require('../src/helper/service/voice-controller.js')(async()=>'',async()=>'');
 assert.deepEqual(voice.validSettings({duck:true,duck_ratio:0.3}),{duck:true,duck_ratio:0.3,follow_up:'auto',answer_volume:0.75,doorbell_enabled:false,doorbell_event:'',doorbell_camera:'',doorbell_seconds:60});
 assert.deepEqual(voice.validSettings({duck:true,duck_ratio:0.3,doorbell_enabled:true,doorbell_event:'event.haustur_entry_turklingel',doorbell_camera:'camera.haustur_entry_medium_resolution_channel',doorbell_seconds:120}).doorbell_seconds,120);
 assert.equal(voice.validSettings({duck:true,duck_ratio:0.3,answer_volume:0.5}).answer_volume,0.5);
 assert.equal(voice.validSettings({duck:true,duck_ratio:0.3,follow_up:'always'}).follow_up,'always');
 assert.deepEqual(voice.validSettings({duck:false,duck_ratio:'0.5',follow_up:'off'}),{duck:false,duck_ratio:0.5,follow_up:'off',answer_volume:0.75,doorbell_enabled:false,doorbell_event:'',doorbell_camera:'',doorbell_seconds:60});
 for(const bad of [{duck:'yes',duck_ratio:0.3},{duck:true,duck_ratio:0},{duck:true,duck_ratio:1},{duck:true,duck_ratio:'x'},{duck:true,duck_ratio:0.3,follow_up:'sometimes'},{duck:true,duck_ratio:0.3,answer_volume:1.5},{duck:true,duck_ratio:0.3,answer_volume:0.1},{duck:true,duck_ratio:0.3,doorbell_enabled:true},{duck:true,duck_ratio:0.3,doorbell_event:'light.x'},{duck:true,duck_ratio:0.3,doorbell_camera:'camera.a;rm'},{duck:true,duck_ratio:0.3,doorbell_seconds:5},{duck:true,duck_ratio:0.3,doorbell_enabled:'yes'},null])assert.throws(()=>voice.validSettings(bad));
 assert.equal(voice.status().enabled,false);
 console.log('PASS voice service settings: duck level 5-90 %, follow-up mode, answer volume 20-100 %, doorbell entities and 15-300 s, boolean switch, disabled by default.');
}
