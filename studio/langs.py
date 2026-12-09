"""Translate each written reel into our launch languages (Claude Haiku, ~$0.002 per language).

python langs.py drafts [--langs es,pt,...]
Reads drafts/<slug>/{reel,ep1,a,b,poll,post}.json, writes drafts/<slug>/<lang>/ with the same files,
voices swapped to native speakers. Uses ANTHROPIC_API_KEY if set, else askfirst.now's translate endpoint.
"""
import os, sys, json, glob, argparse, urllib.request, hashlib

LANGS = ["es", "pt", "ja", "ko", "de", "fr", "th", "id", "vi"]
NAMES = {"es": "Latin American Spanish", "pt": "Brazilian Portuguese", "ja": "Japanese", "ko": "Korean", "de": "German",
         "fr": "French", "th": "Thai", "id": "Indonesian", "vi": "Vietnamese"}
# Kokoro (free, on the runner) where it speaks the language; Gemini voices ("g:Name") elsewhere.
KOKORO = {"es": (["ef_dora"], ["em_alex", "em_santa"]), "pt": (["pf_dora"], ["pm_alex", "pm_santa"]),
          "fr": (["ff_siwis"], ["am_adam@fr-fr", "am_onyx@fr-fr"]),
}  # Kokoro Japanese reads kanji badly (tested): Gemini instead
GEMINI = (["g:Leda", "g:Aoede", "g:Despina", "g:Achernar"], ["g:Orus", "g:Charon", "g:Algenib", "g:Puck"])
UI = {"credit": "Animated original story · AI voice", "option": "OPTION", "comment": "COMMENT  A  OR  B",
      "votes": "Most votes = Part 2", "bank": "MY BANK ACCOUNT", "bday": "HAPPY BIRTHDAY", "watch": "WATCH NOW"}
FILES = ("reel", "ep1", "a", "b")


def voice_for(v, lang):
    """Same character -> same native voice; gender from Kokoro's name (af_/am_...)."""
    base = v.split("+")[0].split("@")[0]
    fem, male = KOKORO.get(lang, GEMINI)
    pool = fem if (len(base) > 1 and base[1] == "f") else male
    return pool[int(hashlib.md5(base.encode()).hexdigest(), 16) % len(pool)]


def texts(doc, put=None):
    """Walk every viewer-facing string. With put, replace each from put[key]."""
    out = {}

    def f(obj, key, path):
        if key in obj and isinstance(obj[key], str):
            if put is None:
                out[path] = obj[key]
            elif path in put:
                obj[key] = put[path]
    for n, sh in enumerate(doc.get("shots", [])):
        for k in ("line", "say"):
            f(sh, k, f"{n}.{k}")
        if "opt" in sh:
            f(sh["opt"], "txt", f"{n}.opt")
        for k in ("a", "b", "q", "top", "sub"):
            if "cta" in sh:
                f(sh["cta"], k, f"{n}.cta.{k}")
        for m, fx in enumerate(sh.get("fx", [])):
            if fx.get("k") in ("bubble", "stamp"):
                f(fx, "txt", f"{n}.fx{m}")
            if fx.get("k") == "meter":  # counter labels (DAYS LEFT...); values stay
                for q, it in enumerate(fx.get("items", [])):
                    key = f"{n}.fx{m}.{q}"
                    if put is None:
                        out[key] = it[0]
                    elif key in put:
                        it[0] = put[key]
    return out


def ask(lang, strings):
    if os.environ.get("ANTHROPIC_API_KEY"):
        import anthropic
        rules = (f"Translate every value of the JSON object into natural, spoken {NAMES[lang]} for a dramatic 1-minute cartoon reel. Keep each key. "
                 "Short and punchy; keep *word* and ~word~ markers around the matching word, '|' breaks and emoji; capitals stay capitals; "
                 "askfirst.now never changes. For Japanese and Thai put a space between short phrases. Reply with the JSON object only.")
        m = anthropic.Anthropic().messages.create(model="claude-haiku-5-5", max_tokens=16000, system=rules,
                                                  messages=[{"role": "user", "content": json.dumps(strings, ensure_ascii=False)}])
        t = "".join(b.text for b in m.content if b.type == "text")
        return json.loads(t[t.index("{"): t.rindex("}") + 1])
    site = os.environ.get("ASKFIRST_URL", "https://askfirst.now")
    body = json.dumps({"task": "translate", "lang": lang, "strings": strings}).encode()
    req = urllib.request.Request(site + "/api/studio/write", data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())["strings"]


