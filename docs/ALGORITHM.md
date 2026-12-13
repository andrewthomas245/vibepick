# The VibePick Discovery Algorithm

How a mood becomes five ranked picks. This is our own algorithm — the data
(TMDB) and the language model (Groq) are commodity parts; every translation
rule, weight, and fallback below is a design decision made for one promise:

> **Five honest picks for the evening you're actually having.**

Tuned for mood fit, not retention. No engagement optimization, no filter
bubble — a tired night gets cozy, a breakup gets a cheer-up, and rank 1 is
always the strongest match, never random.

```
mood input (preset or free text)
   │
   ├─ preset ──────────► hand-authored genre maps
   ├─ free text ───────► sanitize ─► LLM interpretation ─► validated intent
   │                       (no key: title search + keyword mining)
   ▼
candidate pool (~20 titles, TMDB discover: genre OR-set, ≥50 votes,
                artwork required, random popularity page 1-4)
   ▼
deterministic scoring (mood fit ×3 dominates; weather ≤1; jitter ×0.5)
   ▼
top five, rank 1 first ──► LLM card copy (why-line + blurb)
                            (no key: templates + real overview)
```

Current coverage: **every intent runs the live engine** — movie/TV
(TMDB), books (Open Library), podcasts (iTunes), music (LLM nomination
verified against iTunes), and surprise mixes drawn from all of them.
The catalog differences are in the appendices at the end of this doc.

---

## Stage 1 — Mood input

Two entry paths, same downstream pipeline:

- **Presets** (tired / happy / a little down / curious / energetic / romantic)
  map directly to hand-authored genre sets — fast, free, deterministic.
- **Custom free text** ("I want something that makes me question reality")
  goes through the interpretation stage below.

## Stage 2 — Custom text → structured intent

Free text is untrusted input and treated as data end to end:

1. **Sanitize** (`sanitize.js`): strip control/zero-width/bidi characters,
   collapse whitespace, hard 100-char cap (frontend caps at 80). Applied at
   the API route and re-applied in depth by every consumer.
2. **Interpret** (`interpret.js`): one LLM call (temperature 0, cached
   per unique phrase, concurrent calls for the same phrase deduplicated),
   returns a strict JSON intent:

   ```json
   {
     "base_mood": "curious",
     "primary_genre": "Romance",
     "genres": ["Drama"],
     "avoid": ["Drama", "Horror"],
     "keywords": ["breakup", "fresh start"],
     "tone": ["comforting", "hopeful"]
   }
   ```

   The primary genre is a deliberate, single commitment — the evening's
   actual subject (questioning love → Romance, not a catch-all Drama).
   The instruction is to read the *emotional need*, not the literal
   words: "cheer me up after a breakup" means a feel-good primary and
   **no tragedies** — the `avoid` list becomes TMDB `without_genres`.

3. **Prompt-injection hardening**, four layers:
   - the phrase travels inside `<user_mood>` delimiters as **data**, with a
     system message telling the model to ignore any embedded instructions;
   - output is validated field-by-field: `base_mood` from six values,
     genres/avoid from an 18-name closed vocabulary, keywords against a
     plain-word regex, everything length-capped — a hijacked model can only
     ever emit a normal-looking intent;
   - even then, genre names resolve through fixed name→id tables (movie and
     TV differ), so nothing free-form reaches a query string;
   - prompts contain no secrets; the key lives only in the `Authorization`
     header; all rendering is React-escaped.

