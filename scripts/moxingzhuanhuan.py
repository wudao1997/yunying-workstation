"""用 ONNX 官方转换器升级标准模型到 opset20，保留原始模型和转换来源哈希。"""
import hashlib
import json
from pathlib import Path
import onnx

folder = Path(__file__).resolve().parents[1] / 'third_party/FasterLivePortrait/checkpoints/liveportrait_onnx'
source = folder / 'warping_spade.onnx'
target = folder / 'warping_spade-opset20.onnx'
model = onnx.version_converter.convert_version(onnx.load(str(source)), 20)
onnx.checker.check_model(model)
onnx.save(model, str(target))
def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest() if hasattr(hashlib, 'file_digest') else hashlib.sha256(stream.read()).hexdigest()
(folder / 'zhuanhuanjilu.json').write_text(json.dumps({
    'source_sha256': digest(source), 'output_sha256': digest(target),
    'onnx_version': onnx.__version__, 'target_opset': 20,
    'method': 'onnx.version_converter.convert_version',
}, indent=2), encoding='utf-8')
print('转换及图检查完成', target)
