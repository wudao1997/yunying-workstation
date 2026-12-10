"""现场换脸实测：验证脸外像素不变，记录真实视频处理速度与对照图。"""
import json
from pathlib import Path
import time
import cv2
import numpy as np
from lujingshipei import mediapipe_path
from xianchanghuanlian import SceneFace

root=Path(__file__).resolve().parents[1]
folder=root/'reports/xianchang';folder.mkdir(parents=True,exist_ok=True)
with mediapipe_path():
    engine=SceneFace(root/'third_party/FasterLivePortrait/assets/examples/source/s12.jpg')
    video=cv2.VideoCapture(str(root/'third_party/FasterLivePortrait/assets/examples/driving/d0.mp4'))
    durations=[];outside_changed=0;inside_changed=0;valid=0
    try:
        for index in range(35):
            ok,frame=video.read()
            if not ok:break
            start=time.perf_counter();output,alpha=engine.apply(frame);elapsed=time.perf_counter()-start
            if output is None:continue
            valid+=1
            if index>=5:durations.append(elapsed)
            outside_changed+=int(np.count_nonzero(output[alpha==0]!=frame[alpha==0]))
            inside_changed+=int(np.count_nonzero(output[alpha>0]!=frame[alpha>0]))
            if index in [0,20]:
                cv2.imencode('.jpg',np.hstack([frame,output]))[1].tofile(str(folder/f'duizhao-{index}.jpg'))
        assert durations and outside_changed==0 and inside_changed>0
        report={'valid_frames':valid,'measured_frames':len(durations),'pipeline_fps':len(durations)/sum(durations),
                'mean_ms':sum(durations)*1000/len(durations),'outside_mask_changed_values':outside_changed,
                'inside_mask_changed_values':inside_changed,'scope':'geometry-face-transfer-preview',
                'end_to_end_latency_ms':None,'clothing_swap_verified':False}
        (folder/'jieguo.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False,indent=2))
    finally:
        video.release();engine.close()
