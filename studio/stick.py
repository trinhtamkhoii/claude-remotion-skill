"""Stick-man 2D reels, 100% drawn by code (Skia). No image generators.
python stick.py plan   reel.json
python stick.py frame  reel.json <t> out.png
python stick.py sheet  reel.json out.png
python stick.py render reel.json out.mp4
"""
import os, sys, json, math, random, subprocess
import numpy as np
import skia

W, H, FPS = 1080, 1920, 30
D = os.path.dirname(os.path.abspath(__file__))
TF = {k: skia.Typeface.MakeFromFile(os.path.join(D, "fonts", f)) for k, f in
      [("bold", "Poppins-ExtraBold.ttf"), ("black", "Poppins-Black.ttf"), ("anton", "Anton-Regular.ttf")]}
EMO = next((t for t in (skia.Typeface(n) for n in ("Apple Color Emoji", "Noto Color Emoji"))
            if t and "Emoji" in t.getFamilyName()), skia.Typeface("Apple Color Emoji"))  # Mac or Linux
# Poppins has no Vietnamese/CJK/Thai letters: those languages draw with Noto (installed on the runner).
LANG_FONT = {"vi": ("Noto Sans", False), "ja": ("Noto Sans CJK JP", True), "ko": ("Noto Sans CJK KR", True), "th": ("Noto Sans Thai", True)}
UI = {}


def set_lang(lang, ui):
    UI.clear(); UI.update(ui or {})
    if lang in LANG_FONT:
        fam, all_ = LANG_FONT[lang]
        tf = skia.Typeface(fam, skia.FontStyle(900, 5, skia.FontStyle.kUpright_Slant))
        if not tf or fam.split()[-1] not in tf.getFamilyName() and fam not in tf.getFamilyName():
            print(f"warning: font {fam} missing", file=sys.stderr)
        for k in (("bold", "black", "anton") if all_ else ("bold", "black")):
            TF[k] = tf


def fit(k, size, lines, maxw):
    """Font k shrunk until the widest line fits maxw (translations run longer than English)."""
    if isinstance(lines, str):
        lines = [lines]
    f = F(k, size)
    w = max(f.measureText(l) for l in lines) if lines else 0
    return F(k, max(14, size * maxw / w)) if w > maxw else f


def T(k, default):
    return UI.get(k, default)


INK = (22, 22, 28)
LIME = (190, 242, 40)
RED = (255, 64, 72)


def F(k, s):
    return skia.Font(TF[k], s)


def C(c, a=255):
    return skia.ColorSetARGB(int(a), int(c[0]), int(c[1]), int(c[2]))


def P(c, stroke=0, a=255, cap=True):
    p = skia.Paint(AntiAlias=True, Color=C(c, a))
    if stroke:
        p.setStyle(skia.Paint.kStroke_Style); p.setStrokeWidth(stroke)
        if cap:
            p.setStrokeCap(skia.Paint.kRound_Cap); p.setStrokeJoin(skia.Paint.kRound_Join)
    return p


def lerp(a, b, k):
    return a + (b - a) * k


def ease(k):
    k = max(0.0, min(1.0, k))
    return k * k * (3 - 2 * k)


def back(k):  # overshoot pop
    k = max(0.0, min(1.0, k)); s = 1.9
    return 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2


def rr(cv, x, y, w, h, r, paint):
    cv.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x, y, w, h), r, r), paint)


def text_c(cv, s, x, y, font, col, stroke=0, scol=INK, a=255):
    w = font.measureText(s)
    if stroke:
        cv.drawString(s, x - w / 2, y, font, P(scol, stroke, a))
    cv.drawString(s, x - w / 2, y, font, P(col, 0, a))


def emoji(cv, ch, x, y, size, a=255):
    f = skia.Font(EMO, size)
    w = f.measureText(ch)
    p = skia.Paint(AntiAlias=True); p.setAlphaf(a / 255)
    cv.drawString(ch, x - w / 2, y + size * 0.36, f, p)


# ---------------------------------------------------------------- figure
def ik(o, t, a, b, bend):
    dx, dy = t[0] - o[0], t[1] - o[1]
    d = max(1e-3, min(math.hypot(dx, dy), a + b - 0.5))
    base = math.atan2(dy, dx)
    ca = max(-1, min(1, (a * a + d * d - b * b) / (2 * a * d)))
    ang = base + bend * math.acos(ca)
    e = (o[0] + math.cos(ang) * a, o[1] + math.sin(ang) * a)
    k = d / max(1e-3, math.hypot(dx, dy))
    return e, (o[0] + dx * k, o[1] + dy * k)


POSES = {  # hand / foot targets relative to the hip, at scale 1 (shoulders at y=-160)
    "stand":   dict(lh=(-62, 18), rh=(62, 18), lf=(-30, 236), rf=(30, 236)),
    "sad":     dict(lh=(-48, 30), rh=(48, 30), lf=(-24, 236), rf=(24, 236), lean=0, tilt=12),
    "arms_up": dict(lh=(-110, -370), rh=(110, -370), lf=(-40, 234), rf=(40, 234)),
    "point_r": dict(lh=(-62, 18), rh=(215, -180), lf=(-30, 236), rf=(30, 236)),
    "point_l": dict(lh=(-215, -180), rh=(62, 18), lf=(-30, 236), rf=(30, 236)),
    "yell_r":  dict(lh=(-70, -10), rh=(215, -190), lf=(-50, 232), rf=(40, 236), lean=8),
    "hold":    dict(lh=(-26, -70), rh=(26, -70), lf=(-30, 236), rf=(30, 236)),
    "carry":   dict(lh=(-40, -40), rh=(40, -40), lf=(-24, 236), rf=(24, 236), tilt=10),
    "shove_r": dict(lh=(170, -150), rh=(200, -130), lf=(-60, 230), rf=(50, 236), lean=14),
    "phone":   dict(lh=(-14, -125), rh=(14, -125), lf=(-30, 236), rf=(30, 236)),
    "phone_up": dict(lh=(-16, -200), rh=(16, -200), lf=(-40, 234), rf=(40, 234), lean=-6),
    "film":    dict(lh=(-60, 18), rh=(70, -300), lf=(-30, 236), rf=(30, 236)),
    "laugh":   dict(lh=(-30, -40), rh=(30, -40), lf=(-36, 236), rf=(36, 236), lean=-8),
    "cheeks":  dict(lh=(-74, -215), rh=(74, -215), lf=(-26, 236), rf=(26, 236)),
    "beg":     dict(lh=(-10, -190), rh=(10, -190), lf=(-95, 112), rf=(95, 112), kneel=True),
    "sit_feet": dict(lh=(-58, -300), rh=(58, -300), lf=(215, -40), rf=(235, -60), lean=-14, sit=True),
    "contract": dict(lh=(-62, 18), rh=(95, -370), lf=(-30, 236), rf=(30, 236)),
    "cross":   dict(lh=(40, -95), rh=(-40, -95), lf=(-40, 236), rf=(40, 236)),
    "grab_r":  dict(lh=(-62, 18), rh=(150, -150), lf=(-40, 236), rf=(40, 236)),
    "dragged": dict(lh=(-160, -230), rh=(-120, -260), lf=(60, 228), rf=(120, 222), lean=-22),
    "shock":   dict(lh=(-120, -200), rh=(120, -200), lf=(-40, 234), rf=(40, 234)),
    "drop_cup": dict(lh=(-120, -200), rh=(130, -90), lf=(-40, 234), rf=(40, 234)),
}
POSE_KEYS = ("lh", "rh", "lf", "rf")


def walk_pose(ph, base="stand"):
    p = dict(POSES[base])
    s = math.sin(ph * 2 * math.pi)
    p["lf"] = (-24 + s * 55, 236 - max(0, s) * 30)
    p["rf"] = (24 - s * 55, 236 - max(0, -s) * 30)
    if base == "stand":
        p["lh"] = (-58 - s * 40, 14); p["rh"] = (58 + s * 40, 14)
    return p


def mix_pose(a, b, k):
    out = {}
    for key in POSE_KEYS:
        out[key] = (lerp(a[key][0], b[key][0], k), lerp(a[key][1], b[key][1], k))
    for key in ("lean", "tilt"):
        out[key] = lerp(a.get(key, 0), b.get(key, 0), k)
    out["kneel"] = b.get("kneel") if k > 0.5 else a.get("kneel")
    out["sit"] = b.get("sit") if k > 0.5 else a.get("sit")
    return out


