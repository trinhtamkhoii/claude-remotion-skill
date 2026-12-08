#!/usr/bin/env python3
"""Build one static SEO page per show from public/feed/catalog.json.

Run from the askfirst/ folder after editing the catalogue:
    python3 scripts/build_show_pages.py
Writes public/feed/s/<series-id>.html (served at /s/<series-id>).
"""
import html
import json
from pathlib import Path

SITE = "https://askfirst.now"
ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "public" / "feed" / "catalog.json"
OUT = ROOT / "public" / "feed" / "s"

PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}: watch free, you decide what happens next | Cliffhanger</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#0d0b18">
<meta property="og:type" content="video.tv_show">
<meta property="og:site_name" content="Cliffhanger">
<meta property="og:title" content="{title}: you decide what happens next">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="{image}">
<script type="application/ld+json">{ld}</script>
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{background:#0d0b18;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.45}}
main{{max-width:560px;margin:0 auto;padding:22px 16px 40px}}
.logo{{font-weight:900;font-size:18px;color:#fff;text-decoration:none}}.logo b{{color:#ffe14d}}
.hero{{display:block;margin:18px 0;border-radius:18px;overflow:hidden;aspect-ratio:9/16;max-height:62vh;background:#2b1a4f center/cover;position:relative}}
.hero span{{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:84px;height:84px;border-radius:50%;background:#000a;display:grid;place-items:center;font-size:36px;padding-left:6px}}
h1{{font-size:30px;font-weight:900;line-height:1.15}}
.meta{{opacity:.7;font-size:14px;margin:6px 0 12px}}
p{{font-size:17px;margin:10px 0}}
.cta{{display:block;text-align:center;background:#ffe14d;color:#15131f;font-weight:900;font-size:18px;padding:16px;border-radius:30px;text-decoration:none;margin:20px 0}}
h2{{font-size:20px;margin:26px 0 8px}}
ol{{padding-left:20px}}li{{margin:8px 0}}
li a{{color:#ffe14d}}
footer{{opacity:.55;font-size:12px;margin-top:30px}}
footer a{{color:#fff}}
</style>
</head>
<body>
<main>
<a class="logo" href="/">CLIFF<b>HANGER</b></a>
<a class="hero" href="{watch}" style="background-image:url('{poster}')" aria-label="Watch {title} episode 1"><span>▶</span></a>
<h1>{title}</h1>
<div class="meta">Animated drama · Rated {rating} · {count} episode{plural} out · free</div>
<p>{blurb}</p>
<p>Every episode is about a minute long and ends on a cliffhanger. <b>You vote</b> on what happens next, and the winning ending is made overnight and released the next day.</p>
<a class="cta" href="{watch}">▶ Watch episode 1 free</a>
<h2>Episodes</h2>
<ol>{episodes}</ol>
{next}
<footer>Characters and stories are fictional. Animation and voices are made with code and AI-assisted tools.<br>
<a href="/feed/legal/help.html">Help</a> · <a href="/feed/legal/privacy.html">Privacy</a> · <a href="/feed/legal/terms.html">Terms</a></footer>
</main>
</body>
</html>
"""


def esc(s) -> str:
    return html.escape(str(s if s is not None else ""), quote=True)


def build(series: dict) -> str:
    sid = series["id"]
    eps = series.get("episodes") or []
    poster = series.get("poster") or (eps[0]["poster"] if eps else "")
    url = f"{SITE}/s/{sid}"
    desc = f'{series["title"]}: {series.get("blurb", "")} A 1-minute animated drama where you vote on what happens next.'
    ep_items = "".join(
        f'<li><a href="/#{esc(sid)}-{esc(e["n"])}">Episode {esc(e["n"])}{": " + esc(e["title"]) if e.get("title") else ""}</a></li>'
        for e in eps
    )
    nxt = series.get("next")
    next_html = (
        f'<p>Episode {esc(nxt["n"])} drops {esc(nxt["drop"][:10])} (UTC), decided by viewer votes.</p>' if nxt and nxt.get("drop") else ""
    )
    ld = {
        "@context": "https://schema.org",
        "@type": "TVSeries",
        "name": series["title"],
        "description": series.get("blurb", ""),
        "url": url,
        "image": SITE + poster,
        "numberOfEpisodes": len(eps),
        "contentRating": series.get("rating", "13+"),
        "genre": series.get("tags", []),
    }
    return PAGE.format(
        title=esc(series["title"]),
        desc=esc(desc),
        url=esc(url),
        image=esc(SITE + poster),
        poster=esc(poster),
        watch=esc(f"/#{sid}-1"),
        rating=esc(series.get("rating", "13+")),
        count=len(eps),
        plural="" if len(eps) == 1 else "s",
        blurb=esc(series.get("blurb", "")),
        episodes=ep_items,
        next=next_html,
        ld=json.dumps(ld).replace("</", "<\\/"),
    )


def main() -> None:
    cat = json.loads(CATALOG.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    for s in cat["series"]:
        path = OUT / f'{s["id"]}.html'
        path.write_text(build(s))
        print("wrote", path.relative_to(ROOT))


if __name__ == "__main__":
    main()
