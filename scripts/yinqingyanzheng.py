"""通过工作台真实NDJSON子进程入口逐项验证引擎，不采集摄像头。"""
import base64
import os
import json
from pathlib import Path
import queue
import subprocess
import threading
import time
import cv2
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
FOLDER=ROOT/'reports/yinqing';FOLDER.mkdir(parents=True,exist_ok=True)
results=[]
for effect in ['inswapper','neural','portrait']:
    with (FOLDER/(effect+'.log')).open('w',encoding='utf-8') as errors:
        child=subprocess.Popen([str(ROOT/'.venv/Scripts/python.exe'),str(ROOT/'scripts/gongzuojincheng.py'),
            '--source',str(ROOT/'third_party/FasterLivePortrait/assets/examples/source/s12.jpg'),
            '--mode','sample','--effect',effect],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=errors,
            text=True,encoding='utf-8',env={**os.environ,'PYTHONIOENCODING':'utf-8','PYTHONUNBUFFERED':'1'},creationflags=subprocess.CREATE_NO_WINDOW)
        events=queue.Queue()
        def read_lines(process=child,event_queue=events):
            for line in process.stdout:
                try:event_queue.put(json.loads(line))
                except ValueError:pass
            event_queue.put({'type':'eof'})
        threading.Thread(target=read_lines,daemon=True).start()
        received=0;metrics=[];deadline=time.monotonic()+90
        try:
            while time.monotonic()<deadline:
                event=events.get(timeout=max(.1,deadline-time.monotonic()))
                if event['type']=='ready':
                    child.stdin.write('{"type":"next"}\n');child.stdin.flush()
                elif event['type']=='frame':
                    frame=cv2.imdecode(np.frombuffer(base64.b64decode(event['data']),np.uint8),cv2.IMREAD_COLOR)
                    assert frame is not None
                    received+=1;metrics.append(event['ms'])
                    child.stdin.write('{"type":"stop"}\n' if received==2 else '{"type":"next"}\n');child.stdin.flush()
                    if received==2:break
                elif event['type'] in ['error','eof','no-face']:
                    raise RuntimeError(str(event))
            assert received==2
            code=child.wait(timeout=20);assert code==0
            results.append({'effect':effect,'passed':True,'received_frames':received,'processing_ms':metrics,'exit_code':code})
        finally:
            if child.poll() is None:child.kill();child.wait()
        print(effect,'passed',flush=True)
(FOLDER/'jieguo.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
