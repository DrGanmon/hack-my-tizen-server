const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const elements={},events={},requests=[];
const doc={activeElement:null,getElementById(id){return elements[id]||=(make());},createElement:make,querySelectorAll(){return [this.getElementById('enabled'),...this.getElementById('ssdpItems').children];},addEventListener(name,fn){events[name]=fn;}};
function make(){return {children:[],disabled:false,checked:false,textContent:'',focus(){doc.activeElement=this;},click(){if(this.onclick)return this.onclick();},appendChild(child){this.children.push(child);}};}
let state={running:false,sent:0,accepted:0,url:'ws://192.168.1.20:8090',width:720,height:540},fail=false;
const ctx={document:doc,window:null,setInterval(){},HYPERTIZEN_CAPTURE_TOKEN:'test-token',fetch:async(url,opts)=>{
 requests.push({url,opts});assert.equal(opts.headers.Authorization,'Bearer test-token');
 if(fail)return {ok:false,status:500,json:async()=>({error:'Source unavailable'})};
 if(url.endsWith('/start'))state={...state,running:true,accepted:1};
 if(url.endsWith('/hdr-auto'))state={...state,hdrAutomatic:JSON.parse(opts.body).enabled};
 if(url.endsWith('/hdr'))state={...state,hdrEnabled:JSON.parse(opts.body).enabled};
 if(url.endsWith('/stop'))state={...state,running:false};
 return {ok:true,json:async()=>({...state})};
}};ctx.window=ctx;vm.createContext(ctx);
for(const file of ['wsClient.js','navigation.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/ui/js/',file),'utf8'),ctx);
(async()=>{
 ctx.onload();await new Promise(setImmediate);
 assert.equal(elements.status.textContent,'Verbunden');assert.equal(elements.ssdpItems.children.length,1);
 const toggle=elements.enabled;toggle.checked=true;await toggle.onchange({target:toggle});assert(toggle.checked);assert(elements.captureStatus.textContent.includes('1 Bilder bestätigt'));
 toggle.checked=false;await toggle.onchange({target:toggle});assert(!toggle.checked);assert.equal(elements.captureStatus.textContent,'Capture ausgeschaltet');
 state={...state,running:true,transport:'wled-udp',sent:123,accepted:0};await vm.runInContext('refresh()',ctx);
 assert(elements.captureStatus.textContent.includes('123 Farbpakete gesendet'));assert.equal(elements.ssdpDeviceTitle.textContent,'Ausgabe: WLED direkt vom TV');assert(elements.ssdpItems.hidden);
 state={...state,error:'Capture unavailable'};await vm.runInContext('refresh()',ctx);assert.equal(elements.captureStatus.textContent,'Aufnahme wartet: Capture unavailable');
 state={...state,running:false,enabled:true,error:'SDB not ready'};await vm.runInContext('refresh()',ctx);assert(toggle.checked,'pending autostart must preserve the enabled switch');
 const hdr=elements.hdr;hdr.checked=true;await hdr.onchange({target:hdr});assert(hdr.checked);assert(!hdr.disabled);
 const hdrAuto=elements.hdrAuto;hdrAuto.checked=true;await hdrAuto.onchange({target:hdrAuto});assert(hdrAuto.checked);assert(hdr.disabled,'manual HDR must be disabled in automatic mode');
 state={...state,error:'',running:true,hdrDetection:{available:true,confirmed:false}};await vm.runInContext('refresh()',ctx);assert(elements.captureStatus.textContent.includes('Automatik: SDR'));
 state={...state,hdrDetection:{available:true,confirmed:true,formatAvailable:true,confirmedFormat:'pq'}};await vm.runInContext('refresh()',ctx);state={...state,activeHdrProfile:'pq'};await vm.runInContext('refresh()',ctx);assert(elements.captureStatus.textContent.includes('Tabelle: PQ'));assert(elements.captureStatus.textContent.includes('Automatik: HDR10/PQ'));
 state={...state,hdrDetection:{available:true,confirmed:true,formatAvailable:true,confirmedFormat:'hlg'}};await vm.runInContext('refresh()',ctx);state={...state,activeHdrProfile:'hlg'};await vm.runInContext('refresh()',ctx);assert(elements.captureStatus.textContent.includes('Tabelle: HLG'));assert(elements.captureStatus.textContent.includes('Automatik: HLG'));
 state={...state,hdrDetection:{available:true,confirmed:true,formatAvailable:false,confirmedFormat:'unknown'}};await vm.runInContext('refresh()',ctx);assert(elements.captureStatus.textContent.includes('Format unbekannt'));
 hdrAuto.checked=false;await hdrAuto.onchange({target:hdrAuto});assert(!hdr.disabled);
 fail=true;hdr.checked=false;await hdr.onchange({target:hdr});assert(hdr.checked,'failed HDR update must restore previous switch');
 fail=true;toggle.checked=true;await toggle.onchange({target:toggle});assert(!toggle.checked);assert.equal(elements.captureStatus.textContent,'Source unavailable');assert(!toggle.disabled);
 doc.activeElement=null;assert.doesNotThrow(()=>events.keydown({key:'Enter',preventDefault(){}}));
 assert(requests.some(r=>r.url.endsWith('/start')&&r.opts.method==='POST'));
 console.log('PASS helper connection, start/stop, acknowledgement display, failure recovery and remote focus.');
})().catch(e=>{console.error(e);process.exitCode=1;});
