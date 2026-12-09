"""Claude writes a new stick-man reel script (JSON for stick.py), then we check it.

python writer.py out_dir [--premise "..."] [--n 1]

Uses ANTHROPIC_API_KEY if set; otherwise asks askfirst.now/api/studio/write (the site's own key, max 12/day). Each script costs roughly $0.10-0.30.
Output per reel: out_dir/<slug>/ reel.json (social), ep1.json + a.json + b.json (site), poll.json, post.json.
Then: python langs.py out_dir (translations), python stick.py render <json> <mp4>.
"""
import os, sys, json, re, random, datetime, argparse
import anthropic

D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import stick  # noqa: E402  (vocabulary only; no rendering here)

FACES = ["neutral", "smile", "laugh", "sad", "cry", "shock", "angry", "smug", "scared", "evil"]
PROPS = ["cake", "box", "phone", "phone_r", "cup", "cup_fall", "contract"]
FX = ["rain", "splat", "bubble", "stamp", "emoji", "money", "speed", "flash", "dark", "bank", "meter"]
SFX = ["boom", "whoosh", "scratch", "buzz", "ping", "slap", "riser"]
EXAMPLE = os.path.join(D, "reel_example.json")

# Learn side: proven self-improvement formats (glow-up "Day 1 of 30", "what happens to your body", money, social, discipline).
THEMES = {
    "glowup": dict(title="30-Day Glow Up", who="leo", hook="Leo, 24, has 30 days before his class reunion and he's a 2 out of 10. Viewers pick which habit he fixes each day.",
                   meter=[["DAYS LEFT", "30"], ["GLOW-UP", "0%"]], sets="bedroom, gym, park, street"),
    "body": dict(title="What Happens To Your Body", who="max", hook="Max tests one habit for 30 days (no sugar, cold showers, 10k steps, no phone in bed...) and we show what really changes in his body, with real science.",
                 meter=[["DAY", "1"], ["ENERGY", "40%"]], sets="bedroom, kitchen, gym, park"),
    "money": dict(title="Mia's $10K Challenge", who="mia", hook="Mia, 22, has $1,000 and wants $10,000. Every episode is one money choice (cook vs delivery, invest vs crypto tip...) with real numbers.",
                  meter=[["BANK", "$1,000"], ["GOAL", "$10K"]], sets="kitchen, office, street, bedroom"),
    "social": dict(title="Sam Gets Confident", who="sam", hook="Sam is an anxious intern. Each episode is a real social moment (a text, a meeting, a party); after the choice we reveal what psychology says works.",
                   meter=[["CONFIDENCE", "10%"]], sets="office, party, park, street"),
    "discipline": dict(title="Dan's Phone Detox", who="dan", hook="Dan spends 9 hours a day on his phone. A 30-day detox: each day viewers pick which temptation he cuts or how he resists.",
                       meter=[["SCREEN TIME", "9h"], ["STREAK", "0"]], sets="bedroom, park, gym, kitchen"),
}

