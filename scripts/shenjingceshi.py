"""研究用神经换脸本机验证，不连接摄像头或直播，不上传素材。"""
import json
import argparse
from pathlib import Path
import time
import cv2
import numpy as np
from lujingshipei import mediapipe_path
from shenjinghuanlian import NeuralFace

parser=argparse.ArgumentParser();parser.add_argument('--backend',choices=['ghost','inswapper'],default='ghost');args=parser.parse_args()
root=Path(__file__).resolve().parents[1];folder=root/('reports/shenjing' if args.backend=='ghost' else 'reports/deeplivecam-model');folder.mkdir(parents=True,exist_ok=True)
with mediapipe_path():
    engine=NeuralFace(root/'third_party/FasterLivePortrait/assets/examples/source/s12.jpg',backend=args.backend)
    video=cv2.VideoCapture(str(root/'third_party/FasterLivePortrait/assets/examples/driving/d0.mp4'))
    times=[];outside=0;changed=0
    try:
        for index in range(15):
            ok,frame=video.read()
            if not ok:break
            start=time.perf_counter();output,alpha=engine.apply(frame);elapsed=time.perf_counter()-start
            if output is None:continue
            if index>=3:times.append(elapsed)
            outside+=int(np.count_nonzero(frame[alpha==0]!=output[alpha==0]))
            changed+=int(np.count_nonzero(frame[alpha>0]!=output[alpha>0]))
            if index in [0,10]:cv2.imencode('.jpg',np.hstack([frame,output]))[1].tofile(str(folder/f'duizhao-{index}.jpg'))
        assert times and outside==0 and changed>0
        report={'backend':args.backend,'purpose':'noncommercial-local-research','measured_frames':len(times),'pipeline_fps':len(times)/sum(times),'mean_ms':1000*sum(times)/len(times),'outside_mask_changed_values':outside,'providers':engine.providers,'full_body_verified':False,'clothing_verified':False,'end_to_end_latency_ms':None}
        (folder/'jieguo.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=False,indent=2))
    finally:video.release();engine.close()
