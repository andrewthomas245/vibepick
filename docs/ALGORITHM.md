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
deterministic scoring (mood fit ×3 dominates; jitter ×0.5)
   ▼
top five, rank 1 first ──► LLM card copy (why-line + blurb)
                            (no key: templates + real overview)
```

Current coverage: **movies + TV** live via this engine. Books, music and
podcasts still serve the curated catalog (they get the same card-copy
treatment once their chunks land — the LLM copy generator is medium-agnostic).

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
   collapse whitespace, hard 64-char cap (frontend caps at 48). Applied at
   the API route and re-applied in depth by every consumer.
2. **Interpret** (`interpret.js`): one LLM call, cached per unique phrase,
   returns a strict JSON intent:

   ```json
   {
     "base_mood": "down",
     "genres": ["Comedy", "Romance"],
     "avoid": ["Drama"],
     "keywords": ["breakup", "fresh start"],
     "tone": ["comforting", "hopeful"]
   }
   ```

   The instruction is to read the *emotional need*, not the literal words:
   "cheer me up after a breakup" means feel-good genres and **no tragedies**
   — the `avoid` list becomes TMDB `without_genres`.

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

One TMDB `discover` call per draw:

| Parameter | Value | Why |
|---|---|---|
| `with_genres` | mood genres joined by `\|` (OR) | AND would demand e.g. Mystery AND Sci-Fi AND Documentary — almost nothing qualifies. OR casts a wide net; the scorer does the discriminating. |
| `without_genres` | `avoid` list (custom) or horror+thriller (tired) | A tired night doesn't need jump scares; a breakup doesn't need tragedy. |
| `vote_count.gte` | 50 | Ratings only mean something with enough votes — the one quality gate. No ratings floor beyond that: people have different tastes. |
| `sort_by` | `popularity.desc` | Source pool is popularity-ordered; our scorer re-ranks it. |
| `page` | random 1–4 | **The draw mechanic** — each draw samples ~20 of the mood's ~80 solid candidates. |
| release date ≤ today | always | No unreleased titles. |
| `with_original_language=en` | tired / happy / down / romantic (incl. interpreted base moods) | Low-effort moods shouldn't be handed subtitles; curious and energetic roam the whole world. |

Hard pre-filters before scoring: must have a title and artwork (no blank
cards), deduped, and the ids of the five you were just shown are excluded
(draw-again can never repeat your current five).

Thin pools (< 5 usable) widen with interpreted keywords, genre hits kept
ahead of keyword hits.

## Stage 4 — Scoring (the heart)

Every candidate gets one number:

```
score = 3   × primaryGenreMatch      has the mood's #1 genre
      + 1   × otherGenreMatches      each further mood genre present
      + 0.6 × vote_average           crowd quality — a nudge, not a gate
      + 0.4 × log10(vote_count)      popularity, log-scaled so
                                     blockbusters can't steamroll gems
      + 0.5 × weatherBonus           city weather matches the primary genre
      + 0.5 × random                 jitter — shuffles near-ties across draws
```

Design notes:

- **Mood fit dominates by construction.** A candidate with the primary genre
  starts 3 points up — ratings and popularity can never outvote genre fit.
  A 6.5 comedy beats an 8.5 thriller for a tired evening.
- **No ratings floor.** Deliberate: obscure picks are allowed if they fit
  the mood. The only quality gate is vote count ≥ 50 (the rating signal
  must be meaningful at all).
- **Weather is a whisper, not a rule.** Rainy Tokyo + cozy genre = 0.5
  points. It never overrides mood fit.
- **Jitter is capped at 0.5** — same weight as weather, one-sixth of a
  primary-genre match. Two equal candidates trade places between draws;
  a genuinely stronger match never loses to randomness.

## Stage 5 — Selection

Sort descending, apply exclusions and dedupe, take five. **Rank 1 is the
highest score and becomes the top pick — never a random draw** (spec:
"top-ranked match"). The rest fill the shortlist in rank order. Rotate and
make-top merely reorder the same five, cost nothing, and consume no session.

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
| Rotate top pick | free |
| Make-top from shortlist | free |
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
the key is missing or the provider is down.
