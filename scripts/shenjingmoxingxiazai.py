"""下载FaceFusion官方发布的神经换脸研究权重；校验上游CRC32并记录本地SHA256。"""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import urllib.request
import zlib

ROOT=Path(__file__).resolve().parents[1]
TARGET=ROOT/'models/shenjing';TARGET.mkdir(parents=True,exist_ok=True)
FILES=[('models-3.0.0','ghost_1_256','Apache-2.0'),
       ('models-3.0.0','inswapper_128_fp16','Non-Commercial'),
       ('models-3.0.0','arcface_w600k_r50','Non-Commercial'),
       ('models-3.4.0','crossface_ghost','OpenRAIL-M')]

def download(item):
    release,name,license_name=item
    base=f'https://github.com/facefusion/facefusion-assets/releases/download/{release}/{name}'
    with urllib.request.urlopen(base+'.hash',timeout=30) as r:
        expected=r.read().decode().strip()
    path=TARGET/(name+'.onnx')
    def checksum(p):
        crc=0;sha=hashlib.sha256()
        with p.open('rb') as stream:
            while block:=stream.read(1024*1024):crc=zlib.crc32(block,crc);sha.update(block)
        return format(crc,'08x'),sha.hexdigest()
    if not path.exists() or checksum(path)[0]!=expected:
        temporary=path.with_suffix('.part')
        print('下载',name,flush=True)
        try:
            with urllib.request.urlopen(base+'.onnx',timeout=45) as response,temporary.open('wb') as stream:
                while block:=response.read(1024*1024):stream.write(block)
            if checksum(temporary)[0]!=expected:raise RuntimeError(name+' 上游CRC校验失败')
            temporary.replace(path)
        finally:temporary.unlink(missing_ok=True)
    crc,sha=checksum(path)
    print('完成',name,flush=True)
    return {'name':name,'url':base+'.onnx','upstream_crc32':crc,'local_sha256':sha,'license_metadata':license_name}

if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:items=list(pool.map(download,FILES))
    (TARGET/'qingdan.json').write_text(json.dumps({'purpose':'local research evaluation; ArcFace weights restrict commercial use','files':items},ensure_ascii=False,indent=2),encoding='utf-8')
