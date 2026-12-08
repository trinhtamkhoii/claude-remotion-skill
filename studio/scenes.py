"""Backgrounds in the Neon Ink style: gradient walls, simplified furniture, warm practical lights, parallax."""
import math, os
import skia
from rig import P, INK, GOLD, GROUND, W, H, hexrgb, inked, shade


_TF = skia.Typeface.MakeFromFile(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts/Poppins-ExtraBold.ttf"))


def sfont(size):
    return skia.Font(_TF, size)


def grad(cv, rect, top, bot):
    p = skia.Paint(Shader=skia.GradientShader.MakeLinear(
        [skia.Point(0, rect.top()), skia.Point(0, rect.bottom())], [skia.Color(*top), skia.Color(*bot)]))
    cv.drawRect(rect, p)


def glow(cv, x, y, r, rgb, a=120):
    p = skia.Paint(AntiAlias=True, Shader=skia.GradientShader.MakeRadial(
        skia.Point(x, y), r, [skia.ColorSetARGB(a, *rgb), skia.ColorSetARGB(0, *rgb)]))
    cv.drawCircle(x, y, r, p)


def floor(cv, top, bot, lines=None):
    grad(cv, skia.Rect(-600, GROUND - 40, W + 600, H + 400), top, bot)
    if lines:
        for i in range(-12, 24):
            x = i * 110
            cv.drawLine(x, GROUND - 40, x + (x - W / 2) * 1.6, H + 400, P(lines, 3, alpha=60))
    cv.drawLine(-600, GROUND - 40, W + 600, GROUND - 40, P(INK, 8))


def window_night(cv, x, y, w, h, t):
    r = skia.RRect.MakeRectXY(skia.Rect(x, y, x + w, y + h), 14, 14)
    cv.save(); cv.clipRRect(r, doAntiAlias=True)
    grad(cv, skia.Rect(x, y, x + w, y + h), (20, 24, 60), (60, 40, 110))
    for i in range(14):  # snow
        sx = x + (i * 53 + t * 30) % w
        sy = y + (i * 97 + t * 60) % h
        cv.drawCircle(sx, sy, 4, P((255, 255, 255), alpha=200))
    cv.restore()
    cv.drawRRect(r, P(INK, 10))
    cv.drawLine(x + w / 2, y, x + w / 2, y + h, P(INK, 8)); cv.drawLine(x, y + h / 2, x + w, y + h / 2, P(INK, 8))


def dining(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (92, 26, 44), (46, 14, 30))
    cv.save(); cv.translate(par * 0.3, 0)
    # wallpaper stripes
    for i in range(-8, 20):
        cv.drawRect(skia.Rect(i * 120, -400, i * 120 + 50, GROUND - 40), P((255, 255, 255), alpha=10))
    window_night(cv, 90, 420, 300, 420, t)
    # christmas tree
    tx, ty = 880, GROUND - 40
    for k, (wd, y0) in enumerate(((260, 0), (210, -170), (150, -320))):
        tp = skia.Path(); tp.moveTo(tx - wd, ty + y0 - 10); tp.lineTo(tx + wd, ty + y0 - 10); tp.lineTo(tx, ty + y0 - 260); tp.close()
        inked(cv, tp, (30, 120, 80) if k % 2 == 0 else (24, 105, 70), 8)
    for i in range(16):
        bx = tx + math.sin(i * 2.3) * (180 - i * 9); by = ty - 40 - i * 32
        on = (math.sin(t * 4 + i) > 0)
        col = [(255, 200, 80), (255, 80, 110), (110, 200, 255)][i % 3]
        glow(cv, bx, by, 34, col, 140 if on else 40)
        cv.drawCircle(bx, by, 10, P(col))
    star = skia.Path()
    for i in range(10):
        a = i * math.pi / 5; r = 40 if i % 2 == 0 else 17
        (star.moveTo if i == 0 else star.lineTo)(tx + math.sin(a) * r, ty - 600 - math.cos(a) * r)
    star.close(); glow(cv, tx, ty - 600, 120, (255, 210, 90), 110); inked(cv, star, (255, 205, 70), 6)
    # chandelier glow
    glow(cv, 540, 260, 520, (255, 190, 120), 70)
    cv.drawLine(540, -400, 540, 200, P(INK, 6))
    cv.drawOval(skia.Rect(440, 190, 640, 260), P((255, 210, 120))); cv.drawOval(skia.Rect(440, 190, 640, 260), P(INK, 7))
    cv.restore()
    floor(cv, (70, 40, 40), (35, 20, 25), (120, 80, 70))
    # dining table (behind characters standing)
    cv.save(); cv.translate(par * 0.6, 0)
    top = skia.RRect.MakeRectXY(skia.Rect(250, GROUND - 330, 830, GROUND - 290), 12, 12)
    cloth = skia.Path(); cloth.addRect(skia.Rect(260, GROUND - 300, 820, GROUND - 160))
    inked(cv, cloth, (240, 236, 225), 7)
    cv.drawRRect(top, P((120, 60, 40))); cv.drawRRect(top, P(INK, 7))
    for x in (330, 470, 610, 750):
        cv.drawOval(skia.Rect(x - 40, GROUND - 345, x + 40, GROUND - 322), P((250, 250, 250))); cv.drawOval(skia.Rect(x - 40, GROUND - 345, x + 40, GROUND - 322), P(INK, 4))
    # turkey
    tk = skia.Path(); tk.addOval(skia.Rect(500, GROUND - 420, 600, GROUND - 335)); inked(cv, tk, (190, 110, 50), 6)
    for x in (420, 680):
        cv.drawRect(skia.Rect(x - 7, GROUND - 420, x + 7, GROUND - 335), P((250, 245, 230))); glow(cv, x, GROUND - 435, 50, (255, 200, 100), 160)
        cv.drawOval(skia.Rect(x - 7, GROUND - 452, x + 7, GROUND - 424), P((255, 210, 90)))
    cv.restore()


def living(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (40, 44, 78), (24, 24, 48))
    cv.save(); cv.translate(par * 0.3, 0)
    window_night(cv, 640, 380, 340, 480, t)
    # framed portraits
    for x, y in ((120, 480), (330, 560)):
        cv.drawRect(skia.Rect(x, y, x + 150, y + 190), P((200, 170, 90))); cv.drawRect(skia.Rect(x + 16, y + 16, x + 134, y + 174), P((70, 60, 90)))
        cv.drawRect(skia.Rect(x, y, x + 150, y + 190), P(INK, 7))
    glow(cv, 200, 900, 380, (255, 180, 120), 60)
    cv.restore()
    floor(cv, (60, 50, 70), (30, 26, 40))
    cv.save(); cv.translate(par * 0.6, 0)
    sofa = skia.Path(); sofa.addRRect(skia.RRect.MakeRectXY(skia.Rect(-40, GROUND - 330, 420, GROUND - 100), 50, 50))
    inked(cv, sofa, (120, 60, 140), 8)
    cv.restore()


def office(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (18, 26, 48), (10, 14, 30))
    cv.save(); cv.translate(par * 0.25, 0)
    # skyline window wall
    cv.drawRect(skia.Rect(-100, 200, W + 100, GROUND - 60), P((14, 20, 50)))
    for i in range(14):
        bx = -100 + i * 95; bh = 300 + (i * 137) % 500
        cv.drawRect(skia.Rect(bx, GROUND - 60 - bh, bx + 80, GROUND - 60), P((28, 36, 80)))
        for j in range(int(bh / 50)):
            if (i * 7 + j * 3) % 4:
                cv.drawRect(skia.Rect(bx + 14, GROUND - 90 - bh + j * 50 + 40, bx + 30, GROUND - 76 - bh + j * 50 + 40), P((255, 210, 120), alpha=170))
    for x in range(-100, W + 200, 270):
        cv.drawLine(x, 200, x, GROUND - 60, P(INK, 10))
    cv.restore()
    floor(cv, (40, 46, 70), (16, 18, 32), (90, 100, 150))
    cv.save(); cv.translate(par * 0.6, 0)
    desk = skia.Path(); desk.addRRect(skia.RRect.MakeRectXY(skia.Rect(560, GROUND - 300, 1100, GROUND - 40), 16, 16))
    inked(cv, desk, (34, 30, 44), 8)
    cv.drawLine(580, GROUND - 300, 1080, GROUND - 300, P(GOLD, 6))
    cv.restore()


def street(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (14, 12, 40), (60, 26, 80))
    cv.save(); cv.translate(par * 0.2, 0)
    cv.drawCircle(820, 340, 90, P((255, 240, 210))); glow(cv, 820, 340, 300, (255, 220, 180), 60)
    for i in range(12):
        bx = -200 + i * 140; bh = 500 + (i * 211) % 600
        cv.drawRect(skia.Rect(bx, GROUND - bh, bx + 130, GROUND), P((30, 22, 60)))
    cv.restore()
    floor(cv, (40, 36, 60), (20, 18, 32))
    glow(cv, 150, GROUND - 600, 300, (255, 200, 120), 90)
    cv.drawLine(150, GROUND - 40, 150, GROUND - 600, P(INK, 14))


def wedding(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (250, 236, 240), (230, 200, 214))
    cv.save(); cv.translate(par * 0.3, 0)
    for x in (60, 1020):
        cv.drawRect(skia.Rect(x - 40, 100, x + 40, GROUND - 40), P((255, 255, 255))); cv.drawRect(skia.Rect(x - 40, 100, x + 40, GROUND - 40), P(INK, 8))
    arch = skia.Path(); arch.addArc(skia.Rect(200, 300, 880, 1100), 180, 180)
    cv.drawPath(arch, P((255, 160, 190), 40)); cv.drawPath(arch, P(INK, 6))
    for i in range(14):
        a = math.pi + i * math.pi / 13
        cv.drawCircle(540 + math.cos(a) * 340, 700 + math.sin(a) * 400, 26, P((255, 110, 150)))
    # big screen
    scr = skia.RRect.MakeRectXY(skia.Rect(330, 420, 750, 680), 12, 12)
    cv.drawRRect(scr, P((20, 20, 30))); cv.drawRRect(scr, P(INK, 8))
    cv.restore()
    floor(cv, (240, 225, 230), (200, 180, 190))


def hospital(cv, t, par):
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (200, 230, 236), (150, 190, 200))
    floor(cv, (180, 200, 205), (130, 150, 160))
    bed = skia.Path(); bed.addRRect(skia.RRect.MakeRectXY(skia.Rect(80, GROUND - 260, 620, GROUND - 120), 20, 20))
    inked(cv, bed, (250, 250, 255), 8)