LEARN_RULES = """You write 30-60 second vertical self-improvement episodes for the LEARN side of AskFirst (askfirst.now), drawn by our own stick-man engine.
Format (proven: "Day 1 of 30" glow-up series, "what happens to your body if..."): one recurring hero, a daily challenge, and the AUDIENCE DECIDES each step.

WHAT WINS:
- Shot 1 hooks in 1 second: the hero's problem and the stakes, with the counter HUD, e.g. "Leo has *30 days*... and right now he's a ~2 out of 10~."
- Every shot is ONE clear beat, 1-3 seconds of narration (6-12 words), 8-10 story shots, third person about the hero ("Leo..."), simple spoken English.
- Teach ONE real, useful, TRUE fact or habit per episode (sleep, skin, money, psychology...). No medical claims beyond common knowledge, no brands, no diets for minors.
- Show the counter HUD on most shots with fx {"k": "meter", "items": [[LABEL, VALUE], ...]} and update the values as things change.
- REVERSAL by shot 4-5: the obvious fix backfires, or a surprising TRUE fact flips what everyone believes.
- The choice is a genuine dilemma: both options are good and both cost something real; no "right answer".
- Each episode stands alone: a new viewer gets it without earlier episodes. Say "Day N", never "Part N".
- 13+ safe and kind: no body shaming words, humor about habits, never about looks people can't change.
*stars* = lime keyword (1-2 per line), ~tilde~ = red word.

ENDING (always these 3 shots, last):
1. Option A shot: "opt": {"lab": "A", "txt": "<max 2 lines split by |, ~22 chars each>"}, a line starting "Option ~A~: ...", hero acting it out.
2. Option B shot: same with "lab": "B", line starting "Option *B*: ...".
3. CTA shot: {"bg": ..., "line": "Both results are ready.", "say": "We animated both results. Pick yours at ask first dot now. Link in bio.",
   "nocap": true, "hold": 0.9, "sfx": ["ping"], "cta": {"a": "<A, max 2 short lines with |>", "b": "<B, same>",
   "q": "Pick one", "top": "SEE WHAT HAPPENS", "url": "askfirst.now", "sub": "link in bio"}}
Never say "swipe" anywhere.

ON-SCREEN TEXT (viral style, never cover the picture): the narration is shown automatically as 3-4 word captions, so never repeat it in bubbles.
Speech bubbles and stamps: max 4 words, one line, at most 2 text items per shot.
ENGINE VOCABULARY (use ONLY these names):
- bg: {bgs}
- who (characters): {looks}
- pose (also inside "keys"): {poses}   ("walk" is allowed only inside keys)
- face: {faces}
- prop: {props}  (a string, or a timed list [[t, name_or_null], ...])
- fx "k": {fx}
- sfx: {sfx}  (string, or [name, seconds_offset])
Canvas is 1080x1920, ground y=1405, x from about 150 to 930. Bubbles/emoji y between 450 and 900 (the meter HUD sits at the top-left, y 268-394).
Times inside a shot (keys, fx "t", prop lists, move) are seconds from the shot start and must be shorter than the line.
"step" = how many top-row icons are ticked (0..len(icons)).

SITE VERSION (same episode, split for askfirst.now, where viewers vote and then watch the result they picked):
- "decide": {"line": "<spoken question that ends the free part, e.g. 'So what should Leo fix first: his *skin*, or his ~hair~?'>",
  "q": "<vote question, max 28 chars>", "a": "<option A label, max 28 chars>", "b": "<option B label, max 28 chars>"}
- "ending_a" and "ending_b": each {"icons": [4-5 emoji], "shots": [9-11 shots]}, AS LONG AS the free episode, that SHOW that choice playing out over the day
  with the counters changing. Each ending has its OWN twist (a counterintuitive but true result) that reframes the episode,
  then the real lesson in one line (e.g. "Dermatologists say: *sleep* fixes skin faster than any cream.").
UNPREDICTABILITY CHECK before replying: if a viewer could guess the reversal or either ending's result from shot 1, rewrite it.

Reply with ONE JSON object only, no prose, with these keys:
"title" (series title), "caption_ig" (lowercase casual caption, ends with "A or B? see both on askfirst.now (link in bio)" and max 5 hashtags),
"caption_yt" (YouTube Shorts title under 90 chars with #shorts), "pinned" ("A = ... / B = ..."),
plus the engine keys exactly like the example: "voice", "speed", "scale", "mood", "icons", "shots", plus "decide", "ending_a", "ending_b".
"""

TROPES = [  # must fit the sets we can draw: office, party, rainy street, office tower
    "a boss takes credit for the hero's big project, then needs the hero to save the company",
    "a coworker steals the hero's idea in a meeting and gets exposed live",
    "a rich colleague mocks the hero's cheap birthday party, then learns who the hero really is",
    "the hero is kicked out in the rain by a landlord who later begs to rent from them",
    "a new manager humiliates the quiet cleaner, who turns out to be the owner",
    "a fake friend uses the hero's phone to steal a promotion",
    "a cheating partner shows up at the office party with someone else",
    "the boss's spoiled son fires the security guard who once saved his father",
    "an interviewer laughs at the hero, then sees the hero is the company's new CEO",
    "coworkers prank the hero with a cake on their first day, the hero's revenge is legal and perfect",
    "a greedy boss cancels the team bonus, the hero finds the receipts",
    "a rival signs the contract the hero spent a year on, the hero had a clause ready",
]

