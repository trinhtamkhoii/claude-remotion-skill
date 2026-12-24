# askfirst.now: marketing videos for SaaS companies

First video free, then US$99 a month for 10. Full spec: `V1_SPEC.md`.

- `/` home page: `public/app/index.html`, `home.js`, `app.css`. Video wall files in `public/app/media/` (no audio, loaded only when on screen).
- 3D openings: `public/app/scenes.js` (six 5 second scenes drawn in the customer's colours and logo; loaded only after a link is read). Names and sample hooks: `OPENINGS` in `common.js`; what Claude is told about each: `OPENINGS` in `lib/svRules.ts`. A new opening needs an entry in all three. 2D stories: `public/app/templates/`, switched on or off by `STORIES` in `common.js`. Demo clips: `public/app/media/open-<id>.mp4` and `.jpg`.
- `/create`, `/login`: `public/app/create.html`, `create.js`.
- `/play`: the older drama game (`public/feed/`). Old `/?p2=…` links and Stripe returns still open it.
- `/studio`: owner app only (`/studio?owner=1` or a signed-in cookie); everyone else goes to `/`. Old buyers' `/studio/thanks` still works.
- API in `app/api/`, logic in `lib/`, env var names in `.env.example`.
- Tests: `python3 test/mock_server.py 8790`, then `AFTMP=<folder> python3 test/e2e.py http://127.0.0.1:8790 390` (and `1280`).

Vercel builds from the GitHub repo, root directory `askfirst`.
