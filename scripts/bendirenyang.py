"""本地人像驱动实测：素材或摄像头输入；输出真实耗时报告，不测全身替换。"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import statistics
import sys
import time
import traceback
from lujingshipei import mediapipe_path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT / 'third_party/FasterLivePortrait'

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=REPO / 'assets/examples/source/s12.jpg')
    parser.add_argument('--video', type=Path)
    parser.add_argument('--camera', type=int, help='显式启用摄像头，默认不采集')
    parser.add_argument('--frames', type=int, default=30)
    parser.add_argument('--preview', action='store_true')
    args = parser.parse_args()
    if args.frames < 1 or args.frames > 100000:
        parser.error('frames 必须在 1—100000 之间')
    args.source = args.source.resolve()
    if args.video:
        args.video = args.video.resolve()
    session = ROOT / 'reports' / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    session.mkdir(parents=True)
    report = {'status': 'starting', 'scope': 'portrait-animation-only',
              'started_at': datetime.now(timezone.utc).isoformat(),
              'end_to_end_latency_ms': None, 'full_body_verified': False,
              'camera_requested': args.camera is not None}
    capture = None
    cv2 = None
    previous = Path.cwd()
    try:
        import torch
        import cv2
        import numpy as np
        import onnxruntime as ort
        report['torch'] = torch.__version__
        report['cuda_available'] = torch.cuda.is_available()
        report['ort_available_providers'] = ort.get_available_providers()
        if not torch.cuda.is_available():
            raise RuntimeError('当前 PyTorch 无可用 CUDA，不能执行 GPU 实测')
        report['gpu'] = torch.cuda.get_device_name(0)
        os.chdir(REPO)
        sys.path.insert(0, str(REPO))
        from omegaconf import OmegaConf
        from src.pipelines.faster_live_portrait_pipeline import FasterLivePortraitPipeline
        cfg = OmegaConf.load('configs/onnx_mp_infer.yaml')
        cfg.models.warping_spade.model_path = './checkpoints/liveportrait_onnx/warping_spade-opset20.onnx'
        cfg.infer_params.flag_pasteback = False
        cfg.infer_params.flag_crop_driving_video = True
        for model in cfg.models.values():
            if model.get('predict_type') == 'ort' and not Path(model.model_path).is_file():
                raise FileNotFoundError(f'缺少模型：{model.model_path}')
        pipe = FasterLivePortraitPipeline(cfg=cfg)
        report['model_providers'] = {name: model.predictor.onnx_model.get_providers()
                                     for name, model in pipe.model_dict.items()
                                     if hasattr(getattr(model, 'predictor', None), 'onnx_model')}
        if not pipe.prepare_source(str(args.source)):
            raise RuntimeError('参考照片没有检测到可用人脸')
        if args.camera is not None:
            capture = cv2.VideoCapture(args.camera, cv2.CAP_DSHOW)
        elif args.video:
            capture = cv2.VideoCapture(str(args.video))
        else:
            image = cv2.imdecode(np.fromfile(str(args.source), dtype=np.uint8), cv2.IMREAD_COLOR)
            if image is None:
                raise RuntimeError('测试图片无法读取')
        if capture is not None and not capture.isOpened():
            raise RuntimeError('输入视频或摄像头无法打开')
        times = []
        attempted = 0
        successful = 0
        wall_start = time.perf_counter()
        while attempted < args.frames + 5:
            if capture is not None:
                ok, frame = capture.read()
                if not ok:
                    break
            else:
                frame = image.copy()
            torch.cuda.synchronize()
            start = time.perf_counter()
            _, output, _, _ = pipe.run(frame, pipe.src_imgs[0], pipe.src_infos[0],
                                       first_frame=successful == 0)
            torch.cuda.synchronize()
            elapsed = time.perf_counter() - start
            attempted += 1
            if output is None:
                continue
            successful += 1
            if attempted > 5:
                times.append(elapsed)
            if successful == 1:
                cv2.imencode('.jpg', cv2.cvtColor(output, cv2.COLOR_RGB2BGR))[1].tofile(str(session / 'shoucheng.jpg'))
            if args.preview:
                cv2.imshow('Portrait test - Q to stop', cv2.cvtColor(output, cv2.COLOR_RGB2BGR))
                if cv2.waitKey(1) & 0xff == ord('q'):
                    break
        if not times:
            raise RuntimeError('没有足够有效帧完成计时')
        report.update(status='completed', input_mode='camera' if args.camera is not None else ('video' if args.video else 'repeated-still'),
                      successful_frames=successful, attempted_frames=attempted,
                      measured_frames=len(times), pipeline_fps=len(times) / sum(times),
                      pipeline_mean_ms=statistics.mean(times) * 1000,
                      pipeline_p95_ms=sorted(times)[min(len(times)-1, int(len(times)*.95))] * 1000,
                      wall_seconds=time.perf_counter()-wall_start,
                      note='推理管线计时含前后处理；不包含摄像头端到端延迟。静态图模式不能证明动作质量。')
    except Exception as exc:
        report.update(status='failed', error=str(exc), error_type=type(exc).__name__)
        (session / 'cuowu.txt').write_text(traceback.format_exc(), encoding='utf-8')
    finally:
        if capture is not None:
            capture.release()
        if cv2 is not None:
            cv2.destroyAllWindows()
        os.chdir(previous)
        (session / 'jieguo.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(report, ensure_ascii=False, indent=2))
        print('报告目录:', session)
    return 0 if report['status'] == 'completed' else 1

if __name__ == '__main__':
    with mediapipe_path():
        raise SystemExit(main())