SCENES = {"dining": dining, "living": living, "office": office, "street": street, "wedding": wedding, "hospital": hospital}


def boardroom(cv, t, par):
    """Carter Group boardroom at night: glass wall skyline, long table, falling-stock screen."""
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (22, 20, 40), (12, 10, 26))
    cv.save(); cv.translate(par * 0.25, 0)
    # glass wall + skyline
    cv.drawRect(skia.Rect(-200, 150, W + 200, GROUND - 60), P((16, 18, 46)))
    for i in range(16):
        bx = -200 + i * 100; bh = 260 + (i * 173) % 520
        cv.drawRect(skia.Rect(bx, GROUND - 60 - bh, bx + 84, GROUND - 60), P((30, 30, 70)))
        for j in range(int(bh / 46)):
            if (i * 5 + j * 7) % 3:
                cv.drawRect(skia.Rect(bx + 16, GROUND - 60 - bh + j * 46 + 18, bx + 30, GROUND - 60 - bh + j * 46 + 32), P((140, 200, 255), alpha=120))
    for x in range(-200, W + 300, 240):
        cv.drawLine(x, 150, x, GROUND - 60, P(INK, 10))
    cv.drawLine(-200, 150, W + 200, 150, P(INK, 12))
    # wall screen with crashing stock chart
    sx0, sy0, sx1, sy1 = 300, 440, 780, 720
    scr = skia.RRect.MakeRectXY(skia.Rect(sx0, sy0, sx1, sy1), 16, 16)
    glow(cv, (sx0 + sx1) / 2, (sy0 + sy1) / 2, 380, (255, 60, 90), 60 + int(30 * math.sin(t * 5)))
    cv.drawRRect(scr, P((14, 12, 22))); cv.drawRRect(scr, P(INK, 10))
    for i in range(1, 4):
        cv.drawLine(sx0 + 20, sy0 + i * 80, sx1 - 20, sy0 + i * 80, P((60, 60, 90), 2))
    pts = [(sx0 + 30 + i * 42, sy0 + 80 + (i ** 1.5) * 6 + 14 * math.sin(i * 1.7)) for i in range(11)]
    path = skia.Path(); path.moveTo(*pts[0])
    for pp in pts[1:]:
        path.lineTo(*pp)
    cv.drawPath(path, P((255, 70, 100), 9))
    ar = skia.Path(); lx, ly = pts[-1]; ar.moveTo(lx - 22, ly - 22); ar.lineTo(lx + 18, ly + 14); ar.lineTo(lx - 26, ly + 18); ar.close()
    cv.drawPath(ar, P((255, 70, 100)))
    # company logo plate
    f = sfont(30)
    cv.drawString("CARTER GROUP", sx0 + 24, sy0 + 44, f, P(GOLD))
    cv.drawString("-38%", sx1 - 24 - f.measureText("-38%"), sy0 + 44, f, P((255, 70, 100)))
    glow(cv, 540, 120, 520, (180, 200, 255), 40)
    cv.restore()
    floor(cv, (44, 40, 66), (18, 16, 30), (80, 80, 130))
    # long table (in front of wall, behind characters)
    cv.save(); cv.translate(par * 0.6, 0)
    for x in (170, 370, 710, 910):  # chair backs
        ch = skia.Path(); ch.addRRect(skia.RRect.MakeRectXY(skia.Rect(x - 60, GROUND - 470, x + 60, GROUND - 280), 30, 30))
        inked(cv, ch, (36, 32, 50), 7)
    head = skia.Path(); head.addRRect(skia.RRect.MakeRectXY(skia.Rect(470, GROUND - 560, 610, GROUND - 280), 40, 40))
    inked(cv, head, (120, 24, 44), 8)  # big red owner chair
    cv.drawLine(490, GROUND - 530, 590, GROUND - 530, P(GOLD, 6))
    top = skia.Path(); top.moveTo(40, GROUND - 300); top.lineTo(1040, GROUND - 300); top.lineTo(1100, GROUND - 230); top.lineTo(-20, GROUND - 230); top.close()
    inked(cv, top, (58, 44, 40), 8)
    cv.drawLine(60, GROUND - 292, 1020, GROUND - 292, P((255, 255, 255), 3, alpha=60))
    for x in (200, 420, 660, 880):
        cv.drawRect(skia.Rect(x - 40, GROUND - 318, x + 40, GROUND - 302), P((245, 245, 240)))
        cv.drawRect(skia.Rect(x - 40, GROUND - 318, x + 40, GROUND - 302), P(INK, 4))
    cv.restore()


