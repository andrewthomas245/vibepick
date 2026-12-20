# VibePick

VibePick turns a mood and an activity into **five real recommendations**. One is
presented as the **top pick**; the other four sit beside it as **alternatives**.
Rotating or promoting another pick is free. Asking for a brand-new set of five
costs one of the day's five discoveries.

**Live:** <https://vibepick-ivory.vercel.app>

## Status

**Live MVP, built and verified end to end (18 December 2026).** The core loop —
mood + activity → five verified picks → rotate / feature another pick → save
favorites → replay History — ships on Vercel. Accounts and shareable result links
are not built yet.

| Area | State |
| --- | --- |
| Discovery engine, results, favorites, history, daily limit | Live |
| Minimal-label UI, visual *How it works* scroll story, centered context rows | Live |
| Song previews, Apple/Spotify links, autoplay switch | Live |
| Add-to-home-screen shell (web manifest + iOS hint; no offline cache) | Live |
| Shareable result links (no auth) | Not started |
| Accounts, cross-device sync, server persistence | Not started |

## What you get today

- **Landing:** rotating hero posters (one movie, TV show, book, album and podcast
  per day), a two-line intro (`Tell VibePick how you feel…` / `Get five
  recommendations worth exploring.`), **Find my pick**, and a production
  **How it works** section. The How it works story uses scroll-triggered reveals
  across three scenes: mood/medium selection, the verify-and-filter orbit, and
  the five-card fan — visual only, with no interactive mock controls.
- **Quiz:** location (optional) → mood (preset or custom) → activity → music
  format when needed → review. On a fresh run, preset mood/format/activity steps
  auto-advance and location waits for **Continue**. While editing via **Adjust
  the vibe**, every step waits for **Continue**. Labels stay minimal: **Back**,
  **Continue**, **Find my 5 picks**.
- **Results:** centered context chips (`📍 city`, `✨ mood`, `🎵 intent`) above
  the featured card on desktop and mobile. The featured card shows poster,
  **Top pick** badge only on rank 1, title, metadata, quoted `tagline`, `blurb`,
  **Save** / **Saved** / **Remove**, **Rotate**, and the verified-source line.
  Four shortlist cards follow under **Also in your shortlist**, then **Keep
  exploring** with **Draw again** and **Adjust the vibe**.
- **History:** day-grouped discoveries with time, answer chips, poster minis,
  **Open**, and delete with **Undo**. A detail view (`Back to History`, or `Back
  to Favorites` when opened from a favorite) shows the date/time, a centered
  meta row (mood · intent · city), the featured card, and the other four picks.
- **Favorites:** filter tabs with counts (`All`, `Movies`, `TV shows`, `Books`,
  `Albums`, `Songs`, `Podcasts`), **Clear all** → **Confirm clear**, medium
  groups, and detail views with artwork, tagline/blurb, saved date, **Remove**,
  and **View the other four** when the source discovery still exists. Rank-1
  favorites keep their **Top pick** badge.
- **Limit:** **That’s five for today.** with a live reset countdown and
  **History** / **Home** / **My picks** buttons; after local midnight it flips
  to **Five fresh picks are ready.** History, favorites, rotate and replay stay
  free.
- **Top bar:** icon-first controls — logo, session pill (`4/5`), autoplay switch,
  History count, Favorites count — with full accessible names and tooltips.
  The dev-only **Reset** control opens **Dev → Reset sessions** locally and is
  stripped from production builds.
- **Footer:** one line — `Every pick verified on TMDB, Open Library or iTunes.`

## How it works

Every category uses the same **nomination-first** flow: the LLM nominates,
real catalogues verify, verified picks move up.

1. **Mood → intent.** A custom mood is sanitized and interpreted into validated
   constraints (calm/distress safety, named artist, director/actor/author,
   franchise/title, similar-to, exclusions, era, language, country) inside the
   same first LLM call as the nominations.
2. **LLM nomination.** One call returns a ranked JSON shortlist — rank 1 is
   the top pick — with more candidates than we need (8 single-medium, 10 for
   Surprise Me) plus each card's `tagline` and `blurb`. Constraints are
   restated explicitly in the prompt, and default diversity guidance asks for
   variety in franchise, creator, era and genre. Rank order is preserved end to
   end.
