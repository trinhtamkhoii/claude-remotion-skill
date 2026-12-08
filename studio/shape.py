"""Text that works in every language: Latin via plain skia, anything else (Hindi, Chinese, Arabic...) via HarfBuzz shaping in skia.textlayout."""
import functools, os, skia
from skia import textlayout as tl

D = os.path.dirname(os.path.abspath(__file__))
_tfp = tl.TypefaceFontProvider()
FAMILY = {}  # typeface uniqueID -> family name
FALLBACK = []


def register(tf, name):
    _tfp.registerTypeface(tf, name)
    FAMILY[tf.uniqueID()] = name


for path, idx, name in [("/System/Library/Fonts/Kohinoor.ttc", 4, "DEV"), ("/System/Library/Fonts/STHeiti Medium.ttc", 0, "CJK"),
                        ("/System/Library/Fonts/Supplemental/Arial Unicode.ttf", 0, "UNI")]:
    if os.path.exists(path):
        tf = skia.Typeface.MakeFromFile(path, idx) or skia.Typeface.MakeFromFile(path)
        if tf:
            register(tf, name); FALLBACK.append(name)

_coll = tl.FontCollection(); _coll.setDefaultFontManager(_tfp)
_uni = skia.Unicodes.ICU.Make()


def plain(s):
    return all(ord(c) < 0x0300 for c in s)


def _paint_key(p):
    return (p.getColor(), p.getStyle(), round(p.getStrokeWidth(), 1), p.getAlpha())


@functools.lru_cache(maxsize=4096)
def _para(s, fam, size, pk, paint_ref):
    st = tl.TextStyle(); st.setFontSize(size); st.setFontFamilies([fam] + FALLBACK)
    st.setForegroundPaint(paint_ref[0])
    ps = tl.ParagraphStyle(); ps.setTextStyle(st)
    b = tl.ParagraphBuilder.make(ps, _coll, _uni); b.pushStyle(st); b.addText(s)
    p = b.Build(); p.layout(100000)
    return p


class _Ref(tuple):  # hashable by paint key only
    def __hash__(self): return hash(self[1])
    def __eq__(self, o): return self[1] == o[1]


def _p(s, f, paint):
    fam = FAMILY.get(f.getTypeface().uniqueID(), FALLBACK[0] if FALLBACK else "")
    pk = _paint_key(paint)
    return _para(s, fam, float(f.getSize()), pk, _Ref((paint, pk)))


_measure_paint = skia.Paint(Color=skia.ColorBLACK)


def mt(s, f):
    if plain(s):
        return f.measureText(s)
    return _p(s, f, _measure_paint).MaxIntrinsicWidth


def ds(cv, s, x, y, f, paint):
    if plain(s):
        cv.drawString(s, x, y, f, paint); return
    p = _p(s, f, paint)
    p.paint(cv, x, y - p.AlphabeticBaseline)