LOOKS = {
    "me":      dict(skin=(255, 222, 196), shirt=(88, 196, 170), hair=(112, 68, 38), style="bun", glasses=True),
    "me_suit": dict(skin=(255, 222, 196), shirt=(34, 34, 42), hair=(112, 68, 38), style="bun", glasses=True, lips=True, collar=True),
    "boss":    dict(skin=(250, 210, 176), shirt=(250, 250, 250), style="bald", mustache=True, tie=(222, 40, 52), bw=118),
    "nephew":  dict(skin=(255, 224, 200), shirt=(146, 84, 206), hair=(250, 206, 70), style="swoop", shades=True),
    "cw_red":  dict(skin=(255, 222, 200), shirt=(150, 92, 210), hair=(236, 52, 44), style="bob"),
    "cw_beard": dict(skin=(244, 196, 160), shirt=(250, 196, 30), hair=(120, 72, 36), style="short", beard=True, bw=100),
    "cw_blue": dict(skin=(226, 176, 140), shirt=(52, 130, 236), hair=(30, 26, 26), style="short"),
    "guard":   dict(skin=(214, 160, 120), shirt=(40, 56, 104), hair=(30, 26, 26), style="cap", badge=True, bw=104),
    # Learn series heroes
    "leo":     dict(skin=(250, 214, 184), shirt=(236, 120, 60), hair=(70, 46, 30), style="swoop"),
    "mia":     dict(skin=(232, 184, 150), shirt=(240, 90, 150), hair=(40, 30, 28), style="bob"),
    "sam":     dict(skin=(255, 226, 204), shirt=(70, 160, 230), hair=(200, 140, 60), style="short", glasses=True),
    "dan":     dict(skin=(198, 146, 110), shirt=(60, 60, 72), hair=(24, 22, 22), style="short"),
    "max":     dict(skin=(255, 218, 190), shirt=(120, 200, 90), hair=(160, 90, 50), style="short"),
}


def hair_back(cv, lk, r):
    st, hc = lk.get("style"), lk.get("hair", INK)
    if st == "bob":
        pth = skia.Path(); pth.addRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-r * 1.12, -r * 1.12, r * 1.12, r * 0.75), r * 0.7, r * 0.7))
        cv.drawPath(pth, P(hc)); cv.drawPath(pth, P(INK, 6))


def hair_front(cv, lk, r):
    st, hc = lk.get("style"), lk.get("hair", INK)
    if st == "bun":
        cv.drawCircle(0, -r * 1.08, r * 0.42, P(hc)); cv.drawCircle(0, -r * 1.08, r * 0.42, P(INK, 6))
        pth = skia.Path(); pth.moveTo(-r * 1.0, -r * 0.05); pth.cubicTo(-r * 1.05, -r * 1.25, r * 1.05, -r * 1.25, r * 1.0, -r * 0.05)
        pth.cubicTo(r * 0.55, -r * 0.62, -r * 0.2, -r * 0.7, -r * 1.0, -r * 0.05); pth.close()
        cv.drawPath(pth, P(hc)); cv.drawPath(pth, P(INK, 6))
    elif st in ("short", "bob", "swoop"):
        pth = skia.Path(); pth.moveTo(-r * 1.0, -r * 0.1); pth.cubicTo(-r * 1.1, -r * 1.3, r * 1.1, -r * 1.3, r * 1.0, -r * 0.1)
        if st == "swoop":
            pth.cubicTo(r * 0.9, -r * 0.5, r * 0.2, -r * 0.55, -r * 0.3, -r * 0.62); pth.lineTo(-r * 1.2, -r * 0.55)
        else:
            pth.cubicTo(r * 0.6, -r * 0.62, -r * 0.6, -r * 0.62, -r * 1.0, -r * 0.1)
        pth.close(); cv.drawPath(pth, P(hc)); cv.drawPath(pth, P(INK, 6))
    elif st == "bald":
        for sx in (-1, 1):
            pth = skia.Path(); pth.moveTo(sx * r * 0.98, -r * 0.05); pth.quadTo(sx * r * 1.15, -r * 0.45, sx * r * 0.82, -r * 0.62)
            pth.quadTo(sx * r * 0.8, -r * 0.25, sx * r * 0.98, -r * 0.05); cv.drawPath(pth, P((60, 50, 46))); cv.drawPath(pth, P(INK, 5))
        cv.drawArc(skia.Rect.MakeLTRB(-r * 0.55, -r * 0.92, -r * 0.05, -r * 0.5), 200, 70, False, P((255, 255, 255), 6, 200))
    elif st == "cap":
        pth = skia.Path(); pth.moveTo(-r * 1.0, -r * 0.35); pth.cubicTo(-r * 1.0, -r * 1.35, r * 1.0, -r * 1.35, r * 1.0, -r * 0.35); pth.close()
        cv.drawPath(pth, P(lk["shirt"])); cv.drawPath(pth, P(INK, 6))
        rr(cv, -r * 1.15, -r * 0.48, r * 2.3, r * 0.24, r * 0.12, P(INK))
        cv.drawCircle(0, -r * 0.8, r * 0.14, P((250, 204, 60)))


def face(cv, lk, r, ex, t, talk=0.0):
    """ex: neutral smile laugh sad cry shock angry smug scared evil"""
    ey = -r * 0.05
    gl = lk.get("glasses")
    blink = (t * 1.3) % 3.7 < 0.12 and ex not in ("shock", "scared")
    big = ex in ("shock", "scared")
    for sx in (-1, 1):
        x = sx * r * 0.36
        if big:
            cv.drawCircle(x, ey, r * 0.24, P((255, 255, 255))); cv.drawCircle(x, ey, r * 0.24, P(INK, 5))
            cv.drawCircle(x, ey, r * 0.08, P(INK))
        elif ex in ("laugh",) or blink:
            pth = skia.Path(); pth.moveTo(x - r * 0.14, ey + r * 0.03); pth.quadTo(x, ey - r * 0.14, x + r * 0.14, ey + r * 0.03)
            cv.drawPath(pth, P(INK, 6))
        elif ex in ("smug", "evil"):
            cv.drawCircle(x, ey, r * 0.1, P(INK)); cv.drawLine(x - r * 0.16, ey - r * 0.06, x + r * 0.16, ey - r * 0.06, P(lk["skin"], 9))
            cv.drawLine(x - r * 0.16, ey - r * 0.03, x + r * 0.16, ey - r * 0.03, P(INK, 5))
        else:
            cv.drawCircle(x, ey, r * 0.1, P(INK))
        # brows
        by = ey - r * 0.32
        if ex in ("angry", "evil"):
            cv.drawLine(x - sx * r * 0.18, by + r * 0.1, x + sx * r * 0.14, by - r * 0.08, P(INK, 8))
        elif ex in ("sad", "cry", "scared"):
            cv.drawLine(x - sx * r * 0.16, by - r * 0.08, x + sx * r * 0.14, by + r * 0.04, P(INK, 7))
        elif ex == "smug":
            cv.drawLine(x - r * 0.15, by - (r * 0.1 if sx > 0 else 0), x + r * 0.15, by - (r * 0.06 if sx > 0 else 0), P(INK, 7))
        elif big:
            cv.drawLine(x - r * 0.15, by - r * 0.14, x + r * 0.15, by - r * 0.14, P(INK, 7))
    if gl:
        for sx in (-1, 1):
            cv.drawCircle(sx * r * 0.36, ey, r * 0.27, P(INK, 6))
        cv.drawLine(-r * 0.09, ey, r * 0.09, ey, P(INK, 6))
    if lk.get("shades"):
        for sx in (-1, 1):
            rr(cv, sx * r * 0.36 - r * 0.27, ey - r * 0.16, r * 0.54, r * 0.32, r * 0.12, P(INK))
        cv.drawLine(-r * 0.12, ey - r * 0.06, r * 0.12, ey - r * 0.06, P(INK, 6))
    # mouth
    my = r * 0.45
    lipc = (200, 30, 50) if lk.get("lips") else INK
    if lk.get("mustache"):
        pth = skia.Path(); pth.moveTo(-r * 0.42, my - r * 0.02); pth.quadTo(-r * 0.2, my - r * 0.3, 0, my - r * 0.16)
        pth.quadTo(r * 0.2, my - r * 0.3, r * 0.42, my - r * 0.02); pth.quadTo(0, my - r * 0.02, -r * 0.42, my - r * 0.02)
        cv.drawPath(pth, P((50, 40, 38)))
        my += r * 0.08
    if lk.get("beard"):
        pth = skia.Path(); pth.moveTo(-r * 0.95, -r * 0.05); pth.cubicTo(-r * 0.9, r * 1.35, r * 0.9, r * 1.35, r * 0.95, -r * 0.05)
        pth.cubicTo(r * 0.6, r * 0.4, -r * 0.6, r * 0.4, -r * 0.95, -r * 0.05); cv.drawPath(pth, P(lk["hair"])); cv.drawPath(pth, P(INK, 5))
    open_ = talk
    if ex in ("laugh", "shock", "scared") or open_ > 0.15:
        hgt = r * (0.42 if ex in ("laugh", "shock", "scared") else 0.12 + 0.3 * open_)
        wid = r * (0.42 if ex != "shock" else 0.3)
        pth = skia.Path()
        if ex == "laugh":
            pth.moveTo(-wid, my - r * 0.08); pth.quadTo(0, my - r * 0.02, wid, my - r * 0.08); pth.quadTo(wid * 0.8, my + hgt, 0, my + hgt); pth.quadTo(-wid * 0.8, my + hgt, -wid, my - r * 0.08)
        elif ex in ("sad", "cry"):
            pth.addOval(skia.Rect.MakeLTRB(-wid * 0.8, my - hgt * 0.3, wid * 0.8, my + hgt * 0.7))
        else:
            pth.addOval(skia.Rect.MakeLTRB(-wid * 0.75, my - hgt * 0.45, wid * 0.75, my + hgt * 0.75))
        cv.drawPath(pth, P((150, 30, 40))); cv.drawPath(pth, P(INK, 5))
        if ex in ("laugh", "cry") or hgt > r * 0.3:
            cv.drawCircle(0, my + hgt * 0.5, r * 0.12, P((240, 110, 120)))
    else:
        pth = skia.Path()
        if ex in ("smile", "smug", "evil"):
            k = 0.3 if ex == "smile" else 0.2
            pth.moveTo(-r * 0.3, my - r * 0.04); pth.quadTo(r * (0.05 if ex == "smug" else 0), my + r * k, r * 0.32, my - r * (0.12 if ex == "smug" else 0.04))
        elif ex in ("sad", "cry"):
            pth.moveTo(-r * 0.26, my + r * 0.1); pth.quadTo(0, my - r * 0.14, r * 0.26, my + r * 0.1)
        elif ex == "angry":
            pth.moveTo(-r * 0.26, my + r * 0.04); pth.lineTo(r * 0.26, my - r * 0.02)
        else:
            pth.moveTo(-r * 0.16, my); pth.lineTo(r * 0.16, my)
        cv.drawPath(pth, P(lipc, 7 if lk.get("lips") else 6))
    if ex == "cry":
        for sx in (-1, 1):
            for i in range(3):
                ph = ((t * 2.2 + i / 3) % 1)
                cv.drawCircle(sx * r * (0.42 + ph * 0.08), ey + r * 0.2 + ph * r * 0.95, r * 0.075, P((90, 180, 255)))
            cv.drawLine(sx * r * 0.38, ey + r * 0.18, sx * r * 0.44, ey + r * 0.9, P((120, 200, 255), 7, 200))
    if ex in ("scared", "shock") or lk.get("sweat"):
        ph = (t * 1.5) % 1
        cv.drawCircle(r * 0.95, -r * 0.55 + ph * r * 0.5, r * 0.1, P((120, 200, 255)))
    if ex in ("angry", "evil") and ex == "angry":
        cv.save(); cv.translate(r * 0.75, -r * 0.85)
        for a in (0, 90):
            cv.save(); cv.rotate(a + 45)
            cv.drawLine(-r * 0.15, 0, -r * 0.04, 0, P(RED, 6)); cv.drawLine(r * 0.04, 0, r * 0.15, 0, P(RED, 6)); cv.restore()
        cv.restore()


