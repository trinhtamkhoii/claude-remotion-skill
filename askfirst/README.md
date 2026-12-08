# askfirst.now: the website

A TikTok-style feed of 1-minute animated dramas where viewers vote on what happens next.

- `public/feed/index.html`: the whole app (one static page). `public/feed/catalog.json`: the shows. **Empty until a story is proven (10,000+ views on social).** While it's empty, the page shows "First shows drop soon" with sign-up and invite-a-friend credits.
- `app/api/`: wallet and credits (`wallet`, `unlock`, `play`, `credits/*`, `billing/webhook`), accounts (`viewer/*`, `auth/google`), daily check-in, invites (`ref`), votes, stats (`event`), ranking (`feed`), AI endings (`ai/ending`).
- `lib/`: `wallet.ts` (prices and packs), `redis.ts` (Upstash), `viewer.ts` (accounts), `credits.ts` + `stripe.ts` (Stripe Checkout), `aiEnding.ts` (Claude).

## Switches (Vercel → Settings → Environment Variables; the owner pastes secrets)

| Variable | Turns on |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Database (Upstash, already connected) |
| `STRIPE_SECRET_KEY` | Buying credits |
| `ANTHROPIC_API_KEY` | "Write your own ending" |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" |

Deploys automatically from this branch (Vercel project `askfirst`, root directory `askfirst`).