3. **Catalogue verification, then diversity selection.** Every nominee is
   checked against its real catalogue — TMDB for movies/TV, Open Library for
   books, iTunes for podcasts and music. Unverified nominees, constraint
   violations and excluded titles are thrown out; verified ones move up keeping
   their original rank order. If fewer than five verified picks are eligible, a
   second nomination round avoids everything already attempted. Diversity
   guardrails then choose the five from the verified pool, relaxing in rank
   order if needed (see below).
4. **Cards.** Five verified picks are returned in their original rank order
   with real artwork, metadata and nominated copy. Any LLM failure (unavailable,
   rate-limited, timeout, invalid response), catalogue outage, or fewer than
   five verified picks returns an explicit error message and **never consumes a
   session** and never silently falls back to curated picks.

**Diversity is a default, not a theme.** Unless you explicitly ask for a
specific artist, director/creator/author, title/franchise/studio or decade, the
shortlist aims for variety: at most two picks per creator, franchise or release
year, at most three per decade or genre (where catalogue metadata exists), a
mix of widely loved and lesser-known/cult picks, and a spread of eras. Naming a
dimension waives only that dimension — five Christopher Nolan films, five Star
Wars films or five Taylor Swift songs still come back as asked, and an actor
request still varies directors and eras. If strict caps would cost a fifth
verified pick, the remainder is filled in original rank order, so diversity
never causes a failure. Guardrails add **no LLM call** and no quota cost; the
logic lives in `backend/diversity.js` and details are in `docs/SPECS.md`
section 6.3.

**Card copy is intentionally restrained.** Each pick carries:

- `tagline` — lowercase, max 8 words, one concrete image or honest feeling
  specific to the work (e.g. “a warm marmalade hug of a movie”), not vague
  alliteration or ad-copy filler.
- `blurb` — one crisp sentence (12–16 words) in plain, specific English grounded
  in the overview, without invented plot points, names, awards or facts.

Both prompts share the rules in `backend/copy.js`. `backend/why.js` is only the
fallback copy safety net (template taglines + existing overview/blurb) if a
verified pick is missing copy; it does not add an extra LLM call on the normal
path.

**City and weather are optional context.** Search runs on Open-Meteo geocoding
(worldwide, keyless) with a bundled fallback list, so any city can be found.
The chosen city's live conditions come from Open-Meteo and are passed to the
nomination prompt as gentle colour — enough to favour a cozy mystery on a
rainy night, never enough to override the mood or an explicit request. If
weather is unavailable, picks are made on mood alone.

**Failures never cost a discovery.** LLM outages, free-tier 429 limits, timeouts,
invalid LLM output, and TMDB/Open Library/iTunes outages return an explicit
`{ source: "error", error: { code, message } }` response with a mapped user
message on the results screen (**Try again** / **Adjust the vibe**). The client
spends a daily session only when it receives five verified recommendations.

**Built for the Groq free tier.** Custom interpretation rides inside the first
nomination call (no separate prewarm request), prompts and card copy are compact,
a second round asks only for missing spares, transient LLM failures get at most
one retry, only a short 429 reset (≤ 8s) is retried once, long quota lockouts
fail fast, and verification results are cached for 30 minutes. Every response
includes lightweight `verification` metrics (`llmCalls`, `rounds`, `nominated`,
`verified`, `rejected`, `survivalRate`).

**One field rename worth knowing:** card copy is stored and returned as
`tagline` (formerly `why`). The frontend migrates older `localStorage` history
and favorites automatically, and prompt parsers still tolerate legacy `why`
input; `/api/discover` emits only `tagline`.

The repository includes a **100-case custom-message test suite**
(`scripts/custom-moods.json` + `scripts/test-custom-moods.mjs`) covering
emotional safety, direct artists, franchises, similar-to requests,
director/actor exclusions, and genre/era/format/Surprise mixes. An hourly batch
runner (`scripts/run-mood-batch.mjs`) runs 10 cases at a time with `--resume`
(skipping completed cases and retrying quota-blocked ones) and starts the local
backend if needed; progress is appended to gitignored
`scripts/reports/automation.log`.

