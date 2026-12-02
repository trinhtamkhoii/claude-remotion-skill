# Project context: read this first

This file brings any new Claude session up to speed. The owner is a non-technical solo founder, a Vietnamese citizen on an Australian student visa that ends in 2027, then moving to Dubai, who wants Claude to do as much of the work as possible. Be direct, act instead of asking when the next step is obvious, and keep messages short.

## What we're building: AskFirst

A free AI **scam checker** for older adults and their families. Someone pastes a suspicious text or email, describes a phone call, says it out loud, or uploads a screenshot. Claude answers in plain words: **scam / be careful / looks OK / not sure**, gives reasons and next steps, and can read the answer aloud or send it to family. For online shops, it warns when product photos look AI-generated or the shop looks fake.

- **Goal of this stage:** a cheap test. If about **100 people sign up and keep coming back**, we build the phone app. The app would have one big button that checks what's on screen (floating button on Android, back-tap or Share on iPhone) and alerts family.
- **Business model (updated 2 Dec 2026, owner to confirm prices):** two plans, yearly shown first: **Solo** (1 parent) $12.99/mo or $99/yr, **Family** (up to 4 parents, "Most popular") $19.99/mo or $149/yr, **14-day free trial with a card**. Prices live in `lib/config.ts` `PLANS`; Stripe lookup keys `askfirst_{solo|family}_{monthly|yearly}`, inline-price fallback. Legacy subscribers keep 2 parents. Stripe Checkout with Apple Pay / Google Pay ("Shopify-easy"). 3 free checks with no sign-up, then sign in (Google or email link), then the trial.
- **Long-term ambition:** $1M/day revenue. The market research says this is a 3–5 year, top-0.1% outcome at best. Be honest about that, but build so it can scale.

## Product decisions (2 Dec 2026, with the owner)

- **Website only, no app.** Must be ultra simple for older people.
- **USP:** not "paste into a chatbot". It's: parent takes a screenshot → taps **one big button** → hears the answer out loud **in their own language** → the **adult child gets an email** if it's a scam. The child sets it up and pays; the parent never logs in (family link).
- **Target:** adult children (buyers, 35–60, US) and their parents (users).
- **Languages:** answer automatically in the phone's language (or the person's own words).
- **Domain: askfirst.now** (bought on Namecheap 2 Dec 2026). A record @ → 216.198.79.1, CNAME www → cname.vercel-dns.com; www redirects to the bare domain.
- **$100 ad test expectations:** ~35–100 clicks, ~1–4 card trials, 0–2 paying. ≥2 trials = promising. 10 signups needs ~$300–500 or no-card signup.
- **$1M/day:** only possible in 3–5 years via automatic phone protection + bank/telco/insurer distribution, not via this website alone.

## Status (as of 2 Dec 2026)

- `askfirst/`: MVP v2 written (one big button, Android share target, Google + email sign-in, Stripe 7-day card trial, family links + alert emails, account page, admin funnel). **Built without a local Node.js install, so Vercel's build is the compile check.**
- Sign-in, payments and emails are hand-written over REST (no new npm packages, so `package-lock.json` stays valid).
- Email sign-in **without Resend** (no domain yet) signs people in without verifying the address. Acceptable for the test; turn on Resend once there's a domain.
- Vercel project `askfirst` (Hobby; commercial use needs Pro), Production Branch = this branch, Root Directory = `askfirst`, Upstash Redis connected.
- Live site: **https://askfirst.now** (also askfirst-lyart.vercel.app). Legal pages: /privacy, /terms, /refund (14-day refund, owner to confirm), /contact. Footer in `app/SiteFooter.tsx`.
- Code is pushed by uploading files on GitHub's web upload page (no local git push). Multi-file uploads can drop files: check the file list before committing, then compare blob SHAs.
- Billing: Checkout finds prices by lookup key and falls back to inline prices, so live mode needs no created prices. The webhook needs no secret (it re-fetches the event from Stripe), and `getUser` re-syncs a subscription from Stripe if older than 6 hours, so a live webhook is optional.
- Live Stripe account "AskFirst" (acct_1UiAUa4OyTRO8cUp): business website, statement descriptor, customer emails, portal, and public support/privacy/terms URLs set. Payouts paused until the owner finishes the past-due identity task and adds a bank account.
- Daily check limit per user: 10.
- Stripe (2 Dec 2026, via the Stripe MCP, **sandbox "AskFirst sandbox" only**): product `AskFirst Family`, prices with lookup keys `askfirst_monthly` ($9.99) and `askfirst_yearly` ($79), webhook to `/api/billing/webhook` (5 subscription events), customer portal config (cancel at period end, switch plan). Live mode needs the owner to activate the Stripe account, then recreate the same objects in live mode with the same lookup keys.
- Owner still has to paste into Vercel: `ANTHROPIC_API_KEY` and `STRIPE_SECRET_KEY` (sandbox `sk_test_…` for testing, live key after activation).

## v4: always-on protection (2 Dec 2026)

