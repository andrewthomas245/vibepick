# Deploying VibePick

Two services, both free tiers:

```
Browser ──▶ Vercel (static frontend)  ──/api/* proxy──▶ Railway / Render / Fly (backend)
```

The browser only ever talks to the Vercel domain. `vercel.json` at the
repo root transparently forwards every `/api/*` request to the backend
host, so the frontend's relative fetches work unchanged in production —
no CORS, no API URLs in the bundle, no secrets client-side.

## 1. Backend (deploy first)

Any host that runs a plain Node process works — Railway, Render, or
Fly.io. Settings are the same everywhere:

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Start command | `npm start` |
| Environment | `TMDB_API_KEY`, `LLM_API_KEY` (see `backend/.env.example`) |

- The server binds `process.env.PORT` (hosts assign it automatically)
  and reads keys from the platform's environment — no `.env` file
  needed in production.
- **Render free-tier caveat**: it spins the service down after ~15 min
  of inactivity, so the first request after a quiet stretch pays a
  ~30–60s cold start. Railway and Fly keep the process warm (paid
  tiers). If that latency matters, prefer those.
- Verify after deploy: open `https://YOUR-BACKEND-URL/api/health` —
  it should report `tmdb: true` and the model name.

## 2. Frontend (Vercel)

1. **Replace the placeholder** in `vercel.json` — set
   `"destination": "https://YOUR-BACKEND-URL/api/$1"` (the URL from
   step 1). The placeholder fails loudly, so this is the one edit you
   cannot skip.
2. Push to GitHub and import the repo at vercel.com → New Project.
   Vercel reads `vercel.json` from the root: no framework preset or
   dashboard settings needed. Build = `cd frontend && npm ci && npm run
   build`, output = `frontend/dist`, SPA fallback included.
3. Deploy, then run one quiz end to end against the live URL.

## What changes between environments

| | Local (`npm run dev`) | Production |
|---|---|---|
| API routing | Vite dev proxy → `localhost:8787` | Vercel rewrite → backend host |
| Keys | `backend/.env` (gitignored) | Host env vars |
| Prototype "Reset limit" button | Visible (dev build) | Absent — stripped from the bundle |
| Sessions / history / favorites | Browser localStorage | Same localStorage, per browser+domain |

Nothing else moves: the scoring engine, the LLM pipeline, and the
curated fallback behave identically.