def bank(cv, t, par):
    """Marble bank hall: columns, teller window, red DECLINED terminal."""
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (232, 222, 206), (196, 182, 162))
    cv.save(); cv.translate(par * 0.3, 0)
    # marble veins
    for i in range(9):
        y0 = 120 + i * 140
        vp = skia.Path(); vp.moveTo(-200, y0)
        for k in range(1, 8):
            vp.lineTo(-200 + k * 220, y0 + 40 * math.sin(k * 1.9 + i))
        cv.drawPath(vp, P((170, 150, 130), 3, alpha=90))
    for x in (60, 1020):
        col = skia.Path(); col.addRect(skia.Rect(x - 70, 80, x + 70, GROUND - 40))
        inked(cv, col, (244, 238, 226), 9)
        for k in (-35, 0, 35):
            cv.drawLine(x + k, 120, x + k, GROUND - 80, P((200, 190, 172), 5))
        cap = skia.Path(); cap.addRect(skia.Rect(x - 95, 60, x + 95, 120)); inked(cv, cap, (230, 222, 205), 8)
    # bank sign
    sg = skia.RRect.MakeRectXY(skia.Rect(250, 560, 830, 660), 14, 14)
    cv.drawRRect(sg, P((30, 50, 90))); cv.drawRRect(sg, P(INK, 8))
    f = sfont(56)
    w = f.measureText("FIRST CITY BANK"); cv.drawString("FIRST CITY BANK", 540 - w / 2, 632, f, P(GOLD))
    glow(cv, 540, 300, 560, (255, 240, 200), 70)
    cv.restore()
    floor(cv, (210, 198, 180), (150, 136, 118), (180, 160, 140))
    # teller counter + glass
    cv.save(); cv.translate(par * 0.6, 0)
    gl = skia.Rect(140, GROUND - 760, 940, GROUND - 330)
    cv.drawRect(gl, P((180, 220, 240), alpha=70)); cv.drawRect(gl, P(INK, 8))
    for x in (406, 672):
        cv.drawLine(x, GROUND - 760, x, GROUND - 330, P(INK, 7))
    cv.drawLine(180, GROUND - 720, 300, GROUND - 600, P((255, 255, 255), 6, alpha=140))
    ctr = skia.Path(); ctr.addRect(skia.Rect(80, GROUND - 330, 1000, GROUND - 150))
    inked(cv, ctr, (110, 70, 50), 9)
    cv.drawLine(80, GROUND - 330, 1000, GROUND - 330, P(GOLD, 8))
    # card terminal flashing DECLINED
    term = skia.RRect.MakeRectXY(skia.Rect(760, GROUND - 440, 900, GROUND - 330), 12, 12)
    cv.drawRRect(term, P((30, 30, 40))); cv.drawRRect(term, P(INK, 6))
    on = math.sin(t * 9) > -0.3
    cv.drawRect(skia.Rect(775, GROUND - 425, 885, GROUND - 375), P((255, 50, 70) if on else (90, 20, 30)))
    if on:
        glow(cv, 830, GROUND - 400, 120, (255, 50, 70), 110)
    ft = sfont(24)
    w = ft.measureText("DECLINED"); cv.drawString("DECLINED", 830 - w / 2, GROUND - 392, ft, P((255, 255, 255)))
    cv.restore()


