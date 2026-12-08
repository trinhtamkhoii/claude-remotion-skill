"""Render every series script, compress for the web, make posters, and write the feed catalog + paid-media map.
Usage: python3 publish.py [--render-only] [series-id ...]
Free episodes (n <= FREE) go to public/feed/v/<sid>/; paid ones get an unguessable name and are only reachable via /api/play.
"""
import json, os, re, secrets, subprocess, sys, glob
from concurrent.futures import ThreadPoolExecutor
D = os.path.dirname(os.path.abspath(__file__))
import shutil
ROOT = os.path.abspath(os.path.join(D, ".."))  # repo root
PY = os.environ.get("PYTHON") or sys.executable
FF = os.environ.get("FFMPEG") or shutil.which("ffmpeg") or "ffmpeg"
APP = os.path.join(ROOT, "askfirst")
RAW = os.environ.get("RENDER_OUT") or os.path.join(D, "out")  # temporary: delete after uploading
FREE = 3
META = json.load(open(os.path.join(D, "series_meta.json")))  # id -> {title, blurb, tags, rating}
TOK = os.path.join(D, "series_tokens.json")
tokens = json.load(open(TOK)) if os.path.exists(TOK) else {}

def eps(sid):
    out = {}
    for f in sorted(glob.glob(os.path.join(D, "series", sid, "ep*.json"))):
        m = re.match(r"ep(\d+)([ab]?)\.json", os.path.basename(f))
        if m: out.setdefault(int(m.group(1)), {})[m.group(2) or "a"] = f
    return out

def render(job):
    src, raw = job
    if os.path.exists(raw) and os.path.getmtime(raw) > os.path.getmtime(src):
        return raw, "cached"
    os.makedirs(os.path.dirname(raw), exist_ok=True)
    tmp = raw[:-4] + ".part.mp4"
    r = subprocess.run([PY, "render.py", src, tmp], cwd=D, capture_output=True, text=True)
    if r.returncode == 0: os.replace(tmp, raw)
    return raw, ("ok" if r.returncode == 0 else "FAIL " + r.stderr[-400:])

def web(raw, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(raw): return
    subprocess.run([FF, "-y", "-loglevel", "error", "-i", raw, "-vf", "scale=720:1280", "-c:v", "libx264", "-preset", "slow",
                    "-b:v", "430k", "-maxrate", "700k", "-bufsize", "1400k", "-profile:v", "high", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-movflags", "+faststart", out], check=True)

def poster(raw, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(raw): return
    subprocess.run([FF, "-y", "-loglevel", "error", "-ss", "1.6", "-i", raw, "-frames:v", "1", "-vf", "scale=540:960", "-q:v", "5", out], check=True)

def title_of(f):
    d = json.load(open(f))
    h = d.get("hook", {}).get("headline") or []
    t = " ".join(x.replace("*", "") for x in h[:2]).title() if h else f"Episode {d.get('ep')}"
    return t, d.get("vote", {})

def main():
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    sids = only or [s for s in META if os.path.isdir(os.path.join(D, "series", s))]
    jobs = []
    for sid in sids:
        for n, br in eps(sid).items():
            for b, f in br.items():
                jobs.append((f, os.path.join(RAW, sid, f"ep{n:02d}{b}.mp4")))
    if "--no-render" in sys.argv: jobs = []
    with ThreadPoolExecutor(int(os.environ.get("RENDER_JOBS", "1"))) as ex:
        for raw, st in ex.map(render, jobs):
            print(st[:200], os.path.relpath(raw, ROOT), flush=True)
    if "--render-only" in sys.argv: return
    cat_path = os.path.join(APP, "public/feed/catalog.json")
    cat = json.load(open(cat_path)); series = {s["id"]: s for s in cat["series"]}
    media = {}
    mpath = os.path.join(APP, "lib/media.json")
    if os.path.exists(mpath): media = json.load(open(mpath))
    for sid in sids:
        meta = META[sid]; out_eps = []
        for n, br in sorted(eps(sid).items()):
            ep = {"n": n}
            for b, f in sorted(br.items()):
                raw = os.path.join(RAW, sid, f"ep{n:02d}{b}.mp4")
                if not os.path.exists(raw): continue
                pimg = f"/feed/p/{sid}/ep{n:02d}{b}.jpg"; poster(raw, APP + "/public" + pimg)
                if n <= FREE:
                    url = f"/feed/v/{sid}/ep{n:02d}{b}.mp4"
                else:
                    t = tokens.setdefault(f"{sid}:{n}:{b}", secrets.token_hex(12))
                    url = f"/feed/v/x/{t}.mp4"; media[f"{sid}:{n}:{b}"] = url
                web(raw, APP + "/public" + url)
                title, vote = title_of(f)
                v = {"poster": pimg, "title": title}
                if n <= FREE: v["src"] = url
                ep.setdefault("br", {})[b] = v
                if vote: ep["poll"] = {"id": f"{sid}-{n}", "q": vote.get("q"), "a": vote.get("a"), "b": vote.get("b")}
            if ep.get("br"):
                first = ep["br"].get("a") or next(iter(ep["br"].values()))
                ep["title"] = first["title"]; ep["poster"] = first["poster"]
                if "src" in first: ep["src"] = first["src"]
                out_eps.append(ep)
        if not out_eps: continue
        s = series.get(sid, {"id": sid})
        e1 = json.load(open(eps(sid)[min(eps(sid))].get("a") or next(iter(eps(sid)[min(eps(sid))].values()))))
        cast = [c.title() for c in e1.get("cast", {}) if c != "NARRATOR"]
        s.update({"cast": cast, "title": meta["title"], "blurb": meta["blurb"], "rating": meta.get("rating", "13+"), "tags": meta["tags"],
                  "poster": out_eps[0]["poster"], "episodes": out_eps})
        s.pop("next", None)
        series[sid] = s
    order = [s for s in META if s in series] + [s for s in series if s not in META]
    cat["series"] = [series[s] for s in order]
    cat["version"] = 2
    json.dump(cat, open(cat_path, "w"), indent=1)
    json.dump(media, open(mpath, "w"), indent=1)
    json.dump(tokens, open(TOK, "w"), indent=1)
    print("catalog:", {s["id"]: len(s["episodes"]) for s in cat["series"]})

if __name__ == "__main__":
    main()
