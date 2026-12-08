"""'Neon Ink' house style — procedural flat-2D characters + scenes drawn with Skia.
World space is 1080x1920; the camera is a canvas transform."""
import math, random
import skia

W, H = 1080, 1920
GROUND = 1500
INK = 0xFF15131F
GOLD = 0xFFFFC857


def C(rgb, a=255):
    if isinstance(rgb, int):
        return rgb
    r, g, b = rgb[:3]
    return skia.ColorSetARGB(a, r, g, b)


def shade(rgb, k=0.78):
    return tuple(int(c * k) for c in rgb[:3])


def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def P(color, stroke=0, cap=True, blur=0, alpha=255):
    p = skia.Paint(AntiAlias=True, Color=C(color, alpha) if not isinstance(color, int) else color)
    if stroke:
        p.setStyle(skia.Paint.kStroke_Style)
        p.setStrokeWidth(stroke)
        if cap:
            p.setStrokeCap(skia.Paint.kRound_Cap)
            p.setStrokeJoin(skia.Paint.kRound_Join)
    if blur:
        p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, blur))
    if alpha != 255 and isinstance(color, int):
        p.setAlpha(alpha)
    return p


def inked(cv, path, fill, ow=8):
    cv.drawPath(path, P(fill))
    cv.drawPath(path, P(INK, ow))


def limb(cv, pts, col, w):
    path = skia.Path()
    path.moveTo(*pts[0])
    for p in pts[1:]:
        path.lineTo(*p)
    cv.drawPath(path, P(INK, w + 16))
    cv.drawPath(path, P(col, w))


def polar(o, ang, ln):
    return (o[0] + math.sin(ang) * ln, o[1] + math.cos(ang) * ln)


# arm presets: (shoulder angle, elbow bend) for back arm, front arm. angle 0 = straight down, + = forward
ARMS = {
    "down": ((-0.15, 0.1), (0.15, -0.1)),
    "point": ((-0.2, 0.1), (1.75, 0.05)),
    "cross": ((0.9, 1.6), (0.9, 1.6)),
    "up": ((-2.6, 0.2), (2.6, -0.2)),
    "hips": ((-0.8, -1.7), (0.8, 1.7)),
    "phone": ((-0.15, 0.1), (0.5, 2.3)),
    "give": ((-0.15, 0.1), (1.35, 0.25)),
    "slap": ((-0.2, 0.1), (2.3, 0.6)),
    "face": ((0.6, 2.4), (0.6, 2.4)),
    "beg": ((1.2, 0.6), (1.3, 0.5)),
    "shrug": ((-1.0, -1.6), (1.0, 1.6)),
    "fist": ((-0.15, 0.1), (0.4, 2.0)),
}

BROWS = {  # (inner y offset, outer y offset) relative; negative = up
    "calm": (0, 0), "smile": (-4, -2), "smug": (6, -8), "shock": (-22, -16), "sad": (-14, 6),
    "cry": (-16, 8), "angry": (14, -10), "cold": (6, 2), "scared": (-18, 2), "evil": (16, -16),
}


