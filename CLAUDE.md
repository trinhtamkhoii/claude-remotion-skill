# Project context: read this first

**AskFirst (askfirst.now):** a TikTok-style feed of 1-minute animated revenge / romance dramas. Each episode ends on an A/B "You Decide" vote. The owner is a non-technical solo founder who handles money and accounts; Claude does everything else. Keep messages short and act when the next step is obvious.

## The rules
1. **Proven content only.** Post a story's hook episode on YouTube Shorts, Instagram Reels and Facebook Reels first. Only stories that pass **10,000 views** get a full season on the site. Traffic comes from social into the site.
2. Business model: episodes 1–3 free, then 10 credits per episode. Packs $2.99 (first purchase) to $19.99; Unlimited 7 days $6.99 / 30 days $19.99, single payments that never auto-renew. Purchases 18+. Invite a friend: +20 credits each (max 10). Sign-up bonus 20 credits. Daily check-in +5.
3. Compelling, never deceptive: real prices, no fake counters or reviews, label AI content, 13+ stories, under-18s get no autoplay or streak pressure.
4. The owner pastes every secret key personally. Claude never types passwords, keys or bank details, and never moves money.
5. Keep the owner's computer light: everything lives in the cloud (GitHub, Vercel, Upstash). Delete local renders after uploading.

## How the code is shipped
- Repo branch `claude/million-daily-profit-strategy-cekpma`, Vercel project `askfirst` (root `askfirst`), auto-deploys on every commit.
- No local git push: files are uploaded through GitHub's web upload page (one folder per upload; don't type commit messages there). Delete with `github.com/<repo>/delete/<branch>/<path>` (files) or `/tree/delete/<branch>/<path>` (folders). Verify with `git fetch` + `git hash-object`.
- Vercel builds are the compile check. A failed build leaves the last good version live.

## Where things are
- Site: see `askfirst/README.md`. Episode maker: see `studio/README.md`.
- Payments: on once `STRIPE_SECRET_KEY` is in Vercel. Webhook optional (credits are also claimed on return from Checkout).
- Video hosting for proven shows: Cloudflare R2 (free egress) when the first show is proven; until then nothing is hosted.
