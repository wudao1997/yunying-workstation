"""下载七个基础 ONNX 及一个上游兼容性排查模型，按仓库 LFS SHA256 校验。"""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
ENDPOINT = os.environ.get('HF_ENDPOINT', 'https://huggingface.co').rstrip('/')
REPO = 'warmshao/FasterLivePortrait'
NAMES = {'appearance_feature_extractor.onnx', 'landmark.onnx', 'motion_extractor.onnx',
         'stitching.onnx', 'stitching_eye.onnx', 'stitching_lip.onnx', 'warping_spade.onnx',
         'warping_spade-fix.onnx'}

def read_json(url):
    with urllib.request.urlopen(url, timeout=30) as response:
        return json.load(response)

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()

def main():
    revision = read_json(f'{ENDPOINT}/api/models/{REPO}')['sha']
    files = read_json(f'{ENDPOINT}/api/models/{REPO}/tree/{revision}/liveportrait_onnx')
    selected = [x for x in files if Path(x['path']).name in NAMES]
    if len(selected) != len(NAMES):
        raise RuntimeError('模型清单不完整，停止下载')
    target = ROOT / 'third_party/FasterLivePortrait/checkpoints'
    target.mkdir(parents=True, exist_ok=True)
    (target / 'moxingqingdan.json').write_text(json.dumps({
        'repository': REPO, 'revision': revision, 'endpoint': ENDPOINT, 'files': selected
    }, ensure_ascii=False, indent=2), encoding='utf-8')

    def download(item):
        path = target / item['path']
        path.parent.mkdir(parents=True, exist_ok=True)
        expected = item['lfs']['oid']
        if path.exists() and digest(path) == expected:
            print('已校验', path.name, flush=True)
            return
        temporary = path.with_suffix('.part')
        url = f"{ENDPOINT}/{REPO}/resolve/{revision}/{item['path']}?download=true"
        print('下载', path.name, item['size'], flush=True)
        try:
            with urllib.request.urlopen(url, timeout=45) as response, temporary.open('wb') as stream:
                while block := response.read(1024 * 1024):
                    stream.write(block)
            if temporary.stat().st_size != item['size'] or digest(temporary) != expected:
                raise RuntimeError(f'{path.name} 大小或 SHA256 不匹配')
            temporary.replace(path)
            print('完成', path.name, flush=True)
        finally:
            temporary.unlink(missing_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(download, selected))

if __name__ == '__main__':
    main()
