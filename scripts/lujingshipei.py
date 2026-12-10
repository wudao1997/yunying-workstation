"""MediaPipe Windows 中文路径适配：临时盘符别名，退出时只移除自己创建的映射。"""
from contextlib import contextmanager
import ctypes
import os
from pathlib import Path
import subprocess

@contextmanager
def mediapipe_path():
    import mediapipe.python.solution_base as solution
    original = solution.__file__
    drive = None
    target = Path(original).parents[3]
    try:
        if os.name == 'nt' and not str(target).isascii():
            flags = subprocess.CREATE_NO_WINDOW
            for letter in 'ZYXWVUTSRQPONMLK':
                candidate = letter + ':'
                buffer = ctypes.create_unicode_buffer(32768)
                if ctypes.windll.kernel32.QueryDosDeviceW(candidate, buffer, len(buffer)):
                    continue
                result = subprocess.run(['subst', candidate, str(target)], capture_output=True,
                                        creationflags=flags)
                if result.returncode == 0:
                    drive = candidate
                    break
            if drive is None:
                raise RuntimeError('无法创建 MediaPipe 临时路径别名，请检查可用盘符')
            relative = Path(original).relative_to(target)
            solution.__file__ = str(Path(drive + '\\') / relative)
        yield
    finally:
        solution.__file__ = original
        if drive:
            buffer = ctypes.create_unicode_buffer(32768)
            if ctypes.windll.kernel32.QueryDosDeviceW(drive, buffer, len(buffer)):
                prefix = chr(92) + '??' + chr(92)
                if buffer.value.casefold() == (prefix + str(target)).casefold():
                    subprocess.run(['subst', drive, '/d'], capture_output=True,
                                   creationflags=subprocess.CREATE_NO_WINDOW)
