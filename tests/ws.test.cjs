// Minimal websocket server used for the live view: handshake with subprotocol, server text frames, large frames.
const http=require('http'),assert=require('assert'),ws=require('../src/helper/service/ws.js');
const server=http.createServer().on('upgrade',(req,socket)=>{
 const offered=String(req.headers['sec-websocket-protocol']||'').split(',').map(x=>x.trim());
 if(offered.indexOf('hmt.secret')<0){socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');return;}
 const c=ws.accept(req,socket,'hmt.secret');c.send({kind:'log',line:'hello'});c.send({kind:'log',line:'x'.repeat(70000)});
});
server.listen(0,'127.0.0.1',async()=>{
 const url='ws://127.0.0.1:'+server.address().port+'/plugins/demo/live';
 const got=[];const client=new WebSocket(url,['hmt.secret']);
 await new Promise((resolve,reject)=>{client.onmessage=m=>{got.push(JSON.parse(m.data));if(got.length===2)resolve();};client.onerror=reject;setTimeout(()=>reject(new Error('timeout')),3000);});
 assert.equal(client.protocol,'hmt.secret');assert.equal(got[0].line,'hello');assert.equal(got[1].line.length,70000);client.close();
 const denied=new WebSocket(url,['hmt.wrong']);const closed=await new Promise(r=>{denied.onerror=()=>r(true);denied.onopen=()=>r(false);});assert(closed,'wrong key refused');
 server.close();console.log('PASS live websocket: subprotocol key, text frames up to 70 KB, wrong key refused.');
});