RULES = """You write 30-second vertical "choose the ending" revenge dramas for AskFirst (askfirst.now),
drawn by our own stick-man engine. Only the backgrounds and characters listed below exist, so set the story where they fit
(office, office party, rainy night street, office tower) and reuse characters by their looks. Your output is the JSON script the engine renders.

WHAT WINS (the founder's law: content first):
- Shot 1 is a COLD OPEN ON THE CLIMAX (e.g. the villain begging) with a line like "24 hours ago, this man ___ me."
  Viewers decide in 1-2 seconds whether to skip, so the first line must create a burning question.
- Then rewind: every shot is ONE clear beat, 1-3 seconds of narration (6-12 words). 9-11 story shots.
- Clear context for a stranger with the sound off: speech bubbles with short shouted words, emoji pops, stamps.
- REVERSAL by shot 4-5: something the viewer believed flips (the victim was in control, the ally is the villain, the plan backfires).
  Avoid lazy luck (no lottery wins, no "it was a dream").
- The cliffhanger is a genuine dilemma: both options cost the hero something real, both are defensible, no obvious right answer.
- 13+ safe: no sex, gore, slurs, real people or brands. A slap or a cake in the face is the most violence.
- Narration is first person ("I"), simple spoken English. *stars* = lime keyword (1-2 per line), ~tilde~ = red twist word.

ENDING (always these 3 shots, last):
1. Option A shot: "opt": {"lab": "A", "txt": "<max 2 lines split by |, ~22 chars each>"}, a line spoken in full
   starting "Option ~A~: ...", and actors acting out option A.
2. Option B shot: same with "lab": "B", line starting "Option *B*: ...".
3. CTA shot: {"bg": ..., "line": "Both endings are ready.", "say": "I animated both endings. Pick yours at ask first dot now. Link in bio.",
   "nocap": true, "hold": 0.9, "sfx": ["ping"], "cta": {"a": "<A, max 2 short lines with |>", "b": "<B, same>",
   "q": "Pick your ending", "top": "BOTH ENDINGS ARE READY", "url": "askfirst.now", "sub": "link in bio"}}
Never say "swipe" anywhere.

ON-SCREEN TEXT (viral style, never cover the picture): the narration is shown automatically as 3-4 word captions, so never repeat it in bubbles.
Speech bubbles and stamps: max 4 words, one line, at most 2 text items per shot.
ENGINE VOCABULARY (use ONLY these names):
- bg: {bgs}
- who (characters): {looks}
- pose (also inside "keys"): {poses}   ("walk" is allowed only inside keys)
- face: {faces}
- prop: {props}  (a string, or a timed list [[t, name_or_null], ...])
- fx "k": {fx}
- sfx: {sfx}  (string, or [name, seconds_offset])
Canvas is 1080x1920, ground y=1405, x from about 150 to 930. Bubbles/emoji y between 450 and 900.
Times inside a shot (keys, fx "t", prop lists, move) are seconds from the shot start and must be shorter than the line.
"step" = how many top-row icons are ticked (0..len(icons)); raise it as the story passes each icon.

SITE VERSION (same story, split for askfirst.now, where viewers vote and then watch the ending they picked):
- "decide": {"line": "<spoken question that ends the free episode, first person, e.g. 'So what do I do? Make him *confess*, or ~walk away~?'>",
  "q": "<vote question, max 28 chars, e.g. 'What should she do?'>", "a": "<option A label, max 28 chars>", "b": "<option B label, max 28 chars>"}
- "ending_a" and "ending_b": each {"icons": [4-5 emoji], "shots": [9-11 shots]}, AS LONG AS the free episode (viewers paid for it), that SHOW that option happening and pay it off,
  in the same engine format, same characters and sets, first person, no option cards, no cta, no "swipe".
  Each ending has its OWN twist in its last 1-2 shots that reframes the whole story (never just "the plan works"),
  then lands a big final image. 1-3 seconds of narration per shot.
UNPREDICTABILITY CHECK before replying: if a viewer could guess the reversal, the dilemma or either ending from shot 1, rewrite it.

Reply with ONE JSON object only, no prose, with these keys:
"title" (short), "caption_ig" (lowercase casual caption, ends with "A or B? both endings on askfirst.now (link in bio)" and max 5 hashtags),
"caption_yt" (YouTube Shorts title under 90 chars with #shorts), "pinned" ("A = ... / B = ..."),
plus the engine keys exactly like the example: "voice", "speed", "scale", "mood", "icons", "shots",
plus "decide", "ending_a", "ending_b".
"""


def vocab_rules(side="entertain"):
    r = LEARN_RULES if side == "learn" else RULES
    for k, v in {"bgs": stick.BGS, "looks": stick.LOOKS, "poses": stick.POSES, "faces": FACES,
                 "props": PROPS, "fx": FX, "sfx": SFX}.items():
        r = r.replace("{" + k + "}", ", ".join(v))
    return r


