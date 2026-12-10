"""工作台独立推理进程：NDJSON控制、真实本地模型、示例视频或有界摄像头帧输入。"""
import argparse
import base64
import contextlib
import json
import os
from pathlib import Path
import sys
import time
import traceback
from lujingshipei import mediapipe_path

ROOT = Path(__file__).resolve().parents[1]

def send(data):
    sys.__stdout__.write(json.dumps(data,ensure_ascii=False)+'\n')
    sys.__stdout__.flush()

def run(args):
    if args.effect in ['face','neural','inswapper']:
        return run_scene(args)
    import torch
    import cv2
    import numpy as np
    if not torch.cuda.is_available():
        raise RuntimeError('CUDA不可用，无法启动本地GPU推理')
    repo=ROOT/'third_party/FasterLivePortrait'
    os.chdir(repo)
    sys.path.insert(0,str(repo))
    from omegaconf import OmegaConf
    from src.pipelines.faster_live_portrait_pipeline import FasterLivePortraitPipeline
    send({'type':'stage','text':'加载本地模型'})
    cfg=OmegaConf.load('configs/onnx_mp_infer.yaml')
    cfg.models.warping_spade.model_path='./checkpoints/liveportrait_onnx/warping_spade-opset20.onnx'
    cfg.infer_params.flag_pasteback=False
    cfg.infer_params.flag_crop_driving_video=True
    pipe=FasterLivePortraitPipeline(cfg=cfg)
    send({'type':'stage','text':'分析参考人物'})
    if not pipe.prepare_source(str(Path(args.source).resolve())):
        raise RuntimeError('图片中未检测到可用人脸，请换一张清晰正面照片')
    send({'type':'ready','gpu':torch.cuda.get_device_name(0)})
    count=0
    def generate(frame):
        nonlocal count
        torch.cuda.synchronize()
        start=time.perf_counter()
        _,result,_,_=pipe.run(frame,pipe.src_imgs[0],pipe.src_infos[0],first_frame=count==0)
        torch.cuda.synchronize()
        elapsed=time.perf_counter()-start
        if result is None:
            send({'type':'no-face','text':'未检测到输入人脸，请面向摄像头'})
            return
        count+=1
        encoded=cv2.imencode('.jpg',cv2.cvtColor(result,cv2.COLOR_RGB2BGR))[1]
        original=cv2.imencode('.jpg',frame)[1]
        send({'type':'frame','data':base64.b64encode(encoded).decode(),
              'original':base64.b64encode(original).decode(),'fps':1/elapsed,'ms':elapsed*1000,'count':count})
    if args.mode=='sample':
        # 样例也走控制循环，每次请求仅生成一帧，可即时停止且不积压。
        capture=cv2.VideoCapture('assets/examples/driving/d0.mp4')
        if not capture.isOpened():
            raise RuntimeError('示例动作视频无法读取')
    else:
        capture=None
    try:
        for line in sys.stdin:
            message=json.loads(line)
            if message.get('type')=='stop':
                break
            if args.mode=='sample':
                ok,frame=capture.read()
                if not ok:
                    capture.set(cv2.CAP_PROP_POS_FRAMES,0)
                    ok,frame=capture.read()
                if not ok:
                    raise RuntimeError('示例视频解码失败')
                generate(frame)
            elif message.get('type')=='frame':
                raw=base64.b64decode(message['data'],validate=True)
                frame=cv2.imdecode(np.frombuffer(raw,dtype=np.uint8),cv2.IMREAD_COLOR)
                if frame is None:
                    raise RuntimeError('摄像头帧无法解码')
                generate(frame)
    finally:
        if capture is not None:
            capture.release()

def run_scene(args):
    import cv2
    import numpy as np
    if args.effect in ['neural','inswapper']:
        from shenjinghuanlian import NeuralFace
        send({'type':'stage','text':'加载本地神经换脸研究模型'})
        engine=NeuralFace(args.source,backend='inswapper' if args.effect=='inswapper' else 'ghost')
        import torch
        device=torch.cuda.get_device_name(0)
    else:
        from xianchanghuanlian import SceneFace
        send({'type':'stage','text':'提取参考人脸，准备现场贴合'})
        engine=SceneFace(args.source)
        device='本地 CPU · 轻量面网格'
    capture=None
    count=0
    try:
        if args.mode=='sample':
            capture=cv2.VideoCapture(str(ROOT/'third_party/FasterLivePortrait/assets/examples/driving/d0.mp4'))
            if not capture.isOpened():
                raise RuntimeError('示例视频无法读取')
        send({'type':'ready','gpu':device,'effect':args.effect})
        for line in sys.stdin:
            message=json.loads(line)
            if message.get('type')=='stop':break
            if capture is not None:
                ok,frame=capture.read()
                if not ok:
                    capture.set(cv2.CAP_PROP_POS_FRAMES,0);ok,frame=capture.read()
                if not ok:raise RuntimeError('示例解码失败')
            else:
                frame=cv2.imdecode(np.frombuffer(base64.b64decode(message['data'],validate=True),dtype=np.uint8),cv2.IMREAD_COLOR)
                if frame is None:raise RuntimeError('视频帧解码失败')
            start=time.perf_counter()
            output,mask=engine.apply(frame)
            elapsed=time.perf_counter()-start
            if output is None:
                send({'type':'no-face','text':engine.last_reason});continue
            count+=1
            send({'type':'frame','data':base64.b64encode(cv2.imencode('.jpg',output)[1]).decode(),
                  'original':base64.b64encode(cv2.imencode('.jpg',frame)[1]).decode(),
                  'fps':1/elapsed,'ms':elapsed*1000,'count':count,'effect':args.effect})
    finally:
        engine.close()
        if capture is not None:capture.release()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--source',required=True)
    parser.add_argument('--mode',choices=['sample','camera'],required=True)
    parser.add_argument('--effect',choices=['face','neural','inswapper','portrait'],default='neural')
    args=parser.parse_args()
    try:
        with contextlib.redirect_stdout(sys.stderr),mediapipe_path():
            run(args)
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        send({'type':'error','text':str(error)})
        raise SystemExit(1)
