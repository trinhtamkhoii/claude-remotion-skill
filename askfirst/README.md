# askfirst.now: the website

A TikTok-style feed of 1-minute animated dramas where viewers vote on what happens next.

- `public/feed/index.html`: the whole app (one static page). `public/feed/catalog.json`: the shows. **Empty until a story is proven (10,000+ views on social).** While it's empty, the page shows "First shows drop soon" with sign-up and invite-a-friend credits.
- `app/api/`: wallet and credits (`wallet`, `unlock`, `play`, `credits/*`, `billing/webhook`), accounts (`viewer/*`, `auth/google`), daily check-in, invites (`ref`), votes, stats (`event`), ranking (`feed`), AI endings (`ai/ending`).
- `lib/`: `wallet.ts` (prices and packs), `redis.ts` (Upstash), `viewer.ts` (accounts), `credits.ts` + `stripe.ts` (Stripe Checkout), `aiEnding.ts` (Claude).

## Swipe to Decide (hard rule for every episode)
- The last **5 seconds** of an episode with a `poll` are the decision: the question and two labels appear, the video freezes on its last frame, and the viewer swipes **left = A**, **right = B** (or taps a label, or presses ← / →). It never auto-picks. Up/down always means another video.
- After the swipe: real vote % flash, then the chosen branch of the next episode plays (`br.a` / `br.b`). If there's no next episode yet, a panel shows the countdown, share, comments and "write your own ending".
- Instagram "link in bio": `https://askfirst.now/?at=decide#<series>-<ep>` opens that episode 5 seconds before the end.
- Catalog fields per episode: `poll {id: "<series>-<n>", q, a, b}`, `br {a:{src,poster}, b:{src,poster}}`, optional `pinned [{by, kind: "team"|"character", t}]` (shown labelled at the top of comments).
- Comments (`/api/comments`): real viewers only, ⬅/➡ badge from their real vote, no links/emails/phones/swearing, 1 per 20 s and 30 per day, hidden after 3 reports.

## Switches (Vercel → Settings → Environment Variables; the owner pastes secrets)

| Variable | Turns on |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Database (Upstash, already connected) |
| `STRIPE_SECRET_KEY` | Buying credits |
| `ANTHROPIC_API_KEY` | "Write your own ending" |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" |

Deploys automatically from this branch (Vercel project `askfirst`, root directory `askfirst`).