**The landing hero rotates at 8 AM.** Five real posters — movie, TV show, book,
album, podcast — advance to the next set at 08:00 local time from a bundled
101-poster pool (30 movies, 19 TV shows, 20 books, 18 albums, 14 podcasts). It
is a date calculation, not a cron job: no runtime catalogue call, no scheduled
build, no cold start. Each category rotates through a seeded shuffle that
reseeds when its pool wraps, so the cards look randomly varied while the same
day always shows the same five. Add or replace pool titles with
`node scripts/fetch-hero-posters.mjs`.

**Songs play; albums and podcasts link out.** Song cards offer a 30-second
Apple preview with play/pause, progress and store links; album and podcast
cards link out without a clip, because an album has no single preview and Apple
exposes full podcast episodes rather than short ones. Each listen row keeps
short labels — **Play preview**, **Apple Music** (or **Apple Podcasts** for
shows), and **Spotify**. Only one preview plays at a time. It stops on
navigation, rotate or a new draw — except when the very same item stays
featured, as when a saved favorite opens its original five. A top-bar **Autoplay**
switch (off by default, persisted in `localStorage` under
`vibepick-proto-autoplay-v1`) starts the featured song's preview automatically
after a find, a rotate/feature action, promoting a song to the top pick, or
opening a saved favorite song (songs only). Spotify's preview URLs were retired
for new apps in November 2024, so audio is Apple's. Apple links resolve to the
exact track/album/show through the keyless iTunes API, falling back to an Apple
search page. Spotify resolves to the exact item when `SPOTIFY_CLIENT_ID` and
`SPOTIFY_CLIENT_SECRET` are set, and to a Spotify search deep link otherwise.
The Spotify button hands off to the installed app — universal links on
iOS/Android, a `spotify:` URI on desktop with a web-player fallback if the app
is missing; Apple links open the store page.

Details, weights, and per-source appendices: [`docs/ALGORITHM.md`](docs/ALGORITHM.md).

## Stack (as built)

| Layer | Implementation |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite, static build on Vercel |
| Backend | One Node.js ESM service (`backend/server.js`), no framework |
| LLM | Groq `openai/gpt-oss-120b` through any OpenAI-compatible endpoint |
| Catalogue | TMDB (movies/TV), Open Library (books), iTunes (podcasts; music verification) |
| Location | Open-Meteo geocoding + forecast (keyless), bundled city fallback |
| Playback | Apple 30-second previews; Spotify and Apple Music/Podcasts links |
| State | Browser `localStorage` — no accounts, no database |
| Hosting | One Vercel project with two services and an `/api` rewrite |

All provider keys stay server-side. The frontend never holds secrets and never
calls a catalogue or the LLM directly.

## Repository layout

```text
docs/           Product spec, algorithm deep dive, deployment notes, static prototype reference
frontend/       React + TypeScript app (Vite)
backend/        Node service: discovery engine, interpretation, card copy, catalogue verifiers
scripts/        Hero poster pool helper, 100-case custom-mood suite, hourly batch runner
api/            Vercel serverless adapter delegating /api/* to backend/server.js
```

## API surface

All endpoints are `GET` and return JSON. The frontend talks only to this service
(same origin via Vercel rewrite or the Vite dev proxy).

| Endpoint | Purpose |
| --- | --- |
| `/api/discover` | Generate five verified picks. Query: `intent`, `mood`, `custom`, `format`, `weather`, `exclude`. |
| `/api/health` | `{ ok, tmdb, llm, llmModel }` |
| `/api/cities?q=…` | Open-Meteo city search with bundled fallback |
| `/api/weather?lat=…&lon=…` | Current conditions for a selected city |
| `/api/interpret?custom=…` | Compatibility endpoint for mood interpretation preview |
| `/api/tmdb/search?type=movie\|tv&title=…` | Runtime TMDB verification/search helper |
| `/api/music/search?type=song\|album&title=…&artist=…` | Runtime iTunes music lookup |
| `/api/podcast/search?show=…` | Runtime iTunes podcast lookup |
| `/api/listen?medium=song\|album\|podcast&title=…&artist=…` | Preview URL (songs) + exact Apple/Spotify destinations |

`/api/discover` success shape (abbreviated to one pick):

