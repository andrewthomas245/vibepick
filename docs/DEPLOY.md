# Deploying VibePick

**Default shape — everything on Vercel (one project, one URL):**

```
Browser ──▶ Vercel
             ├─ static: Vite frontend (frontend/dist)
             └─ /api/*: serverless function (api/[[...path]].js
                        → backend/server.js handleApi)
```

The browser only ever talks to the one Vercel domain. No CORS, no API
URLs in the bundle, no secrets client-side, no second account.

The backend code stays dual-mode on purpose (see "Splitting the backend
out later" below): `npm start` runs it as a normal always-on server,
and the Vercel wrapper imports the same request handler.

## Deploy (single project)

1. Push to GitHub, then import the repo at vercel.com → New Project.
   `vercel.json` declares everything: the Vite build, the output
   directory, and the API function's 30s ceiling. No dashboard
   settings needed.
2. In the project's **Settings → Environment Variables**, add:
   - `TMDB_API_KEY`
   - `LLM_API_KEY`

   (see `backend/.env.example` for where to get them). Add a **second
   environment entry scoped to Production only** if you want the LLM
   key kept away from preview deployments — optional.
3. Deploy. You get `https://<project>.vercel.app`.
4. Acceptance test: open `/api/health` (expect `tmdb: true`, the model
   name), then run one full quiz end to end on the live URL.

Every `git push` to main redeploys the whole thing — frontend and API
together.

## What changes between environments

| | Local (`npm run dev`) | Vercel |
|---|---|---|
| API routing | Vite dev proxy → `localhost:8787` | Serverless function, same domain |
| Keys | `backend/.env` (gitignored) | Project env vars |
| Prototype "Reset limit" button | Visible (dev build) | Absent — stripped from the bundle |
| Caches (interpretation, verify, draw-again memo) | Live forever | Reset when the function idles |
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
2. Point the frontend at it by adding one rewrite to `vercel.json`:

   ```json
   "rewrites": [
     { "source": "/api/(.*)", "destination": "https://YOUR-BACKEND/api/$1" }
   ]
   ```

3. Delete `api/[[...path]].js` (or leave it — the rewrite shadows it).

The backend stays deployable both ways from the same commit.

## Local development (unchanged)

```powershell
# backend (terminal 1)  — hot reload + .env
cd backend ; npm run dev

# frontend (terminal 2) — vite proxy forwards /api to :8787
cd frontend ; npm run dev
```
