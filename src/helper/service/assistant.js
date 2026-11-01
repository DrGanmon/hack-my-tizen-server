'use strict';
// Voice assistant configuration served by the helper: Home Assistant URL, long-lived token and pipeline.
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
 return {validate:validate,status:status,store:store,clear:clear,storeCamera:storeCamera,page:page};
};
module.exports.validate=validate;
function page(){
 return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
 +'<title>TV-Sprachassistent</title><style>'
 // Terminal look: system monospace fonts only (nothing is loaded from the internet), green on near-black.
 +':root{--bg:#07090c;--panel:#0c1117;--line:#1d2a24;--fg:#b7f7c6;--dim:#5f8a6c;--acc:#39ff88;--cyan:#38d8ff;--warn:#ffcc4d;--err:#ff5f6d;color-scheme:dark}'
 +'*{box-sizing:border-box}html{background:var(--bg)}'
 +'body{margin:0 auto;max-width:46rem;padding:2rem 1rem 3rem;background:var(--bg);color:var(--fg);font:15px/1.55 ui-monospace,"JetBrains Mono","Fira Code","Cascadia Code",Menlo,Consolas,monospace;'
 +'background-image:repeating-linear-gradient(0deg,rgba(57,255,136,.025) 0 1px,transparent 1px 3px)}'
 +'::selection{background:var(--acc);color:#000}'
 +'header{margin-bottom:1.6rem}h1{margin:0;font-size:1.25rem;font-weight:600;color:var(--acc);text-shadow:0 0 8px rgba(57,255,136,.45)}'
 +'h1:before{content:"root@tv:~$ ";color:var(--dim);text-shadow:none}h1:after{content:"\\2588";margin-left:.3rem;animation:blink 1.1s steps(1) infinite}'
 +'@keyframes blink{50%{opacity:0}}@media (prefers-reduced-motion:reduce){h1:after{animation:none}}'
 +'.banner{margin:.4rem 0 0;color:var(--dim);font-size:.85rem;white-space:pre-wrap}'
 +'fieldset{position:relative;margin:1.2rem 0;padding:2.4rem 1.1rem 1.1rem;border:1px solid var(--line);border-radius:6px;background:var(--panel);box-shadow:0 0 0 1px rgba(57,255,136,.04),0 8px 24px rgba(0,0,0,.45)}'
 +'legend{position:absolute;top:0;left:0;right:0;padding:.35rem .8rem;border-bottom:1px solid var(--line);border-radius:6px 6px 0 0;background:#0f161d;color:var(--cyan);font-size:.82rem;letter-spacing:.04em}'
 +'legend:before{content:"\\25CF \\25CF \\25CF   ";color:#33424f;letter-spacing:.1em}'
 +'label{display:block;margin:.9rem 0 .3rem;color:var(--dim);font-size:.85rem}label:before{content:"> ";color:var(--acc)}'
 +'input,select{width:100%;padding:.55rem .7rem;border:1px solid var(--line);border-radius:4px;background:#05080b;color:var(--fg);font:inherit;outline:none;transition:border-color .15s,box-shadow .15s}'
 +'input:focus,select:focus{border-color:var(--acc);box-shadow:0 0 0 3px rgba(57,255,136,.15)}input::placeholder{color:#3d5a47}'
 +'input[type=checkbox]{width:auto;margin-right:.5rem;accent-color:var(--acc)}label:has(input[type=checkbox]){color:var(--fg)}label:has(input[type=checkbox]):before{content:""}'
 +'select:disabled{opacity:.5}'
 +'button{margin:.9rem .4rem 0 0;padding:.5rem .9rem;border:1px solid var(--acc);border-radius:4px;background:transparent;color:var(--acc);font:inherit;cursor:pointer;transition:background .15s,color .15s,box-shadow .15s}'
 +'button:before{content:"[ "}button:after{content:" ]"}button:hover,button:focus-visible{background:var(--acc);color:#02130a;box-shadow:0 0 12px rgba(57,255,136,.5);outline:none}'
 +'button.secondary{border-color:#2c3f35;color:var(--dim)}button.secondary:hover,button.secondary:focus-visible{background:#2c3f35;color:var(--fg);box-shadow:none}'
 +'.hint{margin:.8rem 0 0;color:var(--dim);font-size:.8rem}.hint:before{content:"# ";color:#33424f}'
 +'.term{white-space:pre-wrap;word-break:break-word}.line{display:block}.tag{display:inline-block;min-width:6.2ch;margin-right:.6ch;font-weight:600}'
 +'.ok{color:var(--acc)}.warn{color:var(--warn)}.err{color:var(--err)}.info{color:var(--cyan)}.off{color:var(--dim)}'
 +'#msg{margin-top:1.2rem;padding:.7rem .9rem;border-left:2px solid var(--acc);background:var(--panel);white-space:pre-wrap;min-height:2.6rem}#msg:before{content:"$ ";color:var(--dim)}'
 +'@media (max-width:30rem){body{padding-top:1.2rem;font-size:14px}fieldset{padding:2.3rem .8rem .9rem}}'
 +'</style></head><body>'
 +'<header><h1>ha-voice --setup</h1><p class="banner">HyperTizen · Samsung QN85A · wake word on device → Home Assistant</p></header>'
 +'<p class="hint">Das Aktivierungswort wird direkt auf dem Fernseher erkannt. Erst danach geht die Frage an Home Assistant. Auf dem TV wird nur das Home-Assistant-Token gespeichert; KI-Schlüssel bleiben in Home Assistant.</p>'
 +'<fieldset><legend>auth ~/tv-key</legend><label for="tv">TV-Schlüssel (Capture-Token des HyperTizen-Starthelfers)</label><input id="tv" type="password" autocomplete="off">'
 +'<button id="forget" type="button" class="secondary">TV-Schlüssel auf diesem Gerät vergessen</button>'
 +'<p class="hint">Der TV-Schlüssel wird in diesem Browser gespeichert, damit er nicht jedes Mal eingegeben werden muss.</p></fieldset>'
 +'<fieldset><legend>status ~/assistant</legend><div id="status" class="term">wird geladen …</div></fieldset>'
 +'<fieldset><legend>config ~/home-assistant</legend>'
 +'<label for="url">Adresse</label><input id="url" value="http://homeassistant.local:8123" autocomplete="off">'
 +'<label for="token">Langlebiges Zugriffstoken</label><input id="token" type="password" autocomplete="off" placeholder="leer lassen, um das gespeicherte Token zu behalten">'
 +'<p class="hint">In Home Assistant unter Profil → Sicherheit → Langlebige Zugriffstoken erstellen.</p>'
 +'<button id="load" type="button">Pipelines laden</button>'
 +'<label for="pipeline">Sprach-Pipeline</label><select id="pipeline" disabled><option>zuerst laden</option></select>'
 +'<button id="save" type="button">Speichern</button> <button id="clear" type="button" class="secondary">Zugang löschen</button></fieldset>'
 +'<fieldset><legend>service ~/voice</legend><div id="svc" class="term">TV-Schlüssel eingeben, um den Stand zu sehen.</div>'
 +'<button id="on" type="button">Einschalten</button> <button id="off" type="button" class="secondary">Ausschalten</button>'
 +'<label for="volume">Lautstärke der Antwort</label><select id="volume"><option value="1">100 %</option><option value="0.75" selected>75 %</option><option value="0.5">50 %</option><option value="0.35">35 %</option></select>'
 +'<label><input id="duck" type="checkbox" style="width:auto" checked> Laufende App während der Antwort leiser machen</label>'
 +'<label for="ratio">Lautstärke der laufenden App während der Antwort</label><select id="ratio">'
 +'<option value="0.15">sehr leise (15 %)</option><option value="0.3" selected>leise (30 %)</option><option value="0.5">halb (50 %)</option><option value="0.7">etwas leiser (70 %)</option></select>'
 +'<label for="follow">Folgefrage ohne Aktivierungswort</label><select id="follow"><option value="auto" selected>nur wenn der Assistent nachfragt</option><option value="always">nach jeder Antwort kurz zuhören</option><option value="off">aus</option></select>'
 +'<label><input id="bell" type="checkbox" style="width:auto"> Beim Klingeln Kamerabild rechts oben zeigen</label>'
 +'<label for="bellEvent">Klingel-Entität</label><input id="bellEvent" placeholder="event.haustur_entry_turklingel" autocomplete="off">'
 +'<label for="bellCamera">Kamera-Entität</label><input id="bellCamera" placeholder="camera.haustur_entry_medium_resolution_channel" autocomplete="off">'
 +'<label for="bellSeconds">Anzeigedauer</label><select id="bellSeconds"><option value="30">30 s</option><option value="60" selected>60 s</option><option value="120">120 s</option><option value="300">5 min</option></select>'
 +'<label for="bellMjpeg">Livebild über go2rtc (optional)</label><input id="bellMjpeg" placeholder="http://192.168.x.x:1984/api/stream.mjpeg?src=haustuer_tv" autocomplete="off">'
 +'<button id="saveDuck" type="button">Einstellungen speichern</button>'
 +'<label for="g2User">go2rtc-Benutzer</label><input id="g2User" value="tv" autocomplete="off"><label for="g2Pass">go2rtc-Passwort</label><input id="g2Pass" type="password" autocomplete="new-password">'
 +'<button id="saveG2" type="button">go2rtc-Zugang speichern</button><p class="hint">Das Passwort wird nur auf dem TV gespeichert (lesbar nur für den Sprachdienst) und nie angezeigt. Ohne go2rtc zeigt der TV langsame Einzelbilder von Home Assistant.</p><p class="hint">Der Sprachdienst startet nach dem Einschalten des Fernsehers automatisch und wird überwacht. Das Aktivierungswort wird auf dem TV erkannt; erst danach geht die Frage an Home Assistant. „Okay Nabu, stopp“ beendet eine laufende Antwort, das Zuhören oder das Kamerabild.</p></fieldset>'
 +'<fieldset><legend>notify ~/notifications</legend><p class="hint">Karten unten rechts auf dem TV, wenn sich eine Entität ändert. „Zustand“ ist der Zielzustand (z. B. <code>unlocked</code>, <code>present</code>) oder <code>attr:last_triggered</code> für „Automation lief“, <code>event</code> bzw. <code>event:person</code> für Ereignis-Entitäten, <code>date:tomorrow:15-24</code> bzw. <code>date:today:0-12</code> für Termine (Attribut mit Datum, z. B. Müllabfuhr; Text mit <code>{value}</code>), angezeigt beim Einschalten und einmal am Tag. Im Text setzt <code>{state}</code> den neuen Zustand ein, <code>{attr:name}</code> ein Attribut.</p>'
 +'<div id="rules"></div><button id="addRule" type="button" class="secondary">+ Regel</button> <button id="saveRules" type="button">Benachrichtigungen speichern</button></fieldset>'
 +'<div id="msg" role="status" aria-live="polite"></div><script>'
 +'var $=function(i){return document.getElementById(i)},pipes=[];'
 +'function say(t){$("msg").textContent=t}'
 +'var rules=[],ICONS={info:"Info",lock:"Schloss zu",unlock:"Schloss offen",fish:"Fische",washer:"Waschmaschine",dryer:"Trockner",dishwasher:"Spülmaschine",oven:"Backofen",bell:"Klingel",alarm:"Alarm",warning:"Warnung",water:"Wasser",package:"Paket",vacuum:"Saugroboter",door:"Tür",trash:"Müll"};'
 +'function field(r,k,ph,w){var i=document.createElement("input");i.value=r[k]===undefined?"":String(r[k]);i.placeholder=ph;i.style.width=w;i.style.margin=".2rem .3rem .2rem 0";i.oninput=function(){r[k]=k==="seconds"?Number(i.value):i.value};return i}'
 +'function renderRules(){var box=$("rules");box.textContent="";rules.forEach(function(r,n){var row=document.createElement("div");row.style.cssText="border-top:1px solid var(--line);padding:.4rem 0";'
 +'row.appendChild(field(r,"entity","lock.haustur","48%"));row.appendChild(field(r,"to","unlocked","24%"));row.appendChild(field(r,"seconds","8","10%"));'
 +'row.appendChild(field(r,"title","Haustür aufgeschlossen","48%"));row.appendChild(field(r,"text","optional","40%"));'
 +'var sel=document.createElement("select");sel.style.cssText="width:40%;margin:.2rem .3rem .2rem 0";Object.keys(ICONS).forEach(function(k){var o=document.createElement("option");o.value=k;o.textContent=ICONS[k];sel.appendChild(o)});sel.value=r.icon||"info";sel.onchange=function(){r.icon=sel.value};row.appendChild(sel);'
 +'var del=document.createElement("button");del.type="button";del.className="secondary";del.textContent="entfernen";del.onclick=function(){rules.splice(n,1);renderRules()};row.appendChild(del);box.appendChild(row)})}'
 +'function store(k,v){try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k)}catch(e){}}function load(k){try{return localStorage.getItem(k)||""}catch(e){return ""}}'
 +'function tvHeaders(){return {"Authorization":"Bearer "+$("tv").value,"Content-Type":"application/json"}}'
 +'function lines(el,rows){el.textContent="";rows.forEach(function(r){var l=document.createElement("span"),t=document.createElement("span");l.className="line";t.className="tag "+r[0];t.textContent=r[1];l.appendChild(t);l.appendChild(document.createTextNode(r[2]));el.appendChild(l)})}'
 +'function show(s){lines($("status"),s.configured?[["ok","[ OK ]","home assistant  "+s.ha_url],["ok","[ OK ]","pipeline        "+(s.pipeline_name||s.pipeline_id)],["ok","[ OK ]","token           "+s.token_hint+" (nur auf dem TV)"],["info","[INFO]","geändert        "+String(s.updated||"").replace("T"," ").slice(0,19)]]:[["warn","[ -- ]","noch nicht eingerichtet"]])}'
 +'function refresh(){if(!$("tv").value){$("status").textContent="TV-Schlüssel eingeben, um den Stand zu sehen.";return}fetch("/assistant/config",{headers:tvHeaders()}).then(function(r){return r.json()}).then(function(s){if(s.error)throw new Error(s.error);store("htTvKey",$("tv").value);show(s);if(s.ha_url)$("url").value=s.ha_url;if(s.configured){$("token").placeholder="gespeichert ("+s.token_hint+") – leer lassen zum Behalten";if(!pipes.length)loadViaTv(s.pipeline_id)}}).catch(function(e){$("status").textContent="Stand nicht abrufbar: "+e.message})}'
 +'function fill(list,preferred,selected){pipes=list;var sel=$("pipeline");sel.innerHTML="";pipes.forEach(function(p){var o=document.createElement("option");o.value=p.id;o.textContent=p.name+(p.id===preferred?" (bevorzugt)":"")+" · STT "+(p.stt_engine||"–")+" · Agent "+(p.conversation_engine||"–")+" · TTS "+(p.tts_engine||"–");if(p.id===(selected||preferred))o.selected=true;sel.appendChild(o)});sel.disabled=false}'
 +'function loadViaTv(selected){say("Lade Pipelines über den Fernseher (gespeichertes Token) …");fetch("/assistant/pipelines",{headers:tvHeaders()}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);fill(v.pipelines,v.preferred_pipeline,selected);say(v.pipelines.length+" Pipelines geladen.")}).catch(function(e){say("Pipelines nicht abrufbar: "+e.message)})}'
 +'$("load").onclick=function(){if(!$("token").value){loadViaTv($("pipeline").value);return}say("Verbinde mit Home Assistant …");var u=$("url").value.replace(/\\/+$/,"");var ws;try{ws=new WebSocket(u.replace(/^http/,"ws")+"/api/websocket")}catch(e){say("Adresse ungültig: "+e.message);return}'
 +'ws.onmessage=function(ev){var m=JSON.parse(ev.data);if(m.type==="auth_required")ws.send(JSON.stringify({type:"auth",access_token:$("token").value}));'
 +'else if(m.type==="auth_invalid"){say("Token abgelehnt.");ws.close()}else if(m.type==="auth_ok")ws.send(JSON.stringify({id:1,type:"assist_pipeline/pipeline/list"}));'
 +'else if(m.id===1){ws.close();if(!m.success){say("Pipelines nicht abrufbar.");return}fill(m.result.pipelines,m.result.preferred_pipeline);say(pipes.length+" Pipelines geladen.")}};ws.onerror=function(){say("Keine Verbindung zu Home Assistant.")}};'
 +'$("save").onclick=function(){var id=$("pipeline").value,p=pipes.filter(function(x){return x.id===id})[0];if(!p){say("Bitte zuerst eine Pipeline laden und wählen.");return}'
 +'fetch("/assistant/config",{method:"POST",headers:tvHeaders(),body:JSON.stringify({ha_url:$("url").value,token:$("token").value,pipeline_id:p.id,pipeline_name:p.name})})'
 +'.then(function(r){return r.json()}).then(function(s){if(s.error)throw new Error(s.error);var neu=!!$("token").value;$("token").value="";show(s);say(neu?"Gespeichert. Das Token liegt jetzt nur auf dem Fernseher.":"Gespeichert (gespeichertes Token beibehalten).")}).catch(function(e){say("Nicht gespeichert: "+e.message)})};'
 +'$("clear").onclick=function(){fetch("/assistant/config",{method:"DELETE",headers:tvHeaders()}).then(function(r){return r.json()}).then(function(s){if(s.error)throw new Error(s.error);show(s);say("Zugang gelöscht.")}).catch(function(e){say("Nicht gelöscht: "+e.message)})};'
 +'function svc(){if(!$("tv").value)return;fetch("/assistant/service",{headers:tvHeaders()}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);'
 +'var rows=[[v.enabled?"ok":"off",v.enabled?"[ ON ]":"[OFF ]","sprachdienst    "+(v.enabled?"eingeschaltet":"ausgeschaltet")],[v.running?"ok":(v.enabled?"warn":"off"),v.running?"[ OK ]":"[ -- ]","dienst          "+(v.running?"läuft":"steht")],[v.detector?"ok":(v.enabled?"warn":"off"),v.detector?"[ OK ]":"[ -- ]","wake word       "+(v.detector?"aktiv":"inaktiv")],[v.aligned?"ok":"off",v.aligned?"[ OK ]":"[ .. ]","echo-einmessung "+(v.aligned?(v.lagMs>0?Math.round(v.lagMs)+" ms":"standard"):"ausstehend")],["info","[INFO]","treffer "+v.hits+" · anfragen "+v.requests+" · fehler "+v.failures+" · audio-neustarts "+(v.overruns||0)]];'
 +'if(v.lastError)rows.push(["err","[FAIL]",v.lastError]);lines($("svc"),rows);'
 +'if(v.settings){$("duck").checked=v.settings.duck;$("ratio").value=String(v.settings.duck_ratio);$("follow").value=v.settings.follow_up||"auto";$("volume").value=String(v.settings.answer_volume||0.75);$("bell").checked=!!v.settings.doorbell_enabled;$("bellEvent").value=v.settings.doorbell_event||"";$("bellCamera").value=v.settings.doorbell_camera||"";$("bellSeconds").value=String(v.settings.doorbell_seconds||60);$("bellMjpeg").value=v.settings.doorbell_mjpeg||"";rules=(v.settings.notifications||[]).map(function(r){return Object.assign({},r)});renderRules()}}).catch(function(e){$("svc").textContent="Stand nicht abrufbar: "+e.message})}'
 +'function service(on){say(on?"Sprachdienst wird gestartet …":"Sprachdienst wird gestoppt …");fetch("/assistant/service",{method:"POST",headers:tvHeaders(),body:JSON.stringify({enabled:on})}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);say(on?"Sprachdienst läuft.":"Sprachdienst gestoppt.");svc()}).catch(function(e){say("Fehler: "+e.message);svc()})}'
 +'$("on").onclick=function(){service(true)};$("off").onclick=function(){service(false)};'
 +'$("saveG2").onclick=function(){fetch("/assistant/camera-auth",{method:"POST",headers:tvHeaders(),body:JSON.stringify({user:$("g2User").value.trim(),password:$("g2Pass").value})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||r.status);$("g2Pass").value="";say("go2rtc-Zugang gespeichert.")})}).catch(function(e){say("Fehler: "+e.message)})};$("addRule").onclick=function(){rules.push({entity:"",to:"",title:"",text:"",icon:"info",seconds:8});renderRules()};$("saveRules").onclick=function(){$("saveDuck").onclick()};$("saveDuck").onclick=function(){fetch("/assistant/settings",{method:"POST",headers:tvHeaders(),body:JSON.stringify({duck:$("duck").checked,duck_ratio:Number($("ratio").value),follow_up:$("follow").value,answer_volume:Number($("volume").value),doorbell_enabled:$("bell").checked,doorbell_event:$("bellEvent").value.trim(),doorbell_camera:$("bellCamera").value.trim(),doorbell_seconds:Number($("bellSeconds").value),doorbell_mjpeg:$("bellMjpeg").value.trim(),notifications:rules})}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);say("Einstellungen gespeichert; gelten ab der nächsten Antwort.");svc()}).catch(function(e){say("Nicht gespeichert: "+e.message)})};'
 +'$("forget").onclick=function(){store("htTvKey","");$("tv").value="";say("TV-Schlüssel auf diesem Gerät gelöscht.")};'
 +'$("tv").value=load("htTvKey");$("tv").onchange=function(){refresh();svc()};refresh();svc();setInterval(svc,5000);'
 +'</script></body></html>';
}
