let deviceIP;
let operation=false;
let lastStatus=null;
function base(){return 'http://'+deviceIP+':8097/capture/';}
async function api(action,method,data){
    const options={method:method||'GET',headers:{Authorization:'Bearer '+window.HYPERTIZEN_CAPTURE_TOKEN}};
    if(data!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(data);}
    const response=await fetch(base()+action,options);
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'Dienstfehler '+response.status);
    return result;
}
function render(status){
    lastStatus=status;
    document.getElementById('status').textContent='Verbunden';
    if(!operation)document.getElementById('enabled').checked=status.enabled===undefined?!!status.running:!!status.enabled;
    if(!operation){
        document.getElementById('hdr').checked=!!status.hdrEnabled;
        document.getElementById('hdrAuto').checked=!!status.hdrAutomatic;
        document.getElementById('hdr').disabled=!!status.hdrAutomatic;
    }
    const detected=status.hdrDetection;
    const formatNames={pq:'HDR10/PQ',hlg:'HLG',sdr:'SDR'};
    const detectedHdr=detected&&detected.formatAvailable&&formatNames[detected.confirmedFormat]||'HDR (Format unbekannt)';
    const mode=status.hdrAutomatic?' · Automatik: '+(detected&&detected.available&&typeof detected.confirmed==='boolean'?(detected.confirmed?detectedHdr:'SDR'):'Status wird geprüft'):' · Manuell: '+(status.hdrEnabled?'HDR':'SDR');
    const activeProfile=status.activeHdrProfile==='pq'?' · Tabelle: PQ':status.activeHdrProfile==='hlg'?' · Tabelle: HLG':' · SDR ohne HDR-Tabelle';
    const direct=status.transport==='wled-udp';
    document.getElementById('ssdpDeviceTitle').textContent=direct?'Ausgabe: WLED direkt vom TV':'HyperHDR: '+status.url;
    document.getElementById('ssdpItems').hidden=direct;
    document.getElementById('captureStatus').textContent=status.error
        ? 'Aufnahme wartet: '+status.error
        : status.running
            ? 'Capture läuft: '+status.width+'×'+status.height+' · '+(direct?status.sent+' Farbpakete gesendet':status.accepted+' Bilder bestätigt')+mode+activeProfile
            : status.enabled?'Automatischer Capture-Start wird wiederholt…':'Capture ausgeschaltet';
}
// Overview of the hack-my-tizen plugins (same key as the capture routes) and where all settings are made.
async function plugins(){
    document.getElementById('hmtHint').textContent='Alle Einstellungen (Plugins, Sprachassistent, Home Assistant): http://'+deviceIP+':8097/hmt';
    try{
        const response=await fetch('http://'+deviceIP+':8097/plugins',{headers:{Authorization:'Bearer '+window.HYPERTIZEN_CAPTURE_TOKEN}});
        const result=await response.json();if(!response.ok)throw new Error(result.error||response.status);
        document.getElementById('plugins').textContent=result.plugins.map(function(p){
            const ok=p.processes.every(function(x){return x.running&&x.registered;});
            return p.name+': '+(!p.enabled?'aus':ok?'läuft':'startet…');
        }).join(' · ')||'Keine Plugins installiert';
    }catch(error){document.getElementById('plugins').textContent='Plugins nicht abrufbar: '+error.message;}
}
async function refresh(){
    if(operation)return;
    try{render(await api('status'));}
    catch(error){document.getElementById('status').textContent='Starthelfer nicht erreichbar';document.getElementById('captureStatus').textContent=error.message;}
}
function open(){
    document.getElementById('enabled').onchange=async function(event){
        operation=true;event.target.disabled=true;
        try{const status=await api(event.target.checked?'start':'stop','POST');operation=false;render(status);}
        catch(error){event.target.checked=false;document.getElementById('captureStatus').textContent=error.message;}
        finally{operation=false;event.target.disabled=false;event.target.focus();}
    };
    document.getElementById('hdrAuto').onchange=async function(event){
        operation=true;event.target.disabled=true;
        try{const status=await api('hdr-auto','POST',{enabled:event.target.checked});operation=false;render(status);}
        catch(error){event.target.checked=!!(lastStatus&&lastStatus.hdrAutomatic);document.getElementById('captureStatus').textContent=error.message;}
        finally{operation=false;event.target.disabled=false;event.target.focus();}
    };
    document.getElementById('hdr').onchange=async function(event){
        operation=true;event.target.disabled=true;
        try{const status=await api('hdr','POST',{enabled:event.target.checked});operation=false;render(status);}
        catch(error){event.target.checked=!!(lastStatus&&lastStatus.hdrEnabled);document.getElementById('captureStatus').textContent=error.message;}
        finally{operation=false;event.target.disabled=false;event.target.focus();}
    };
    const button=document.createElement('button');button.className='ssdpItem';button.textContent='HyperHDR 192.168.1.20:8090';
    button.onclick=async function(){operation=true;try{render(await api('server','POST',{url:'ws://192.168.1.20:8090'}));}catch(error){document.getElementById('captureStatus').textContent=error.message;}finally{operation=false;document.getElementById('enabled').focus();}};
    document.getElementById('ssdpItems').appendChild(button);
    document.getElementById('enabled').focus();refresh();setInterval(refresh,2000);plugins();setInterval(plugins,10000);
}
