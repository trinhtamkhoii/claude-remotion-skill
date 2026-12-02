# AskFirst: one-button scam checker for parents, paid for by their kids

**The idea:** scammers catch older people alone. AskFirst puts the family back in the loop.
Mum takes a screenshot, taps one big button, and hears in plain words (in her own language) whether it's a scam.
If it is, her son or daughter gets an email. The adult child pays: **$9.99/month or $79/year, 7-day free trial with card.**

## How it works

- **Anyone (`/`)**: 3 free checks, no sign-up. Big "Check a screenshot" button; typing, pasting and voice are secondary.
  On Android, once AskFirst is added to the home screen it also appears in the **Share** menu of messages.
- **Then sign in**: Google, or email (no password).
- **Then the free trial**: Stripe Checkout with Apple Pay, Google Pay or card. $0 today.
- **Family (`/account`)**: the child makes a link for each parent (up to 2). The parent opens it once; their phone is
  covered by the child's plan with no login. The child sees when the parent checked something and the verdict
  (never the content), and gets an email for scams.
- **Stats (`/admin?key=ADMIN_KEY`)**: visitors, checks, signups, checkouts opened, trials, paying, parent links.

We never store what people submit, only counts and verdicts.

## Go live

1. **Vercel**: import this repo, **Root Directory `askfirst`**, framework Next.js, production branch
   `claude/million-daily-profit-strategy-cekpma` (Settings → Git).
2. **Storage**: Vercel → Storage → **Upstash for Redis** (free).
3. **Environment variables** (Settings → Environment Variables), see `.env.example`:
   - Required: `ANTHROPIC_API_KEY`, `ADMIN_KEY`.
   - Google sign-in: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (redirect URI `https://<site>/api/auth/google/callback`).
   - Payments: `STRIPE_SECRET_KEY` only. Webhook URL `https://<site>/api/billing/webhook`; events are re-fetched from Stripe, so `STRIPE_WEBHOOK_SECRET` is optional (adds signature checks).
     Also turn on Stripe → Settings → Billing → **Customer portal** so "Manage or cancel plan" works.
   - Emails (sign-in links and family alerts): `RESEND_API_KEY`, `EMAIL_FROM`. Needs a domain you own.
4. Redeploy after changing variables.

Each feature switches on by itself once its variables are set. Without Stripe, signed-in people get full access free.

## Run on your computer

```bash
cd askfirst
cp .env.example .env.local   # fill in ANTHROPIC_API_KEY and ADMIN_KEY at least
npm install
npm run dev                  # open http://localhost:3000
```

Without Upstash settings, local runs save data to `.data/store.json`.

## Costs

Each check makes one Claude call (Claude Opus 5.5, up to 3 web searches). Typically a few cents. 3 free checks per
visitor and 20 per day per person protect your bill; also set a spending limit on your Claude API key.
