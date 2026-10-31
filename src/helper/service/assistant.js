'use strict';
// Voice assistant configuration served by the helper: Home Assistant URL, long-lived token and pipeline.
// The token is handed to the SDK user (umask 077) so only the voice process (SDK context) and root can read it;
// the helper keeps only non-secret metadata. AI provider keys stay inside Home Assistant.
var fs=require('fs'),path=require('path');
var DIR='/home/owner/share/tmp/sdk_tools/';
var SECRET='ht-assistant.json',INCOMING='ht-assistant-incoming.json',META='ht-assistant-meta.json';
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
 async function clear(){
  await runSDK("rm -f '"+path.join(dir,SECRET)+"'; echo HT_ASSISTANT_CLEARED");
  try{fs.unlinkSync(path.join(dir,META));}catch(e){}
  return {configured:false};
 }
 return {validate:validate,status:status,store:store,clear:clear,page:page};
};
module.exports.validate=validate;

function page(){
 return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
 +'<title>TV-Sprachassistent</title><style>'
 +'body{font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;background:#f4f6f8;color:#1c2833}'
 +'h1{font-size:1.4rem}fieldset{border:1px solid #c5ced6;border-radius:8px;margin:1rem 0;padding:1rem;background:#fff}'
 +'label{display:block;margin:.6rem 0 .2rem;font-weight:600}input,select{width:100%;box-sizing:border-box;padding:.5rem;font-size:1rem}'
 +'button{margin-top:.8rem;padding:.55rem 1rem;font-size:1rem;border:0;border-radius:6px;background:#18bcf2;color:#fff;cursor:pointer}'
 +'button.secondary{background:#7a8a99}#msg{margin-top:1rem;white-space:pre-wrap}.hint{color:#5d6d7e;font-size:.9rem}</style></head><body>'
 +'<h1>TV-Sprachassistent: Home Assistant</h1>'
 +'<p class="hint">Das Aktivierungswort wird direkt auf dem Fernseher erkannt. Erst danach geht die Frage an Home Assistant. Auf dem TV wird nur das Home-Assistant-Token gespeichert; KI-Schlüssel bleiben in Home Assistant.</p>'
 +'<fieldset><legend>Aktueller Stand</legend><div id="status">wird geladen …</div></fieldset>'
 +'<fieldset><legend>Home Assistant</legend>'
 +'<label for="url">Adresse</label><input id="url" value="http://homeassistant.local:8123" autocomplete="off">'
 +'<label for="token">Langlebiges Zugriffstoken</label><input id="token" type="password" autocomplete="off" placeholder="leer lassen, um das gespeicherte Token zu behalten">'
 +'<p class="hint">In Home Assistant unter Profil → Sicherheit → Langlebige Zugriffstoken erstellen.</p>'
 +'<button id="load" type="button">Pipelines laden</button>'
 +'<label for="pipeline">Sprach-Pipeline</label><select id="pipeline" disabled><option>zuerst laden</option></select></fieldset>'
 +'<fieldset><legend>Sprachdienst</legend><div id="svc">TV-Schlüssel eingeben, um den Stand zu sehen.</div>'
 +'<button id="on" type="button">Einschalten</button> <button id="off" type="button" class="secondary">Ausschalten</button>'
 +'<label><input id="duck" type="checkbox" style="width:auto" checked> Laufende App während der Antwort leiser machen</label>'
 +'<label for="ratio">Lautstärke der laufenden App während der Antwort</label><select id="ratio">'
 +'<option value="0.15">sehr leise (15 %)</option><option value="0.3" selected>leise (30 %)</option><option value="0.5">halb (50 %)</option><option value="0.7">etwas leiser (70 %)</option></select>'
 +'<label for="follow">Folgefrage ohne Aktivierungswort</label><select id="follow"><option value="auto" selected>nur wenn der Assistent nachfragt</option><option value="always">nach jeder Antwort kurz zuhören</option><option value="off">aus</option></select>'
 +'<button id="saveDuck" type="button">Einstellungen speichern</button><p class="hint">Der Sprachdienst startet nach dem Einschalten des Fernsehers automatisch und wird überwacht. Das Aktivierungswort wird auf dem TV erkannt; erst danach geht die Frage an Home Assistant. „Okay Nabu, stopp“ beendet eine laufende Antwort oder das Zuhören.</p></fieldset>'
 +'<fieldset><legend>Berechtigung am TV</legend><label for="tv">TV-Schlüssel (Capture-Token des HyperTizen-Starthelfers)</label><input id="tv" type="password" autocomplete="off">'
 +'<button id="save" type="button">Speichern</button> <button id="clear" type="button" class="secondary">Zugang löschen</button> <button id="forget" type="button" class="secondary">TV-Schlüssel auf diesem Gerät vergessen</button>'
 +'<p class="hint">Der TV-Schlüssel wird in diesem Browser gespeichert, damit er nicht jedes Mal eingegeben werden muss.</p></fieldset>'
 +'<div id="msg"></div><script>'
 +'var $=function(i){return document.getElementById(i)},pipes=[];'
 +'function say(t){$("msg").textContent=t}'
 +'function store(k,v){try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k)}catch(e){}}function load(k){try{return localStorage.getItem(k)||""}catch(e){return ""}}'
 +'function tvHeaders(){return {"Authorization":"Bearer "+$("tv").value,"Content-Type":"application/json"}}'
 +'function show(s){var d=$("status");d.textContent=s.configured?("Eingerichtet: "+s.ha_url+" · Pipeline "+(s.pipeline_name||s.pipeline_id)+" · Token "+s.token_hint+" · "+s.updated):"Noch nicht eingerichtet."}'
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
 +'$("svc").textContent=(v.enabled?"Eingeschaltet":"Ausgeschaltet")+" · Dienst "+(v.running?"läuft":"steht")+" · Erkennung "+(v.detector?"aktiv":"inaktiv")+(v.aligned?" · eingemessen":"")+" · Treffer "+v.hits+" · Anfragen "+v.requests+(v.failures?" · Fehler "+v.failures:"")+(v.lastError?"\\nLetzter Fehler: "+v.lastError:"");'
 +'if(v.settings){$("duck").checked=v.settings.duck;$("ratio").value=String(v.settings.duck_ratio);$("follow").value=v.settings.follow_up||"auto"}}).catch(function(e){$("svc").textContent="Stand nicht abrufbar: "+e.message})}'
 +'function service(on){say(on?"Sprachdienst wird gestartet …":"Sprachdienst wird gestoppt …");fetch("/assistant/service",{method:"POST",headers:tvHeaders(),body:JSON.stringify({enabled:on})}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);say(on?"Sprachdienst läuft.":"Sprachdienst gestoppt.");svc()}).catch(function(e){say("Fehler: "+e.message);svc()})}'
 +'$("on").onclick=function(){service(true)};$("off").onclick=function(){service(false)};'
 +'$("saveDuck").onclick=function(){fetch("/assistant/settings",{method:"POST",headers:tvHeaders(),body:JSON.stringify({duck:$("duck").checked,duck_ratio:Number($("ratio").value),follow_up:$("follow").value})}).then(function(r){return r.json()}).then(function(v){if(v.error)throw new Error(v.error);say("Einstellungen gespeichert; gelten ab der nächsten Antwort.");svc()}).catch(function(e){say("Nicht gespeichert: "+e.message)})};'
 +'$("forget").onclick=function(){store("htTvKey","");$("tv").value="";say("TV-Schlüssel auf diesem Gerät gelöscht.")};'
 +'$("tv").value=load("htTvKey");$("tv").onchange=function(){refresh();svc()};refresh();svc();setInterval(svc,5000);'
 +'</script></body></html>';
}
