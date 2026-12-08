# AskFirst Studio: the episode maker

Turns a short JSON script into a 1-minute vertical animated drama (720×1280, voices, music, captions).

**Rule: only proven stories go on askfirst.now.** First post the hook episode on TikTok / YouTube Shorts / Instagram Reels / Facebook. Only a story whose hook passes **10,000 views** gets its full season rendered and put on the site. See `../docs/CONTENT_RULES.md`.

## Make one episode (on any computer; delete the output afterwards)

```bash
pip install skia-python numpy soundfile kokoro-onnx   # plus ffmpeg on PATH
# voices (official Kokoro release, ~340 MB): put kokoro-v1.0.onnx + voices-v1.0.bin in studio/models/ or set TTS_MODELS
python validate.py series/silent-wife/ep01a.json
python render.py series/silent-wife/ep01a.json /tmp/ep01.mp4
```

- `SCRIPT_SPEC.md`: how to write a script (faces, poses, scenes, the 4-line headline, the vote).
- `series/`: 5 draft shows × 15 scripts. **Not proven yet**: test hooks first.
- `publish.py`: renders a proven show and writes `askfirst/public/feed/catalog.json`.
- `localize.py`, `i18n/`: the same episode in other languages.
