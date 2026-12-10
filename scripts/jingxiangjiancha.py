"""检查 CUDA wheel 镜像和模型文件列表，不下载大文件。"""
import urllib.request
from html.parser import HTMLParser

class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == 'href' and ('torch-2.5.1' in value or 'cu124/torch' in value):
                print(value)

for url in ['https://mirrors.aliyun.com/pytorch-wheels/cu124/',
            'https://hf-mirror.com/api/models/warmshao/FasterLivePortrait/tree/main/liveportrait_onnx']:
    try:
        with urllib.request.urlopen(url, timeout=15) as response:
            data = response.read().decode()
        print(url)
        if 'api/models' in url:
            print(data[:16000])
        else:
            Links().feed(data)
    except Exception as exc:
        print(type(exc).__name__, str(exc))