def figure(cv, x, g, s, look, pose, ex, t, talk=0.0, flip=False, prop=None, trem=0.0):
    """x = centre, g = ground line (feet). Returns hand positions (world)."""
    lk = LOOKS[look]
    bw = lk.get("bw", 92)
    p = dict(pose)
    if flip:
        for k in POSE_KEYS:
            p[k] = (-p[k][0], p[k][1])
        p["lean"] = -p.get("lean", 0)
        p["tilt"] = -p.get("tilt", 0)
    feet_y = max(p["lf"][1], p["rf"][1])
    if p.get("kneel"):
        feet_y = 124
    if p.get("sit"):
        feet_y = 150
    cv.save()
    cv.translate(x + (random.uniform(-trem, trem) if trem else 0), g - feet_y * s)
    cv.scale(s, s)
    ink = P(INK, 14)
    if p.get("sit"):
        rr(cv, -95, -250, 40, 270, 16, P((40, 40, 52)))
        rr(cv, -95, 8, 200, 34, 14, P((40, 40, 52)))
        cv.drawRect(skia.Rect.MakeLTRB(-6, 40, 8, 120), P((60, 60, 70)))
        cv.drawLine(-70, 130, 80, 130, P((60, 60, 70), 12))
        for wx in (-70, 80):
            cv.drawCircle(wx, 140, 12, P(INK))
    # legs
    for side, key in ((-1, "lf"), (1, "rf")):
        hp = (side * 22, 0)
        knee, foot = ik(hp, p[key], 122, 122, -side * (1 if not p.get("sit") else -1))
        if p.get("kneel"):
            knee, foot = (side * 46, 112), (side * 150, 100)
            cv.drawLine(hp[0], hp[1], knee[0], knee[1], ink); cv.drawLine(knee[0], knee[1], foot[0], foot[1], ink)
        else:
            cv.drawLine(hp[0], hp[1], knee[0], knee[1], ink); cv.drawLine(knee[0], knee[1], foot[0], foot[1], ink)
        cv.drawOval(skia.Rect.MakeLTRB(foot[0] - 24 + side * 8, foot[1] - 10, foot[0] + 24 + side * 8, foot[1] + 12), P(INK))
    # upper body
    cv.save(); cv.rotate(p.get("lean", 0))
    top = -172
    tor = skia.Path()
    tor.addRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-bw / 2, top, bw / 2, 14), bw * 0.36, bw * 0.36))
    cv.drawPath(tor, P(lk["shirt"])); cv.drawPath(tor, P(INK, 6))
    if lk.get("tie"):
        pth = skia.Path(); pth.moveTo(-9, top + 6); pth.lineTo(9, top + 6); pth.lineTo(14, top + 100); pth.lineTo(0, top + 118); pth.lineTo(-14, top + 100); pth.close()
        cv.drawPath(pth, P(lk["tie"])); cv.drawPath(pth, P(INK, 4))
    if lk.get("collar"):
        pth = skia.Path(); pth.moveTo(-24, top + 2); pth.lineTo(0, top + 46); pth.lineTo(24, top + 2); pth.close()
        cv.drawPath(pth, P((255, 255, 255))); cv.drawPath(pth, P(INK, 4))
        cv.drawLine(0, top + 46, 0, 10, P((70, 70, 80), 3))
    if lk.get("badge"):
        pth = skia.Path(); pth.addCircle(-bw * 0.22, top + 50, 13); cv.drawPath(pth, P((250, 204, 60))); cv.drawPath(pth, P(INK, 3))
    hands = {}
    for side, key in ((-1, "lh"), (1, "rh")):
        sh = (side * (bw / 2 - 14), top + 18)
        tgt = p[key]
        if p.get("lean"):
            a = -math.radians(p["lean"]); tx, ty = tgt
            tgt = (tx * math.cos(a) - ty * math.sin(a), tx * math.sin(a) + ty * math.cos(a))
        el, hd = ik(sh, tgt, 96, 92, -side)
        cv.drawLine(sh[0], sh[1], el[0], el[1], ink); cv.drawLine(el[0], el[1], hd[0], hd[1], ink)
        cv.drawCircle(hd[0], hd[1], 13, P(lk["skin"])); cv.drawCircle(hd[0], hd[1], 13, P(INK, 5))
        m = cv.getTotalMatrix(); hands[key] = m.mapXY(hd[0], hd[1])
    # head
    r = 74
    cv.save(); cv.translate(0, top - r + 8); cv.rotate(p.get("tilt", 0))
    hair_back(cv, lk, r)
    cv.drawCircle(0, 0, r, P(lk["skin"])); cv.drawCircle(0, 0, r, P(INK, 7))
    face(cv, lk, r, ex, t, talk)
    hair_front(cv, lk, r)
    hands["head"] = cv.getTotalMatrix().mapXY(0, 0)
    cv.restore()
    cv.restore()
    cv.restore()
    out = {k: (v.x(), v.y()) for k, v in hands.items()}
    out["mid"] = ((out["lh"][0] + out["rh"][0]) / 2, (out["lh"][1] + out["rh"][1]) / 2)
    if prop:
        draw_prop(cv, prop, out, s, t)
    return out


