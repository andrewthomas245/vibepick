# Deploying VibePick

**Live:** <https://vibepick-ivory.vercel.app>

**Default shape — one Vercel project, two services:**

```
Browser ──▶ Vercel
             ├─ /api/* ──▶ backend service  (backend/server.js)
             └─ /* ─────▶ frontend service (frontend/, Vite build)
```

Vercel's "services" model (declared in `vercel.json`) builds the Vite
frontend and the Node backend as two units in one deployment, and the
top-level rewrites route `/api/*` to the backend — the browser only
ever talks to the one Vercel domain. The backend service receives
requests with their original `/api/...` path, so routing inside
`server.js` works unchanged. No CORS, no API URLs in the bundle, no
secrets client-side, no second account.

The backend code stays dual-mode on purpose (see "Splitting the
backend out later" below): `npm start` runs it as a normal always-on
server, and the Vercel service calls the same exported handler.

## Deploy (single project)

1. Push to GitHub, then import the repo at vercel.com → New Project
   (or run `vercel link` with the CLI). `vercel.json` declares the two
   services and the routing — no dashboard settings needed.
2. In the project's **Settings → Environment Variables**, add:
   - `TMDB_API_KEY` (v3 key or v4 read token)
   - `LLM_API_KEY` (Groq free key from <https://console.groq.com>)

   Optional overrides: `LLM_BASE_URL`, `LLM_MODEL` (see
   `backend/.env.example`). City search and weather use Open-Meteo and
   need no key.
3. Deploy. You get `https://<project>.vercel.app`.
4. Acceptance test: open `/api/health` (expect `tmdb: true`, the model
   name), `/api/cities?q=tokyo`, and
   `/api/weather?lat=35.68&lon=139.65`; then run one full quiz end to end
   on the live URL.

Every `git push` to main that touches code redeploys the whole thing —
frontend and API together. Documentation-only commits are skipped (next
section).

## Skipping docs-only builds

The project's **Ignored Build Step** skips a deploy when only documentation
changed:

```
git diff --quiet HEAD^ HEAD -- ':(top)frontend' ':(top)backend' ':(top)vercel.json'
```

Exit `0` means "no code changed", so Vercel skips the build; exit `1`
continues. A commit that touches only `docs/`, `README.md`, or other
non-code files therefore does not produce a new deployment.

Set it once per project (Project Settings → Git → Ignored Build Step, or):

```powershell
vercel project update vibepick --ignore-command "git diff --quiet HEAD^ HEAD -- ':(top)frontend' ':(top)backend' ':(top)vercel.json'"
```

Keep this at the **project** level: a top-level `ignoreCommand` in
`vercel.json` is invalid while `services` is configured, and a
per-service `ignoreCommand` is not applied by the services build.

Confirm the setting with `vercel project inspect vibepick`, or in a
docs-only deployment's build log:

```
Running "git diff --quiet HEAD^ HEAD -- ..."
The deployment was canceled because the Ignored Build Step command returned exit code 0.
```

A skipped build leaves the current production deployment and alias
untouched. Production keeps serving the last built commit.

The command compares `HEAD` with `HEAD^`, so it inspects the newest
commit only. Normal one-commit pushes are exact. If you ever push
several commits at once, only the last commit's diff is checked — end a
mixed push with a code commit, or replace `HEAD^` with the previous
deployed SHA (`VERCEL_GIT_PREVIOUS_SHA`) if you need range semantics.

## What changes between environments

| | Local (`npm run dev`) | Vercel |
|---|---|---|
| API routing | Vite dev proxy → `localhost:8787` | Serverless function, same domain |
| Keys | `backend/.env` (gitignored) | Project env vars |
| Prototype "Reset limit" button | Visible (dev build) | Absent — stripped from the bundle |
| Caches (interpretation, verify, draw-again memo, city search, weather) | Live forever | Reset when the function idles |
| Sessions / history / favorites | Browser localStorage | Same, per browser+domain |

The cache reset is the only behavioral difference: after a quiet
period the first find pays a small rebuild cost, and a draw-again
*may* occasionally repeat an older title. Nothing breaks; the curated
fallback is never triggered by this. Custom finds run well inside the
30s function ceiling (~6s worst case measured).

## Splitting the backend out later

If the API ever outgrows serverless (databases and long-lived
connections arrive with accounts/auth, or you want warm caches), the
same code runs as an always-on process anywhere Node runs — no
refactor needed:

1. Deploy `backend/` to Railway/Render/Fly: Root Directory `backend`,
   start command `npm start`, env vars as above. `server.js` binds
   `process.env.PORT` automatically and skips the Vercel guard.
2. In `vercel.json`, drop the `backend` service and point the `/api`
   rewrite at the external host instead:

   ```json
   "rewrites": [
     { "source": "/api/(.*)", "destination": "https://YOUR-BACKEND/api/$1" },
     { "source": "/(.*)", "destination": { "service": "frontend" } }
   ]
   ```

The backend stays deployable both ways from the same commit.

## Local run, test and deploy flow

```powershell
# backend (terminal 1) — :8787, hot reload + backend/.env
cd backend ; npm run dev

# frontend (terminal 2) — Vite dev server, /api proxy forwards to :8787
cd frontend ; npm run dev
```

Use the URL Vite prints. It normally starts on `http://localhost:5173`, but
moves to the next free port when another project already owns 5173 (for example
`http://localhost:5199`); check the terminal output rather than assuming the
port. Pin one with:

```powershell
cd frontend ; npm run dev -- --port 5199 --strictPort
```

Before committing:

```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
```

Then run a quick manual smoke pass on the local URL (details in the README):
fresh quiz auto-advance, edit/Adjust-the-vibe Continue flow, autoplay on
find/rotate/make-top/favorite and stop-on-rotate, plus History/Favorites and the
single-row top bar at narrow widths. Use the dev-only **Reset limit** button or
clear localStorage keys to reset sessions/state locally.

Deploying:

```powershell
git push origin main
```

Vercel deploys **production** automatically when the commit changes
`frontend/`, `backend/` or `vercel.json` (docs-only commits are skipped). Confirm
the deployment and live result:

```powershell
vercel.cmd ls --environment production   # Ready; use vercel.cmd on Windows if .ps1 is blocked
Invoke-WebRequest https://vibepick-ivory.vercel.app/api/health -UseBasicParsing
```

Also check that `https://vibepick-ivory.vercel.app` serves the new frontend
asset hashes, not an older cached bundle.