```json
{
  "source": "engine",
  "picks": [
    {
      "id": "tmdb-movie-155",
      "title": "The Dark Knight",
      "medium": "movie",
      "year": 2008,
      "meta": "2h 32m",
      "rating": 8.5,
      "tagline": "a rain-slicked city pushed to its edge",
      "blurb": "A masked vigilante faces a chaos-loving criminal who wants to prove anyone can break.",
      "image": "https://image.tmdb.org/t/p/w500/...",
      "vibes": ["energetic", "curious"],
      "emoji": "🎬",
      "p1": "#1f2937",
      "p2": "#0b1020"
    }
  ],
  "interpretation": null,
  "verification": {
    "llmCalls": 1,
    "rounds": 1,
    "nominated": 8,
    "verified": 8,
    "rejected": 0,
    "survivalRate": 100
  }
}
```

Failure shape (HTTP 200 with explicit error; the client maps `code` to exact
copy and spends no session):

```json
{
  "source": "error",
  "error": {
    "code": "llm_rate_limit",
    "message": "We've reached our recommendation limit. Please try again later."
  },
  "verification": { "llmCalls": 1, "rounds": 0 }
}
```

As-built error codes: `invalid_request`, `llm_unavailable`, `llm_rate_limit`,
`llm_auth`, `llm_timeout`, `llm_invalid_response`, `catalog_unavailable`,
`insufficient_verified`, `server_error`.

## Local development

Requires Node.js 18+.

```powershell
# 1. Backend environment (gitignored)
copy backend\.env.example backend\.env
#    TMDB_API_KEY  — required for live movie/TV results
#    LLM_API_KEY   — required for discovery; missing/invalid keys return an explicit error, never curated fallback
#    Optional: LLM_BASE_URL, LLM_MODEL, PORT, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET

# 2. Backend (terminal 1) — http://localhost:8787, hot reload
cd backend
npm install
npm run dev

# 3. Frontend (terminal 2) — Vite dev server, /api proxied to :8787
cd frontend
npm install
npm run dev
```

Open the URL Vite prints. It normally uses `http://localhost:5173`, but if that
port is already taken by another project Vite moves to the next free port (for
example `http://localhost:5199`) — don't assume 5173 is this app. To pin a port:

```powershell
npm run dev -- --port 5199 --strictPort
```

Check the backend is healthy and proxying keys correctly:

```powershell
Invoke-WebRequest http://localhost:8787/api/health -UseBasicParsing
# {"ok":true,"tmdb":true,"llm":true,"llmModel":"openai/gpt-oss-120b"}
```

`npm start` in `backend/` runs the same code as a normal always-on server; on
Vercel the exported handler is used instead, so the backend stays deployable
both ways from the same commit.

### Checks before committing

There is no automated browser test suite; run the static checks and a quick
manual pass on the local URL.

```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
```

Backend syntax check (no build step):

```powershell
node --check backend/server.js
node --check backend/nominate.js
node --check backend/why.js
node --check backend/engine.js
```

Custom-message integration check (needs the local backend and `LLM_API_KEY`;
the runner paces requests for the free LLM tier and writes reports to gitignored
`scripts/reports/`):

```powershell
# One batch of 10 not-yet-completed cases (skips PASS/FAIL, retries blocked):
node scripts/run-mood-batch.mjs --limit 10 --delay 18000 --retries 0

# Or run the full suite manually with pacing:
node scripts/test-custom-moods.mjs --base http://localhost:8787 `
  --delay 18000 --retries 0 --resume --out scripts/reports/custom-moods-report.json
