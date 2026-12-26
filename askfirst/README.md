# askfirst.now: short videos that explain your software

First video free, then US$99 a month for 10.

- `/` the order page: `public/app/index.html`, `home.js`, `flow.js` (3 ideas, pick, order), `common.js`, `site.css`.
- `/my` (also `/create`, `/login`), the customer's private page: `public/app/create.html`, `create.js`.
- API: `app/api/{ideas,orders,enter,billing,auth,me}`; logic in `lib/sv*.ts`. `lib/svIdeas.ts` picks style and format itself (formats in `public/app/concepts.json`). `lib/mail.ts` stays off until `RESEND_API_KEY` and `MAIL_FROM` are set.
- Our side: `company/tools/orders.py` lists orders and moves them through steps 1 to 4.
- Older parts: `/studio` (owner only). `/play` and `/feed` redirect to the home page; `public/feed/legal/` holds the terms, privacy and help pages.
- Env var names in `.env.example`.
- Tests: `python3 test/mock_server.py 8790`, then `AFTMP=<folder> python3 test/e2e.py http://127.0.0.1:8790 390` (also `979`, `1280`).

Vercel builds from the GitHub repo, root directory `askfirst`.