def check_shots(shots, n_icons, tag=""):
    e = []
    for i, sh in enumerate(shots, 1):
        w = f"{tag}shot {i}:"
        if sh.get("bg") not in stick.BGS:
            e.append(f"{w} unknown bg {sh.get('bg')}")
        if not sh.get("line"):
            e.append(f"{w} empty line")
        elif "swipe" in (sh.get("line", "") + sh.get("say", "")).lower():
            e.append(f"{w} never say swipe")
        if not 0 <= sh.get("step", 0) <= n_icons:
            e.append(f"{w} step out of range")
        for a in sh.get("actors", []):
            if a.get("who") not in stick.LOOKS:
                e.append(f"{w} unknown who {a.get('who')}")
            if a.get("pose", "stand") not in stick.POSES:
                e.append(f"{w} unknown pose {a.get('pose')}")
            if a.get("face", "neutral") not in FACES:
                e.append(f"{w} unknown face {a.get('face')}")
            for k in a.get("keys", []):
                if len(k) != 3 or (k[1] and k[1] != "walk" and k[1] not in stick.POSES) or (k[2] and k[2] not in FACES):
                    e.append(f"{w} bad key {k}")
            pr = a.get("prop")
            names = [p[1] for p in pr] if isinstance(pr, list) else [pr]
            for p in names:
                if p and p not in PROPS:
                    e.append(f"{w} unknown prop {p}")
        for fx in sh.get("fx", []):
            if fx.get("k") not in FX:
                e.append(f"{w} unknown fx {fx.get('k')}")
            need = {"bubble": ["txt", "x", "y"], "stamp": ["txt", "x", "y"], "emoji": ["ch", "x", "y"],
                    "splat": ["x", "y"], "bank": ["from", "to"], "meter": ["items"]}.get(fx.get("k"), [])
            for k in need:
                if k not in fx:
                    e.append(f"{w} fx {fx.get('k')} needs {k}")
            if fx.get("k") in ("bubble", "stamp") and len(str(fx.get("txt", "")).replace("|", " ").split()) > 4:
                e.append(f"{w} {fx['k']} text max 4 words: {fx.get('txt')}")
        for s in sh.get("sfx", []):
            nm = s if isinstance(s, str) else s[0]
            if nm not in SFX:
                e.append(f"{w} unknown sfx {nm}")
    return e


def check(j):
    """Return a list of problems (empty = ok)."""
    e = []
    for k in ("title", "caption_ig", "caption_yt", "pinned", "icons", "shots", "decide", "ending_a", "ending_b"):
        if k not in j:
            e.append(f"missing key {k}")
    shots = j.get("shots", [])
    if not 11 <= len(shots) <= 15:
        e.append(f"need 11-15 shots including the 3 ending shots, got {len(shots)}")
    if len(shots) >= 3:
        a, b, c = shots[-3:]
        if a.get("opt", {}).get("lab") != "A" or b.get("opt", {}).get("lab") != "B" or "cta" not in c:
            e.append("last 3 shots must be option A, option B, then the cta shot")
    e += check_shots(shots, len(j.get("icons", [])))
    d = j.get("decide", {})
    for k in ("line", "q", "a", "b"):
        if not d.get(k):
            e.append(f"decide needs {k}")
    for lab in ("a", "b"):
        en = j.get("ending_" + lab, {})
        if not 9 <= len(en.get("shots", [])) <= 12:
            e.append(f"ending_{lab} needs 9-12 shots (as long as the free episode)")
        e += check_shots(en.get("shots", []), len(en.get("icons", [])), f"ending_{lab} ")
    return e


def split(j):
    """Social reel + the site's free episode (story, then the vote question) + the two endings."""
    base = {k: j[k] for k in ("voice", "speed", "scale", "mood", "ui") if k in j}  # ui: per-story overrides, e.g. {"bday": "JUST MARRIED"}
    story = j["shots"][:-3]; last = story[-1]
    ask = {"bg": last["bg"], "line": j["decide"]["line"], "step": last.get("step", 0), "hold": 3.0,
           "actors": [{k: v for k, v in a.items() if k not in ("keys", "move")} for a in last.get("actors", [])],
           "fx": [{"k": "emoji", "ch": "\U0001F914", "t": 0.4, "x": 540, "y": 620, "size": 120}]}
    out = {"reel": {**base, "icons": j["icons"], "shots": j["shots"]},
           "ep1": {**base, "icons": j["icons"], "shots": story + [ask]}}
    for lab in ("a", "b"):
        out[lab] = {**base, **j["ending_" + lab]}
    out["poll"] = {k: j["decide"][k] for k in ("q", "a", "b")}
    return out


def parse(text):
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no JSON object in reply")
    return json.loads(m.group(0))


SITE = os.environ.get("ASKFIRST_URL", "https://askfirst.now")