# ---------------------------------------------------------------- props
def draw_prop(cv, prop, hands, s, t):
    name = prop if isinstance(prop, str) else prop["k"]
    at = {"cake": "mid", "box": "mid", "phone": "mid", "phone_r": "rh", "cup": "rh", "contract": "rh", "cup_fall": "rh"}.get(name, "rh")
    x, y = hands[at]
    cv.save(); cv.translate(x, y); cv.scale(s, s)
    if name == "cake":
        rr(cv, -95, -70, 190, 70, 18, P((255, 160, 196))); rr(cv, -95, -70, 190, 70, 18, P(INK, 6))
        rr(cv, -105, -8, 210, 18, 8, P((255, 255, 255))); rr(cv, -105, -8, 210, 18, 8, P(INK, 5))
        for i in range(-2, 3):
            cv.drawCircle(i * 36, -60, 9, P((255, 255, 255)))
        for i in (-1, 0, 1):
            rr(cv, i * 42 - 6, -118, 12, 48, 4, P((120, 190, 255))); rr(cv, i * 42 - 6, -118, 12, 48, 4, P(INK, 3))
            cv.drawOval(skia.Rect.MakeLTRB(i * 42 - 9, -146 - 4 * math.sin(t * 18 + i), i * 42 + 9, -118), P((255, 190, 40)))
    elif name == "box":
        rr(cv, -110, -90, 220, 130, 6, P((206, 150, 92))); rr(cv, -110, -90, 220, 130, 6, P(INK, 6))
        cv.drawLine(-110, -60, 110, -60, P(INK, 4))
        cv.drawLine(-50, -90, -50, -150, P((60, 150, 60), 8)); cv.drawCircle(-62, -150, 16, P((80, 190, 80))); cv.drawCircle(-38, -140, 16, P((80, 190, 80)))
        rr(cv, 20, -138, 52, 52, 8, P((255, 255, 255))); rr(cv, 20, -138, 52, 52, 8, P(INK, 4))
    elif name in ("phone", "phone_r"):
        glow = skia.Paint(AntiAlias=True, Color=C((120, 230, 255), 140)); glow.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 30))
        cv.drawCircle(0, -20, 70, glow)
        rr(cv, -32, -70, 64, 112, 12, P(INK)); rr(cv, -25, -61, 50, 92, 7, P((150, 236, 255)))
    elif name == "cup":
        rr(cv, -26, -60, 52, 66, 8, P((255, 255, 255))); rr(cv, -26, -60, 52, 66, 8, P(INK, 5))
        cv.drawRect(skia.Rect.MakeLTRB(-26, -42, 26, -22), P((150, 90, 50)))
    elif name == "cup_fall":
        k = (t * 3) % 1
        cv.save(); cv.translate(30, 40 + k * 160); cv.rotate(120 * k + 40)
        rr(cv, -26, -60, 52, 66, 8, P((255, 255, 255))); rr(cv, -26, -60, 52, 66, 8, P(INK, 5)); cv.restore()
        for i in range(6):
            cv.drawCircle(10 + i * 14 - 30, 60 + k * 100 + (i % 3) * 25, 10 - i, P((130, 80, 40)))
    elif name == "contract":
        cv.save(); cv.rotate(-10)
        rr(cv, -50, -150, 110, 140, 6, P((255, 255, 255))); rr(cv, -50, -150, 110, 140, 6, P(INK, 5))
        for i in range(5):
            cv.drawLine(-34, -126 + i * 20, 42, -126 + i * 20, P((150, 150, 160), 5))
        pth = skia.Path(); pth.moveTo(-30, -30); pth.cubicTo(-10, -55, 0, -10, 20, -36); pth.lineTo(44, -30)
        cv.drawPath(pth, P((40, 80, 200), 4)); cv.restore()
    cv.restore()


# ---------------------------------------------------------------- backgrounds
def grad(cv, y0, y1, c0, c1):
    p = skia.Paint(AntiAlias=True)
    p.setShader(skia.GradientShader.MakeLinear([skia.Point(0, y0), skia.Point(0, y1)], [C(c0), C(c1)]))
    cv.drawRect(skia.Rect.MakeLTRB(-400, y0, W + 400, y1), p)


def skyline(cv, y, col, seed, lit=None, t=0):
    rnd = random.Random(seed)
    x = -300
    while x < W + 300:
        w = rnd.randint(90, 170); h = rnd.randint(160, 460)
        cv.drawRect(skia.Rect.MakeLTRB(x, y - h, x + w, y + 4), P(col))
        if lit:
            for wy in range(int(y - h + 24), int(y - 20), 46):
                for wx in range(x + 16, x + w - 24, 34):
                    if rnd.random() < 0.55:
                        cv.drawRect(skia.Rect.MakeXYWH(wx, wy, 16, 22), P(lit))
        x += w + rnd.randint(6, 20)


GROUND = 1405


def bg_office(cv, t, party=False):
    grad(cv, -300, 900, (246, 232, 214), (238, 220, 198))
    # window band
    rr(cv, 70, 230, 940, 560, 16, P((168, 214, 246)))
    skyline(cv, 790, (122, 168, 214), 3)
    skyline(cv, 790, (98, 146, 198), 9)
    rr(cv, 70, 230, 940, 560, 16, P((255, 255, 255), 16))
    for xx in (383, 696):
        cv.drawLine(xx, 230, xx, 790, P((255, 255, 255), 12))
    cv.drawRect(skia.Rect.MakeLTRB(-400, 900, W + 400, H + 400), P((188, 140, 100)))
    grad(cv, 900, 1000, (170, 124, 88), (188, 140, 100))
    # desks
    for dx in (-60, 760):
        rr(cv, dx, 850, 380, 40, 8, P((120, 84, 60))); cv.drawRect(skia.Rect.MakeLTRB(dx + 20, 890, dx + 40, 1040), P((90, 62, 44)))
        cv.drawRect(skia.Rect.MakeLTRB(dx + 340, 890, dx + 360, 1040), P((90, 62, 44)))
        rr(cv, dx + 110, 720, 160, 110, 10, P((44, 48, 60))); rr(cv, dx + 122, 732, 136, 86, 6, P((120, 200, 240)))
        cv.drawRect(skia.Rect.MakeLTRB(dx + 180, 830, dx + 200, 852), P((44, 48, 60)))
    # plant
    rr(cv, 470, 800, 140, 110, 14, P((214, 96, 70)))
    for a in (-40, -15, 15, 40):
        cv.save(); cv.translate(540, 800); cv.rotate(a); cv.drawOval(skia.Rect.MakeLTRB(-24, -170, 24, 0), P((70, 170, 90))); cv.restore()
    if party:
        cols = [(255, 80, 100), (255, 200, 40), (80, 190, 255), (150, 220, 80), (190, 110, 240)]
        for i, (bx, by) in enumerate([(90, 210), (150, 170), (210, 225), (880, 200), (950, 160), (1000, 230), (520, 120)]):
            yy = by + 8 * math.sin(t * 2 + i)
            cv.drawLine(bx, yy + 60, bx + 10, yy + 230, P((120, 120, 120), 3))
            cv.drawOval(skia.Rect.MakeLTRB(bx - 44, yy - 58, bx + 44, yy + 58), P(cols[i % 5]))
            cv.drawOval(skia.Rect.MakeLTRB(bx - 22, yy - 40, bx - 8, yy - 14), P((255, 255, 255), 0, 150))
        pth = skia.Path(); pth.moveTo(0, 60)
        for i in range(12):
            pth.quadTo(i * 95 + 47, 130, i * 95 + 95, 60)
        cv.drawPath(pth, P((255, 120, 170), 10))
        for i in range(12):
            tri = skia.Path(); x0 = i * 95 + 20; tri.moveTo(x0, 80); tri.lineTo(x0 + 50, 80); tri.lineTo(x0 + 25, 140); tri.close()
            cv.drawPath(tri, P(cols[i % 5]))
        # banner
        rr(cv, 250, 300, 580, 110, 14, P((255, 90, 140))); text_c(cv, T("bday", "HAPPY BIRTHDAY"), 540, 378, F("anton", 72), (255, 255, 255))


