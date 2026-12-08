# How to write an AskFirst episode script

Each episode is one JSON file. The renderer (`render.py`) turns it into a 45–65 second vertical animated episode: 2D characters, captions, Kokoro voices, SFX, and an A/B vote at the end.

**Study these first:** `ep01.json`, `ep02a.json`, `ep02b.json` (The Silent Wife). Copy their structure exactly.

## Series structure (branching)

- Files go in `series/<series-id>/`: `ep01.json`, then `ep02a.json` + `ep02b.json`, and so on up to `ep08a.json` + `ep08b.json` (15 files).
- **`epNa`** opens by paying off vote option **A** of episode N-1; **`epNb`** pays off option **B**. Each sets `"branch": "A"` or `"B"`.
- `epNa` and `epNb` **converge**: they end on the same cliffhanger with the **identical `vote` block** (same q/a/b), so ep(N+1)a/b can follow either.
- `ep01` and every `epNa`/`epNb` end with a vote. EP08 ends the season: its vote picks the season-2 direction.
- **Escalate every episode.** The villain gets more humiliated, the reveal gets bigger, and there's a new twist (secret pregnancy, fake will, twin, affair partner is the boss's daughter...).

## Writing rules (what converts)

- **Hook (first 3 s):** the `hook.text` is a second-person or first-person flash-forward teaser. `hook.headline` is exactly 4 short ALL-CAPS lines, with `*stars*` on the key words (shown big and yellow).
- **Pace:** 8–11 lines; the total spoken words of hook + lines must be **90–150**. Short, punchy sentences. Mark 1–2 key words per line with `*stars*`.
- **Every line** is either an insult, a reveal, a power shift or a cliffhanger. No filler. Villains are cartoonishly cruel; the hero is calm, then cold.
- **Use a `phone` line** for reveals (bank texts, lawyer messages, a leaked photo), like in ep01.
- **Content limits:** 13+ friendly. No sexual content, no gore, no slurs, no self-harm. Slaps are allowed (fx `slap`).
- **Original only.** No real brands, celebrities or existing shows. Fictional company names.

## Allowed values (anything else breaks the render)

- **scene:** dining, living, office, street, wedding, hospital, boardroom, bank, mansion. Set `"scene"` plus `"scene_change": true` on the line where the location changes. Line 0 must set a scene; the hook has its own `scene`.
- **stage:** a list of `{c, x, face, arms, pose, facing, prop}`.
  - `x` is 60–1020; place 2–3 characters, spread out.
  - `facing`: 1 (right) or -1 (left).
  - Re-send `stage` only when the scene or line-up changes; otherwise use `set` to change poses.
- **face:** calm, smile, shock, scared, smug, cold, evil, cry, sad, angry
- **arms:** down, point, cross, up, hips, phone, give, slap, face, beg, shrug, fist
- **pose:** stand, kneel, sit_floor
- **prop:** phone, paper, glass, roses, plate, folder
- **fx:** punch, shake, flash, slap, boom, whoosh, scratch, buzz, ping, riser
- **who:** a cast name, `NAME_VO` (inner voice-over), or `NARRATOR`. `focus` is a cast name; the camera punches in on them.
- **cast look:**
  - skin (hex), outfit (hex), hair (bun|gray|long|short|slick), hair_color (hex)
  - body (dress|suit|apron), optional tie (hex), pearls (bool), beard (bool), glasses (bool)
  - seed (int), scale (0.9–1.05)
  - Give each character a strong signature outfit colour. Keep the cast identical across all episodes of a series.
- **voices (Kokoro):**
  - US women: af_heart, af_bella, af_nicole, af_sarah, af_nova, af_sky, af_jessica, af_river, af_kore, af_aoede, af_alloy
  - US men: am_michael, am_adam, am_eric, am_liam, am_onyx, am_fenrir, am_puck, am_echo, am_santa
  - UK women: bf_emma, bf_isabella, bf_alice, bf_lily
  - UK men: bm_george, bm_lewis, bm_daniel, bm_fable
  - NARRATOR: a deep voice, e.g. am_onyx or bm_george.
- **vote:** `{"who":"NARRATOR","say":"You decide. ...?","q":"...?","a":"...","b":"..."}`. Both options must be juicy and very different.

## Check before you finish

Run `python3 validate.py series/<id>/*.json`. Every file must print OK.
