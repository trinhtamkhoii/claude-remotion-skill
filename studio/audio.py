"""Audio: Kokoro neural voices + procedural SFX + ducked music bed."""
import os, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

SR = 24000
D = os.path.dirname(os.path.abspath(__file__))
TTS = os.environ.get("TTS_MODELS") or os.path.join(D, "models")  # kokoro-v1.0.onnx + voices-v1.0.bin
_k = None
LANGS = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "j": "ja", "p": "pt-br", "z": "cmn"}


def voice(text, v, speed=1.0):
    global _k
    if _k is None:
        _k = Kokoro(os.path.join(TTS, "kokoro-v1.0.onnx"), os.path.join(TTS, "voices-v1.0.bin"))
    forced = None
    if "@" in v:  # "am_onyx@fr-fr" = this timbre speaking another language
        v, forced = v.split("@")
    lang = LANGS.get(v[0], "en-us")
    style = v
    if "+" in v:  # blend two voices for a distinct timbre, e.g. "ef_dora+bf_emma:0.45"
        a_, rest = v.split("+"); b_, w = rest.split(":"); w = float(w)
        style = _k.get_voice_style(a_) * (1 - w) + _k.get_voice_style(b_) * w
        lang = LANGS.get(a_[0], "en-us")
    lang = forced or lang
    s, sr = _k.create(text, voice=style, speed=speed, lang=lang)
    assert sr == SR
    s = np.asarray(s, dtype=np.float32)
    # trim silence
    idx = np.where(np.abs(s) > 0.01)[0]
    if len(idx):
        s = s[max(0, idx[0] - 600): idx[-1] + 1200]
    return s / (np.abs(s).max() + 1e-6) * 0.9


def env(x, fps=30):
    """per-frame amplitude 0..1 for lip sync"""
    n = int(len(x) / SR * fps) + 1
    hop = SR // fps
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) if i * hop < len(x) else 0 for i in range(n)])
    return np.clip(e / (e.max() + 1e-6) * 1.4, 0, 1)


def t_(sec):
    return np.arange(int(SR * sec)) / SR


def boom(sec=1.6):
    t = t_(sec)
    f = 55 * np.exp(-t * 1.5) + 30
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2)
    s += np.random.randn(len(t)) * np.exp(-t * 25) * 0.4
    return (np.tanh(s * 2.2) * 0.95).astype(np.float32)


def whoosh(sec=0.45):
    t = t_(sec)
    n = np.random.randn(len(t))
    k = np.sin(np.pi * t / sec) ** 2
    # crude band sweep via moving average of varying length
    out = np.convolve(n, np.ones(12) / 12, mode="same") * k
    return (out * 0.5).astype(np.float32)


def scratch(sec=0.5):
    t = t_(sec)
    f = 900 + 700 * np.sin(2 * np.pi * 7 * t)
    s = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.25 + np.random.randn(len(t)) * 0.15
    return (s * np.exp(-t * 3)).astype(np.float32)


def buzz(sec=0.9):
    t = t_(sec)
    gate = ((t % 0.45) < 0.28).astype(float)
    s = np.sin(2 * np.pi * 180 * t) * 0.5 + np.sign(np.sin(2 * np.pi * 90 * t)) * 0.15
    return (s * gate * 0.6).astype(np.float32)


def ping():
    t = t_(0.6)
    return ((np.sin(2 * np.pi * 1320 * t) + 0.5 * np.sin(2 * np.pi * 1980 * t)) * np.exp(-t * 7) * 0.35).astype(np.float32)


def slap():
    t = t_(0.35)
    return (np.random.randn(len(t)) * np.exp(-t * 30) * 0.9 + np.sin(2 * np.pi * 120 * t) * np.exp(-t * 18) * 0.5).astype(np.float32)


def riser(sec=2.0):
    t = t_(sec)
    f = 200 * (6 ** (t / sec))
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.25 + np.random.randn(len(t)) * 0.12 * (t / sec)
    return (s * (t / sec) ** 1.5).astype(np.float32)


def heartbeat(sec):
    out = np.zeros(int(SR * sec), np.float32)
    for st in np.arange(0, sec, 0.85):
        for off, a in ((0, 1.0), (0.22, 0.7)):
            i = int((st + off) * SR)
            b = np.sin(2 * np.pi * 50 * t_(0.18)) * np.exp(-t_(0.18) * 25) * a * 0.6
            out[i:i + len(b)] += b[:max(0, len(out) - i)]
    return out


def music(sec, mood="tense"):
    """dark minor pad + pulse"""
    t = t_(sec)
    roots = [110.0, 87.31, 98.0, 82.41] if mood == "tense" else [130.81, 110.0, 87.31, 98.0]
    out = np.zeros(len(t), np.float32)
    bar = 4.0
    for i, r in enumerate(roots * int(sec / bar / 4 + 2)):
        a, b = int(i * bar * SR), int((i + 1) * bar * SR)
        if a >= len(t):
            break
        tt = t[a:b] - t[a]
        chord = sum(np.sin(2 * np.pi * r * m * tt + np.sin(2 * np.pi * 0.3 * tt)) for m in (1, 1.189, 1.498, 2))
        fade = np.minimum(1, np.minimum(tt / 0.8, (bar - tt) / 0.8))
        out[a:b] += (chord * fade * 0.05)[: len(out[a:b])]
    pulse = np.sin(2 * np.pi * 55 * t) * (np.exp(-((t % 0.5) * 18))) * 0.18
    return out + pulse.astype(np.float32)


SFX = {"boom": boom, "whoosh": whoosh, "scratch": scratch, "buzz": buzz, "ping": ping, "slap": slap, "riser": riser}


def write(path, x):
    sf.write(path, np.clip(x, -1, 1), SR)
