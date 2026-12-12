# VibePick

VibePick turns a mood and an activity into **five real recommendations**. One is
presented as the **top pick**; the other four sit beside it as **alternatives**.
Rotating to a different top pick is free. Asking for a brand-new set of five
costs one of the day's five discoveries.

## Status

Phase 1 (frontend prototype, React + TypeScript, mock data) — in progress.

| Phase | Deliverable |
| --- | --- |
| 1 | React + TypeScript frontend with mock data and local storage |
| 2 | FastAPI backend with real catalogue APIs (TMDB first) |
| 3 | DeepSeek LLM ranking with validation |
| 4 | Neon PostgreSQL persistence, quota, identity |
| 5 | Vercel + Neon deployment |

## Repository layout

```text
docs/           Authoritative specification (SPECS.md) and the static prototype reference
frontend/       React + TypeScript app (Phase 1)
backend/        FastAPI modular monolith (Phase 2+)
```

## Documentation

- [`docs/SPECS.md`](docs/SPECS.md) — the single authoritative product and
  technical specification.
- [`docs/prototype/`](docs/prototype/) — the static single-file prototype that is
  the behavioural reference for the UI and interaction rules.

## Development

Phase 1 frontend (once scaffolded):

```bash
cd frontend
npm install
npm run dev
```