```

`--resume` skips cases already completed (PASS or genuine FAIL) and retries only
cases marked `BLOCKED` by a free-tier quota/outage. If the batch runner is
scheduled hourly with the same command, it becomes a no-op once all 100 cases
are complete.

Manual smoke pass:

1. **Landing:** two-line lede renders on separate lines; hero float cards load;
   *How it works* scenes reveal on scroll.
2. **Fresh find:** location Continue → preset mood auto-advances → picking
   auto-advances → **Find my 5 picks** consumes one session and shows results
   with centered context chips.
3. **Edit flow:** **Adjust the vibe** → every step waits for Continue; preset
   mood/picking do **not** auto-advance.
4. **Results/history:** featured card has `tagline` + `blurb`; **Rotate** and
   tapping an alternative are free; **Top pick** badge stays on rank 1 in
   results, history list/detail, and favorites.
5. **History/Favorites:** detail meta row `🎭 mood · medium · 📍 city` is
   centered on desktop and mobile; favorite detail shows **View the other four**
   when its history record exists, and legacy saved data still displays.
6. **Autoplay:** toggle the top-bar switch on; a featured song starts after a
   find, rotate, make-top or opening a saved favorite song. Rotating stops the
   old clip before playing the new one; albums/podcasts have no clip.
7. **Reset local state:** use the dev-only **Reset** → **Reset sessions** control
   or clear the localStorage keys below.

## Browser storage keys

| Key | Holds |
| --- | --- |
| `vibepick-proto-sessions-v1` | Local day and discoveries used (max five) |
| `vibepick-proto-history-v1` | Discovery records, newest first, including `topId` and `tagline` |
| `vibepick-proto-favorites-v2` | Saved items across all six media types + `savedAt`/`topPick`/`historyId` |
| `vibepick-proto-autoplay-v1` | Music preview autoplay preference (`1` when on) |

Older history/favorites that stored card copy under `why` load with the value
migrated into `tagline`. A missing `topId` falls back to the first stored pick.

## Deployment

One Vercel project, two services (`frontend` + `backend`), with `/api/*` routed
to the backend and everything else to the frontend.

```powershell
git add -A
git commit -m "Describe the change"
git push origin main
```

A push to `main` that touches `frontend/`, `backend/` or `vercel.json`
automatically builds and deploys both services. Commits that only change
documentation are skipped by the project's Ignored Build Step, leaving the
current production deployment in place.

Verify a deploy:

```powershell
vercel.cmd ls --environment production   # should show the newest deployment as Ready
Invoke-WebRequest https://vibepick-ivory.vercel.app/api/health -UseBasicParsing
# The live index.html should reference the new frontend asset hashes.
```

Full setup, environment variables, the docs-only skip rule, and the
split-backend-later path: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Product rules quick reference

- **Five discoveries per local day.** One successful, verified discovery costs
  one; any failed generation (LLM unavailable, rate-limited, timed out, invalid
  output, catalogue outage, or fewer than five verified) costs none and shows a
  clear error message instead of fallback picks.
- **Free:** rotate, feature another pick, save/remove favorites, browse History,
  replay a discovery, delete a history record, clear favorites.
- **Top pick** is rank 1 of the shortlist — the one VibePick picked. Rotate and
  promote only change which card is featured; the badge always stays on rank 1
  wherever it renders.
- **Promote by tapping.** Clicking an alternative card features it at the top
  (free, no session). Save/Remove and listen controls stay separate.
- **History and favorites are independent:** deleting a discovery keeps its
  saved favorites; any pick (including alternatives) can be saved. Favorites
  open a detail view with a link back to their source discovery if it still
  exists.
- **City is optional.** Search any city; when one is picked, live weather nudges
  the five picks within the mood (capped +1), and the discovery stores the
  city/weather it was made in.
- **Albums and individual songs never mix** in one discovery.
- **Podcast picks are shows**, not individual episodes.
- **No silent fallback.** Missing LLM keys, provider errors and catalogue
  failures produce explicit mapped errors; failed attempts never consume quota.
- **Centered context rows:** results chips are centered on desktop and mobile;
  history/favorite-detail meta rows are centered at all widths.

## Documentation

- [`docs/SPECS.md`](docs/SPECS.md) — authoritative product and technical
  specification, version 3.2, consistently split into **AS-BUILT** (the live
  MVP), **TARGET ARCHITECTURE** (planned FastAPI/Neon/DeepSeek stack, not
  deployed) and **FUTURE** (postponed). See the category legend and document
  map at the top.
- [`docs/ALGORITHM.md`](docs/ALGORITHM.md) — how a mood becomes five ranked
  picks, including per-source appendices and card-copy rules.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — Vercel services setup, the docs-only build
  skip, and local runs.
- [`docs/prototype/`](docs/prototype/) — static single-file prototype kept as a
  behavioural reference, with notes on where the live app differs.
