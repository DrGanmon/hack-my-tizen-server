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
 // go2rtc credentials for the doorbell picture: same hand-over, password never in a command line.
 const camPass='Haustuer-Passwort-42';
 assert.deepEqual(await a.storeCamera({user:'tv',password:camPass}),{stored:true,user:'tv'});
 assert(scripts.every(s=>s.indexOf(camPass)<0),'go2rtc password must not appear in a command line');
 const camSecret=path.join(dir,'ht-go2rtc.json');assert.equal(JSON.parse(fs.readFileSync(camSecret,'utf8')).password,camPass);
 assert.equal(fs.statSync(camSecret).mode&0o777,0o600);assert(!fs.existsSync(path.join(dir,'ht-go2rtc-incoming.json')));
 for(const bad of [{user:'tv',password:'short'},{user:"tv'x",password:camPass},{user:'tv',password:'line\nbreak-123'}])await assert.rejects(a.storeCamera(bad));
 fs.rmSync(dir,{recursive:true});
 console.log('PASS assistant config: validation, token only in 0600 file, never in commands, kept when left empty, go2rtc password likewise, metadata and page without secrets.');
})().catch(e=>{console.error(e);process.exitCode=1;});
// Voice service settings: duck level bounds and types.
{
 const voice=require('../src/helper/service/voice-controller.js')(async()=>'',async()=>'');
 assert.deepEqual(voice.validSettings({duck:true,duck_ratio:0.3}),{duck:true,duck_ratio:0.3,follow_up:'auto',answer_volume:0.75,doorbell_enabled:false,doorbell_event:'',doorbell_camera:'',doorbell_seconds:60,doorbell_mjpeg:'',notifications:[]});
 const rule={entity:'lock.haustur',to:'unlocked',title:'Haustür aufgeschlossen',text:'',icon:'unlock',seconds:8};
 assert.deepEqual(voice.validSettings({duck:true,duck_ratio:0.3,notifications:[rule,{entity:'automation.fische_futtern',to:'attr:last_triggered',title:'Fische',icon:'fish'}]}).notifications,[rule,{entity:'automation.fische_futtern',to:'attr:last_triggered',title:'Fische',text:'',icon:'fish',seconds:8}]);
 for(const bad of [{...rule,entity:'lock'},{...rule,to:'a;b'},{...rule,title:''},{...rule,title:'<b>x'},{...rule,icon:'x'},{...rule,seconds:1}])assert.throws(()=>voice.validSettings({duck:true,duck_ratio:0.3,notifications:[bad]}));
 assert.throws(()=>voice.validSettings({duck:true,duck_ratio:0.3,notifications:new Array(31).fill(rule)}));
 assert.equal(voice.validSettings({duck:true,duck_ratio:0.3,doorbell_mjpeg:'http://192.168.1.5:1984/api/stream.mjpeg?src=haustuer_tv'}).doorbell_mjpeg,'http://192.168.1.5:1984/api/stream.mjpeg?src=haustuer_tv');
 assert.deepEqual(voice.validSettings({duck:true,duck_ratio:0.3,doorbell_enabled:true,doorbell_event:'event.haustur_entry_turklingel',doorbell_camera:'camera.haustur_entry_medium_resolution_channel',doorbell_seconds:120}).doorbell_seconds,120);
 assert.equal(voice.validSettings({duck:true,duck_ratio:0.3,answer_volume:0.5}).answer_volume,0.5);
 assert.equal(voice.validSettings({duck:true,duck_ratio:0.3,follow_up:'always'}).follow_up,'always');
 assert.deepEqual(voice.validSettings({duck:false,duck_ratio:'0.5',follow_up:'off'}),{duck:false,duck_ratio:0.5,follow_up:'off',answer_volume:0.75,doorbell_enabled:false,doorbell_event:'',doorbell_camera:'',doorbell_seconds:60,doorbell_mjpeg:'',notifications:[]});
 for(const bad of [{duck:'yes',duck_ratio:0.3},{duck:true,duck_ratio:0},{duck:true,duck_ratio:1},{duck:true,duck_ratio:'x'},{duck:true,duck_ratio:0.3,follow_up:'sometimes'},{duck:true,duck_ratio:0.3,answer_volume:1.5},{duck:true,duck_ratio:0.3,answer_volume:0.1},{duck:true,duck_ratio:0.3,doorbell_enabled:true},{duck:true,duck_ratio:0.3,doorbell_event:'light.x'},{duck:true,duck_ratio:0.3,doorbell_camera:'camera.a;rm'},{duck:true,duck_ratio:0.3,doorbell_seconds:5},{duck:true,duck_ratio:0.3,doorbell_enabled:'yes'},{duck:true,duck_ratio:0.3,doorbell_mjpeg:'http://x:1984/api/stream.mjpeg?src=a&b'},{duck:true,duck_ratio:0.3,doorbell_mjpeg:'https://user:pw@x/api/stream.mjpeg?src=a'},null])assert.throws(()=>voice.validSettings(bad));
 assert.equal(voice.status().enabled,false);
 console.log('PASS voice service settings: duck level 5-90 %, follow-up mode, answer volume 20-100 %, doorbell entities and 15-300 s, notification rules, boolean switch, disabled by default.');
}
// Regression: the helper must load stored settings with notification rules at start (a later "var ICONS" made
// validation throw and silently reset everything to defaults on every helper restart).
{
 const fs=require('fs');const stored={duck:true,duck_ratio:0.7,follow_up:'auto',answer_volume:0.75,doorbell_enabled:true,doorbell_event:'event.haustur_entry_turklingel',doorbell_camera:'camera.haustur_entry_medium_resolution_channel',doorbell_seconds:60,doorbell_mjpeg:'http://192.168.69.182:1984/api/stream.mjpeg?src=haustuer_tv',notifications:[{entity:'lock.haustur',to:'unlocked',title:'Haustür aufgeschlossen',text:'',icon:'unlock',seconds:8},{entity:'sensor.waste_collection_schedule_nachste_abholung',to:'date:tomorrow:15-24',title:'Morgen ist Müllabfuhr',text:'{value} – bitte rausstellen',icon:'trash',seconds:20}]};
 const read=fs.readFileSync,copy=fs.copyFileSync;let copied=0;
 fs.readFileSync=function(p,...a){if(String(p).endsWith('/ht-voice-settings.json'))return JSON.stringify(stored);if(String(p).endsWith('/ht-voice-config.json'))throw Object.assign(new Error('none'),{code:'ENOENT'});return read.call(fs,p,...a);};
 fs.copyFileSync=function(){copied++;};
 try{
  delete require.cache[require.resolve('../src/helper/service/voice-controller.js')];
  const v=require('../src/helper/service/voice-controller.js')(async()=>'',async()=>'');const st=v.status();
  assert.deepEqual(st.settings,stored);assert.equal(st.settingsError,'');assert.equal(copied,0);
  fs.readFileSync=function(p,...a){if(String(p).endsWith('/ht-voice-settings.json'))return '{"duck":"broken"';if(String(p).endsWith('/ht-voice-config.json'))throw Object.assign(new Error('none'),{code:'ENOENT'});return read.call(fs,p,...a);};
  delete require.cache[require.resolve('../src/helper/service/voice-controller.js')];
  const broken=require('../src/helper/service/voice-controller.js')(async()=>'',async()=>'').status();
  assert(broken.settingsError.length>0&&copied===1,'unreadable settings are reported and kept as a backup');
 }finally{fs.readFileSync=read;fs.copyFileSync=copy;}
 console.log('PASS voice settings load at helper start: rules, doorbell and duck level survive a restart; unreadable file kept as backup.');
}
