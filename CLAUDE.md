# Project context: read this first

This file brings any new Claude session up to speed. The owner is a solo founder based in Australia (moving to Dubai next year) who wants Claude to do as much of the work as possible. Be direct, act instead of asking when the next step is obvious, and keep messages short.

## What we're building: AskFirst

A free AI **scam checker** for older adults and their families. Someone pastes a suspicious text or email, describes a phone call, says it out loud, or uploads a screenshot. Claude answers in plain words: **scam / be careful / looks OK / not sure**, gives reasons and next steps, and can read the answer aloud or send it to family. For online shops, it warns when product photos look AI-generated or the shop looks fake.

- **Goal of this stage:** a cheap test. If about **100 people sign up and keep coming back**, we build the phone app. The app would have one big button that checks what's on screen (floating button on Android, back-tap or Share on iPhone) and alerts family.
- **Business model later:** adult children pay about $15/month or $149/year to protect their parents. Payments through Stripe.
- **Long-term ambition:** $1M/day revenue. The market research says this is a 3–5 year, top-0.1% outcome at best. Be honest about that, but build so it can scale.

## Status (as of 2 Dec 2026)

- `askfirst/`: **finished, working Next.js website** (builds cleanly). Not deployed yet.
- Domain: **askfirst.us** is available (about $15) but **not bought**. Warning: .us domains require a US person or US company, and the owner is in Australia. Alternatives: askfirst.shop or askfirst.store, or register a US company first (for example Stripe Atlas).
- Vercel: **no account yet.** Logging in returned "Account not found", so the owner must click **Sign Up → Continue with GitHub** (the GitHub account that owns `trinhtamkhoii/claude-remotion-skill`) and choose the free Hobby plan.

## Launch checklist (next steps)

1. Owner creates a Vercel account (Sign Up, not Log in) with GitHub.
2. Import repo `trinhtamkhoii/claude-remotion-skill`, branch `claude/million-daily-profit-strategy-cekpma`, **Root Directory = `askfirst`**, framework Next.js.
3. Add **Upstash for Redis** (free) from the Vercel Marketplace. It sets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
4. Owner pastes secrets in Settings → Environment Variables: `ANTHROPIC_API_KEY` (from platform.claude.com, with a spending limit of about $50/month) and `ADMIN_KEY` (any long random password). Claude must not type secrets into websites.
5. Deploy. Test a few real scam texts on a phone.
6. Buy the domain (owner approves the purchase) and connect it in Vercel → Domains.
7. Stats page: `/admin?key=<ADMIN_KEY>` shows visitors, people who checked something, returning users and signups.

## How the site works (`askfirst/`)

- `lib/scam.ts`: the Claude call (model `claude-opus-5-5`, web search for checking links and shops, structured output, server-side refusal fallback). The system prompt lives here.
- `app/api/check/route.ts`: 2 free checks per visitor, then a free email signup; daily limit per user. Stores **counts only, never what people submit**.
- `app/api/signup`, `app/api/visit`: signups and visit counting. `lib/store.ts`: Upstash Redis in production, `.data/store.json` locally.
- `app/page.tsx`, `app/Checker.tsx`: senior-friendly UI (big text, voice input, photo upload, read aloud, share with family).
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
