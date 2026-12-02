# SurePause: scam checker test website

A simple website to test whether people want a scam checker before we build the phone app.

- **Home page (`/`)**: people paste a message, describe a call, say it out loud, or add a screenshot. Claude checks it and answers in plain words: 🛑 scam, ⚠️ be careful, ✅ looks OK, or ❔ not sure. It can read the answer aloud and share it with family.
- **Free checks, then a free signup**: after 2 checks we ask for an email (still free). This turns usage into signups.
- **Stats page (`/admin?key=YOUR_ADMIN_KEY`)**: visitors, people who checked something, people who came back another day, signups, and who they signed up for. The goal is 100 signups who keep using it.

We never store what people submit, only counts.

## Go live (about 30 minutes)

1. **Claude API key**: go to platform.claude.com → API keys → create a key. Add a spending limit in Billing (for example $50/month) to start.
2. **Vercel**: sign up at vercel.com with GitHub → "Add New Project" → pick this repository → set **Root Directory** to `surepause`.
3. **Storage**: in the Vercel project → Storage / Marketplace → add **Upstash for Redis** (free tier). It fills in `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for you.
4. **Settings → Environment Variables**: add `ANTHROPIC_API_KEY` and `ADMIN_KEY` (any long random password). See `.env.example`.
5. Deploy. Then connect your own domain in Vercel → Domains.

## Run on your computer

```bash
cd surepause
cp .env.example .env.local   # fill in ANTHROPIC_API_KEY and ADMIN_KEY
npm install
npm run dev                  # open http://localhost:3000
```

Without Upstash settings, local runs save stats to `.data/store.json`.

## Costs

Each check makes one Claude call (Claude Opus 5.5, with up to 3 web searches for links and shops). A typical check costs a few cents. The daily limit per user (`DAILY_CHECKS_PER_USER`, default 20) and the API spending limit protect your bill.

If Claude declines a request for safety reasons, server-side fallback (`fallbacks: "default"`) automatically retries it on another model.
