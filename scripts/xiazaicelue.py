"""探测官方 CUDA wheel 的连接，不下载完整包。"""
import concurrent.futures
import time
import urllib.request

URLS = [
 'https://download.pytorch.org/whl/cu124/torch-2.5.1%2Bcu124-cp310-cp310-win_amd64.whl',
 'https://download-r2.pytorch.org/whl/cu124/torch-2.5.1%2Bcu124-cp310-cp310-win_amd64.whl',
 'https://mirrors.aliyun.com/pytorch-wheels/cu124/torch-2.5.1+cu124-cp310-cp310-win_amd64.whl',
]

def probe(url):
    start = time.perf_counter()
    try:
        req = urllib.request.Request(url, headers={'Range': 'bytes=0-1048575'})
        with urllib.request.urlopen(req, timeout=15) as response:
            data = response.read(1048576)
            return url, response.status, response.headers.get('Content-Range'), len(data), round(time.perf_counter()-start, 2)
    except Exception as exc:
        return url, str(exc)

with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    for result in pool.map(probe, URLS):
        print(result, flush=True)