def bg_street(cv, t):
    grad(cv, -300, 1000, (14, 22, 52), (40, 54, 100))
    skyline(cv, 1000, (26, 34, 70), 5, lit=(255, 214, 110))
    skyline(cv, 1010, (20, 26, 54), 11, lit=(250, 190, 90))
    cv.drawRect(skia.Rect.MakeLTRB(-400, 1000, W + 400, H + 400), P((44, 50, 74)))
    cv.drawRect(skia.Rect.MakeLTRB(-400, 1000, W + 400, 1030), P((70, 76, 104)))
    for i in range(6):
        cv.drawOval(skia.Rect.MakeXYWH(80 + i * 190, 1150 + (i % 2) * 120, 160, 26), P((90, 110, 160), 0, 120))
    # lamp
    cv.drawRect(skia.Rect.MakeLTRB(860, 470, 880, 1010), P((20, 22, 30)))
    cv.drawLine(870, 480, 790, 470, P((20, 22, 30), 16))
    glow = skia.Paint(AntiAlias=True, Color=C((255, 220, 140), 110)); glow.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 60))
    cv.drawCircle(780, 500, 110, glow); cv.drawCircle(780, 490, 26, P((255, 236, 170)))


def bg_tower(cv, t):
    grad(cv, -300, 1300, (96, 186, 255), (196, 232, 255))
    for i, (cx, cy) in enumerate([(160, 260), (880, 380), (520, 170)]):
        x = cx + 14 * math.sin(t * 0.6 + i)
        for dx, dy, r in ((0, 0, 60), (55, 10, 48), (-55, 12, 46), (25, -30, 50)):
            cv.drawCircle(x + dx, cy + dy, r, P((255, 255, 255)))
    pth = skia.Path(); pth.moveTo(300, 1300); pth.lineTo(370, 230); pth.lineTo(720, 230); pth.lineTo(790, 1300); pth.close()
    cv.drawPath(pth, P((70, 130, 200)))
    for i in range(1, 24):
        y = 230 + i * 46
        k = (y - 230) / 1070; xl = 370 - 70 * k; xr = 720 + 70 * k
        cv.drawLine(xl, y, xr, y, P((150, 210, 255), 5))
    for j in range(1, 6):
        cv.drawLine(370 + j * 58, 230, 300 + j * 82, 1300, P((40, 96, 160), 5))
    cv.drawPath(pth, P(INK, 8))
    cv.drawRect(skia.Rect.MakeLTRB(-400, 1290, W + 400, H + 400), P((150, 156, 170)))
    for tx in (120, 960):
        cv.drawRect(skia.Rect.MakeLTRB(tx - 10, 1150, tx + 10, 1300), P((110, 76, 50)))
        cv.drawCircle(tx, 1110, 80, P((90, 180, 90))); cv.drawCircle(tx - 50, 1150, 55, P((80, 170, 80))); cv.drawCircle(tx + 50, 1150, 55, P((80, 170, 80)))


def floor(cv, col, y=900):
    cv.drawRect(skia.Rect.MakeLTRB(-400, y, W + 400, H + 400), P(col))
    cv.drawRect(skia.Rect.MakeLTRB(-400, y, W + 400, y + 14), P(tuple(max(0, c - 30) for c in col)))


def bg_bedroom(cv, t):
    grad(cv, -300, 900, (196, 210, 240), (176, 192, 230)); floor(cv, (150, 110, 84))
    rr(cv, 120, 260, 300, 330, 14, P((40, 50, 100))); cv.drawCircle(330, 350, 34, P((250, 240, 200)))
    for i in range(6):
        cv.drawCircle(160 + i * 45, 300 + (i * 37) % 200, 4, P((255, 255, 255)))
    rr(cv, 120, 260, 300, 330, 14, P((255, 255, 255), 14)); cv.drawLine(270, 260, 270, 590, P((255, 255, 255), 10))
    rr(cv, 640, 300, 200, 260, 6, P((255, 120, 90))); rr(cv, 640, 300, 200, 260, 6, P(INK, 6))
    cv.drawCircle(740, 410, 60, P((255, 210, 80)))
    rr(cv, 560, 760, 520, 190, 30, P((90, 120, 200))); rr(cv, 560, 700, 140, 90, 30, P((250, 250, 250)))
    rr(cv, 540, 940, 560, 40, 10, P((110, 76, 50)))


def bg_gym(cv, t):
    grad(cv, -300, 900, (210, 214, 222), (190, 196, 206)); floor(cv, (70, 74, 86))
    rr(cv, 90, 250, 520, 520, 12, P((200, 228, 245))); rr(cv, 90, 250, 520, 520, 12, P((150, 150, 160), 14))
    cv.drawLine(160, 300, 300, 700, P((255, 255, 255), 10, 160))
    rr(cv, 680, 560, 360, 26, 8, P((60, 60, 70)))
    for i in range(5):
        x = 710 + i * 68; cv.drawCircle(x, 640, 26, P((40, 40, 48))); cv.drawCircle(x, 640, 12, P((120, 120, 130)))
    rr(cv, 680, 700, 360, 26, 8, P((60, 60, 70)))
    text_c(cv, "GYM", 860, 400, F("anton", 120), (230, 70, 60))