class Char:
    def __init__(self, look):
        self.look = look
        self.skin = hexrgb(look.get("skin", "#F6CFA8"))
        self.outfit = hexrgb(look.get("outfit", "#3FA7F5"))
        self.hairc = hexrgb(look.get("hair_color", "#3A2A20"))
        self.sc = look.get("scale", 1.0)
        rnd = random.Random(look.get("seed", 1))
        self.blinks = [rnd.uniform(0.5, 4)]
        while self.blinks[-1] < 400:
            self.blinks.append(self.blinks[-1] + rnd.uniform(2.5, 5))

    def blinking(self, t):
        for b in self.blinks:
            if b <= t < b + 0.12:
                return True
            if b > t:
                return False
        return False

    def draw(self, cv, x, t, pose, mouth=0.0, react=0.0):
        """pose: face, arms, facing, pose(stand/kneel/sit_floor), walk, prop, tilt.
        mouth: 0..1 openness. react: seconds since last expression change (for squash)."""
        L, sc = self.look, self.sc
        f = pose.get("facing", 1)
        face = pose.get("face", "calm")
        cv.save()
        # squash & stretch after a reaction
        sy = 1.0
        if react < 0.35:
            k = react / 0.35
            sy = 1 - 0.08 * math.sin(k * math.pi) if face in ("shock", "scared") else 1 + 0.04 * math.sin(k * math.pi)
        breathe = 1 + 0.012 * math.sin(t * 2.4 + x * 0.01)
        mode = pose.get("pose", "stand")
        drop = {"stand": 0, "kneel": 150, "sit_floor": 230}.get(mode, 0)
        cv.translate(x, GROUND)
        cv.scale(sc, sc * sy)
        # ground shadow
        cv.drawOval(skia.Rect(-120, -18, 120, 18), P((0, 0, 0), blur=10, alpha=90))
        ph = pose.get("walk", 0)
        sw = math.sin(ph) * 0.5 if ph else 0
        hip = (0, -330 + drop)
        neck = (0, -560 + drop)
        cv.save()
        cv.translate(0, -330 * (1 - breathe))
        # legs
        legc = shade(self.outfit, 0.55) if L.get("body") == "suit" else hexrgb(L.get("legs", "#2B2440"))
        if mode == "kneel":
            knee = (40 * f, -40)
            limb(cv, [(hip[0] - 25, hip[1]), knee, (knee[0] - 150 * f, -20)], legc, 46)
            limb(cv, [(hip[0] + 25, hip[1]), (knee[0] + 50 * f, -45), (knee[0] - 90 * f, -15)], legc, 46)
        elif mode == "sit_floor":
            limb(cv, [(hip[0] - 20, hip[1]), (150 * f, -90), (190 * f, -10)], legc, 46)
            limb(cv, [(hip[0] + 20, hip[1]), (120 * f, -60), (80 * f, -10)], legc, 46)
        else:
            for s, a in ((-1, 0.07 + sw), (1, -0.07 - sw)):
                h0 = (hip[0] + 28 * s, hip[1])
                k = polar(h0, a, 170)
                limb(cv, [h0, k, polar(k, a * 0.4, 160)], legc, 46)
            for s, a in ((-1, 0.07 + sw), (1, -0.07 - sw)):  # shoes
                h0 = (hip[0] + 28 * s, hip[1]); k = polar(h0, a, 170); ft = polar(k, a * 0.4, 160)
                shoe = skia.Path(); shoe.addOval(skia.Rect(ft[0] - 30 + 12 * f, ft[1] - 20, ft[0] + 34 + 12 * f, ft[1] + 6))
                inked(cv, shoe, hexrgb(L.get("shoes", "#15131F")), 6)
        # back arm
        arms = ARMS.get(pose.get("arms", "down"), ARMS["down"])
        if ph and pose.get("arms", "down") == "down":
            arms = ((-0.4 + sw, 0.2), (0.4 - sw, -0.2))
        sh_b = (neck[0] - 62 * f, neck[1] + 50)
        sh_f = (neck[0] + 62 * f, neck[1] + 50)
        if pose.get("arms") == "cross":
            self._cross(cv, sh_b, f, back=True)
        else:
            self._arm(cv, sh_b, arms[0], f, back=True)
        # body
        body = L.get("body", "shirt")
        bp = skia.Path()
        if body == "dress":
            bp.moveTo(-62, neck[1] + 20); bp.cubicTo(-80, neck[1] + 120, -150, hip[1] + 40, -160, hip[1] + 90)
            bp.lineTo(160, hip[1] + 90); bp.cubicTo(150, hip[1] + 40, 80, neck[1] + 120, 62, neck[1] + 20); bp.close()
        else:
            wdt = 92 if body == "suit" else 82
            bp.addRRect(skia.RRect.MakeRectXY(skia.Rect(-wdt, neck[1] + 10, wdt, hip[1] + 40), 70, 70))
        inked(cv, bp, self.outfit, 9)
        # cel shadow (back side)
        cv.save(); cv.clipPath(bp, doAntiAlias=True)
        cv.drawRect(skia.Rect(-200, -900, -38, 0) if f > 0 else skia.Rect(38, -900, 200, 0), P(shade(self.outfit, 0.8)))
        cv.restore()
        cv.drawPath(bp, P(INK, 9))
        if body == "suit":
            lap = skia.Path(); lap.moveTo(-34, neck[1] + 14); lap.lineTo(0, neck[1] + 120); lap.lineTo(34, neck[1] + 14); lap.close()
            inked(cv, lap, (250, 250, 250), 5)
            tie = skia.Path(); tie.moveTo(-12, neck[1] + 26); tie.lineTo(12, neck[1] + 26); tie.lineTo(16, neck[1] + 120); tie.lineTo(0, neck[1] + 140); tie.lineTo(-16, neck[1] + 120); tie.close()
            inked(cv, tie, hexrgb(L.get("tie", "#C81E3A")), 4)
        if body == "apron":
            ap = skia.Path(); ap.addRRect(skia.RRect.MakeRectXY(skia.Rect(-60, neck[1] + 80, 60, hip[1] + 50), 20, 20))
            inked(cv, ap, (245, 240, 230), 6)
        if L.get("pearls"):
            for i in range(-4, 5):
                cv.drawCircle(i * 13, neck[1] + 28 + abs(i) * 3, 7, P((250, 248, 235)))
        # front arm
        if pose.get("arms") == "cross":
            self._cross(cv, sh_f, f, back=False)
        else:
            self._arm(cv, sh_f, arms[1], f, back=False, prop=pose.get("prop"))
        # head
        tilt = pose.get("tilt", 0) + math.sin(t * 1.3 + x) * 1.5
        cv.save()
        cv.translate(0, neck[1] - 95)
        cv.rotate(tilt * f)
        self._head(cv, t, f, face, mouth)
        cv.restore()
        cv.restore()
        cv.restore()

    def _cross(self, cv, sh, f, back):
        s = -1 if back else 1
        el = (sh[0] + 22 * s * f, sh[1] + 150)
        hd = (sh[0] - 120 * s * f, sh[1] + 120)
        col = shade(self.outfit, 0.82) if back else self.outfit
        limb(cv, [sh, el], col, 40)
        limb(cv, [el, hd], col, 36)
        cv.drawCircle(hd[0], hd[1], 20, P(self.skin)); cv.drawCircle(hd[0], hd[1], 20, P(INK, 6))

    def _arm(self, cv, sh, a, f, back, prop=None):
        s0, bend = a
        el = polar(sh, s0 * f, 130)
        hd = polar(el, (s0 + bend) * f, 120)
        col = shade(self.outfit, 0.82) if back else self.outfit
        limb(cv, [sh, el], col, 40)
        limb(cv, [el, hd], self.skin if self.look.get("short_sleeve") else col, 36)
        cv.drawCircle(hd[0], hd[1], 20, P(self.skin)); cv.drawCircle(hd[0], hd[1], 20, P(INK, 6))
        if prop and not back:
            self._prop(cv, prop, hd, f)

    def _prop(self, cv, prop, hd, f):
        x, y = hd
        if prop == "phone":
            r = skia.RRect.MakeRectXY(skia.Rect(x - 22, y - 60, x + 22, y + 10), 8, 8)
            cv.drawRRect(r, P((30, 30, 45))); cv.drawRRect(r, P(INK, 5))
            cv.drawRect(skia.Rect(x - 15, y - 52, x + 15, y), P((120, 200, 255)))
        elif prop == "paper":
            r = skia.Rect(x - 45, y - 80, x + 45, y + 30)
            cv.drawRect(r, P((252, 252, 248))); cv.drawRect(r, P(INK, 5))
            for i in range(4):
                cv.drawLine(x - 30, y - 60 + i * 20, x + 30, y - 60 + i * 20, P((150, 150, 160), 4))
        elif prop == "glass":
            g = skia.Path(); g.moveTo(x - 26, y - 70); g.lineTo(x + 26, y - 70); g.lineTo(x, y - 20); g.close()
            inked(cv, g, (170, 20, 60), 5); cv.drawLine(x, y - 20, x, y + 20, P(INK, 6))
        elif prop == "roses":
            cv.drawLine(x, y - 40, x, y + 30, P((40, 140, 70), 8))
            for i, dx in enumerate((-22, 0, 22)):
                cv.drawCircle(x + dx, y - 60 - (i % 2) * 16, 20, P((225, 30, 60))); cv.drawCircle(x + dx, y - 60 - (i % 2) * 16, 20, P(INK, 5))
        elif prop == "plate":
            cv.drawOval(skia.Rect(x - 60, y - 14, x + 60, y + 14), P((250, 250, 250))); cv.drawOval(skia.Rect(x - 60, y - 14, x + 60, y + 14), P(INK, 5))
        elif prop == "folder":
            r = skia.RRect.MakeRectXY(skia.Rect(x - 55, y - 90, x + 55, y + 20), 6, 6)
            cv.drawRRect(r, P((200, 30, 50))); cv.drawRRect(r, P(INK, 5))
            cv.drawRect(skia.Rect(x - 40, y - 60, x + 40, y - 40), P((250, 245, 230)))
        elif prop == "keys":
            cv.drawCircle(x, y - 30, 16, P(GOLD, 6))
            for dx in (-14, 10):
                cv.drawLine(x + dx, y - 20, x + dx + 6, y + 30, P(GOLD, 7))
        elif prop == "card":
            r = skia.RRect.MakeRectXY(skia.Rect(x - 42, y - 30, x + 42, y + 22), 6, 6)
            cv.drawRRect(r, P((20, 20, 24))); cv.drawRRect(r, P(GOLD, 4))

    def _head(self, cv, t, f, face, mouth):
        L = self.look
        R = 100
        hair = L.get("hair", "short")
        hc = self.hairc
        # back hair
        if hair == "long":
            bh = skia.Path(); bh.addRRect(skia.RRect.MakeRectXY(skia.Rect(-R - 14, -R * 0.6, R + 14, R * 1.55), 70, 70))
            inked(cv, bh, hc, 9)
        if hair == "bun":
            cv.drawCircle(-55 * f, -R - 20, 45, P(hc)); cv.drawCircle(-55 * f, -R - 20, 45, P(INK, 8))
        # neck
        cv.drawRect(skia.Rect(-26, R * 0.7, 26, R * 1.15), P(shade(self.skin, 0.85)))
        # head shape
        hp = skia.Path(); hp.addOval(skia.Rect(-R, -R * 1.05, R, R * 0.98))
        inked(cv, hp, self.skin, 9)
        # ears
        cv.drawCircle(-R * 0.92 * f, 8, 20, P(self.skin)); cv.drawCircle(-R * 0.92 * f, 8, 20, P(INK, 6))
        # rim light
        rim = P(GOLD, 6, alpha=200)
        cv.drawArc(skia.Rect(-R + 10, -R * 1.05 + 10, R - 10, R * 0.98 - 10), -60 if f > 0 else 200, 60, False, rim)
        # front hair
        fh = skia.Path()
        if hair in ("long", "bun"):
            fh.moveTo(-R - 8, 10); fh.cubicTo(-R - 10, -R * 1.3, R + 10, -R * 1.3, R + 8, 10)
            fh.cubicTo(R * 0.6, -R * 0.55, -R * 0.1 * f, -R * 0.75, -R * 0.2 * f, -R * 0.35)
            fh.cubicTo(-R * 0.5, -R * 0.6, -R * 0.9, -R * 0.4, -R - 8, 10); fh.close()
        elif hair == "slick":
            fh.moveTo(-R - 4, -5); fh.cubicTo(-R, -R * 1.35, R, -R * 1.35, R + 4, -5)
            fh.cubicTo(R * 0.7, -R * 0.8, -R * 0.7, -R * 0.65, -R - 4, -5); fh.close()
        elif hair == "short":
            fh.moveTo(-R - 4, -10); fh.cubicTo(-R, -R * 1.4, R, -R * 1.4, R + 4, -10)
            fh.lineTo(R * 0.5, -R * 0.6); fh.lineTo(R * 0.15, -R * 0.75); fh.lineTo(-R * 0.3, -R * 0.62); fh.lineTo(-R * 0.8, -R * 0.5); fh.close()
        elif hair == "gray":
            fh.moveTo(-R - 6, 0); fh.cubicTo(-R - 30, -R * 1.5, R + 30, -R * 1.5, R + 6, 0)
            fh.cubicTo(R * 0.7, -R * 0.75, -R * 0.7, -R * 0.75, -R - 6, 0); fh.close()
        if hair != "bald":
            inked(cv, fh, hc, 8)
        # face features offset toward facing direction
        ex = 22 * f
        blink = self.blinking(t)
        by = BROWS.get(face, (0, 0))
        for side in (-1, 1):
            cx = ex + side * 40
            cy = -8
            if blink or face == "cold" and False:
                cv.drawLine(cx - 18, cy, cx + 18, cy, P(INK, 7))
            else:
                ew, eh = (24, 30) if face in ("shock", "scared") else (20, 25)
                if face in ("smug", "cold", "evil"):
                    eh = 14
                if face in ("smile",):
                    cv.drawArc(skia.Rect(cx - 18, cy - 12, cx + 18, cy + 16), 200, 140, False, P(INK, 7))
                else:
                    cv.drawOval(skia.Rect(cx - ew, cy - eh, cx + ew, cy + eh), P((255, 255, 255)))
                    cv.drawOval(skia.Rect(cx - ew, cy - eh, cx + ew, cy + eh), P(INK, 5))
                    pr = 11 if face not in ("shock", "scared") else 8
                    px = cx + 6 * f
                    cv.drawCircle(px, cy + 2, min(pr, eh - 3), P(INK))
                    cv.drawCircle(px + 4, cy - 4, 4, P((255, 255, 255)))
                    if face in ("smug", "cold", "evil"):  # heavy lid
                        cv.drawLine(cx - ew - 2, cy - eh + 2, cx + ew + 2, cy - eh + 2, P(INK, 8))
            # brows (inner side is toward the nose = -side relative)
            inner = (cx - side * 18, cy - 46 + by[0])
            outer = (cx + side * 22, cy - 46 + by[1])
            cv.drawLine(*inner, *outer, P(hc if hair != "bald" else INK, 12))
        # tears / blush / sweat
        if face == "cry":
            for side in (-1, 1):
                cx = ex + side * 40
                yy = 20 + (t * 90 + side * 20) % 60
                tp = skia.Path(); tp.addOval(skia.Rect(cx - 8, yy, cx + 8, yy + 20))
                cv.drawPath(tp, P((110, 190, 255)))
        if face in ("smile", "shock") or L.get("blush"):
            for side in (-1, 1):
                cv.drawOval(skia.Rect(ex + side * 62 - 18, 30, ex + side * 62 + 18, 46), P((255, 110, 130), alpha=110))
        if face in ("scared",):
            cv.drawOval(skia.Rect(-R * 0.9 * f - 8, -60, -R * 0.9 * f + 8, -34), P((140, 210, 255)))
        if L.get("glasses"):
            for side in (-1, 1):
                cv.drawCircle(ex + side * 40, -8, 32, P(INK, 6))
            cv.drawLine(ex - 8, -10, ex + 8, -10, P(INK, 6))
        if L.get("beard"):
            bd = skia.Path(); bd.addArc(skia.Rect(-R * 0.85, -R * 0.2, R * 0.85, R * 0.98), 10, 160); bd.close()
            inked(cv, bd, hc, 6)
        # mouth
        mx, my = ex, 48
        m = max(mouth, 0)
        if face in ("shock", "scared") and m < 0.4:
            m = 0.7
        if m > 0.08:
            hgt = 6 + m * 34
            mp = skia.Path(); mp.addRRect(skia.RRect.MakeRectXY(skia.Rect(mx - 22, my - hgt / 2, mx + 22, my + hgt / 2), 18, 18))
            inked(cv, mp, (120, 25, 45), 6)
            if hgt > 18:
                cv.drawOval(skia.Rect(mx - 12, my + hgt / 2 - 12, mx + 12, my + hgt / 2 - 2), P((240, 110, 120)))
        elif face in ("smile",):
            cv.drawArc(skia.Rect(mx - 26, my - 22, mx + 26, my + 14), 20, 140, False, P(INK, 7))
        elif face in ("smug", "evil"):
            sp = skia.Path(); sp.moveTo(mx - 24, my); sp.quadTo(mx + 4, my + 8, mx + 28 * f, my - 14 * 1)
            cv.drawPath(sp, P(INK, 7))
        elif face in ("sad", "cry", "angry", "cold"):
            cv.drawArc(skia.Rect(mx - 22, my - 2, mx + 22, my + 26), 200, 140, False, P(INK, 7))
        else:
            cv.drawLine(mx - 16, my, mx + 16, my, P(INK, 7))
