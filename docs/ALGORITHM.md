# The VibePick Discovery Algorithm

How a mood becomes five ranked picks. Every category now uses the same
**nomination-first** flow: the LLM proposes a ranked, oversized shortlist
including the top pick, then each nominee is verified against a real catalogue.
Anything unverified — or violating the request's constraints — is thrown out,
and the verified nominees move up in their original order.

> **Five honest picks for the evening you're actually having.**
> Rank 1 is always the top pick and always a real, verified work.

```
mood input (preset or free text)
   │
   ▼
sanitize custom text
   │
   ▼
ONE LLM nomination call  ──► structured interpretation (custom requests)
   │                          + ranked shortlist (rank 1 = top pick)
   │                          + tagline / blurb card copy
   │                          (8 candidates single-medium, 10 surprise)
   ▼
per-medium catalogue verification (TMDB / Open Library / iTunes)
   • unverified nominations are discarded
   • constraint violations are discarded
   • verified nominees keep their original rank order
   ▼
fewer than 5 verified? ──► one more nomination round, avoiding everything
   │                       already attempted/showed
   ▼
five verified picks selected by default diversity guardrails ──► palette / emoji decoration ──► response
   (any LLM failure, catalogue outage, or fewer than five verified → explicit
    error response; no session is consumed)
```

Current coverage: **every intent runs this flow** — movie/TV (TMDB), books
(Open Library), podcasts (iTunes), music albums/songs (iTunes), and surprise
mixes dispatched to the matching verifier per nominee.

The shared orchestration lives in `backend/pipeline.js` and
`backend/nominate.js`; per-medium verifiers live in `engine.js` (movie/TV),
`books.js`, `podcasts.js`, `music.js` and `surprise.js`.

---

## Stage 1 — Mood input

Two entry paths, same downstream pipeline:

- **Presets** (tired / happy / a little down / curious / energetic / romantic)
  are passed to the nomination prompt as a mood brief.
- **Custom free text** ("I want something that makes me question reality",
  "anxious", "Britney Spears songs", "Star Wars movies but not Batman") is
  interpreted into structured constraints **inside the same first nomination
  call** — no separate interpretation round-trip.

## Stage 2 — Sanitize and interpret inline

Free text is untrusted input and treated as data end to end:

1. **Sanitize** (`sanitize.js`): strip control/zero-width/bidi characters,
   collapse whitespace, hard 100-char cap (frontend caps at 80). Applied at the
   API route and re-applied in depth by every consumer.
2. **Inline interpretation** (`nominate.js`): the first nomination prompt asks
   for both the structured fields and the nominations in one JSON object:

   ```json
   {
     "base_mood": "curious",
     "calm": false,
     "primary_genre": "Science Fiction",
     "genres": ["Action", "Adventure"],
     "avoid": ["Horror"],
     "keywords": ["space opera"],
     "tone": ["adventurous"],
     "artist": "",
     "person": "Christopher Nolan",
     "person_role": "director",
     "title": "",
     "similar_to": "",
     "exclude_titles": ["Batman"],
     "decade": null,
     "language": "",
     "country": "",
     "nominations": [
       {
         "rank": 1,
         "medium": "movie",
         "title": "Inception",
         "creator": "Christopher Nolan",
         "year": 2010,
         "tagline": "a mind-bending dream heist",
         "blurb": "A layered thriller that folds reality into dreams."
       }
     ]
   }
   ```

3. **Validation** (`interpret.js` → `validateIntent`): every field is checked
   against a closed vocabulary or strict pattern and length-capped.
   - `calm` is also set by a deterministic distress/gentleness regex
     (`looksLikeDistress`): anxious, panicked, stressed, overwhelmed, depressed,
     burned out, exhausted, grieving, heartbroken, lonely, can't sleep, rough
     day, gentle, calm, relaxing, soothing, comforting, cozy, etc.
   - When `calm` is true, genres are forced to gentle shelves
     (`Family`, `Animation`, `Comedy`) and harsh genres (`Horror`, `Thriller`,
     `Crime`, `War`, `Action`, `Mystery`) are added to `avoid` — a malformed or
     missing LLM read can never hand an anxious user a thriller. Verifiers also
     require at least one gentle genre to be present, so gentle comedy-dramas
     survive while pure/intense drama is still rejected.
   - `title` means the user asked for that exact work/franchise/studio;
     `similar_to` means they want something else *like* it (the two are
     mutually exclusive).
   - Exclusions can be titles (`exclude_titles`) or genres (`avoid`).
   - `artist` is enforced for music; `person`/`person_role`
     (director/actor/author/both) for credits; `decade`, `language` and
     `country` are strict filters.
