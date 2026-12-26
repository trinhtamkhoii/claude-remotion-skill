# askfirst.now: short videos that explain your software

First video free, then US$99 a month for 10.

- `/` the order page: `public/app/index.html`, `home.js`, `flow.js` (3 ideas, pick, order), `common.js`, `site.css`.
- `/my` (also `/create`, `/login`), the customer's private page: `public/app/create.html`, `create.js`.
- API: `app/api/{ideas,orders,enter,billing,auth,me}`; logic in `lib/sv*.ts`. `lib/svIdeas.ts` picks style and format itself (formats in `public/app/concepts.json`). `lib/mail.ts` stays off until `RESEND_API_KEY` and `MAIL_FROM` are set.
- The queue: `lib/svOrder.ts`. A Redis sorted set holds who waits; each order has a step (1 to 4) and, while it is made, a stage. It does not matter who draws.
- The drawing machine: `app/api/orders/job` hands one order at a time to `company/maker/worker.py`, run by hand on our Mac. Claude writes the scene script when the machine asks (`lib/svScene.ts`, fixed lists in `lib/sceneRules.json`; `company/maker/rules.json` must be the same file). One retry, then our team draws. At most 20 tries a day. The film goes to Blob with a ten-minute pass for one file, waits in final check, and plays from `app/api/orders/film`.
- Our side: `company/tools/orders.py` lists orders, moves them, and records the one free change.
- WhatsApp is the only other way to reach us: number and texts in `public/app/common.js`. Taps are counted as event `wa`. Never send a private page link into a chat, only to the email on the order.
- Older parts: `/studio` (owner only). `/play` and `/feed` redirect to the home page; `public/feed/legal/` holds the terms, privacy and help pages.
- Env var names in `.env.example`.
- Tests: `python3 test/mock_server.py 8790`, then `AFTMP=<folder> python3 test/e2e.py http://127.0.0.1:8790 390` (also `979`, `1280`).

Vercel builds from the GitHub repo, root directory `askfirst`.
