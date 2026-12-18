# VibePick

VibePick turns a mood and an activity into **five real recommendations**. One is
presented as the **top pick**; the other four sit beside it as **alternatives**.
Rotating to a different top pick is free. Asking for a brand-new set of five
costs one of the day's five discoveries.

**Live:** <https://vibepick-ivory.vercel.app>

## Status

**Live MVP, built and verified end to end.** The core loop — mood + activity →
five verified picks → rotate / feature another pick → save favorites → replay
History — ships on Vercel. Accounts and shareable result links are not built yet.

| Area | State |
| --- | --- |
| Discovery engine, results, favorites, history, daily limit | Live |
| PWA / iOS home-screen install | Live |
| Shareable result links (no auth) | Not started |
| Accounts, cross-device sync, Neon persistence | Not started |

## How it works

Every category uses the same **nomination-first** flow: the LLM nominates,
real catalogues verify, verified picks move up.

1. **Mood → intent.** A custom mood is sanitized and interpreted into validated
   constraints (calm/distress safety, named artist, director/actor/author,
   franchise/title, similar-to, exclusions, era, language, country) inside the
   same first LLM call as the nominations.
2. **LLM nomination.** One call returns a ranked JSON shortlist — rank 1 is
   the top pick — with more candidates than we need (8 single-medium, 10 for
   Surprise Me) plus each card's tagline and blurb. Constraints are restated
   explicitly in the prompt.
3. **Catalogue verification.** Every nominee is checked against its real
   catalogue — TMDB for movies/TV, Open Library for books, iTunes for podcasts
   and music. Unverified nominees, constraint violations and excluded titles
   are thrown out; verified ones move up keeping their original rank order.
   If fewer than five verify, a second nomination round avoids everything
   already attempted.
4. **Cards.** The first five verified picks are returned with real artwork,
   metadata and the nominated copy. Any LLM failure (unavailable, rate-limited,
   timeout, invalid response), catalogue outage, or fewer than five verified
   picks returns an explicit error message and **never consumes a session**.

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

**Songs play, albums and podcasts link out.** Song cards offer a 30-second
Apple preview with play/pause, progress and store links; album and podcast
cards link out without a clip, because an album has no single preview and Apple
exposes full podcast episodes rather than short ones. Every listen row leads
with "Open in Apple Music" (songs, albums) or "Open in Apple Podcasts" (shows),
followed by "Open in Spotify"; the preview label names its Apple Music source.
Only one preview plays at a time. It stops on navigation, rotate or a new draw —
except when the very same item stays featured, as when a saved favourite opens
its original five. A top-bar **Autoplay** switch (off by default, persisted in
`localStorage`) starts the featured song's preview automatically after a find,
a rotate/feature action, promoting a song to the top pick, or opening a saved
favourite song (songs only — albums and podcasts have no clip). The setup quiz
offers Continue on the mood and format steps when returning through "Adjust the
vibe", so an existing choice does not need to be re-selected. Spotify's own preview URLs were retired
for new apps in November 2024, so the audio is Apple's. Apple links resolve to the exact
track/album/show through the keyless iTunes API, falling back to an Apple
search page. Spotify resolves to the exact item when `SPOTIFY_CLIENT_ID` and
`SPOTIFY_CLIENT_SECRET` are set, and to a Spotify search deep link otherwise.
History and favourites resolve on demand, so old saved picks work without a
migration. The Spotify button hands off to the installed app — universal links
on iOS/Android, a `spotify:` URI on desktop with a web-player fallback if the
app is missing; Apple links open the store page.

Details, weights, and per-source appendices: [`docs/ALGORITHM.md`](docs/ALGORITHM.md).

## Stack (as built)

| Layer | Implementation |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite, static build on Vercel |
| Backend | One Node.js service (`backend/server.js`), no framework |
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
backend/        Node service: discovery engine, interpretation, card copy
scripts/        Build-time helpers (hero poster pool), 100-case custom-mood suite, hourly batch runner
```

## Local development

Requires Node.js 18+.

```powershell
# 1. Backend environment (gitignored)
copy backend\.env.example backend\.env
#    TMDB_API_KEY  — required for live movie/TV results
#    LLM_API_KEY   — required for discovery; missing/invalid keys return a clear error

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
# {"ok":true,"tmdb":true,"llm":true,"llmModel":"..."}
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

