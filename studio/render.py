"""Neon Ink micro-drama renderer v3.  Usage: python render.py script.json out.mp4 [--preview N]"""
import json, math, os, re, subprocess, sys
import numpy as np, skia
import audio as A
from rig import Char, P, INK, GOLD, GROUND, W, H, hexrgb
from scenes import SCENES, glow
from shape import mt, ds, register, plain

D = os.path.dirname(os.path.abspath(__file__))
import shutil
FFMPEG = os.environ.get("FFMPEG") or shutil.which("ffmpeg") or "ffmpeg"
FPS = 30
TF = {k: skia.Typeface.MakeFromFile(os.path.join(D, "fonts", f)) for k, f in
      {"black": "Poppins-Black.ttf", "xb": "Poppins-ExtraBold.ttf", "semi": "Poppins-SemiBold.ttf", "bang": "Bangers-Regular.ttf"}.items()}
for _k, _tf in TF.items():
    register(_tf, "F_" + _k)
YELLOW = (255, 225, 77)
LANG = "en"
UI = {"decide": "YOU DECIDE", "vote_at": "VOTE AT", "drops": "Winning ending drops tomorrow", "years_ago": "YEARS AGO...",
      "thinking": "(thinking)", "episode": "EPISODE"}
NOSPACE = ("zh", "ja", "th")


def MT(f, s):
    return mt(s, f)


def font(k, size):
    return skia.Font(TF[k], size)


def text(cv, s, x, y, f, fill=(255, 255, 255), stroke=14, align="center", alpha=255, stroke_col=INK):
    w = MT(f, s)
    x0 = x - w / 2 if align == "center" else x
    if stroke:
        sp = P(stroke_col, stroke); sp.setAlpha(alpha)
        ds(cv, s, x0, y, f, sp)
    fp = P(fill); fp.setAlpha(alpha)
    ds(cv, s, x0, y, f, fp)
    return w


def ease(k):
    k = min(max(k, 0), 1)
    return 1 - (1 - k) ** 3


def overshoot(k):
    k = min(max(k, 0), 1)
    return 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 if k < 1 else 1


def chunks(txt):
    if LANG in NOSPACE:
        out, cur, hl = [], "", False
        for ch in txt:
            cur += ch
            if ch in "，。！？、…,.!?" or len(cur.replace("*", "")) >= 7:
                out.append([cur]); cur = ""
        if cur.strip():
            out.append([cur])
        return out
    words = txt.split()
    out, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) == 3 or re.search(r"[.,!?…]$", w.strip("*")) or (len(cur) == 2 and len("".join(cur)) > 11):
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    return out


