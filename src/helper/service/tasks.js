'use strict';
// Task manager for the setup page: CPU, memory, threads and uptime of the hack-my-tizen processes (server, overlay
// core, plugin programs, wake word app) and optionally of all processes on the TV. Read-only, straight from /proc.
// CPU is a share of one core between two samples; the clock tick rate is measured (the TV uses 250, not 100).
// Only the program path is shown, not its arguments (Samsung apps pass internal data there).
var fs=require('fs'),path=require('path');
module.exports=function(opts){
 var procRoot=opts.procRoot||'/proc',own=opts.own||function(){return [];},now=opts.now||function(){return Date.now();};
 // base: the sample CPU shares are computed against (at least 0.5 s old); cur: the newest sample.
 var last=null,cur=null,hz=250;
 function read(p){try{return fs.readFileSync(path.join(procRoot,p),'utf8');}catch(e){return null;}}
 function cpuLine(){var l=(read('stat')||'').split('\n')[0].split(/\s+/).slice(1).map(Number);return l.length>3?l:null;}
 function stat(pid){
  var s=read(pid+'/stat');if(!s)return null;var close=s.lastIndexOf(')'),comm=s.slice(s.indexOf('(')+1,close),f=s.slice(close+2).split(' ');
  // f[0]=state, f[1]=ppid, f[11]=utime, f[12]=stime, f[17]=num_threads, f[19]=starttime, f[21]=rss pages
  return {pid:Number(pid),comm:comm,state:f[0],ppid:Number(f[1]),ticks:Number(f[11])+Number(f[12]),threads:Number(f[17]),start:Number(f[19]),rssKb:Number(f[21])*4};
 }
 function program(pid){var c=read(pid+'/cmdline');if(!c)return '';var parts=c.split('\0').filter(Boolean);var first=(parts[0]||'').split(' ')[0];
  // dotnet programs: show the assembly instead of the host
  if(/dotnet$|tzcapturesample$/.test(first)&&parts[1])return path.basename(first)+' '+path.basename(parts[1].split(' ')[0]);return first.slice(0,120);}
 function meminfo(){var m={};(read('meminfo')||'').split('\n').forEach(function(l){var x=/^(\w+):\s+(\d+)/.exec(l);if(x)m[x[1]]=Number(x[2]);});return m;}
 function sample(all){
  var t=now();if(cur&&t-cur.time>=500)last=cur;
  var cpu=cpuLine(),uptime=Number((read('uptime')||'0').split(' ')[0]),pids=[];
  try{pids=fs.readdirSync(procRoot).filter(function(n){return /^[0-9]+$/.test(n);});}catch(e){}
  var stats={};pids.forEach(function(pid){var s=stat(pid);if(s)stats[s.pid]=s;});
  // Own processes: recorded PIDs plus all their descendants (setsid parent → program).
  var labels={};own().forEach(function(o){labels[o.pid]=o;});
  var changed=true;while(changed){changed=false;Object.keys(stats).forEach(function(pid){var s=stats[pid];if(!labels[pid]&&labels[s.ppid]){labels[pid]=labels[s.ppid];changed=true;}});}
  var list=[],cpus=1;
  if(last&&cpu&&last.cpu){var dTicks=cpu.reduce(function(a,b){return a+b;},0)-last.cpu.reduce(function(a,b){return a+b;},0),dt=(t-last.time)/1000;
   cpus=Math.max(1,(read('stat')||'').split('\n').filter(function(l){return /^cpu[0-9]+ /.test(l);}).length);
   if(dt>0.5&&dTicks>0){var measured=dTicks/(dt*cpus);if(measured>50&&measured<1200)hz=[100,250,300,1000].reduce(function(a,b){return Math.abs(b-measured)<Math.abs(a-measured)?b:a;});}}
  Object.keys(stats).forEach(function(pid){
   var s=stats[pid],o=labels[pid];if(!all&&!o)return;if(s.state==='Z')return;
   var prev=last&&last.stats[pid],cpuPct=null;if(prev&&prev.start===s.start){var dt2=(t-last.time)/1000;if(dt2>=0.5)cpuPct=Math.round((s.ticks-prev.ticks)/hz/dt2*1000)/10;}
   list.push({pid:s.pid,ppid:s.ppid,name:s.comm,program:program(pid),owner:o?o.owner:null,label:o?o.label:null,cpu:cpuPct,rssMb:Math.round(s.rssKb/102.4)/10,threads:s.threads,uptimeS:Math.max(0,Math.round(uptime-s.start/hz))});
  });
  var system=null;
  if(last&&cpu&&last.cpu){var d=cpu.map(function(v,i){return v-last.cpu[i];}),total=d.reduce(function(a,b){return a+b;},0),idle=d[3]+(d[4]||0);system={cpuPercent:total>0?Math.round((total-idle)/total*1000)/10:null};}
  var m=meminfo(),load=(read('loadavg')||'').split(' ').slice(0,3).map(Number);
  system=Object.assign({cpus:cpus,hz:hz,memTotalMb:Math.round((m.MemTotal||0)/1024),memAvailableMb:Math.round((m.MemAvailable||0)/1024),swapTotalMb:Math.round((m.SwapTotal||0)/1024),swapUsedMb:Math.round(((m.SwapTotal||0)-(m.SwapFree||0))/1024),load:load},system||{cpuPercent:null});
  // Samples closer than 0.5 s are compared with the older base (a CPU share over a few ms would be meaningless).
  cur={time:t,cpu:cpu,stats:stats};
  list.sort(function(a,b){return (b.cpu||0)-(a.cpu||0)||b.rssMb-a.rssMb;});
  var ownList=list.filter(function(p){return p.owner;});
  return {time:new Date(t).toISOString(),system:system,own:{cpu:Math.round(ownList.reduce(function(a,p){return a+(p.cpu||0);},0)*10)/10,rssMb:Math.round(ownList.reduce(function(a,p){return a+p.rssMb;},0))},processes:all?list.slice(0,150):list};
 }
 return {sample:sample};
};