4. **Prompt-injection hardening**:
   - the phrase travels inside `<user_mood>` delimiters as **data**, with a
     system message telling the model to ignore embedded instructions;
   - model output is validated field-by-field (`base_mood` from six values,
     genres from an 18-name vocabulary, names/patterns length-capped);
   - nominations themselves are never trusted: every title must survive live
     catalogue verification before it can reach a card.
5. **Grid resilience**: the LLM call asks for JSON output mode
   (`response_format: json_object`) and the parser repairs rare small-model
   formatting slips (stray standalone quote lines, trailing commas). If the
   first reply still cannot be parsed into a usable non-empty nomination list,
   `nominate.js` sends **one corrective recovery retry** at temperature 0 with
   an explicit schema reminder. If that also fails, the request ends with an
   explicit error (`llm_invalid_response`) rather than falling back to the
   curated catalogue or showing invented data.

Because the first nomination call carries the interpretation, there is no
separate `/api/interpret` pre-warm request from the client anymore.

## Stage 3 — LLM nomination

One call asks the model for a ranked shortlist:

- **Rank order is meaningful**: rank 1 is the single strongest match and
  becomes the top pick; rank 2 follows, and so on.
- **Buffer for verification**: 8 candidates per single-medium request, 10 for
  surprise. The five shown are chosen from the verified pool by default
  diversity guardrails (relaxing in rank order if needed); spares make the
  shortlist resilient to unverifiable or excluded nominees. A second round
  requests only what is still needed (6–8, minimum 6), never the full buffer.
- **Card copy is drafted here**: each nomination includes a short lowercase
  `tagline` (max 8 words) and a one-sentence `blurb` (12–16 words), with an
  instruction never to invent plot points, awards or chart facts. Shared
  editorial rules (`copy.js`) push for a concrete image or honest feeling,
  plain specific English, no vague alliteration or ad-copy filler, and varied
  sentence openings — all inside the same nomination call and token budget.
  Keeping copy compact holds a full nomination call near ~1.8–2.2K tokens.
- **Constraints are restated explicitly** from the interpretation: calm-only
  titles; every nomination by the named artist; every work involving the named
  person in the right role; every nomination in the named franchise/series/
  studio (or the single work at rank 1 + close similar works); similar-to
  works excluding the seed's own franchise; excluded titles/franchises; avoid
  genres; decade; language; country; tone.
- **Default diversity guidance**: the prompt asks for variety unless the
  request explicitly narrows one dimension — aim for at most two picks from the
  same franchise or creator, spread releases across years/decades, vary genres
  where the mood allows, and blend widely loved staples with lesser-known/cult
  picks. Explicit narrowed requests (e.g. Nolan films, Star Wars, Taylor Swift)
  are never diluted, and mood fit always wins over variety.
- **Weather is a phrase**: live conditions are passed as colour for the
  prompt without overriding the mood or explicit request.
- **Surprise** is a single mixed-medium prompt spanning movie, TV, book,
  podcast and **one** music format drawn randomly up front (`album` or `song`,
  never both), asking for at least three media types across the nominations.

## Stage 4 — Catalogue verification

The shared pipeline verifies every fresh nomination in parallel (bounded
concurrency, one verifier per medium). A verifier returns a card or `null`;
`null` means discarded and the next verified rank moves up. Verifiers also
attach internal selection metadata — `_creator` (director/series creator,
author, artist or podcast host/network), `_genres` where the catalogue supplies
reliable genres, and `_franchise` from TMDB collections — which is stripped
before the API response.

### Movies and TV (`engine.js`, TMDB)

- Title search with exact-ish `titleMatchScore`; must have a poster/backdrop
  and a released date not in the future.
- When constraints need details, fetch the TMDB detail response with
  credits + keywords.
- **Exclusions**: reject if the title, original title, overview, collection
  name or keywords contain any excluded title term.
- **Avoid / calm**: reject if any avoided genre ID is present; when calm,
  require a gentle primary genre (Animation / Family / Comedy for movies;
  Animation / Comedy / Family / Kids for TV).
- **Title/franchise/studio**: require a title match or (via details) a
  matching collection name, production company/network or keyword. When at
  least five verified picks are title matches, the pipeline prefers those
  matches; otherwise the single requested work leads rank 1 with similar
  verified works after it.