The owner asked for daily-use value, not a check-once tool. What's built:
- **AskFirst Shield** (`askfirst-shield/`, Chrome/Edge MV3 extension; zip at `askfirst/public/askfirst-shield.zip`, install page `/shield`). Blocks ~85k known scam domains (destroylist, MIT, refreshed daily into Redis set `shield:bad`), brand look-alikes (whole-word match), brand-new domains on risky TLDs (RDAP age), covers fake virus pop-ups, warns on young shops. Pairs with a family via `<meta name="askfirst-family">` on askfirst.now. Server: `lib/shield.ts`, `/api/shield/check|list|event`. Not yet in the Chrome Web Store (owner: $5 developer account, then set `SHIELD_STORE_URL`). If you change the extension, rebuild the zip.
- **Daily Scam Radar + 5-second quiz with streak** (`lib/radar.ts`, `/api/radar`, `app/Daily.tsx`): one real current scam per day, written with web search in English, translated (12 languages), cached per day.
- **Pause before you pay** button (`/api/pause`): emails the child "Call {name} now". **Family safe word** and **parent email** per family (account page `FamilySettings.tsx`, `PATCH /api/family`).
- **check@ email forwarding** (`/api/inbound/email`, Resend inbound webhook, Svix-verified) and **weekly family report** (Monday, in `/api/cron/daily`). Both need Resend set up: `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`, `INBOUND_EMAIL`.
- **Parent UI in 7 languages** (`lib/ui.ts`): en, es, vi, zh, ko, tl, hi.
- **Daily cron** `vercel.json` → `/api/cron/daily` 11:00 UTC (optional `CRON_SECRET`, else 6-hour lock).
- Honest limits: phones can't be blocked by a website; on phones AskFirst checks, on computers Shield blocks. Gmail inbox scanning needs a Google CASA assessment (later). WhatsApp/SMS and native apps are later steps.

## Launch checklist (next steps)

1. Owner creates a Vercel account (Sign Up, not Log in) with GitHub.
2. Import repo `trinhtamkhoii/claude-remotion-skill`, branch `claude/million-daily-profit-strategy-cekpma`, **Root Directory = `askfirst`**, framework Next.js.
3. Add **Upstash for Redis** (free) from the Vercel Marketplace. Done 2 Dec 2026: database `askfirst-redis` (Free), env prefix `KV` (`KV_REST_API_URL`, `KV_REST_API_TOKEN`); `lib/store.ts` reads either name.
4. Owner pastes secrets in Settings → Environment Variables: `ANTHROPIC_API_KEY` (from platform.claude.com, with a spending limit of about $50/month) and `ADMIN_KEY` (any long random password). Optional, each switches a feature on: Google OAuth (`GOOGLE_CLIENT_ID/SECRET`), Stripe (`STRIPE_SECRET_KEY` only; webhook secret optional), Resend (`RESEND_API_KEY`, `EMAIL_FROM`). See `askfirst/.env.example`. Claude must not type secrets into websites.
5. Deploy. Test a few real scam texts on a phone.
6. Later, only if the MVP proves itself: buy a domain (owner approves) and connect it in Vercel → Domains.
7. Stats page: `/admin?key=<ADMIN_KEY>` shows visitors, people who checked something, returning users and signups.

## How the site works (`askfirst/`)

- `lib/scam.ts`: the Claude call (model `claude-opus-5-5`, web search for checking links and shops, structured output, server-side refusal fallback). The system prompt lives here.
- `app/api/check/route.ts`: 3 free checks per visitor → sign in → trial. Covered if the person has a plan or opened a family link from someone with a plan. Records family verdicts and emails the child on scam/suspicious. Stores **counts and verdicts only, never what people submit**.
- `lib/session.ts` (signed cookie), `lib/users.ts`, `app/api/auth/*` (Google OAuth, email link), `lib/stripe.ts` + `lib/billing.ts` + `app/api/billing/*` (Checkout with inline prices, portal, webhook), `lib/family.ts` + `app/f/[id]` (parent link), `app/account` (child's page), `lib/config.ts` (feature switches from env vars).
- `app/page.tsx`: child-facing landing page; switches to a simple parent page when the phone has a family link. `app/Checker.tsx`: the big screenshot button, typing/voice, sign-in and trial pop-ups. `app/manifest.ts`: home-screen app + Android share target.
- `askfirst/README.md`: deploy steps.

## Rules we agreed on

- No fake doctors, fake testimonials or invented users in ads or on the site. Label AI voices as AI.
- Anything that spends money or posts publicly under the owner's name needs the owner's OK first.
- The owner signs into accounts and pastes secret keys personally.

## Background and other material in this repo

- `reports/Billion dollar solo startup ideas.md`: the full market research report. Ideas ranked: ClaimBack (insurance-denial appeals), compliant cash-pay telehealth, Family Scam Shield (became AskFirst), a free assistant for tradespeople, a caregiver back office, and an unpaid-invoice collector.
- `research_notes/`: raw notes behind the report.
- Competitors found: scam checkers are crowded (Bitdefender Scamio, Hacked.com scam check, Scam Scanner, SeniorShield.ai, Carefull ScamCheck, OnGuardAI). A possible edge: **non-English-speaking older immigrants** (Vietnamese, Chinese, Korean, Hindi and others), whom most tools ignore. Not decided yet.
- `remotion-motion-graphics/`, `examples/`: an open-source Remotion video skill (MIT, keep the original copyright notice). Planned use: making AskFirst ad videos with ElevenLabs voiceover, and running Meta ads only after the owner approves the budget.
