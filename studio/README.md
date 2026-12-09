# AskFirst Studio: daily stick-man reels in 10 languages

Runs every morning on GitHub Actions (`.github/workflows/daily-reels.yml`, free Linux): one machine writes, then 10 render (one per language). Results are drafts in the run's Artifacts (`reel-<lang>`); the founder approves each before posting.

| File | Job |
|---|---|
| `writer.py` | Claude Opus 5.5 writes one story: `reel.json` (social), `ep1.json` + `a.json` + `b.json` (site: free episode and both endings), `poll.json`, `post.json`. No key here → askfirst.now/api/studio/write (site key, max 12/day). ≈ $0.30. |
| `writer_prompt.txt` | The writer's rules (regenerate: `python writer.py x --prompt-file writer_prompt.txt`). |
| `langs.py` | Claude Haiku translates into es, pt, ja, ko, de, fr, th, id, vi (≈ $0.002 each) and swaps in native voices. `langs.py package` writes `post.txt` and the site's `entry.json`. |
| `stick.py` | Draws and renders: `python stick.py render reel.json out.mp4`. Noto fonts for vi, ja, ko, th. |
| `audio.py` | Kokoro voices (free: en, es, pt, fr) or Gemini voices (`g:Name`: ja, ko, de, th, id, vi; needs `GEMINI_API_KEY`, ≈ $0.01 a video). |
| `reel_example.json` | The approved example reel the writer copies. |

Each language's artifact has `reel.mp4` (post), `post.txt` (caption, pinned comment, link in bio) and `site/` (files for `/feed/v` and `/feed/p` plus `entry.json` for the catalog).