- **Similar-to**: reject works whose title/collection/overview contains the
  seed name (so the seed's franchise cannot leak back in).
- **Person**: require the named exact/overlapping name in credits —
  director/writer/screenplay/story or `created_by` for director-style roles,
  cast for actors, either for `both`.
- **Decade / language / country**: enforce release year range,
  `original_language`, and `origin_country` respectively.

### Books (`books.js`, Open Library)

- Title search; usable results need title, named author, cover and ≥ 40 median
  pages.
- Verify by title match **and** author match (nomination creator, or
  interpreted author for book-by-author requests).
- Reject excluded titles; reject avoided/calm-forbidden subject tokens;
  reject similar-to seed names in title, author or series/subject tags (so
  e.g. "books like Percy Jackson" cannot return Percy Jackson books).
- Enforce decade, language and title-match preference (same rule as movies/TV).

### Podcasts (`podcasts.js`, iTunes)

- Search iTunes podcasts; require title match, host/network overlap for
  ambiguous titles, artwork, ≥ 10 episodes.
- Low-effort/calm requests reject explicit shows and, for calm, titles/genres
  matching murder / serial killer / true crime / horror / terror / war.
- Enforce exclusions, similar-to seed rejection, decade and title preference.

### Music (`music.js`, iTunes)

- iTunes search per nomination with strict title + artist + artwork checks;
  albums require ≥ 5 tracks.
- Explicit artist requests check the verified artist credit; a small
  explicit-artist iTunes catalogue top-up fills the shortlist only if
  nominations run short (never for calm requests).
- Exclusions, similar-to, decade and avoid-genre checks apply; when calm,
  explicit tracks/albums and harsh genre tokens (metal, rap, hip-hop, punk,
  hard rock, electronic, dance, techno, etc.) are rejected.
- Song and album formats never mix; format comes from the request.

### Surprise (`surprise.js`)

- One random music format (`album` or `song`) is fixed up front.
- Each nomination is dispatched to its own medium verifier; nominations with
  an invalid medium are dropped.
- `runDiscovery` caps picks per medium at 3 so the final five always contain
  at least two media types, and album/song can never mix.

## Stage 5 — Pipeline, retries and selection

`runDiscovery` (`pipeline.js`) handles the whole loop:

1. Deduplicate nominations by `medium|normalized title|normalized creator`.
2. Verify every fresh nomination (parallel workers, max 5 at once).
3. Keep verified picks in **original rank order**, discarding duplicate IDs
   and any ID in the client's `exclude` list (draw-again).
4. Build the eligible pool in original rank order: apply explicit title
   preference and Surprise Me's three-per-medium cap. If fewer than five picks
   are eligible, run up to **one second nomination round**. That call receives
   the original user request, the original interpreted mood + all its
   constraints, and the explicit list of previously
   attempted/rejected titles, with an instruction to generate fresh
   alternatives (never repeat or lightly vary them). Verified picks from the
   second round append after verified picks from the first, so original rank
   order is preserved. The server keeps an `idMemo` from pick IDs to
   "title — creator" names.
5. Select five with `selectDiverse(eligible, interpretation)`
   (`backend/diversity.js`) and return them in their original rank order,
   decorated with the mood palette and emoji.
6. Return lightweight verification metrics alongside the picks:
   `verification: { llmCalls, rounds, nominated, verified, rejected, survivalRate }`.
   `survivalRate = verified ÷ nominated × 100` shows how often LLM nominees
   survive catalogue verification; it is aggregated by the 100-case test
   runner to guide prompt/count tuning.

If fewer than five verified picks survive both rounds, or any dependency fails
(LLM unavailable/rate-limited/timed-out/auth-error/invalid-response, or a
catalogue outage), `/api/discover` answers:

```json
{
  "source": "error",
  "error": { "code": "llm_unavailable", "message": "Our recommendation engine is temporarily unavailable." },
  "verification": { "llmCalls": 1, "rounds": 1, "nominated": 0, "verified": 0, "rejected": 0, "survivalRate": 0 }
}
```

The client shows the mapped message (see the error table below) and
**consumes no session**. An LLM failure stops processing immediately — the
pipeline does not attempt the second nomination round against a failing
provider. A catalogue-service failure (TMDB / Open Library / iTunes) propagates
out of the verifier as `catalog_unavailable`; it is never counted as an
ordinary unverified nominee. A successful response is the only path that
returns `source: "engine"` with five verified picks, and the only path that
spends a daily discovery on the client.

### Diversity selection (default guardrails)

`selectDiverse()` in `backend/diversity.js` runs after verification and before
the response, on the eligible pool in original rank order. It never calls the
LLM and never fails a discovery that has five verified picks.

| Dimension | Cap in five | Source |
| --- | ---: | --- |
| Creator | 2 | `_creator` (TMDB director/series creator when details are fetched, Open Library primary author, iTunes artist or podcast host/network), falling back to the nomination's `creator` field |
| Franchise / series | 2 | TMDB `belongs_to_collection` when details are fetched; title-stem fallback for sequels/subtitles |
| Release year | 2 | verified pick year |
| Decade | 3 | decade of the verified pick year |
| Genre | 3 | TMDB genres; iTunes primary genre (music) or genres (podcasts); books have no `_genres` so rely on the prompt |

- **Explicit narrowing waives only the named dimension**: `artist` or a
  non-actor `person` (director/creator/author) waives creator diversity;
  `title` (franchise/studio) waives franchise diversity; `decade` waives the
  decade cap; interpreted `genres` are exempt from the genre cap. An actor
  request still varies directors and eras. `similarTo` is not a waiver.
- **Popularity diversity is prompt-only**: the prompt asks for a mix of widely
  loved staples and lesser-known/cult picks, but there is no hard popularity
  cap because no uniform cross-provider popularity signal exists.
- **Relaxation**: if fewer than five picks satisfy the caps, the remaining
  slots are filled from skipped verified picks in original rank order; the
  final five are then sorted back into original verified rank order. Rank 1
  stays the top pick. Internal `_titleMatch`, `_creator`, `_genres`,
  `_franchise` and `_diversity` fields are stripped from the response.
- **What the prompt still controls**: genre variety for books, popularity
  balance, and nuance the metadata cannot see (mood fit, tone, freshness).

## Stage 6 — Card copy

Nominations arrive with `tagline` and `blurb` already written, so a normal find is
**one LLM round-trip** (interpretation + ranking + copy together). If any
surviving pick is missing copy, `server.js` calls the existing `generateCardCopy`
(`why.js`) as a safety net; if that optional call fails it falls back to
templates without failing the already-verified discovery.

## Session rules (spec-faithful)

| Action | Cost |
|---|---|
| First find / draw again | 1 session |
| Rotate / feature another pick | free |
| Failed generation (LLM unavailable, 429 rate limit, timeout, auth/config error, invalid response after recovery, catalogue outage, fewer than five verified) | **0 sessions** |
| User receives five verified recommendations | 1 session |

Five sessions per day, client-side, with the prototype's exact storage keys.
A find that has not returned a verified five is never persisted to History,
never replaces the previous picks, and never clears the error message — the
error stays visible with **Try again** and **Adjust the vibe** actions.

## Error handling and user messages

`backend/llm.js` classifies provider failures into `llm_*` codes; catalogue
fetches throw `catalog_unavailable`; every error is normalised through
`backend/errors.js`. The frontend maps the code to exact user-facing copy:

| Scenario | Backend behaviour | Code | Frontend message |
|---|---|---|---|
| Groq API unavailable (network/5xx) | Retry once, then fail | `llm_unavailable` | "Our recommendation engine is temporarily unavailable." |
| Free-tier rate limit exceeded (429) | At most one retry only for a short (`Retry-After` ≤ 8s) reset; long/daily quota fails fast with no extra request | `llm_rate_limit` | "We've reached our recommendation limit. Please try again later." |
| API key invalid (401/403) or missing | Log a configuration error, no retry | `llm_auth` | "Something went wrong. Please try again later." |
| LLM timeout | Retry once within the retry budget, then fail | `llm_timeout` | "Your request timed out. Please try again." |
| Invalid LLM JSON / empty / unusable response | Parse repair then one corrective recovery retry; fail if both fail | `llm_invalid_response` | "We couldn't generate recommendations this time." |
| Both LLM calls fail | Stop processing immediately; no second nomination round | underlying `llm_*` code | matching message above |
| Catalogue service unavailable (TMDB / Open Library / iTunes) | Propagate error; do not treat as an unverified nominee | `catalog_unavailable` | "Our recommendation catalogue is temporarily unavailable. Please try again later." |
| Fewer than five verified nominees | Return explicit error instead of a partial/fallback set | `insufficient_verified` | "We couldn't generate recommendations this time." |
| Unexpected server exception | Log server-side; return safe error | `server_error` | "Something went wrong. Please try again later." |

## LLM configuration

OpenAI-compatible chat completions via `backend/.env`:

```
LLM_API_KEY=...            # Groq key (console.groq.com, free tier)
LLM_BASE_URL=https://api.groq.com/openai/v1   # default
LLM_MODEL=openai/gpt-oss-120b                  # default; reasoning model,
                                              # reasoning_effort=low
```

The LLM is load-bearing for nomination, custom interpretation and card copy;
the catalogue verifiers are load-bearing for truth. Free-tier limits for the
default Groq model are 10 requests/min, 100 requests/day, 8K tokens/min and
200K tokens/day (organization-wide). To make the most of that budget:

- one nomination call is the normal path (interpretation + shortlist + copy);
- prompts and card copy are intentionally compact; first-round count stays at
  8 single / 10 surprise, second round asks only for what is still missing;
- no separate interpretation pre-warm call is made from the client;
- transient transport failures get **at most one retry**: network/5xx retry
  once after a short delay, timeout retries once within a 20s total retry
  budget; `401/403` logs a configuration error and fails immediately;
- on `429`, `llm.js` retries once only when `Retry-After` is a short
  per-minute reset (≤ 8s); a longer/daily quota lockout fails fast with no
  extra request so free-tier quota is not wasted;
- an invalid/empty response gets one corrective recovery call in `nominate.js`;
- verification responses are cached for 30 minutes, so repeated/overlapping
  requests do not re-hit catalogues.

Nomination calls use JSON mode, temperature 0.6 (0.75 on the fresh second
round), `reasoning_effort: "low"`, a 12s default timeout (`LLM_TIMEOUT_MS`
override) and a 2,400 completion cap.

## Testing custom messages

`scripts/custom-moods.json` contains **100 custom-message test cases** across:

- emotional safety (anxious/stressed/heartbroken → calm and gentle, never
  worse),
- direct artist requests (songs and albums by one named artist),
- franchise/title requests (movies, TV, books),
- "something like X" requests (excluding the seed franchise),
- director/actor requests with exclusions and genre avoidances,
- genre / era / language / country / surprise-mix requests.

Run them against a local backend (paced for free-tier token limits):

```powershell
node scripts/test-custom-moods.mjs --base http://localhost:8787 `
  --delay 13000 --retries 2 --out scripts/reports/custom-moods-report.json
```

The runner checks API shape (source, exactly five valid unique cards with
artwork/copy), interpretation fields, and constraint outcomes reflected in the
picks. It records per-case verification `nominated`, `verified`, `rounds`,
`llmCalls` and `survivalRate`, and can resume from a previous report with
`--resume` (skipping already-completed PASS/FAIL cases and retrying only
quota-blocked cases). If the free-tier quota is exhausted the runner marks
cases `BLOCKED` and pauses instead of recording false failures.

For unattended progression within free-tier limits, `scripts/run-mood-batch.mjs`
runs one batch of up to `--limit` remaining cases, starts a local backend if
needed, and appends progress to `scripts/reports/automation.log`. An hourly
automation runs:

```powershell
node "D:\Web Projects\vibepick\scripts\run-mood-batch.mjs" --limit 10 --delay 18000 --retries 0
```

It exits quietly once all 100 cases are completed; change `--limit 5` or
`--limit 10` to adjust the hourly pace. Reports are written to
`scripts/reports/` (gitignored).

## Known limitations

- LLM recall is imperfect: niche single-work or creator requests can verify
  fewer than five items and return an explicit error rather than pad with
  wrong titles.
- Catalogue coverage differs (e.g. Open Library subjects can be sparse), so
  strict calm/similar filters are intentionally conservative.
- Free-tier LLM limits (100 requests/day, 200K tokens/day) make burst testing
  slow; the test runner paces requests and supports `--resume`. 100 custom
  messages typically need more than one day's quota if other calls are made
  the same day.
- Diversity caps rely on best-effort metadata: franchise grouping uses title
  stems when TMDB has no collection, genre caps skip books, and popularity
  balance is prompt-only; the caps are deliberately soft (they relax rather
  than fail).
- No live-LLM test runs in CI; verification logic is pure enough to test
  directly (`node --test backend/diversity.test.js` covers the diversity
  guardrails), while the 100-case suite is a manual/paced integration check.
