'use strict';
// Minimal server-side websocket (RFC 6455) for the live view of the setup page: handshake, text frames from the
// server, close and ping handling. Incoming data frames are ignored (the page only listens).
var crypto=require('crypto');
function frame(op,payload){
 var len=payload.length,head;
 if(len<126){head=Buffer.from([0x80|op,len]);}
 else if(len<65536){head=Buffer.alloc(4);head[0]=0x80|op;head[1]=126;head.writeUInt16BE(len,2);}
 else{head=Buffer.alloc(10);head[0]=0x80|op;head[1]=127;head.writeUInt32BE(0,2);head.writeUInt32BE(len,6);}
 return Buffer.concat([head,payload]);
}
// accept(req,socket,protocol): protocol is the subprotocol to confirm (null if none). Returns {send,close,onClose}.
function accept(req,socket,protocol){
 var key=req.headers['sec-websocket-key'];
 if(!key||String(req.headers.upgrade||'').toLowerCase()!=='websocket'){socket.destroy();return null;}
 var accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
 socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n'+(protocol?'Sec-WebSocket-Protocol: '+protocol+'\r\n':'')+'\r\n');
 var closed=false,handlers=[],pending=Buffer.alloc(0);
 function close(){if(closed)return;closed=true;try{socket.end(frame(8,Buffer.alloc(0)));}catch(e){}handlers.forEach(function(h){try{h();}catch(e){}});}
 socket.on('data',function(d){
  pending=Buffer.concat([pending,d]);
  while(pending.length>=2){
   var op=pending[0]&15,len=pending[1]&127,at=2;
   if(len===126){if(pending.length<4)return;len=pending.readUInt16BE(2);at=4;}else if(len===127){if(pending.length<10)return;len=pending.readUInt32BE(6);at=10;}
   var masked=pending[1]&128;if(masked)at+=4;if(len>65536){close();return;}if(pending.length<at+len)return;
   var mask=masked?pending.slice(at-4,at):null,data=Buffer.from(pending.slice(at,at+len));if(mask)for(var i=0;i<data.length;i++)data[i]^=mask[i&3];
   pending=pending.slice(at+len);
   if(op===8){close();return;}if(op===9)socket.write(frame(10,data));
  }
 });
 socket.on('close',close);socket.on('error',close);
 var ping=setInterval(function(){if(closed){clearInterval(ping);return;}try{socket.write(frame(9,Buffer.alloc(0)));}catch(e){close();}},25000);
 return {send:function(obj){if(!closed)try{socket.write(frame(1,Buffer.from(JSON.stringify(obj))));}catch(e){close();}},close:close,onClose:function(h){handlers.push(h);}};
}
module.exports={accept:accept};