def mansion(cv, t, par):
    """Carter mansion foyer at night: staircase, chandelier, front door."""
    grad(cv, skia.Rect(-600, -400, W + 600, GROUND), (70, 40, 60), (34, 20, 34))
    cv.save(); cv.translate(par * 0.3, 0)
    # staircase
    for i in range(9):
        st = skia.Path(); st.addRect(skia.Rect(620 + i * 40, GROUND - 60 - i * 90, W + 300, GROUND - 40 - i * 90 + 90))
        inked(cv, st, (110, 60, 60) if i % 2 else (96, 52, 54), 6)
    for i in range(0, 9, 2):  # banister posts on the steps
        px = 640 + i * 40; py = GROUND - 60 - i * 90
        cv.drawLine(px, py, px, py - 120, P((200, 160, 90), 10))
    # family portrait on the wall
    fr = skia.Rect(430, 520, 600, 730)
    cv.drawRect(fr, P((200, 170, 90))); cv.drawRect(skia.Rect(446, 536, 584, 714), P((80, 50, 80))); cv.drawRect(fr, P(INK, 8))
    # door
    dr = skia.RRect.MakeRectXY(skia.Rect(90, 560, 400, GROUND - 40), 150, 150)
    cv.drawRRect(dr, P((60, 30, 26))); cv.drawRRect(dr, P(INK, 10))
    cv.drawLine(245, 620, 245, GROUND - 40, P(INK, 7))
    cv.drawCircle(225, 1050, 12, P(GOLD)); cv.drawCircle(265, 1050, 12, P(GOLD))
    # chandelier
    glow(cv, 540, 260, 520, (255, 200, 130), 80)
    cv.drawLine(540, -400, 540, 180, P(INK, 6))
    for k in range(-3, 4):
        cv.drawCircle(540 + k * 40, 220 + abs(k) * 12, 12, P((255, 230, 160)))
    cv.drawOval(skia.Rect(400, 200, 680, 260), P(INK, 6))
    cv.restore()
    floor(cv, (90, 70, 70), (40, 30, 34), (140, 110, 100))


SCENES.update({"boardroom": boardroom, "bank": bank, "mansion": mansion})