def one(d, lang):
    docs = {k: json.load(open(os.path.join(d, k + ".json"))) for k in FILES}
    poll = json.load(open(os.path.join(d, "poll.json"))); post = json.load(open(os.path.join(d, "post.json")))
    flat = {f"{k}:{p}": t for k in FILES for p, t in texts(docs[k]).items()}
    flat.update({f"poll:{k}": v for k, v in poll.items()})
    flat.update({f"post:{k}": v for k, v in post.items() if k != "side"})
    flat.update({f"ui:{k}": v for k, v in UI.items()})
    tr = ask(lang, flat)
    missing = [k for k in flat if k not in tr]
    if len(missing) > len(flat) // 10:
        raise RuntimeError(f"{lang}: {len(missing)} strings missing")
    o = os.path.join(d, lang); os.makedirs(o, exist_ok=True)
    ui = {k: tr.get("ui:" + k, v) for k, v in UI.items()}
    for k, doc in docs.items():
        texts(doc, {p.split(":", 1)[1]: v for p, v in tr.items() if p.startswith(k + ":")})
        doc["lang"] = lang; doc["ui"] = ui
        doc["voice"] = voice_for(doc.get("voice", "af_heart"), lang)
        for sh in doc["shots"]:
            if "voice" in sh:
                sh["voice"] = voice_for(sh["voice"], lang)
        json.dump(doc, open(os.path.join(o, k + ".json"), "w"), indent=1, ensure_ascii=False)
    json.dump({k: tr.get("poll:" + k, v) for k, v in poll.items()}, open(os.path.join(o, "poll.json"), "w"), ensure_ascii=False)
    json.dump({k: tr.get("post:" + k, v) for k, v in post.items()},
              open(os.path.join(o, "post.json"), "w"), indent=1, ensure_ascii=False)
    print(" ", lang, "ok", f"({len(flat) - len(missing)}/{len(flat)} strings)")


def package(src, out, lang, slug):
    """post.txt for the founder + entry.json, the catalog entry for askfirst.now (files already named for /feed/v and /feed/p)."""
    post = json.load(open(os.path.join(src, "post.json"))); poll = json.load(open(os.path.join(src, "poll.json")))
    sid = slug if lang == "en" else f"{slug}-{lang}"
    link = "https://askfirst.now/" + ("" if lang == "en" else f"?lang={lang}")
    open(os.path.join(out, "post.txt"), "w").write(
        f"{post['title']}  [{lang}]\n\nINSTAGRAM caption:\n{post['caption_ig']}\n\nYOUTUBE title:\n{post['caption_yt']}\n\n"
        f"PINNED comment:\n{post['pinned']}\n\nLink in bio for this language: {link}\n\n"
        "Before posting: founder approves, then Claude uploads site/ so both endings are live.\n")
    v = lambda k: {"src": f"/feed/v/{sid}-{k}.mp4", "poster": f"/feed/p/{sid}-{k}.jpg"}
    entry = {"id": sid, "lang": lang, "side": post.get("side", "entertain"), "title": post["title"], "blurb": poll["q"], "rating": "13+", "tags": ["learn", slug] if post.get("side") == "learn" else ["revenge", "drama"],
             "poster": v("ep1")["poster"],
             "episodes": [{"n": 1, "title": post["title"], **v("ep1"), "poll": {"id": f"{sid}-1", **poll}},
                          {"n": 2, "title": "A / B", "br": {"a": v("a"), "b": v("b")}}]}
    json.dump(entry, open(os.path.join(out, "entry.json"), "w"), indent=1, ensure_ascii=False)
    return sid


def main():
    if sys.argv[1:2] == ["package"]:  # python langs.py package <src_dir> <out_dir> <lang> <slug>
        print(package(*sys.argv[2:6])); return
    ap = argparse.ArgumentParser(); ap.add_argument("drafts"); ap.add_argument("--langs", default=",".join(LANGS))
    a = ap.parse_args()
    for d in sorted(glob.glob(os.path.join(a.drafts, "*", "reel.json"))):
        d = os.path.dirname(d); print("translating", d)
        for lang in a.langs.split(","):
            try:
                one(d, lang)
            except Exception as ex:  # one language failing must not stop the rest
                print(" ", lang, "FAILED:", ex, file=sys.stderr)


if __name__ == "__main__":
    main()