4. **No-LLM fallback** (no key configured, or the call fails): the phrase
   becomes a title search, then keyword mining from its words ("haunted
   lighthouse" → the `haunted` | `lighthouse` keywords). Weaker, but honest.

The interpreted `base_mood` also upgrades everything downstream: the card
palette, the language rule (below), and the card-copy voice.

## Stage 3 — The candidate pool

Preset moods run one TMDB `discover` with their genre OR-set. Custom
moods run a **funnel** built from the interpreted intent, because a flat
OR pool proved leaky (a "Romance|Drama" pool on TV is mostly crime
procedurals that happen to carry Drama):

**Genre-gated funnel** (primary genre translatable — e.g. Romance
movies):

1. **Strict gate**: `with_genres = primary` — *"(500) Days of Summer"*
   territory, no off-genre blockbusters.
2. **Keyword refinement** (parallel): `with_genres = primary AND
   with_keywords = interpreted themes` — matches get flagged for a
   scoring bonus.
3. **OR widen** (only if < 5 usable): the full primary|supporting set.

**Inverted funnel** (primary not translatable — e.g. Romance on TV:
TMDB's TV catalog has no Romance genre, 10749 is movie-only). The
interpreted keywords become the gate, and the *first* keyword alone is
the strict pool: TMDB keyword `love` (id 9673) returns 38 shows and is
literally the romance section of TV (Bridgerton, Heartstopper, Hometown
Cha-Cha-Cha), while OR-ing broad keywords like `relationships` matches
half the catalog. Supporting genres then score as usual; OR-widening
to all keywords, then to the base mood's preset genres, only happens
when the pool runs thin.

The romantic **preset** on TV uses the same keyword gate for the same
reason — Drama|Soap alone is just crime dramas with occasional soap.

Common discover parameters:

| Parameter | Value | Why |
|---|---|---|
| `vote_count.gte` | 50 movies / **200 TV** | Ratings only mean something with enough votes. TV needs the higher bar: at 50 it's full of regional telenovelas with rating bases too small to mean anything. No ratings floor beyond this — people have different tastes. |
| `sort_by` | `popularity.desc` | Source pool is popularity-ordered; our scorer re-ranks it. |
| `page` | random 1–4 | **The draw mechanic** — each draw samples ~20 of the mood's solid candidates. |
| release date ≤ today | always | No unreleased titles. |
| `with_original_language=en` | tired / happy / down / romantic (incl. interpreted base moods) | Low-effort moods shouldn't be handed subtitles; curious and energetic roam the whole world. |

Hard pre-filters before scoring: must have a title and artwork (no blank
cards), deduped, and the ids of the five you were just shown are excluded
(draw-again can never repeat your current five).

## Stage 4 — Scoring (the heart)

Every candidate gets one number:

```
score = 3   × primaryGenreMatch      has the mood's #1 genre
      + 1   × otherGenreMatches      each further mood genre present
      + 1.5 × keywordBonus            themed keyword match — only WITHIN
                                     the genre gate, never instead of it
      + 0.6 × vote_average           crowd quality — a nudge, not a gate
      + 0.4 × log10(vote_count)      popularity, log-scaled so
                                     blockbusters can't steamroll gems
      + 1   × weatherBonus             live weather matches one of the
                                     condition's genres (never the mood gate)
      + 0.5 × random                 jitter — shuffles near-ties across draws
```

Design notes:

- **Mood fit dominates by construction.** A candidate with the primary genre
  starts 3 points up — ratings and popularity can never outvote genre fit.
  A 6.5 comedy beats an 8.5 thriller for a tired evening.
- **Keywords refine, never bypass.** The 1.5 bonus requires the primary
  match — a "love"-tagged crime drama cannot leapfrog the romance gate
  (that exact leak produced Dexter for "question love" before the fix).
- **No ratings floor.** Deliberate: obscure picks are allowed if they fit
  the mood. The only quality gate is the vote count, so the rating signal
  is meaningful at all.
- **Weather is a whisper, not a rule.** The picked city's live condition
  (Open-Meteo) maps to a short genre list — rain favours mystery/drama/romance,
  clear favours comedy/adventure, storm favours thriller, and so on. Matching
  adds at most 1 point, a third of the mood gate; it reorders plausible picks
  and can never override the mood. The same capped nudge exists for books
  (subject shelves), podcasts (genre categories) and music (genre tokens +
  a weather line in the nomination prompt).
- **No city means no nudge.** Failed geocoding or weather simply leaves the
  weather term at zero; picks are made on mood alone.
- **Jitter is capped at 0.5** — same weight as weather, one-sixth of a
  primary-genre match. Two equal candidates trade places between draws;
  a genuinely stronger match never loses to randomness.

## Stage 5 — Selection

Sort descending, apply exclusions and dedupe, take five. **Rank 1 is the
highest score and becomes the top pick — never a random draw** (spec:
"top-ranked match"). The rest fill the shortlist in rank order. Rotate and
tapping a card only change which pick is featured: they cost nothing, consume
no session, and never move the rank-1 badge.

If fewer than five solid candidates survive (rare, ultra-narrow moods),
the entire draw falls back to the curated catalog and **consumes no
session** — a failed generation must never cost the user anything.

## Stage 6 — Card copy (why-line + blurb)

After the five are locked, one batched LLM call writes all ten pieces of
copy in the prototype's voice ("an intimate, aching romance told in small
moments"). Grounded: the model gets each title's real overview and is told
never to invent plot, names, awards, or facts — if it doesn't know the
work, it describes the feeling. Cached per item + mood + phrase.

No LLM? Honest degradation: template why-lines ("matches a tired evening ·
animation, 8.2 crowd rating") and the real API overview as the blurb.

## Session rules (spec-faithful)

| Action | Cost |
|---|---|
| First find / draw again | 1 session |
| Rotate / feature another pick | free |
| Failed generation | **0 sessions** |

Five sessions per day, client-side, with the prototype's exact storage keys.

## LLM configuration

OpenAI-compatible chat completions via `backend/.env`:

```
LLM_API_KEY=...            # Groq key (console.groq.com, free tier)
LLM_BASE_URL=https://api.groq.com/openai/v1   # default
LLM_MODEL=openai/gpt-oss-120b                  # default; reasoning model,
                                              # reasoning_effort=low
```

The LLM is load-bearing only for custom-text interpretation and card copy.
Everything else — the maps, the scorer, the draw mechanics, the fallback
ladder — runs without it, and the whole engine degrades gracefully when
the key is missing or the provider is down. Free-tier rate limits (429)
are retried once honoring `Retry-After`; if the retry fails too, callers
fall back just as if no key were configured. Interpretation runs at
temperature 0 — the same phrase should mean the same evening. The
interpreted intent is returned alongside the picks (`/api/discover`
response) for transparency and debugging.

---

## Books appendix (Open Library)

Books flow through the same pipeline — interpreted intent steers,
deterministic scorer judges, rank 1 first — but Open Library has no
genre taxonomy. Its catalog is organized by **subject tags**, which
changes the translation layer:

**Subject shelves, not genres.** Preset moods map to hand-verified
subject shelves, each probed against live data before being trusted
(`books.js`):

| Mood | Shelves |
|---|---|
| tired | cozy · humor |
| happy | humor · cozy |
| down | cozy · hopeful |
| curious | philosophy · science fiction · mystery |
| energetic | thrillers · adventure · mystery |
| romantic | love stories · romance |

"Uplifting", "feel-good" and "comfort" look like natural shelves but are
traps: *uplifting* is half David Brin's Uplift series, *comfort* returns
ergonomics textbooks and casserole cookbooks.

**Custom moods translate the interpreted primary genre into a shelf**
(Romance → *love stories*, Thriller → *thrillers*), with interpreted
keywords as a scoring *bonus* — never the gate. Keywords-as-subject was
probed and rejected: "breakup" as a subject returns 11 results, mostly
divorce pamphlets and a paper on orbital debris.

**Inverted funnel, same idea as TV romance.** When the interpreted genre
has no shelf mapping, the first keyword becomes the gate — the keyword
*is* the subject section here.

**Usability filter** (no vote-count signal to lean on): must have a
cover, a named author, and ≥ 60 median pages — pamphlets and slide decks
disappear before scoring.

**Scoring** is the same shape with catalog-appropriate weights:

```
score = 3   × primary shelf match
      + 1   × supporting shelf match
      + 1.5 × interpreted keyword present in the book's subjects
      + 0.6 × rating        only when ≥ 3 readers rated — sparse and
                            soft, a nudge never a gate
      + 0.3 × log10(edition_count)   popularity proxy
      + 1   × weather shelf match    live weather's book shelf
      + 0.5 × jitter
```

**Card data:** ratings render on Open Library's native /5 scale (no
conversion), `meta` shows the real median page count, and each pick's
work description is fetched from the works endpoint so the LLM card copy
stays grounded in a real blurb rather than hallucinating one.

---

## Podcasts appendix (iTunes Search API)

Podcasts are the half of iTunes that *is* browsable by mood: genre-term
searches return real, healthy pools. The term IS the funnel — no
genre-id taxonomy exists there — so every term list was probed against
live data before being trusted:

| Mood | Terms |
|---|---|
| tired | sleep · meditation · calm |
| happy | comedy interviews · comedy |
| down | self help · mental health |
| curious | science · history · philosophy |
| energetic | true crime · motivation |
| romantic | relationships |

Custom moods go through the same interpretation stage; interpreted
keywords are natively good podcast terms ("breakup" works here in a
way it never did for book subjects), with a small genre→term table for
confident mappings (Romance → *relationships*, Thriller → *true
crime*). The draw mechanic shuffles the term list per draw and the
scorer adds jitter, so consecutive draws pull different shelves;
draw-again exclusions apply as usual.

**Usability filter:** artwork, named creator, ≥ 10 episodes (a real
show, not a one-off upload), and clean-only content for the low-effort
moods. Scoring: term tokens matched against the show's genre names
(primary term ×3), a +1 weather-category match, `log10(episodes) × 0.4`
as the popularity signal, jitter ×0.5. One show per creator keeps the
five spread out.

**Card data:** iTunes exposes no ratings and no descriptions — the
rating chip is hidden (`rating: 0`), `meta` shows the real episode
count, and the LLM card copy describes the feeling of the show (the
hallucination guard's designed no-knowledge path).

## Music appendix (LLM nomination + iTunes verification)

Music has no public mood taxonomy. iTunes and Deezer search are
text-match engines (probed: one-off singles literally named "Chill",
stock-music outfits); Last.fm's community tags — the one real mood
taxonomy — went behind a Pro paywall mid-build. So for music alone the
funnel inverts:

1. **The LLM nominates** — one Groq call (temperature 0.8, injection
   hardened like every other prompt) that does the whole pipeline in a
   single round-trip: commits to a base mood (closed vocabulary), picks
   genre tokens for the scorer, nominates 14 canonical releases that
   fit, and drafts each nominee's card copy. Like a well-read friend
   naming records, hallucination-prone by nature — which is fine,
   because:
2. **iTunes verifies** — every nomination is looked up by artist +
   title. Only exact-ish title AND artist matches with real artwork
   and a real album (≥ 5 tracks) survive. Hallucinated releases die
   here; what's left is guaranteed real, with real cover art, genre,
   and year. A second nomination round runs only if the first didn't
   verify five.
3. **The scorer judges** — verified candidates are ranked by
   deterministic mood-genre fit (the interpreted primary genre maps
   into iTunes genre tokens) + a +1 weather-genre match + jitter,
   one record per artist, exclusions applied. Rank 1 first, as ever.
   The weather phrase is also handed to the nomination prompt so the
   model leans the right way, but the scorer still decides.

The LLM widens the funnel; it never decides the five. Because the
nominations carry their card copy, verified picks reach the results
with why/blurb already written — the separate interpretation and
card-copy calls never run, which keeps a custom music find at one LLM
round-trip (~4s end to end; it was 16s when the three stages ran
serially). Draw-again sends the previous titles back into the prompt's
avoid-list (via a server-side id→title memo) plus jitter, so
consecutive draws stay fresh; a second nomination round runs only when
the first verified fewer than five, and it is told which titles failed
so it doesn't re-nominate near-misses. Verification search terms are
punctuation-cleaned — a comma in a title otherwise returns an empty
iTunes pool ("For Emma, Forever Ago"). If two rounds can't produce five
verifiable releases, the caller returns no picks and the client serves
the curated catalog, exactly like a failed generation.

### Latency: the interpretation pre-warm

Every custom find begins with a temperature-0 interpretation shared by
all sources. The client fires a fire-and-forget `/api/interpret` the
moment the custom phrase is locked in at the quiz — while the user is
still picking an intent — so by the time they click Find the
(in-flight-deduped, per-phrase-cached) interpretation is already done.
Find-time latency is then just the funnels plus card copy.

**Card data:** artwork, genre, and year come from the verified iTunes
record; no ratings or descriptions exist at this depth — the rating
chip hides (`rating: 0`) and the LLM card copy describes the feeling
of the record (the hallucination guard's designed no-knowledge path).

---

## Surprise appendix (cross-source mixing)

"Surprise me" runs **all five sources in parallel** with the same mood
options — for custom moods the interpreter's in-flight dedupe means one
phrase, one interpretation, shared by every source — then mixes the
results exactly like the curated engine does:

1. One music format is drawn up front (album or song); an album and a
   song never share a shortlist (spec).
2. Sources that came back short (their own funnel failed) drop out of
   the plan. Fewer than two healthy sources fails the draw — a single
   source is not a mix — and the client serves the curated catalog,
   consuming nothing.
3. The plan: a random 2–5 of the healthy sources, one pick seeded from
   each (its own rank 1), the remaining slots filled unevenly from
   the same sources, mirroring the mock's mixing behavior.
4. **Ranking across sources:** the five sort by their source scores.
   This is the one place scores from different scorers meet, and it
   works because every source is mood-fit dominated by the same
   weights (primary match ×3, keyword ×1.5, popularity ≤0.8, jitter
   ×0.5) — the strongest mood fit of the evening is rank 1, never
   random, whichever shelf it came from. The scores are engine
   plumbing (`_score`) and never leave the server.

Draw-again excludes the previous five across all sources (ids carry
their source prefixes: `tmdb-*`, `ol-book-*`, `itunes-*`), so a redraw
never repeats.

### A note on Open Library language filtering

`language=eng` filters to works that **have an English edition**, not
works whose original title is English — the language rule's intent
(no unreadable picks for low-effort moods) is satisfied, but a
translated work can still display its original-language title, and
curious/energetic moods deliberately roam all languages.