def via_site(msgs, side="entertain"):
    import urllib.request, urllib.error
    body = json.dumps({"messages": msgs, "side": side}).encode()
    req = urllib.request.Request(SITE + "/api/studio/write", data=body, headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=320) as r:
            return json.loads(r.read())["text"]
    except urllib.error.HTTPError as e:
        sys.exit(f"askfirst.now said {e.code}: {e.read()[:600].decode(errors='replace')}")


def write_one(client, premise, example, side="entertain"):
    msgs = [{"role": "user", "content": f"EXAMPLE SCRIPT (approved by the founder, copy its structure and pacing, NOT its story):\n{example}\n\n"
                                        f"Write a brand-new story. Premise: {premise}"}]
    for attempt in range(3):
        if client is None:  # no key here: ask askfirst.now, which uses the site's own Claude key
            text = via_site(msgs, side)
            try:
                j = parse(text); errs = check(j)
            except (ValueError, json.JSONDecodeError) as ex:
                j, errs = None, [f"invalid JSON: {ex}"]
            if not errs:
                return j
            print(f"  attempt {attempt + 1}: {len(errs)} problems, asking for a fix", file=sys.stderr)
            msgs += [{"role": "assistant", "content": text},
                     {"role": "user", "content": "Fix these problems and reply with the full corrected JSON only:\n- " + "\n- ".join(errs[:40])}]
            continue
        with client.beta.messages.stream(
            model=os.environ.get("WRITER_MODEL", "claude-opus-5-5"),
            max_tokens=32000,
            system=vocab_rules(side),
            output_config={"effort": "high"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=msgs,
        ) as stream:
            msg = stream.get_final_message()
        if msg.stop_reason == "refusal":
            raise RuntimeError(f"refused: {msg.stop_details}")
        text = "".join(b.text for b in msg.content if b.type == "text")
        try:
            j = parse(text); errs = check(j)
        except (ValueError, json.JSONDecodeError) as ex:
            j, errs = None, [f"invalid JSON: {ex}"]
        if not errs:
            return j
        print(f"  attempt {attempt + 1}: {len(errs)} problems, asking for a fix", file=sys.stderr)
        msgs += [{"role": "assistant", "content": msg.content},
                 {"role": "user", "content": "Fix these problems and reply with the full corrected JSON only:\n- " + "\n- ".join(errs[:40])}]
    raise RuntimeError("script still invalid after 3 attempts: " + "; ".join(errs[:10]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("--premise"); ap.add_argument("--n", type=int, default=1)
    ap.add_argument("--side", default="entertain", choices=["entertain", "learn"])
    ap.add_argument("--theme", help="learn theme id (default: rotates daily): " + ", ".join(THEMES))
    ap.add_argument("--prompt-file", help="only write the system prompt to this file (for the site endpoint)")
    a = ap.parse_args()
    if a.prompt_file:
        open(a.prompt_file, "w").write(vocab_rules(a.side)); print("wrote", a.prompt_file); return
    client = anthropic.Anthropic() if os.environ.get("ANTHROPIC_API_KEY") else None
    example = open(EXAMPLE).read()
    rnd = random.Random(datetime.date.today().toordinal())
    if a.side == "learn":
        ids = [a.theme] if a.theme else [list(THEMES)[(datetime.date.today().toordinal() + i) % len(THEMES)] for i in range(a.n)]
        picks = []
        for tid in ids:
            th = THEMES[tid]
            picks.append((tid, f"Series: {th['title']}. Hero: who=\"{th['who']}\". {th['hook']} Start meter: {th['meter']}. Best sets: {th['sets']}. "
                               f"This is Day 1. {a.premise or ''}"))
    else:
        picks = [(None, p) for p in ([a.premise] * a.n if a.premise else rnd.sample(TROPES, a.n))]
    for tid, p in picks:
        print("writing:", p)
        j = write_one(client, p, example, a.side)
        if tid:
            j["title"] = THEMES[tid]["title"]
        slug = tid or re.sub(r"[^a-z0-9]+", "-", j["title"].lower()).strip("-")[:40] or "reel"
        d = os.path.join(a.out, slug); os.makedirs(d, exist_ok=True)
        post = {k: j[k] for k in ("title", "caption_ig", "caption_yt", "pinned")}
        post["side"] = a.side
        for k, v in split(j).items():
            json.dump(v, open(os.path.join(d, k + ".json"), "w"), indent=1, ensure_ascii=False)
        json.dump(post, open(os.path.join(d, "post.json"), "w"), indent=1, ensure_ascii=False)
        print("  ->", d)


if __name__ == "__main__":
    main()
