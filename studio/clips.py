"""Cut vertical promo clips from a rendered episode.

Each clip = a slice of the episode + a hook banner for the first 3s + a
"Watch what happens next + vote at askfirst.now" end card.

Usage: python clips.py clips_ep01.json
"""
import json, math, os, subprocess, sys
import numpy as np, skia
import audio as A
from render import FFMPEG, FPS, W, H, YELLOW, font, text, overshoot, ease
from rig import P, INK

D = os.path.dirname(os.path.abspath(__file__))
END_SEC = 3.6
HOOK_SEC = 3.0


def frames(src, start, dur):
    p = subprocess.Popen([FFMPEG, "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", src,
                          "-f", "rawvideo", "-pix_fmt", "rgba", "-"], stdout=subprocess.PIPE)
    n = W * H * 4
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(H, W, 4)
    p.wait()


def clip_audio(src, start, dur):
    tmp = os.path.join(D, ".clip_tmp.wav")
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", src,
                    "-ac", "1", "-ar", str(A.SR), tmp], check=True)
    import soundfile as sf
    x, _ = sf.read(tmp, dtype="float32")
    os.remove(tmp)
    f = int(0.03 * A.SR)
    x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    return x


def end_audio():
    n = int(END_SEC * A.SR)
    out = np.zeros(n, np.float32)
    b = A.boom()[:n]; out[:len(b)] += b * 0.9
    m = A.music(END_SEC)[:n] * 0.45
    m *= np.minimum(1, np.linspace(END_SEC, 0, n) / 0.6)
    out[:len(m)] += m
    for i, t in enumerate((0.55, 0.85)):
        pg = A.ping(); j = int(t * A.SR); out[j:j + len(pg)] += pg[: n - j] * 0.5
    return out


def hook_banner(cv, rows, lt):
    a = 1.0 if lt < HOOK_SEC - 0.3 else max(0.0, (HOOK_SEC - lt) / 0.3)
    if a <= 0:
        return
    cv.drawRect(skia.Rect(0, 190, W, 210 + 135 * len(rows)), P((0, 0, 0), alpha=int(170 * a)))
    y = 320
    for i, row in enumerate(rows):
        k = 1 + 0.06 * max(0, 1 - abs(lt - 0.15 - i * 0.12) / 0.15)  # small pop, but fully visible on frame 0
        hl = "*" in row
        s = row.replace("*", "")
        f = font("black", 108 if len(s) < 15 else int(108 * 15 / len(s)))
        cv.save(); cv.translate(W / 2, y); cv.scale(k, k); cv.translate(-W / 2, -y)
        text(cv, s, W / 2, y, f, fill=YELLOW if hl else (255, 255, 255), stroke=20, alpha=int(255 * a))
        cv.restore()
        y += 130


def end_card(cv, bg, lt, next_line):
    blur = skia.ImageFilters.Blur(28, 28)
    cv.drawImage(bg, 0, 0, skia.SamplingOptions(), skia.Paint(ImageFilter=blur))
    cv.drawRect(skia.Rect(0, 0, W, H), P((10, 8, 20), alpha=int(min(1, lt / 0.25) * 200)))
    k = overshoot(lt / 0.35)
    cv.save(); cv.translate(W / 2, 560); cv.scale(k, k); cv.translate(-W / 2, -560)
    text(cv, "WATCH WHAT", W / 2, 500, font("black", 128), stroke=22)
    text(cv, "HAPPENS NEXT", W / 2, 640, font("black", 128), fill=YELLOW, stroke=22)
    cv.restore()
    k2 = overshoot((lt - 0.35) / 0.3)
    if k2 > 0:
        cv.save(); cv.translate(W / 2, 800); cv.scale(k2, k2); cv.translate(-W / 2, -800)
        text(cv, "+ VOTE ON THE ENDING", W / 2, 820, font("xb", 64), stroke=14)
        cv.restore()
    k3 = overshoot((lt - 0.6) / 0.3)
    if k3 > 0:
        pulse = 1 + 0.05 * math.sin(max(0, lt - 0.9) * 8)
        s = k3 * pulse
        cv.save(); cv.translate(W / 2, 1010); cv.scale(s, s); cv.translate(-W / 2, -1010)
        r = skia.RRect.MakeRectXY(skia.Rect(110, 920, W - 110, 1100), 90, 90)
        cv.drawRRect(r, P(YELLOW)); cv.drawRRect(r, P(INK, 10))
        text(cv, "ASKFIRST.NOW", W / 2, 1043, font("black", 100), fill=INK, stroke=0)
        cv.restore()
    if lt > 1.0:
        a = int(255 * ease((lt - 1.0) / 0.4))
        text(cv, next_line, W / 2, 1230, font("xb", 50), stroke=12, alpha=a)
        text(cv, "Free. No app needed. You decide.", W / 2, 1310, font("semi", 44), fill=(220, 220, 235), stroke=10, alpha=a)


def make(spec, src, out):
    start, end = spec["start"], spec["end"]
    dur = end - start
    au = np.concatenate([clip_audio(src, start, dur), end_audio()])
    wav = out + ".wav"
    A.write(wav, au / max(1.0, np.abs(au).max() / 0.97))
    p = subprocess.Popen([FFMPEG, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(FPS),
                          "-i", "-", "-i", wav, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                          "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    surf = skia.Surface(W, H); cv = surf.getCanvas()
    last = None
    for i, fr in enumerate(frames(src, start, dur)):
        img = skia.Image.fromarray(np.ascontiguousarray(fr), colorType=skia.kRGBA_8888_ColorType)
        cv.clear(skia.ColorBLACK); cv.drawImage(img, 0, 0)
        hook_banner(cv, spec["hook"], i / FPS)
        snap = surf.makeImageSnapshot()
        p.stdin.write(snap.toarray(colorType=skia.kRGBA_8888_ColorType).tobytes())
        last = img
    for i in range(int(END_SEC * FPS)):
        cv.clear(skia.ColorBLACK)
        end_card(cv, last, i / FPS, spec.get("next", "Episode 2 is out now"))
        p.stdin.write(surf.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType).tobytes())
    p.stdin.close(); p.wait()
    os.remove(wav)
    print(f"{out}: {dur + END_SEC:.1f}s")


if __name__ == "__main__":
    cfg = json.load(open(sys.argv[1]))
    base = os.path.dirname(os.path.abspath(sys.argv[1]))
    src = os.path.normpath(os.path.join(base, cfg["source"]))
    od = os.path.normpath(os.path.join(base, cfg["out_dir"]))
    os.makedirs(od, exist_ok=True)
    only = sys.argv[2:]  # optional clip names
    for c in cfg["clips"]:
        if not only or c["name"] in only:
            make(c, src, os.path.join(od, c["name"] + ".mp4"))
