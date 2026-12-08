"""Check an episode script against what the renderer supports. Usage: python3 validate.py file.json [...]"""
import json, sys
FACES = {"calm", "smile", "shock", "scared", "smug", "cold", "evil", "cry", "sad", "angry"}
ARMS = {"down", "point", "cross", "up", "hips", "phone", "give", "slap", "face", "beg", "shrug", "fist"}
POSES = {"stand", "kneel", "sit_floor"}
PROPS = {"phone", "paper", "glass", "roses", "plate", "folder"}
SCENES = {"dining", "living", "office", "street", "wedding", "hospital", "boardroom", "bank", "mansion"}
FX = {"punch", "shake", "flash", "slap", "boom", "whoosh", "scratch", "buzz", "ping", "riser"}
HAIR = {"bun", "gray", "long", "short", "slick"}
BODY = {"apron", "dress", "suit"}
VOICES = set("af_alloy af_aoede af_bella af_heart af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis".split())
def check(path):
    e = []; d = json.load(open(path))
    for k in ("series", "ep", "cast", "hook", "lines", "vote"):
        if k not in d: e.append(f"missing {k}")
    cast = d.get("cast", {})
    if "NARRATOR" not in cast: e.append("cast needs NARRATOR")
    for n, c in cast.items():
        if c.get("voice") not in VOICES: e.append(f"{n}: bad voice {c.get('voice')}")
        L = c.get("look", {})
        if L.get("hair") and L["hair"] not in HAIR: e.append(f"{n}: bad hair")
        if L.get("body") and L["body"] not in BODY: e.append(f"{n}: bad body")
    who_ok = set(cast) | {c + "_VO" for c in cast}
    def pose(p, where):
        if p.get("face") and p["face"] not in FACES: e.append(f"{where}: bad face {p['face']}")
        if p.get("arms") and p["arms"] not in ARMS: e.append(f"{where}: bad arms {p['arms']}")
        if p.get("pose") and p["pose"] not in POSES: e.append(f"{where}: bad pose {p['pose']}")
        if p.get("prop") and p["prop"] not in PROPS: e.append(f"{where}: bad prop {p['prop']}")
        if p.get("facing") not in (None, 1, -1): e.append(f"{where}: facing must be 1/-1")
    items = [("hook", d.get("hook", {}))] + [(f"line {i}", l) for i, l in enumerate(d.get("lines", []))]
    if items[0][1].get("scene") not in SCENES: e.append("hook: bad/missing scene")
    if not items[1:] or items[1][1].get("scene") not in SCENES: e.append("line 0 must set a scene")
    words = 0
    for where, l in items:
        if l.get("who") not in who_ok: e.append(f"{where}: bad who {l.get('who')}")
        if l.get("scene") and l["scene"] not in SCENES: e.append(f"{where}: bad scene")
        for f in l.get("fx", []):
            if f not in FX: e.append(f"{where}: bad fx {f}")
        for p in l.get("stage", []):
            if p.get("c") not in cast: e.append(f"{where}: stage char {p.get('c')} not in cast")
            if not (60 <= p.get("x", 0) <= 1020): e.append(f"{where}: x out of 60..1020")
            pose(p, where)
        for c, p in l.get("set", {}).items():
            if c not in cast: e.append(f"{where}: set char {c} not in cast")
            pose(p, where)
        if l.get("focus") and l["focus"] not in cast: e.append(f"{where}: bad focus")
        words += len(l.get("text", "").split())
    if not d.get("hook", {}).get("headline") or len(d["hook"]["headline"]) != 4: e.append("hook.headline needs 4 lines")
    v = d.get("vote", {})
    for k in ("say", "q", "a", "b"):
        if not v.get(k): e.append(f"vote.{k} missing")
    if not (70 <= words <= 170): e.append(f"spoken words {words}: aim 90-150 (45-65s)")
    return e
bad = 0
for p in sys.argv[1:]:
    errs = check(p); bad += bool(errs)
    print(("OK   " if not errs else "FAIL ") + p + ("" if not errs else "\n  - " + "\n  - ".join(errs)))
sys.exit(1 if bad else 0)
