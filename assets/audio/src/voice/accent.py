"""Второе мнение без вкуса: Whisper large-v3-turbo на сервере. Для каждого дубля: какой язык слышно
(укр против рус), что расслышано, и высота голоса. python accent.py ПАПКА"""
import glob, os, sys
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.audio import decode_audio
M = WhisperModel('deepdml/faster-whisper-large-v3-turbo-ct2', device='cpu', compute_type='int8', cpu_threads=2)


def f0(x, sr=16000):
    out = []
    for i in range(0, len(x) - 1024, 320):
        w = x[i:i + 1024] * np.hanning(1024)
        if np.sqrt(np.mean(w * w)) < .02:
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(w, 4096)) ** 2)[:400]
        k = 45 + int(np.argmax(a[45:200]))
        if a[k] > .45 * a[0]:
            out.append(sr / k)
    return np.median(out) if out else 0


for f in sorted(glob.glob(sys.argv[1] + '/*.mp3')):
    x = decode_audio(f)
    s, i = M.transcribe(x, language='uk', beam_size=5)
    t = ' '.join(q.text.strip() for q in s)
    p = dict(M.detect_language(x)[2])
    print(f"{os.path.basename(f)[:-4]:12} укр {p.get('uk', 0):.2f} рус {p.get('ru', 0):.3f}  {f0(x / (np.abs(x).max() + 1e-9)):4.0f} Гц  {t}", flush=True)
