"""从 PyTorch 官方备用站分段下载 CUDA wheel，严格校验分段与官方 SHA256。"""
import concurrent.futures
import hashlib
from html.parser import HTMLParser
import math
from pathlib import Path
import time
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
NAME = 'torch-2.5.1+cu124-cp310-cp310-win_amd64.whl'
BASE = 'https://download-r2.pytorch.org/whl/cu124/'
SIZE = 2510729365
CHUNK = 16 * 1024 * 1024

class Index(HTMLParser):
    sha256 = None
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == 'href' and NAME in urllib.parse.unquote(value):
                self.sha256 = urllib.parse.parse_qs(urllib.parse.urlsplit(value).fragment).get('sha256', [None])[0]

def main():
    with urllib.request.urlopen(BASE + 'torch/', timeout=25) as response:
        index = Index()
        index.feed(response.read().decode())
    if not index.sha256:
        raise RuntimeError('未找到官方 wheel SHA256，停止下载')
    destination = ROOT / '.cache/wheels' / NAME
    parts = ROOT / '.cache/cuda-parts'
    parts.mkdir(parents=True, exist_ok=True)
    destination.parent.mkdir(parents=True, exist_ok=True)
    print('官方 SHA256:', index.sha256, flush=True)

    def download(i):
        start, end = i * CHUNK, min((i + 1) * CHUNK, SIZE) - 1
        path = parts / f'{i:04d}.part'
        if path.exists() and path.stat().st_size == end - start + 1:
            return
        for attempt in range(3):
            try:
                req = urllib.request.Request(BASE + urllib.parse.quote(NAME), headers={'Range': f'bytes={start}-{end}'})
                with urllib.request.urlopen(req, timeout=30) as response:
                    if response.status != 206 or response.headers.get('Content-Range') != f'bytes {start}-{end}/{SIZE}':
                        raise RuntimeError('服务未返回请求的分段')
                    with path.open('wb') as stream:
                        while block := response.read(1024 * 1024):
                            stream.write(block)
                if path.stat().st_size != end - start + 1:
                    raise RuntimeError('分段大小不符')
                print('分段完成', i + 1, '/', math.ceil(SIZE / CHUNK), flush=True)
                return
            except Exception:
                path.unlink(missing_ok=True)
                if attempt == 2:
                    raise
                time.sleep(1)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(download, range(math.ceil(SIZE / CHUNK))))
    h = hashlib.sha256()
    temporary = destination.with_suffix('.part')
    with temporary.open('wb') as stream:
        for i in range(math.ceil(SIZE / CHUNK)):
            with (parts / f'{i:04d}.part').open('rb') as part:
                while block := part.read(1024 * 1024):
                    h.update(block)
                    stream.write(block)
    if h.hexdigest() != index.sha256:
        temporary.unlink(missing_ok=True)
        raise RuntimeError('整包 SHA256 不符，未安装')
    temporary.replace(destination)
    for path in parts.glob('*.part'):
        path.unlink()
    print('校验通过:', destination, flush=True)

if __name__ == '__main__':
    main()