class Episode:
    def __init__(self, path):
        global LANG
        self.s = json.load(open(path))
        LANG = self.s.get("lang", "en")
        UI.update(self.s.get("ui", {}))
        self.reel = bool(self.s.get("reel"))  # social-first layout: safe zones, minimal HUD, comment CTA
        self.cast = {}
        for name, c in self.s["cast"].items():
            self.cast[name] = Char(c["look"])
        self.build()

    def build(self):
        s = self.s
        segs = []
        lines = ([dict(s["hook"], hook=True)] if s.get("hook") else []) + s["lines"]
        stage = {}
        for ln in lines:
            if "stage" in ln:
                stage = {st["c"]: dict(st) for st in ln["stage"]}
            else:
                stage = {k: dict(v) for k, v in stage.items()}
                for st in stage.values():
                    st.pop("enter", None); st.pop("exit", None)
            for c, ov in ln.get("set", {}).items():
                stage.setdefault(c, {"c": c}).update(ov)
            who = ln["who"]
            cinfo = s["cast"].get(who.replace("_VO", ""), s["cast"].get("NARRATOR"))
            clean = ln["text"].replace("*", "")
            wav = A.voice(clean, cinfo["voice"], cinfo.get("speed", 1.0)) if ln.get("text") else np.zeros(int(A.SR * 1.0), np.float32)
            dur = len(wav) / A.SR + ln.get("pause", 0.18)
            if ln.get("phone"):
                dur = max(dur, 1.2 + 1.1 * len(ln["phone"]["msgs"]))
            if ln.get("hook"):
                dur += 0.4
            segs.append({"ln": ln, "stage": stage, "wav": wav, "env": A.env(wav, FPS), "dur": dur, "who": who})
        t = 0
        for sg in segs:
            sg["t0"] = t
            t += sg["dur"]
        self.vote_t0 = t
        self.vote_wav = A.voice(s["vote"]["say"], s["cast"][s["vote"].get("who", "NARRATOR")]["voice"]) if s.get("vote") else None
        self.total = t + (max(6.0 if self.reel else 4.5, len(self.vote_wav) / A.SR + 2.2) if s.get("vote") else 0.5)
        self.segs = segs
        # last expression change per char for squash
        self.face_change = {}
        prev = {}
        for sg in segs:
            for c, st in sg["stage"].items():
                f = st.get("face", "calm")
                if prev.get(c) != f:
                    self.face_change.setdefault(c, []).append(sg["t0"])
                prev[c] = f
        self.grain = []
        rng = np.random.default_rng(1)
        for _ in range(6):
            n = (rng.random((H // 2, W // 2)) * 255).astype(np.uint8)
            rgba = np.dstack([n, n, n, np.full_like(n, 14)])
            self.grain.append(skia.Image.fromarray(np.ascontiguousarray(rgba), colorType=skia.kRGBA_8888_ColorType))

    # ---------------- audio ----------------
    def mix(self, path):
        n = int(self.total * A.SR) + A.SR
        vo = np.zeros(n, np.float32); fx = np.zeros(n, np.float32)

        def put(buf, x, t, g=1.0):
            i = int(t * A.SR)
            x = x[: max(0, n - i)]
            buf[i:i + len(x)] += x * g

        for sg in self.segs:
            ln = sg["ln"]
            put(vo, sg["wav"], sg["t0"] + (0.25 if ln.get("hook") else 0))
            for e in ln.get("fx", []):
                name = {"punch": "boom", "shake": None, "flash": None}.get(e, e)
                if name in A.SFX:
                    put(fx, A.SFX[name](), sg["t0"], 0.8 if name != "boom" else 1.0)
            if ln.get("phone"):
                put(fx, A.buzz(), sg["t0"], 0.7)
                for i in range(len(ln["phone"]["msgs"])):
                    put(fx, A.ping(), sg["t0"] + 0.9 + i * 1.1, 0.7)
            if ln.get("scene_change"):
                put(fx, A.whoosh(), sg["t0"] - 0.1, 0.8)
        if self.vote_wav is not None:
            put(fx, A.riser(2.0), self.vote_t0 - 2.0, 0.6)
            put(fx, A.boom(), self.vote_t0, 1.0)
            put(vo, self.vote_wav, self.vote_t0 + 0.5)
        mus = A.music(n / A.SR)[:n]
        mus = np.pad(mus, (0, n - len(mus)))
        # duck
        e = np.abs(vo)
        k = int(A.SR * 0.15)
        e = np.convolve(e, np.ones(k) / k, mode="same")
        duck = 1 - np.clip(e * 6, 0, 0.75)
        mus *= duck * 0.55
        mus[int(self.vote_t0 * A.SR) - int(0.05 * A.SR): int(self.vote_t0 * A.SR) + int(0.5 * A.SR)] *= 0.0  # hard silence hit
        out = vo + fx * 0.8 + mus
        A.write(path, out[: int(self.total * A.SR)] / max(1.0, np.abs(out).max() / 0.97))

    # ---------------- frames ----------------
    def seg_at(self, T):
        for i, sg in enumerate(self.segs):
            if T < sg["t0"] + sg["dur"]:
                return i, sg
        return len(self.segs) - 1, self.segs[-1]

    def camera(self, cv, sg, lt, T):
        ln = sg["ln"]
        z = 1.12 + 0.07 * ease(lt / max(sg["dur"], 0.1))
        cx, cy = W / 2, 1260
        if self.reel and ln.get("hook"):
            cy = 1090  # drop the cast below the headline band so faces stay visible
        foc = ln.get("focus")
        if foc and foc in sg["stage"]:
            k = ease(lt / 0.5)
            fx_ = sg["stage"][foc].get("x", 540)
            z += 0.38 * k
            cx += (fx_ - W / 2) * 0.9 * k
            cy = 1260 - 170 * k
        if "punch" in ln.get("fx", []):
            k = lt / 0.13
            z += 0.28 * (ease(k) if k < 1 else max(0.45, 1 - (lt - 0.13) * 0.8))
        sx = sy = 0
        if "shake" in ln.get("fx", []) or "punch" in ln.get("fx", []) or "slap" in ln.get("fx", []):
            a = max(0, 1 - lt / 0.5) * 26
            sx, sy = math.sin(T * 91) * a, math.cos(T * 77) * a
        cv.translate(W / 2 + sx, 1180 + sy)
        cv.scale(z, z)
        cv.translate(-cx, -cy)
        return cx

    def draw_world(self, cv, sg, lt, T, idx):
        ln = sg["ln"]
        scene = ln.get("scene") or next((self.segs[j]["ln"].get("scene") for j in range(idx, -1, -1) if self.segs[j]["ln"].get("scene")), "dining")
        cx = self.camera(cv, sg, lt, T)
        SCENES[scene](cv, T, -(cx - W / 2) * 0.15)
        order = sorted(sg["stage"].values(), key=lambda s: s.get("z", 0))
        for st in order:
            c = st["c"]
            if c not in self.cast:
                continue
            x = st.get("x", 540)
            pose = dict(st)
            if st.get("enter"):
                k = ease(lt / 0.7)
                x0 = -250 if st["enter"] == "left" else W + 250
                x = x0 + (x - x0) * k
                if k < 1:
                    pose["walk"] = T * 9
            if st.get("exit"):
                k = ease((lt - sg["dur"] + 0.8) / 0.8)
                x1 = -300 if st["exit"] == "left" else W + 300
                x = x + (x1 - x) * max(0, k)
                if k > 0:
                    pose["walk"] = T * 9
            speaking = sg["who"] == c and not ln.get("hook")
            m = 0
            if speaking:
                fi = int(lt * FPS)
                m = sg["env"][fi] if fi < len(sg["env"]) else 0
            fc = [t for t in self.face_change.get(c, []) if t <= T]
            react = T - fc[-1] if fc else 9
            self.cast[c].draw(cv, x, T, pose, mouth=m, react=react)

    def phone(self, cv, ph, lt):
        k = ease(lt / 0.35)
        cv.save()
        cv.translate(0, (1 - k) * 1400)
        cv.drawRect(skia.Rect(0, 0, W, H), P((0, 0, 0), alpha=int(140 * k)))
        x0, y0, x1, y1 = (110, 300, 900, 1480) if self.reel else (150, 300, 930, 1650)
        body = skia.RRect.MakeRectXY(skia.Rect(x0, y0, x1, y1), 70, 70)
        cv.drawRRect(body, P((22, 20, 30))); cv.drawRRect(body, P(GOLD, 5, alpha=120))
        scr = skia.RRect.MakeRectXY(skia.Rect(x0 + 24, y0 + 24, x1 - 24, y1 - 24), 52, 52)
        cv.save(); cv.clipRRect(scr, doAntiAlias=True)
        cv.drawRect(skia.Rect(x0, y0, x1, y1), P((244, 244, 248)))
        cv.drawRect(skia.Rect(x0, y0, x1, y0 + 210), P((255, 255, 255)))
        cv.drawLine(x0, y0 + 210, x1, y0 + 210, P((220, 220, 228), 3))
        cv.drawCircle(W / 2, y0 + 100, 44, P(hexrgb(ph.get("color", "#2B2440"))))
        text(cv, ph["from"][0], W / 2, y0 + 118, font("black", 48), stroke=0)
        text(cv, ph["from"], W / 2, y0 + 190, font("xb", 34), fill=(30, 30, 40), stroke=0)
        y = y0 + 260
        f = font("xb" if self.reel else "semi", 54 if self.reel else 46)
        lh = 70 if self.reel else 62
        for i, m in enumerate(ph["msgs"]):
            ts = 0.9 + i * 1.1
            if lt < ts - 0.6:
                break
            me = m.get("me", False)
            if lt < ts and not me:  # typing dots
                bx = x0 + 60
                cv.drawRRect(skia.RRect.MakeRectXY(skia.Rect(bx, y, bx + 150, y + 80), 40, 40), P((228, 228, 236)))
                for j in range(3):
                    a = 0.5 + 0.5 * math.sin(lt * 10 - j)
                    cv.drawCircle(bx + 40 + j * 35, y + 40, 10, P((120, 120, 135), alpha=int(120 + 135 * a)))
                break
            if lt < ts:
                break
            words = m["t"].split(); lines = []; cur = ""
            for w_ in words:
                if MT(f, cur + " " + w_) > 560 and cur:
                    lines.append(cur); cur = w_
                else:
                    cur = (cur + " " + w_).strip()
            lines.append(cur)
            bw = max(MT(f, l) for l in lines) + 64
            bh = len(lines) * lh + 40
            pk = overshoot((lt - ts) / 0.25)
            bx = x1 - 60 - bw if me else x0 + 60
            cv.save(); cv.translate(bx + (bw if me else 0), y + bh); cv.scale(pk, pk); cv.translate(-(bx + (bw if me else 0)), -(y + bh))
            col = (10, 132, 255) if me else (228, 228, 236)
            cv.drawRRect(skia.RRect.MakeRectXY(skia.Rect(bx, y, bx + bw, y + bh), 38, 38), P(col))
            for j, l in enumerate(lines):
                ds(cv, l, bx + 32, y + 66 + j * lh, f, P((255, 255, 255) if me else (20, 20, 28)))
            cv.restore()
            y += bh + 26
        cv.restore()
        cv.restore()

    def captions(self, cv, sg, lt):
        ln = sg["ln"]
        if not ln.get("text") or ln.get("hook"):
            return
        speech = len(sg["wav"]) / A.SR
        ch = chunks(ln["text"])
        lens = np.array([sum(len(w) for w in c) + 2 for c in ch], float)
        bounds = np.concatenate([[0], np.cumsum(lens) / lens.sum() * speech])
        i = int(np.searchsorted(bounds, lt, side="right") - 1)
        i = min(max(i, 0), len(ch) - 1)
        words = ch[i]
        k = (lt - bounds[i]) / 0.2
        sc = overshoot(k) if k < 1 else 1
        CX = 490 if self.reel else W / 2  # reel: keep clear of the right-side like/comment rail
        maxw = 840 if self.reel else 980
        base = 112 if self.reel else 104
        f = font("black", base)
        disp = [w.replace("*", "").upper() for w in words]
        hls = ["*" in w for w in words]
        spaces = 0 if LANG in NOSPACE else MT(f, " ")
        widths = [MT(f, w) for w in disp]
        total = sum(widths) + spaces * (len(disp) - 1)
        y = 1330 if self.reel else 1500  # reel: above the caption/username zone (bottom ~20%)
        fs = base
        if total > maxw:
            fs = int(base * maxw / total); f = font("black", fs); widths = [MT(f, w) for w in disp]; spaces = 0 if LANG in NOSPACE else MT(f, " "); total = sum(widths) + spaces * (len(disp) - 1)
        cv.save(); cv.translate(CX, y - fs / 3); cv.scale(sc, sc); cv.translate(-CX, -(y - fs / 3))
        x = CX - total / 2
        for w, raw, wd in zip(disp, words, widths):
            hl = "*" in raw
            text(cv, w, x, y, f, fill=YELLOW if hl else (255, 255, 255), stroke=18, align="left")
            x += wd + spaces
        cv.restore()
        # speaker tag
        who = sg["who"]
        name = who.replace("_VO", "")
        if name in self.s["cast"] and name != "NARRATOR":
            col = hexrgb(self.s["cast"][name].get("color", "#FFFFFF"))
            tag = self.s["cast"][name].get("label", name) + (" " + UI["thinking"] if who.endswith("_VO") else "")
            ft = font("xb", 40)
            tw = MT(ft, tag)
            r = skia.RRect.MakeRectXY(skia.Rect(CX - tw / 2 - 26, y - fs - 70, CX + tw / 2 + 26, y - fs - 10), 30, 30)
            cv.drawRRect(r, P(col)); cv.drawRRect(r, P(INK, 6))
            text(cv, tag, CX, y - fs - 25, ft, fill=(255, 255, 255), stroke=0)

    def hud(self, cv, T):
        if self.reel:  # the app draws its own UI: just a small watermark below the top tabs
            if self.segs[0]["ln"].get("hook") and T < self.segs[0]["dur"]:
                return
            f = font("xb", 34)
            brand = self.s.get("brand", "askfirst.now")
            ds(cv, brand, 48, 262, f, P(INK, 8, alpha=150))
            ds(cv, brand, 48, 262, f, P((255, 255, 255), alpha=200))
            return
        cv.drawRect(skia.Rect(0, 0, W * min(1, T / self.total), 12), P((255, 77, 109)))
        brand = self.s.get("brand", "askfirst.now")
        f = font("xb", 36)
        text(cv, brand, W - 40, 110, f, fill=(255, 255, 255), stroke=8, align="left" if False else "center", alpha=230) if False else None
        bw = MT(f, brand)
        r = skia.RRect.MakeRectXY(skia.Rect(W - bw - 90, 70, W - 40, 130), 30, 30)
        cv.drawRRect(r, P((0, 0, 0), alpha=110))
        ds(cv, brand, W - bw - 65, 113, f, P((255, 255, 255), alpha=235))
        ft = font("black", 40)
        ds(cv, f'{self.s["series"]}', 45, 113, ft, P(INK, 10))
        ds(cv, f'{self.s["series"]}', 45, 113, ft, P((255, 255, 255)))
        ds(cv, UI.get("episode_fmt", UI["episode"] + " {n}").format(n=self.s["ep"]), 45, 160, font("xb", 32), P(YELLOW))

    def hook_overlay(self, cv, sg, lt):
        h = sg["ln"]
        cv.drawRect(skia.Rect(0, 0, W, 800), P((0, 0, 0), alpha=150))
        y = 360 if self.reel else 330
        gap = 0.12 if self.reel else 0.25
        for i, row in enumerate(h["headline"]):
            k = overshoot((lt - i * gap) / 0.2)
            if k <= 0:
                continue
            f = font("black", 112 if len(row) < 14 else int(112 * 14 / len(row)))
            cv.save(); cv.translate(W / 2, y); cv.scale(k, k); cv.translate(-W / 2, -y)
            text(cv, row.replace("*", ""), W / 2, y, f, fill=YELLOW if "*" in row else (255, 255, 255), stroke=20)
            cv.restore()
            y += 130
        if self.reel and self.s.get("part") and lt > 0.5:
            k = overshoot((lt - 0.5) / 0.25)
            lab = f'PART {self.s["part"]}'
            ft = font("black", 40); tw = MT(ft, lab); py = 230
            cv.save(); cv.translate(W / 2, py); cv.scale(k, k); cv.translate(-W / 2, -py)
            r = skia.RRect.MakeRectXY(skia.Rect(W / 2 - tw / 2 - 28, py - 34, W / 2 + tw / 2 + 28, py + 32), 33, 33)
            cv.drawRRect(r, P(YELLOW)); text(cv, lab, W / 2, py + 14, ft, fill=INK, stroke=0)
            cv.restore()
        # first-person VO caption under headline
        if lt > sg["dur"] - 0.45:
            a = int(255 * (lt - (sg["dur"] - 0.45)) / 0.45)
            cv.drawRect(skia.Rect(0, 0, W, H), P((255, 255, 255), alpha=a))

    def vote(self, cv, T):
        if self.reel:
            return self.vote_reel(cv, T)
        v = self.s["vote"]; lt = T - self.vote_t0
        cv.drawRect(skia.Rect(0, 0, W, H), P((10, 8, 20), alpha=int(min(1, lt / 0.3) * 215)))
        k = overshoot(lt / 0.35)
        cv.save(); cv.translate(W / 2, 520); cv.scale(k, k); cv.translate(-W / 2, -520)
        text(cv, UI["decide"], W / 2, 470, font("black", 140), fill=YELLOW, stroke=22)
        text(cv, v["q"], W / 2, 580, font("xb", 54), stroke=12)
        cv.restore()
        for i, (lab, opt, col) in enumerate((("A", v["a"], (255, 77, 109)), ("B", v["b"], (63, 167, 245)))):
            kk = overshoot((lt - 0.4 - i * 0.2) / 0.3)
            if kk <= 0:
                continue
            y = 720 + i * 300
            cv.save(); cv.translate(W / 2, y + 110); cv.scale(kk, kk); cv.translate(-W / 2, -(y + 110))
            r = skia.RRect.MakeRectXY(skia.Rect(90, y, W - 90, y + 230), 40, 40)
            cv.drawRRect(r, P(col)); cv.drawRRect(r, P(INK, 10))
            cv.drawCircle(185, y + 115, 62, P((255, 255, 255))); cv.drawCircle(185, y + 115, 62, P(INK, 8))
            text(cv, lab, 185, y + 145, font("black", 84), fill=INK, stroke=0)
            f = font("xb", 50); words = opt.split(); ls = []; cur = ""
            for w_ in words:
                if MT(f, cur + " " + w_) > 620 and cur:
                    ls.append(cur); cur = w_
                else:
                    cur = (cur + " " + w_).strip()
            ls.append(cur)
            for j, l in enumerate(ls):
                ds(cv, l, 280, y + 130 - (len(ls) - 1) * 32 + j * 64, f, P((255, 255, 255)))
            cv.restore()
        if lt > 1.0:
            pulse = 1 + 0.05 * math.sin(lt * 8)
            cv.save(); cv.translate(W / 2, 1460); cv.scale(pulse, pulse); cv.translate(-W / 2, -1460)
            r = skia.RRect.MakeRectXY(skia.Rect(140, 1380, W - 140, 1510), 65, 65)
            cv.drawRRect(r, P(YELLOW)); cv.drawRRect(r, P(INK, 8))
            text(cv, UI["vote_at"] + " " + self.s.get("brand", "askfirst.now").upper(), W / 2, 1468, font("black", 54), fill=INK, stroke=0)
            cv.restore()
            text(cv, UI["drops"], W / 2, 1590, font("xb", 44), stroke=10)

    def vote_reel(self, cv, T):
        """End card for TikTok/Reels: 2 colours, everything inside the safe zone (x 60-900, y 300-1480)."""
        v = self.s["vote"]; lt = T - self.vote_t0
        cv.drawRect(skia.Rect(0, 0, W, H), P((10, 8, 20), alpha=int(min(1, lt / 0.3) * 225)))
        CX = 480
        k = overshoot(lt / 0.35)
        cv.save(); cv.translate(CX, 430); cv.scale(k, k); cv.translate(-CX, -430)
        text(cv, UI["decide"], CX, 450, font("black", 136), fill=YELLOW, stroke=22)
        text(cv, v["q"], CX, 550, font("xb", 52), stroke=12)
        cv.restore()
        for i, (lab, opt, bg, fg) in enumerate((("A", v["a"], (255, 255, 255), INK), ("B", v["b"], YELLOW, INK))):
            kk = overshoot((lt - 0.4 - i * 0.2) / 0.3)
            if kk <= 0:
                continue
            y = 660 + i * 280
            cv.save(); cv.translate(CX, y + 110); cv.scale(kk, kk); cv.translate(-CX, -(y + 110))
            r = skia.RRect.MakeRectXY(skia.Rect(60, y, 900, y + 220), 44, 44)
            cv.drawRRect(r, P(bg)); cv.drawRRect(r, P(INK, 8))
            cv.drawCircle(160, y + 110, 64, P(INK))
            text(cv, lab, 160, y + 140, font("black", 86), fill=bg, stroke=0)
            f = font("black", 52); words = opt.split(); ls = []; cur = ""
            for w_ in words:
                if MT(f, cur + " " + w_) > 640 and cur:
                    ls.append(cur); cur = w_
                else:
                    cur = (cur + " " + w_).strip()
            ls.append(cur)
            for j, l in enumerate(ls):
                ds(cv, l, 250, y + 128 - (len(ls) - 1) * 33 + j * 66, f, P(fg))
            cv.restore()
        if lt > 1.0:
            pulse = 1 + 0.05 * math.sin(lt * 8)
            cv.save(); cv.translate(CX, 1300); cv.scale(pulse, pulse); cv.translate(-CX, -1300)
            text(cv, "COMMENT  A  OR  B", CX, 1320, font("black", 76), fill=(255, 255, 255), stroke=16)
            cv.restore()
        if lt > 1.6:
            a = int(255 * min(1, (lt - 1.6) / 0.4))
            text(cv, "Follow for Part 2  ·  " + self.s.get("brand", "askfirst.now"), CX, 1440, font("xb", 42), fill=YELLOW, stroke=10, alpha=a)

    def frame(self, T):
        surf = skia.Surface(W, H)
        cv = surf.getCanvas()
        cv.clear(skia.ColorBLACK)
        idx, sg = self.seg_at(T)
        lt = T - sg["t0"]
        ln = sg["ln"]
        fb = ln.get("flashback")
        if fb:
            m = [0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0, 0, 0, 0, 0, 1, 0]
            cv.saveLayer(paint=skia.Paint(ColorFilter=skia.ColorFilters.Matrix(m)))
        cv.save()
        self.draw_world(cv, sg, lt, T, idx)
        cv.restore()
        if fb:
            cv.restore()
            text(cv, UI["years_ago"], W / 2, 300, font("bang", 110), fill=(255, 235, 200), stroke=14)
        if ln.get("phone"):
            self.phone(cv, ln["phone"], lt)
        if "flash" in ln.get("fx", []) or "slap" in ln.get("fx", []):
            a = max(0, 1 - lt / 0.18)
            cv.drawRect(skia.Rect(0, 0, W, H), P((255, 255, 255), alpha=int(230 * a)))
        if ln.get("sfx_word") and lt < 0.9:
            k = overshoot(lt / 0.2)
            cv.save(); cv.translate(W / 2, 640); cv.scale(k, k); cv.rotate(-8); cv.translate(-W / 2, -640)
            text(cv, ln["sfx_word"], W / 2, 640, font("bang", 230), fill=YELLOW, stroke=22)
            cv.restore()
        # vignette + grain
        vg = skia.Paint(Shader=skia.GradientShader.MakeRadial(skia.Point(W / 2, H / 2), 1150,
                        [skia.ColorSetARGB(0, 0, 0, 0), skia.ColorSetARGB(0, 0, 0, 0), skia.ColorSetARGB(150, 0, 0, 0)], [0, 0.6, 1]))
        cv.drawRect(skia.Rect(0, 0, W, H), vg)
        g = self.grain[int(T * FPS) % len(self.grain)]
        cv.drawImageRect(g, skia.Rect(0, 0, W, H))
        if ln.get("hook"):
            self.hook_overlay(cv, sg, lt)
        elif not (self.s.get("vote") and T >= self.vote_t0):
            self.captions(cv, sg, lt)
        if self.s.get("vote") and T >= self.vote_t0:
            self.vote(cv, T)
        self.hud(cv, T)
        return surf.makeImageSnapshot()

    def render(self, out, preview=None):
        tmp = out + ".wav"
        if preview is not None:
            for T in preview:
                self.frame(T).save(f"{out}_{T:05.2f}.png", skia.kPNG)
            return
        self.mix(tmp)
        n = int(self.total * FPS)
        p = subprocess.Popen([FFMPEG, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                              "-i", tmp, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                              "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
        for i in range(n):
            img = self.frame(i / FPS)
            p.stdin.write(img.tobytes() if hasattr(img, "tobytes") else img.toarray(colorType=skia.kRGBA_8888_ColorType).tobytes())
        p.stdin.close(); p.wait()
        os.remove(tmp)


if __name__ == "__main__":
    ep = Episode(sys.argv[1])
    if "--preview" in sys.argv:
        ts = [float(x) for x in sys.argv[sys.argv.index("--preview") + 1].split(",")]
        ep.render(sys.argv[2], preview=ts)
    else:
        ep.render(sys.argv[2])
    print(f"total {ep.total:.1f}s")
