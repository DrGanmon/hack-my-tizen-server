// Task manager: own processes incl. children of recorded PIDs, CPU share with the measured tick rate, program only.
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=fs.mkdtempSync(path.join(require('../sdk/tools/workspace.cjs').local,'tasks-test-'));let t=0;
function proc(pid,comm,ppid,ticks,cmd){fs.mkdirSync(path.join(root,String(pid)),{recursive:true});fs.writeFileSync(path.join(root,String(pid),'stat'),pid+' ('+comm+') S '+ppid+' 0 0 0 0 0 0 0 0 0 '+ticks+' 0 0 0 0 0 3 0 100 0 2560');fs.writeFileSync(path.join(root,String(pid),'cmdline'),cmd.join('\0'));}
function system(busy){fs.writeFileSync(path.join(root,'stat'),'cpu '+(1000+busy)+' 0 0 '+(9000-busy)+' 0 0 0\ncpu0 1 0 0 1 0 0 0\ncpu1 1 0 0 1 0 0 0\ncpu2 1\ncpu3 1\n');fs.writeFileSync(path.join(root,'uptime'),'100.0 50.0');fs.writeFileSync(path.join(root,'meminfo'),'MemTotal: 1851392 kB\nMemAvailable: 520192 kB\nSwapTotal: 925696 kB\nSwapFree: 115712 kB\n');fs.writeFileSync(path.join(root,'loadavg'),'15.5 16.0 16.2 1/380 999');}
const tasks=require('../src/helper/service/tasks.js')({procRoot:root,now:()=>t,own:()=>[{pid:10,owner:'plugin:ambilight',label:'ambilight/runner'}]});
system(0);proc(10,'setsid',1,0,['setsid']);proc(11,'tzcapturesample',10,100,['/usr/bin/tzcapturesample','bin/HyperTizenRunner.dll']);proc(20,'cobalt',1,0,['/usr/apps/cobalt','--secret-arg=1']);
tasks.sample(true);t=1000;system(1000);proc(11,'tzcapturesample',10,350,['/usr/bin/tzcapturesample','bin/HyperTizenRunner.dll']);proc(20,'cobalt',1,125,['/usr/apps/cobalt','--secret-arg=1']);
const own=tasks.sample(false);assert.equal(own.system.hz,250);assert.deepEqual(own.processes.map(p=>[p.pid,p.owner]),[[11,'plugin:ambilight'],[10,'plugin:ambilight']]);
assert.equal(own.processes[0].cpu,100);assert.equal(own.processes[0].program,'tzcapturesample HyperTizenRunner.dll');assert.equal(own.system.memAvailableMb,508);assert.equal(own.system.swapUsedMb,791);
t=1100;const all=tasks.sample(true);const cobalt=all.processes.find(p=>p.pid===20);assert(cobalt&&cobalt.program==='/usr/apps/cobalt'&&cobalt.owner===null,'other processes only with all, without arguments');
assert.equal(cobalt.cpu,45.5,'fast follow-up sample is compared with the older base');
fs.rmSync(root,{recursive:true,force:true});
console.log('PASS task manager: own processes with children, tick rate 250 measured, CPU per core, all processes without arguments.');