1. **Fresh find:** location Continue → preset mood auto-advances → picking
   auto-advances → **Find my 5 picks** consumes one session and shows results.
2. **Edit flow:** **Adjust the vibe** → location shows Continue; preset mood and
   picking show Continue and do **not** auto-advance; custom mood keeps its
   textarea + Continue and waits.
3. **Autoplay:** toggle the top-bar switch on; a featured song starts playing
   after a find, rotate, make-top-pick or opening a saved favorite song. Rotating
   stops the old clip before playing the new one; turning autoplay off leaves
   rotations silent. Albums/podcasts have no clip.
4. **Layouts/state:** top bar stays on one row at narrow widths; Favorites,
   History, Draw again and Rotate behave as expected.
5. **Reset local state:** use the dev-only **Reset limit** control or clear the
   localStorage keys below. The control is stripped from production builds.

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
vercel ls --environment production   # use `vercel.cmd` on Windows if .ps1 scripts are blocked
Invoke-WebRequest https://vibepick-ivory.vercel.app/api/health -UseBasicParsing
# The live index.html should reference the new frontend asset hashes.
```

`vercel ls --environment production` (or `vercel.cmd` on Windows) should show the
newest production deployment as **Ready**, and
<https://vibepick-ivory.vercel.app> should serve the updated build. Full setup,
environment variables, the docs-only skip rule, and the split-backend-later
path: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Product rules quick reference

- **Five discoveries per local day.** One successful, verified discovery costs
  one; any failed generation (LLM unavailable, rate-limited, timed out, invalid
  output, catalogue outage, or fewer than five verified) costs none and shows a
  clear error message instead of fallback picks.
- **Free:** rotate, feature another pick, save/remove favorites, browse History,
  replay a discovery, delete a history record.
- **Top pick** is rank 1 of the shortlist — the one VibePick picked. Rotate and
  promote only change which card is featured.
- **Promote by tapping.** Clicking an alternative card features it at the top
  (free, no session). The **Top pick** badge stays on the rank-1 item wherever
  it appears — featured or in the shortlist — so promoting another card never
  moves the badge off the pick we chose. Save is a separate control.
- **History opens on click.** Choosing a discovery opens the history-style detail
  view; tapping one of its cards features that pick, and the badge still tracks
  rank 1.
- **Favorites open on click.** A saved item expands into a detail view with its
  artwork, tagline/blurb, saved date, Back, and Remove. A favorite that was rank 1
  keeps its **Top pick** badge, and the detail view links to the discovery it
  came from so you can see the other four picks from that draw.
- **City is optional.** Search any city; when one is picked, live weather nudges
  the five picks within the mood (capped +1), and the discovery stores the
  city/weather it was made in.
- **Albums and individual songs never mix** in one discovery.
- **No ratings floor** — only vote-count/signal floors.
- History and favorites are independent: deleting a discovery keeps its
  favorites, and any pick (including alternatives) can be saved.

Browser storage keys (also used by the static prototype):

| Key | Holds |
| --- | --- |
| `vibepick-proto-sessions-v1` | Local day and discoveries used (max five) |
| `vibepick-proto-history-v1` | Discovery records, newest first, including `topId` |
| `vibepick-proto-favorites-v2` | Saved items across all six media types |
| `vibepick-autoplay-v1` | Music preview autoplay preference (`1` when on) |

The dev-only **Reset limit** control is gated behind `import.meta.env.DEV` and
is stripped from production builds.

## Documentation

- [`docs/SPECS.md`](docs/SPECS.md) — authoritative product and technical
  specification (product rules; see the as-built note at the top for where the
  deployed stack differs from the longer-term architecture sections).
- [`docs/ALGORITHM.md`](docs/ALGORITHM.md) — how a mood becomes five ranked
  picks, including per-source appendices.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — Vercel services setup, the docs-only build
  skip, and local runs.
- [`docs/prototype/`](docs/prototype/) — the static single-file prototype that
  remains the behavioural reference for the UI and interaction rules, with a
  short list of where the live app now differs (tap-to-promote, Top pick badge
  stickiness, favorites detail, saved-pick badges and history links).
