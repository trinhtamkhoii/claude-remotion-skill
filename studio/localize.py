"""Make a translated episode script.  python localize.py ep01.json i18n/ep01.es.json out.json
Translation file overrides: lang, series, ui, voices{ROLE: voice}, labels{ROLE: name}, hook{text,headline}, lines[i]{text,sfx_word,phone{from,msgs}}, vote{say,q,a,b}."""
import copy, json, sys


def localize(base, tr):
    s = copy.deepcopy(base)
    s["lang"] = tr["lang"]
    for k in ("series", "ui"):
        if k in tr:
            s[k] = tr[k]
    for role, v in tr.get("voices", {}).items():
        s["cast"][role]["voice"] = v
    for role, lab in tr.get("labels", {}).items():
        s["cast"][role]["label"] = lab
    if "hook" in tr:
        s["hook"].update(tr["hook"])
    assert len(tr["lines"]) == len(s["lines"]), "line count mismatch"
    for ln, t in zip(s["lines"], tr["lines"]):
        for k in ("text", "sfx_word"):
            if k in t:
                ln[k] = t[k]
        if "phone" in t:
            ln["phone"]["from"] = t["phone"].get("from", ln["phone"]["from"])
            for m, mt in zip(ln["phone"]["msgs"], t["phone"]["msgs"]):
                m["t"] = mt
    s["vote"].update(tr.get("vote", {}))
    return s


if __name__ == "__main__":
    base = json.load(open(sys.argv[1])); tr = json.load(open(sys.argv[2]))
    json.dump(localize(base, tr), open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
