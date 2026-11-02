#!/usr/bin/env python3
"""Run the real SDK shell wrapper twice; Node generates the request, Python runs the fixture shell."""
import pathlib,tempfile,subprocess,time,sys
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'sdk/tools'))
from common import ROOT,LOCAL
with tempfile.TemporaryDirectory(dir=LOCAL,prefix='sdk-fixture-') as job:
 p=subprocess.Popen(['node','tests/helper-output.test.cjs',job],cwd=ROOT)
 try:
  deadline=time.monotonic()+15;script=pathlib.Path(job)/'job.sh'
  while not script.exists():
   if p.poll() is not None:raise RuntimeError('Node test stopped before exporting wrapper')
   if time.monotonic()>deadline:raise TimeoutError('No SDK wrapper generated')
   time.sleep(.01)
  for _ in range(2):subprocess.run(['/bin/bash',str(script)],check=True,cwd=ROOT)
  (pathlib.Path(job)/'done').touch()
  if p.wait(timeout=10)!=0:raise RuntimeError('Node assertions failed')
 finally:
  if p.poll() is None:p.kill();p.wait()