def bg_kitchen(cv, t):
    grad(cv, -300, 900, (250, 240, 220), (240, 228, 204)); floor(cv, (200, 190, 176))
    for y in range(560, 900, 60):
        for x in range(0, W, 60):
            cv.drawRect(skia.Rect.MakeXYWH(x, y, 58, 58), P((255, 255, 255) if (x // 60 + y // 60) % 2 else (230, 238, 240)))
    rr(cv, 0, 820, 760, 90, 6, P((170, 120, 80))); rr(cv, -20, 800, 800, 30, 6, P((90, 90, 100)))
    for x in (200, 330):
        cv.drawCircle(x, 790, 46, P((40, 40, 48)))
    rr(cv, 820, 380, 220, 530, 20, P((235, 240, 245))); rr(cv, 820, 380, 220, 530, 20, P(INK, 6)); cv.drawLine(820, 560, 1040, 560, P(INK, 6))
    rr(cv, 120, 300, 360, 180, 10, P((255, 255, 255))); rr(cv, 120, 300, 360, 180, 10, P((150, 120, 90), 10))


def bg_park(cv, t):
    grad(cv, -300, 900, (120, 200, 255), (200, 236, 255)); floor(cv, (110, 190, 90))
    for i, cx in enumerate((200, 760)):
        x = cx + 10 * math.sin(t * 0.5 + i)
        for dx, r in ((0, 56), (50, 44), (-50, 42)):
            cv.drawCircle(x + dx, 260, r, P((255, 255, 255)))
    pth = skia.Path(); pth.moveTo(380, H); pth.lineTo(500, 900); pth.lineTo(580, 900); pth.lineTo(700, H); pth.close(); cv.drawPath(pth, P((220, 200, 160)))
    for tx in (120, 960):
        cv.drawRect(skia.Rect.MakeLTRB(tx - 16, 640, tx + 16, 910), P((110, 76, 50)))
        cv.drawCircle(tx, 560, 120, P((70, 160, 80))); cv.drawCircle(tx - 70, 630, 80, P((80, 170, 80))); cv.drawCircle(tx + 70, 630, 80, P((80, 170, 80)))
    rr(cv, 700, 820, 220, 24, 6, P((140, 90, 60))); rr(cv, 700, 780, 220, 18, 6, P((140, 90, 60)))


def meter(cv, items, k):
    """Glow-up style HUD: small labelled counters top-left (e.g. DAYS LEFT 30 | GLOW-UP 12%)."""
    if k <= 0:
        return
    x = 40
    for lab, val in items:
        w = max(F("bold", 24).measureText(str(lab)), F("anton", 64).measureText(str(val))) + 48
        rr(cv, x, 268, w, 126, 20, P((24, 28, 40), 0, 225)); rr(cv, x, 268, w, 126, 20, P((255, 255, 255), 4, 120))
        text_c(cv, str(lab), x + w / 2, 304, F("bold", 24), (200, 206, 220))
        text_c(cv, str(val), x + w / 2, 376, F("anton", 64), LIME)
        x += w + 18


BGS = {"office": lambda cv, t: bg_office(cv, t, False), "party": lambda cv, t: bg_office(cv, t, True),
       "street": bg_street, "tower": bg_tower, "bedroom": bg_bedroom, "gym": bg_gym, "kitchen": bg_kitchen, "park": bg_park}


# ---------------------------------------------------------------- effects / HUD
def rain(cv, t, a=200):
    rnd = random.Random(7)
    for i in range(140):
        x = rnd.uniform(-100, W + 100); sp = rnd.uniform(1800, 2600); y0 = rnd.uniform(0, H)
        y = (y0 + t * sp) % (H + 200) - 100
        cv.drawLine(x, y, x - 14, y + 46, P((170, 200, 255), 4, a))


def splat(cv, x, y, k, col=(255, 255, 255)):
    if k <= 0 or k > 1.6:
        return
    s = back(min(1, k / 0.25))
    a = 255 if k < 1 else int(255 * (1.6 - k) / 0.6)
    cv.save(); cv.translate(x, y); cv.scale(s, s)
    pth = skia.Path()
    for i in range(16):
        ang = i / 16 * 2 * math.pi; r = 120 if i % 2 == 0 else 60
        (pth.moveTo if i == 0 else pth.lineTo)(math.cos(ang) * r, math.sin(ang) * r)
    pth.close(); cv.drawPath(pth, P(col, 0, a)); cv.drawPath(pth, P(INK, 7, a)); cv.restore()


def bubble(cv, txt, x, y, k, tail=None, col=(255, 255, 255), tcol=INK, size=64):
    if k <= 0:
        return
    s = back(min(1, k / 0.22))
    f = F("anton", size)
    lines = txt.split("|")
    w = max(f.measureText(l) for l in lines) + 70; h = size * 1.15 * len(lines) + 46
    cv.save(); cv.translate(x, y); cv.scale(s, s)
    if tail:
        pth = skia.Path(); pth.moveTo(-30, h / 2 - 10); pth.lineTo(tail[0] - x, tail[1] - y); pth.lineTo(30, h / 2 - 10); pth.close()
        cv.drawPath(pth, P(col)); cv.drawPath(pth, P(INK, 7))
    rr(cv, -w / 2, -h / 2, w, h, 40, P(col)); rr(cv, -w / 2, -h / 2, w, h, 40, P(INK, 7))
    if tail:
        cv.drawRect(skia.Rect.MakeLTRB(-26, h / 2 - 16, 26, h / 2 - 2), P(col))
    for i, l in enumerate(lines):
        text_c(cv, l, 0, -h / 2 + 30 + size * 0.95 + i * size * 1.15, f, tcol)
    cv.restore()


def stamp(cv, txt, x, y, k, rot=-12, col=RED):
    if k <= 0:
        return
    s = lerp(2.4, 1.0, ease(min(1, k / 0.18)))
    f = F("anton", 150); w = f.measureText(txt); s *= min(1, 900 / (w + 72))  # long stamps shrink to fit the screen
    cv.save(); cv.translate(x, y); cv.rotate(rot); cv.scale(s, s)
    rr(cv, -w / 2 - 36, -120, w + 72, 160, 18, P((255, 255, 255), 0, 230))
    rr(cv, -w / 2 - 36, -120, w + 72, 160, 18, P(col, 14))
    cv.drawString(txt, -w / 2, 18, f, P(col)); cv.restore()


def bank(cv, v, red, k):
    if k <= 0:
        return
    s = back(min(1, k / 0.25))
    cv.save(); cv.translate(540, 330); cv.scale(s, s)
    rr(cv, -270, -86, 540, 172, 34, P((255, 255, 255))); rr(cv, -270, -86, 540, 172, 34, P(INK, 8))
    text_c(cv, T("bank", "MY BANK ACCOUNT"), 0, -36, F("bold", 34), (120, 120, 130))
    col = RED if red else ((30, 180, 80) if v > 1000 else INK)
    text_c(cv, "${:,}".format(int(v)), 0, 58, F("anton", 96), col)
    cv.restore()


def money_rain(cv, t):
    rnd = random.Random(3)
    for i in range(26):
        x = rnd.uniform(0, W); sp = rnd.uniform(380, 640); y = (rnd.uniform(-H, 0) + t * sp) % (H + 300) - 150
        cv.save(); cv.translate(x, y); cv.rotate(30 * math.sin(t * 3 + i))
        rr(cv, -60, -30, 120, 60, 6, P((110, 200, 110))); rr(cv, -60, -30, 120, 60, 6, P((40, 110, 50), 4))
        text_c(cv, "$", 0, 16, F("anton", 44), (40, 110, 50)); cv.restore()



PINK = (255, 45, 85)


def logo(cv, x, y, s=1.0, a=255):
    """AskFirst brand sticker: pink ASKFIRST block over a black YOU DECIDE block, slanted. (x, y) = top-right corner."""
    f1, f2 = F("anton", 92), F("black", 34)
    t1, t2 = "ASKFIRST", T("tag", "YOU DECIDE")
    w1 = f1.measureText(t1) + 44; w2 = f2.measureText(t2) + 36
    cv.save(); cv.translate(x, y); cv.scale(s, s); cv.skew(-0.2, 0)
    cv.drawRect(skia.Rect.MakeXYWH(-w1 + 8, 8, w1, 104), P(INK, 0, a * 0.55))       # drop shadow
    cv.drawRect(skia.Rect.MakeXYWH(-w1, 0, w1, 104), P(PINK, 0, a))
    cv.drawString(t1, -w1 + 22, 92, f1, P((255, 255, 255), 0, a))
    cv.drawRect(skia.Rect.MakeXYWH(-w2 - 10, 100, w2, 50), P(INK, 0, a))
    cv.drawString(t2, -w2 + 8, 137, f2, P((255, 255, 255), 0, a))
    cv.restore()


def speedlines(cv, t, cx=540, cy=900):
    rnd = random.Random(int(t * 12))
    for i in range(48):
        a = rnd.uniform(0, 2 * math.pi); r0 = rnd.uniform(520, 700)
        cv.drawLine(cx + math.cos(a) * r0, cy + math.sin(a) * r0, cx + math.cos(a) * 1500, cy + math.sin(a) * 1500, P((255, 255, 255), rnd.uniform(4, 12), 150))


def chunks(txt):
    """Split a line into viral caption chunks of 3 words (4 if they are short); a chunk ends at . ? ! ,"""
    words = []
    for wd in txt.replace("|", " ").split():
        col = RED if "~" in wd else (LIME if "*" in wd else (255, 255, 255))
        words.append((wd.replace("*", "").replace("~", "").upper(), col))
    out, cur = [], []
    for i, (wd, col) in enumerate(words):
        cur.append((wd, col))
        n = len(cur); short = sum(len(w) for w, _ in cur) <= 13
        nxt = words[i + 1][0] if i + 1 < len(words) else ""
        if wd[-1:] in ".?!,:" or n >= 4 or (n == 3 and not ((short and len(nxt) <= 4) or nxt[-1:] in ".?!,:")):
            out.append(cur); cur = []
    if cur:
        if out and len(cur) == 1 and len(out[-1]) < 4 and out[-1][-1][0][-1:] not in ".?!,:":
            out[-1] += cur
        else:
            out.append(cur)
    merged = []
    for c in out:  # no orphan "DO?" / "STICK." when it fits on the chunk before
        p = merged[-1] if merged else None
        if p and len(c) == 1 and len(c[0][0]) <= 6 and len(p) <= 4 and p[-1][0][-1:] not in ".?!,:" \
                and sum(len(w) + 1 for w, _ in p + c) <= 21:
            p += c
        else:
            merged.append(c)
    return merged


def chunk_times(cs, vlen):
    """Start time of each chunk inside the voice clip, proportional to letters (+ a pause after punctuation)."""
    wts = [sum(len(w) + 1 for w, _ in c) + (4 if c[-1][0][-1:] in ".?!,:" else 0) for c in cs]
    tot = sum(wts) or 1; t, out = 0.0, []
    for w in wts:
        out.append(t); t += vlen * w / tot
    return out


def caption(cv, txt, lt, vlen):
    """Viral captions: 3-4 words at a time, big white letters, thick black outline, key words lime/red, pop-in."""
    if not txt or lt < 0:
        return
    cs = chunks(txt)
    if not cs:
        return
    ts = chunk_times(cs, vlen)
    i = max(j for j, t0 in enumerate(ts) if lt >= t0 - 0.05) if lt >= ts[0] - 0.05 else 0
    words = cs[i]; k = lt - ts[i] + 0.05
    f = F("black", 92); sp = f.measureText(" ") * 1.7
    tw = sum(f.measureText(w) for w, _ in words) + sp * (len(words) - 1)
    s = min(1.0, 980 / tw) * (0.75 + 0.25 * back(min(1, k / 0.12)))
    cv.save(); cv.translate(540, 1440); cv.scale(s, s)
    x = -tw / 2
    for w, col in words:
        ww = f.measureText(w)
        cv.drawString(w, x + 6, 8, f, P((0, 0, 0), 0, 120))          # soft shadow
        cv.drawString(w, x, 0, f, P((0, 0, 0), 18))                  # thick outline
        cv.drawString(w, x, 0, f, P(col)); x += ww + sp
    cv.restore()


def top_row(cv, icons, done, t_since):
    n = len(icons); gap = 78; x0 = 430 - gap * (n - 1) / 2; y = 112; R = 32
    for i, ch in enumerate(icons):
        x = x0 + gap * i
        if i < done:
            pop = back(min(1, t_since / 0.3)) if i == done - 1 else 1
            cv.save(); cv.translate(x, y); cv.scale(pop * R / 48, pop * R / 48)
            cv.drawCircle(0, 0, 48, P((255, 255, 255))); cv.drawCircle(0, 0, 48, P(INK, 6))
            emoji(cv, ch, 0, 0, 52)
            cv.drawCircle(32, 32, 19, P((40, 200, 90))); cv.drawCircle(32, 32, 19, P((255, 255, 255), 4))
            pth = skia.Path(); pth.moveTo(23, 32); pth.lineTo(30, 40); pth.lineTo(42, 24); cv.drawPath(pth, P((255, 255, 255), 5))
            cv.restore()
        else:
            p = P((255, 255, 255), 3, 170)
            p.setPathEffect(skia.DashPathEffect.Make([9, 8], 0))
            cv.drawCircle(x, y, R - 3, P((0, 0, 0), 0, 50)); cv.drawCircle(x, y, R - 3, p)


def vote_card(cv, v, k):
    if k <= 0:
        return
    a = int(min(1, k / 0.2) * 150)
    cv.drawRect(skia.Rect.MakeWH(W, H), P((0, 0, 0), 0, a))
    s = back(min(1, k / 0.3))
    cv.save(); cv.translate(540, 820); cv.scale(s, s)
    text_c(cv, v["q"], 0, -230, fit("anton", 120, v["q"], 1000), (255, 255, 255), stroke=16)
    for i, (lab, txt, col) in enumerate((("A", v["a"], (255, 70, 90)), ("B", v["b"], (60, 150, 255)))):
        y = -120 + i * 230
        rr(cv, -440, y, 880, 190, 40, P((255, 255, 255))); rr(cv, -440, y, 880, 190, 40, P(col, 12))
        cv.drawCircle(-340, y + 95, 62, P(col)); text_c(cv, lab, -340, y + 128, F("anton", 96), (255, 255, 255))
        lines = txt.split("|"); f = fit("black", 50, lines, 660)
        for j, l in enumerate(lines):
            cv.drawString(l, -250, y + 95 + 18 - (len(lines) - 1) * 30 + j * 60, f, P(INK))
    text_c(cv, T("comment", "COMMENT  A  OR  B"), 0, 380, F("black", 62), LIME, stroke=12)
    text_c(cv, T("votes", "Most votes = Part 2"), 0, 460, F("bold", 44), (255, 255, 255), stroke=10)
    cv.restore()


def opt_card(cv, lab, txt, k, col):
    """big 'OPTION A/B' card near the top, pops in."""
    if k <= 0:
        return
    s = back(min(1, k / 0.3))
    cv.save(); cv.translate(540, 440); cv.scale(s, s); cv.rotate(-2 if lab == "A" else 2)
    rr(cv, -470, -110, 940, 250, 44, P((255, 255, 255))); rr(cv, -470, -110, 940, 250, 44, P(col, 14))
    rr(cv, -180, -160, 360, 84, 42, P(col)); text_c(cv, T("option", "OPTION") + " " + lab, 0, -100, fit("anton", 64, T("option", "OPTION") + " " + lab, 330), (255, 255, 255))
    lines = txt.split("|"); f = fit("black", 62, lines, 880)
    for j, l in enumerate(lines):
        text_c(cv, l, 0, 40 + 22 - (len(lines) - 1) * 36 + j * 72, f, INK)
    cv.restore()


def cta_end(cv, c, k, t):
    """end card: phone showing the site with A / B buttons + a tapping finger."""
    if k <= 0:
        return
    cv.drawRect(skia.Rect.MakeWH(W, H), P((10, 10, 16), 0, int(min(1, k / 0.25) * 215)))
    s = back(min(1, k / 0.35))
    text_c(cv, c.get("top", "BOTH ENDINGS ARE READY"), 540, 330, fit("anton", 92, c.get("top", "BOTH ENDINGS ARE READY"), 1020), (255, 255, 255), stroke=14, a=int(255 * min(1, k / 0.2)))
    cv.save(); cv.translate(540, 940); cv.scale(s, s); cv.rotate(-4 + 1.5 * math.sin(t * 2))
    rr(cv, -250, -470, 500, 940, 70, P((20, 20, 26))); rr(cv, -250, -470, 500, 940, 70, P((255, 255, 255), 10))
    rr(cv, -222, -440, 444, 880, 50, P((255, 246, 250)))
    rr(cv, -60, -425, 120, 26, 13, P((20, 20, 26)))
    text_c(cv, "askfirst.now", 0, -330, F("black", 54), (236, 64, 122))
    text_c(cv, c.get("q", "Pick your ending"), 0, -255, fit("bold", 36, c.get("q", "Pick your ending"), 420), INK)
    sel = int(t * 1.6) % 2  # finger alternates
    for i, (lab, txt, colr) in enumerate((("A", c["a"], (255, 70, 90)), ("B", c["b"], (60, 150, 255)))):
        y = -200 + i * 250; on = (i == sel)
        rr(cv, -190, y, 380, 210, 34, P(colr if on else (255, 255, 255))); rr(cv, -190, y, 380, 210, 34, P(colr, 8))
        text_c(cv, lab, -130, y + 128, F("anton", 96), (255, 255, 255) if on else colr)
        ls = txt.split("|"); f = fit("black", 32, ls, 255)
        for j, l in enumerate(ls):
            cv.drawString(l, -80, y + 105 + 12 - (len(ls) - 1) * 20 + j * 40, f, P((255, 255, 255) if on else INK))
    text_c(cv, T("watch", "WATCH NOW"), 0, 370, fit("black", 44, T("watch", "WATCH NOW"), 420), (236, 64, 122))
    fy = -200 + sel * 250 + 150 + 10 * math.sin(t * 10)
    emoji(cv, "👆", 120, fy + 60, 120)
    cv.restore()
    if k > 0.4:
        a = int(255 * min(1, (k - 0.4) / 0.2))
        text_c(cv, c.get("url", "askfirst.now"), 540, 1560, F("anton", 110), LIME, stroke=14, a=a)
        text_c(cv, c.get("sub", "link in bio"), 540, 1660, F("black", 56), (255, 255, 255), stroke=10, a=a)


# ---------------------------------------------------------------- reel
class Reel:
    def __init__(self, path):
        self.path = path
        self.dir = os.path.dirname(os.path.abspath(path))
        self.j = json.load(open(path))
        set_lang(self.j.get("lang", ""), self.j.get("ui"))
        self.build()

    def build(self):
        import audio as A
        self.A = A
        j = self.j; vo = j.get("voice", "af_heart"); spd = j.get("speed", 1.1)
        self.shots = []; t = 0.0; clips = []
        for sh in j["shots"] + ([{"vote": True, "line": j["vote"]["say"], "bg": j["vote"].get("bg", "office"), "actors": j["vote"].get("actors", [])}] if "vote" in j else []):
            say = sh.get("say", sh["line"]).replace("*", "").replace("~", "").replace("|", " ")
            x = A.voice(say, sh.get("voice", vo), sh.get("speed", spd), j.get("lang", ""))
            dur = max(sh.get("min", 1.0), len(x) / A.SR + sh.get("pad", 0.12))
            if sh.get("vote"):
                dur += 2.6
            dur += sh.get("hold", 0)
            sh = dict(sh); sh["t0"] = t; sh["dur"] = dur; sh["env"] = A.env(x); sh["vlen"] = len(x) / A.SR
            self.shots.append(sh); clips.append((t, x)); t += dur
        self.T = t; self.clips = clips

    def shot_at(self, t):
        for i, sh in enumerate(self.shots):
            if t < sh["t0"] + sh["dur"] or i == len(self.shots) - 1:
                return i, sh

    def frame(self, t):
        surf = skia.Surface(W, H); cv = surf.getCanvas(); cv.clear(C((0, 0, 0)))
        i, sh = self.shot_at(t); lt = t - sh["t0"]
        random.seed(int(t * FPS) * 7 + i)
        cam = sh.get("cam", {})
        z = lerp(cam.get("z0", 1.0), cam.get("z1", 1.07), ease(lt / sh["dur"]))
        sx = sy = 0
        for (a, b, amp) in sh.get("shake", []):
            if a <= lt <= b:
                sx += random.uniform(-amp, amp); sy += random.uniform(-amp, amp)
        cv.save()
        cy = cam.get("cy", 1000)
        cv.translate(540 + sx, cy + sy); cv.scale(z, z); cv.translate(-540 + cam.get("x", 0), -cy)
        BGS[sh["bg"]](cv, t)
        # talk envelope
        fi = int(lt * FPS); envv = float(sh["env"][fi]) if fi < len(sh["env"]) else 0.0
        for a in sh.get("actors", []):
            self.actor(cv, a, lt, envv)
        for fx in sh.get("fx", []):
            self.effect(cv, fx, lt, t)
        cv.restore()
        # HUD
        for fx in sh.get("fx", []):
            if fx["k"] == "bank":
                k0 = fx.get("t0", 0); k1 = fx.get("t1", k0)
                kk = 0 if lt < k0 else (1 if lt >= k1 or k1 == k0 else (lt - k0) / (k1 - k0))
                v = fx["from"] + (fx["to"] - fx["from"]) * (1 - (1 - kk) ** 3)
                bank(cv, v, fx.get("red", False) and kk < 1, lt + 0.3)
        for fx in sh.get("fx", []):
            if fx["k"] == "meter":
                meter(cv, fx.get("items", []), lt - fx.get("t", 0) + 0.3)
        if "icons" in self.j:
            done = sh.get("step", 0)
            top_row(cv, self.j["icons"], done, lt)
        if sh.get("opt"):
            o = sh["opt"]; opt_card(cv, o["lab"], o["txt"], lt - 0.05, (255, 70, 90) if o["lab"] == "A" else (60, 150, 255))
        if sh.get("cta"):
            cta_end(cv, sh["cta"], lt - 0.05, t)
        if sh.get("vote"):
            vote_card(cv, self.j["vote"], lt - 0.15)
        elif not sh.get("nocap"):
            caption(cv, sh["line"], lt, sh["vlen"])
        logo(cv, 1050, 70, 0.62)
        text_c(cv, T("credit", "Animated original story · AI voice"), 540, 1900, F("bold", 20), (255, 255, 255), stroke=4, a=150)
        # cut flash
        if lt < 0.08 and i > 0:
            cv.drawRect(skia.Rect.MakeWH(W, H), P((255, 255, 255), 0, int(200 * (1 - lt / 0.08))))
        return surf.makeImageSnapshot()

    def actor(self, cv, a, lt, envv):
        # pose timeline
        keys = [(0.0, a.get("pose", "stand"), a.get("face", "neutral"))] + [tuple(k) for k in a.get("keys", [])]
        pose_a = POSES[keys[0][1]]; ex = keys[0][2]; pose = pose_a
        for (kt, pn, fe) in keys[1:]:
            if lt >= kt:
                k = ease((lt - kt) / 0.16)
                pose = mix_pose(pose, POSES[pn] if pn != "walk" else walk_pose(lt * 1.8), k) if pn else pose
                if fe:
                    ex = fe
        if a.get("walk"):
            w0, w1 = a["walk"]
            if w0 <= lt <= w1:
                pose = walk_pose(lt * 1.9)
        pose = dict(pose)
        for k in ("lean", "tilt"):
            pose.setdefault(k, 0)
        if a.get("laughbob"):
            pose["lean"] += 6 * math.sin(lt * 18)
        # position
        x = a.get("x", 540); g = a.get("g", GROUND)
        mv = a.get("move")
        if mv:
            for (t0, t1, x0, x1) in mv:
                if lt >= t0:
                    x = lerp(x0, x1, ease((lt - t0) / max(0.01, t1 - t0)))
        ent = a.get("in")
        if ent:
            k = ease((lt - a.get("in_t", 0)) / a.get("in_d", 0.25))
            off = {"left": -900, "right": 900}.get(ent, 0)
            x = lerp(x + off, x, k)
            if ent == "pop" and lt < a.get("in_t", 0):
                return
        bob = math.sin(lt * 5 + x) * a.get("bob", 3)
        s = a.get("s", 1.0) * self.j.get("scale", 1.25)
        if a.get("in") == "pop":
            s *= back(min(1, (lt - a.get("in_t", 0)) / 0.25))
        talk = envv if a.get("talks") else 0.0
        figure(cv, x, g + bob, s, a["who"], pose, ex, lt, talk=talk, flip=a.get("flip", False),
               prop=self.prop_at(a, lt), trem=a.get("trem", 0))

    def prop_at(self, a, lt):
        pr = a.get("prop")
        if isinstance(pr, list):  # [[t, name], ...]
            cur = None
            for kt, nm in pr:
                if lt >= kt:
                    cur = nm
            return cur
        return pr

    def effect(self, cv, fx, lt, t):
        k = fx["k"]; t0 = fx.get("t", 0)
        if k == "rain":
            rain(cv, t)
        elif k == "splat":
            splat(cv, fx["x"], fx["y"], lt - t0, tuple(fx.get("col", (255, 255, 255))))
        elif k == "bubble":
            if lt >= t0 and lt <= fx.get("until", 99):
                bubble(cv, fx["txt"], fx["x"], fx["y"], lt - t0, fx.get("tail"), tuple(fx.get("col", (255, 255, 255))), tuple(fx.get("tcol", INK)), fx.get("size", 64))
        elif k == "stamp":
            if lt >= t0:
                stamp(cv, fx["txt"], fx["x"], fx["y"], lt - t0, fx.get("rot", -12), tuple(fx.get("col", RED)))
        elif k == "emoji":
            if lt >= t0:
                s = back(min(1, (lt - t0) / 0.25))
                emoji(cv, fx["ch"], fx["x"], fx["y"] - 10 * math.sin(lt * 6), fx.get("size", 120) * s)
        elif k == "money":
            if lt >= t0:
                money_rain(cv, lt - t0)
        elif k == "speed":
            if lt >= t0:
                speedlines(cv, t, fx.get("x", 540), fx.get("y", 900))
        elif k == "flash":
            if t0 <= lt < t0 + 0.15:
                cv.drawRect(skia.Rect.MakeLTRB(-500, -500, W + 500, H + 500), P((255, 255, 255), 0, int(255 * (1 - (lt - t0) / 0.15))))
        elif k == "dark":
            kk = ease((lt - t0) / 0.5)
            cv.drawRect(skia.Rect.MakeLTRB(-500, -500, W + 500, H + 500), P((10, 10, 30), 0, int(150 * kk)))

    def audio(self):
        A = self.A
        n = int((self.T + 0.6) * A.SR)
        vo = np.zeros(n, np.float32)
        for t0, x in self.clips:
            i = int(t0 * A.SR); vo[i:i + len(x)] += x[: n - i]
        mus = A.music(self.T + 0.6, self.j.get("mood", "tense"))[:n] * 0.55
        envl = np.convolve(np.abs(vo), np.ones(2400) / 2400, mode="same")
        mus = mus * (1 - np.clip(envl * 6, 0, 0.6))
        sfx = np.zeros(n, np.float32)
        for sh in self.shots:
            for item in sh.get("sfx", []):
                nm, off = (item, 0.0) if isinstance(item, str) else item
                s = A.SFX[nm]() * 0.55
                i = int((sh["t0"] + off) * A.SR); sfx[i:i + len(s)] += s[: max(0, n - i)]
        return np.clip(vo + mus + sfx, -1, 1)

    def render(self, out):
        import imageio_ffmpeg
        ff = imageio_ffmpeg.get_ffmpeg_exe()
        wav = out + ".wav"; self.A.write(wav, self.audio())
        p = subprocess.Popen([ff, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                              "-i", wav, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-preset", "medium",
                              "-c:a", "aac", "-b:a", "160k", "-shortest", out], stdin=subprocess.PIPE)
        for f in range(int(self.T * FPS)):
            img = self.frame(f / FPS)
            p.stdin.write(img.toarray(colorType=skia.kRGBA_8888_ColorType).tobytes())
        p.stdin.close(); p.wait(); os.remove(wav)
        print(out, f"{self.T:.1f}s")


def save_png(img, path):
    img.save(path, skia.kPNG)


if __name__ == "__main__":
    cmd, path = sys.argv[1], sys.argv[2]
    r = Reel(path)
    if cmd == "plan":
        print(round(r.T, 2), [(i + 1, round(s["dur"], 2)) for i, s in enumerate(r.shots)])
    elif cmd == "frame":
        save_png(r.frame(float(sys.argv[3])), sys.argv[4])
    elif cmd == "sheet":
        from PIL import Image
        import io
        ts = [s["t0"] + s["dur"] * 0.6 for s in r.shots]
        cols = 6; rows = (len(ts) + cols - 1) // cols
        sheet = Image.new("RGB", (270 * cols, 480 * rows))
        for n, tt in enumerate(ts):
            im = Image.fromarray(r.frame(tt).toarray(colorType=skia.kRGBA_8888_ColorType)).convert("RGB").resize((270, 480))
            sheet.paste(im, ((n % cols) * 270, (n // cols) * 480))
        sheet.save(sys.argv[3])
    elif cmd == "render":
        r.render(sys.argv[3])
