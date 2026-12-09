# AskFirst Studio: daily stick-man reels

Runs every morning on GitHub Actions (`.github/workflows/daily-reels.yml`, free Linux). Results are drafts in the run's Artifacts; the founder approves each before posting.

| File | Job |
|---|---|
| `writer.py` | Claude Opus 5.5 writes `reel.json` + `post.txt`. No key here → asks askfirst.now/api/studio/write (site key, max 12/day). ≈ $0.30 per reel. |
| `writer_prompt.txt` | The writer's rules (regenerate: `python writer.py x --prompt-file writer_prompt.txt`). |
| `stick.py` | Draws and renders a reel: `python stick.py render reel.json out.mp4`, `python stick.py sheet reel.json preview.png`. |
| `audio.py` | Kokoro voices (models in `studio/models/` or `TTS_MODELS`). |
| `reel_example.json` | The approved example reel the writer copies. |

Rule: only stories whose reel passes **10,000 views** get a full season on the site.
