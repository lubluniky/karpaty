#!/usr/bin/env python3
"""Озвучка через OpenRouter, ElevenLabs v4. Ключ — только в переменной окружения OPENROUTER_API_KEY: не печатается и никуда не пишется.
Отсюда берут speak и key сценарии voice/. Одна фраза: python3 assets/audio/src/tts.py --voice laura --text "Привіт" --out x.mp3   (стоит денег)"""
import argparse, json, os, sys, urllib.error, urllib.request
from pathlib import Path

URL = "https://openrouter.ai/api/v1/audio/speech"
MODEL = "elevenlabs/eleven-v4"


def key():
    k = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not k:
        sys.exit("Нужна переменная OPENROUTER_API_KEY")
    return k


def speak(text, voice, out, fmt="mp3", extra=None):
    body = {"model": MODEL, "input": text, "voice": voice, "response_format": fmt, **(extra or {})}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={
        "Authorization": "Bearer " + key(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            data = r.read()
            meta = {k.lower(): v for k, v in r.headers.items()}
    except urllib.error.HTTPError as e:
        return {"ok": False, "status": e.code, "error": e.read().decode(errors="replace")[:600]}
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_bytes(data)
    return {"ok": True, "status": 200, "bytes": len(data), "type": meta.get("content-type"),
            "generation": meta.get("x-generation-id"), "chars": len(text)}


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--voice", required=True)
    a.add_argument("--out", required=True)
    a.add_argument("--text", required=True)
    a.add_argument("--format", default="mp3")
    a.add_argument("--extra", help="JSON с дополнительными полями запроса")
    x = a.parse_args()
    r = speak(x.text, x.voice, x.out, x.format, json.loads(x.extra) if x.extra else None)
    print(json.dumps(r, ensure_ascii=False))
    sys.exit(0 if r["ok"] else 1)
