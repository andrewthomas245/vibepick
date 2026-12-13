# VibePick — static prototype readme

**Status:** current · **Last updated:** 12 December 2026

> **The single authoritative specification is [`SPECS.md`](SPECS.md).**
> This README contains as-built notes for the static prototype only.

> **The live app has moved past this prototype (13 December 2026).** In the
> deployed build at <https://vibepick-ivory.vercel.app>:
> - tapping an alternative card features it — there is no separate **Make top
>   pick** button;
> - the **Top pick** badge stays on the immutable rank-1 pick and follows that
>   item into the shortlist, instead of marking whatever card is featured;
> - favorites open a detail view with Back and Remove; a favorite that was rank 1
>   keeps the **Top pick** badge and links back to its discovery in History;
> - the prototype's "Use my location" demo button is not in the live app - the
>   city is chosen from search (worldwide, via Open-Meteo) or quick chips, and
>   its weather is live rather than pre-set;
> - the landing hero uses real posters and advances to a new five-card set at
>   08:00 local time (date-based, no cron).
>
> Everything below still describes the static prototype accurately.

This document describes the prototype's interaction model, mock catalogue,
recommendation rules, persistence, and known limits of the static prototype. The
earlier wheel-based React + FastAPI build has been archived outside the
repository and is no longer part of it.

The prototype is a single-file, no-build concept review: no backend, no
database, no authentication, no external APIs, no LLM calls, and no build step.
Everything is mock data and browser-local state.

## Open it

- **Quickest:** double-click `index.html`.
- **Recommended:** serve the folder with any static server, e.g.
  `npx serve prototype` or the VS Code Live Server extension.

The only optional network request is Google Fonts; system fonts are the
fallback. All catalogue data, artwork, weather, and recommendations are local.

## Scope

Implemented:

- Landing page and how-it-works section.
- Optional location with autocomplete, quick cities, demo GPS, and weather card.
- Mood selection with six presets plus a custom mood.
- Six activity choices: movie, TV show, book, music, podcast, and **Surprise me**.
- Music format sub-choice: albums, individual songs, or either.
- Five-pick results with context chips, a featured top pick, four alternates,
  rotate, make top pick, and favorite toggles.
- Favorites for all six media types, with filters, counts, grouping, and clear all.
- Discovery history grouped by day, with full results-style detail.
- Five recommendation sessions per local day.

Out of scope:

- Real TMDB, Open Library, MusicBrainz, Podcast Index, weather, or LLM calls.
- Real poster or album artwork.
- Accounts, sync, sharing, notifications, or server-side state.
- A wheel, spin animation, or separate winner-selection step.

## Page inventory

| Screen | Purpose |
| --- | --- |
| `landingScreen` | Product explanation, start CTA, and how-it-works cards. |
| `formScreen` | Three-step vibe quiz plus review. |
| `resultsScreen` | Loading state and the live five-pick shortlist. |
| `favoritesScreen` | Saved picks grouped by medium, with filters. |
| `historyScreen` | Date-grouped discovery trail. |
| `historyDetailScreen` | A saved discovery reopened in the results layout. |
| `limitScreen` | Daily session limit with reset countdown and History hand-off. |

## Onboarding and setup

The quiz advances one question at a time in the existing card layout.

1. **Where are you tonight?** — optional.
   - City autocomplete with a keyboard-accessible combobox.
   - Quick-city chips and a simulated **Use my location** flow.
   - Selecting a city shows a mock weather card. Skipping is supported.
2. **How's your head?** — required.
   - Six preset moods: tired, happy, down, curious, energetic, romantic.
   - **Something else** reveals a free-text input; at least two characters are
     required.
   - Preset moods advance automatically after a short beat. Custom mood waits
     for Continue.
3. **What are we picking?** — required.
   - Six activity cards: 🎬 movie, 📺 TV show, 📖 book, 🎵 music, 🎙️ podcast,
     🎲 **Surprise me**.
   - Selecting a non-music activity advances to review automatically.
   - Selecting **Listen to music** reveals a second choice in place:
     **Albums**, **Individual songs**, or **Surprise me** (either format).
     Music advances only after a format is chosen.

The review screen shows **Where**, **Mood**, and **Picking** with per-row edit
buttons. The find button stays disabled until the mood and (when relevant) the
music format are valid. The summary displays values such as `Music · Albums`,
`Music · Songs`, or `Music · Surprise`.

## Catalogue

The catalogue lives at the top of the `<script>` block in `index.html`.

| Medium | Count | Source label in UI | Extra metadata |
| --- | ---: | --- | --- |
| Movies | 22 | TMDB | duration/season-style `meta` |
| TV shows | 23 | TMDB | seasons-style `meta` |
| Books | 22 | Open Library | page-count-style `meta` |
| Albums | 14 | MusicBrainz | artist, genre |
| Songs | 14 | MusicBrainz | artist, album, genre |
| Podcasts | 14 | Podcast Index | show, creator, category, duration |

Every entry shares the existing shape:

```text
id, title, year, medium, meta, rating, emoji, p1, p2, vibes, why, blurb
```

Albums also carry `artist` and `genre`. Songs add `album` and `genre`.
Podcasts add `show`, `creator`, `category`, and `duration`; their `title` is the
episode title and their `meta` line combines the show name and duration.

Ratings are illustrative. Movies and TV use a 10-point scale; books, albums,
songs, and podcasts use a 5-point scale. Artwork is a deterministic
gradient-plus-emoji placeholder, not real cover art.

## Recommendation behaviour

The existing recommendation flow is preserved and extended; the catalogue is
not fetched and no LLM is involved.

### Single-activity shortlists

| Activity | Result |
| --- | --- |
| Movie | Five movies |
| TV show | Five TV shows |
| Book | Five books |
| Podcast | Five podcast episodes |
| Music · Albums | Five albums |
| Music · Songs | Five songs |
| Music · Surprise | One format is resolved once, then five albums **or** five songs |

An individual activity never mixes media types.

### Surprise me

**Surprise me** generates a flexible mixed shortlist:

1. Pick one music format for this generation — album **or** song.
2. Build the supported pool: movie, TV, book, podcast, and that one music format.
3. Choose a random spread of **2–5 distinct media types** from the pool.
4. Seed one mood-relevant pick from each chosen medium.
5. Fill the remaining slots by weighted random selection across those same
   mediums.
6. Return the five in build order: mood-matched picks first, so the leading item
   is the best match for the chosen mood.

Guarantees:

- Exactly five recommendations.
- No duplicate recommendation IDs.
- Albums and songs are never mixed in the same shortlist.
- Not every media type has to appear.
- Representation does not have to be equal; some mediums can contribute more
  than one pick.

Mood matching still runs first. For each medium, mood-matching candidates are
ordered before the rest, both groups are shuffled, and the previous shortlist's
picks are excluded where the catalogue has enough fresh options.

### Top pick and alternates

- The first of the five — the best mood match — is shown as the large **Top
  pick**. Build order is the ranking.
- There is no separate winner-selection step. The top pick is a presentation of
  the five shown to the user.
- **Rotate** chooses another top pick from the same five. It is free and uses no
  session.
- **Make top pick** promotes a specific alternate. It is free and uses no
  session.
- **Draw again** rebuilds a fresh five from the saved answers and consumes one
  daily session.

## Results layout

- Context chips for city/weather, mood, activity (including music format), and
  the verified count.
- A loading state while the shortlist is built.
- A large top-pick card with poster, medium label, top-pick flag, rating, title,
  metadata, "why this pick" line, blurb, favorite toggle, rotate action, and
  verification/source trust row.
- **Also in your shortlist** with four alternate cards, each showing poster,
  title, metadata, why line, **Make top pick**, and **Save**.
- A sticky **Keep exploring** bar with **Draw again** and **Adjust the vibe**.
- A ranking note. Rotary/reorder actions are free; only new generations use a
  session.

All six media types reuse these same components. Album cards show artist and
genre; song cards show artist and album; podcast cards show the show name and
duration alongside the episode title.

## Favorites

- Local storage key: `vibepick-proto-favorites-v2`.
- Filters: **All**, **Movies**, **TV shows**, **Books**, **Albums**,
  **Songs**, **Podcasts**.
- Counts are computed from the saved list and shown on every filter.
- **All** groups saved items by medium in `MEDIA_ORDER`: movies, TV shows,
  books, albums, songs, podcasts.
- Each card shows medium, year, metadata, why line, and a remove button.
- **Clear all** uses an in-button confirmation and clears the list.
- Existing saved favorites remain compatible. Unknown media types are filtered
  out on load; malformed storage falls back to an empty list.
- Favorites and History are independent. Deleting history never removes a
  favorite.

## History

### List

- Local storage key: `vibepick-proto-history-v1`.
- Newest-first, grouped under one heading per local calendar day.
- Each discovery card shows its time, mood, activity, optional city, and five
  recommendation mini-buttons. The stored top pick is marked with a **Top pick**
  badge on its mini poster; the list shows no recommendation count.
- Clicking the card reopens the discovery. The **Open discovery** button and
  each mini poster are explicit shortcuts; the mini poster opens with that pick
  featured.
- Delete is a separate **✕** control. Deletion shows an **Undo** action in the
  toast for recovery.
- **Clear all** uses an in-button confirmation.
- Empty state links back to the start of the quiz.
- History never consumes a session and never touches favorites.

### Detail

Opening a discovery reuses the results layout:

- Back to History.
- Discovery date/time and preference chips.
- A large saved top pick with favorite toggle and **Rotate**.
- Four alternates with **Make top pick** and **Save**.
- A saved-discovery note explaining that rotating and reordering are free.
- **No Keep exploring / Draw again / Adjust the vibe section.**

Rotating or promoting an alternate only changes the current detail view. It does
not rewrite the stored record's original pick order or `topId`, and it never
creates another history entry.

### Stored shape

```text
{
  id,
  createdAt,        // ISO string
  mood,
  customMood,
  intent,           // movie | tv | book | music | podcast | surprise
  musicFormat,      // album | song | any | ''
  musicMedium,      // album | song | ''
  city,             // snapshot or null
  topId,
  picks             // exactly five full recommendation objects
}
```

Validation on load:

- Malformed JSON is ignored.
- Invalid dates, empty mood/intent, unknown media types, and records without
  exactly five valid picks are skipped.
- User text is escaped when rendered.
- Stored poster colours are validated.
- Older records without `topId`, `musicFormat`, or `musicMedium` still load.
  Missing `topId` falls back to the first pick; the actual music format is
  inferred from the picks when possible.

History has no expiry and no size cap beyond the browser's `localStorage`
quota.

## Daily allowance

- Local storage key: `vibepick-proto-sessions-v1`.
- Five recommendation sessions per local calendar day.
- One successful new shortlist — first find or **Draw again** — consumes one
  session, regardless of media combination.
- Rotate, make top pick, favorites, history browsing, and adjusting the vibe
  consume none.
- At zero, the quiz is closed. Starting from the landing page, an empty-state
  CTA, or **Adjust the vibe** redirects straight to the limit screen instead of
  showing the questions. The find and draw controls also lead there.
- The out-of-sessions screen keeps the live countdown to local midnight,
  **Back to Home**, and **Keep browsing your five** when a current shortlist
  exists. Its primary action is **Explore your History**, with a note that
  history is free — users can reopen a discovery, rotate the top pick, and save
  favorites without using a session.
- The counter resets automatically when the local date changes.
- **Prototype-only testing control:** a dashed **Reset limit** button in the top
  bar opens a **Prototype tools** popover. **Reset daily sessions** restores
  5/5 for today, refreshes the current screen, and leaves history and favorites
  untouched. It is deliberately outside the product flow and exists only for
  prototype testing.

## Visual, responsive, and accessibility notes

- Existing dark visual theme, Fraunces/Space Grotesk typography, amber/peach/
  violet/mint palette, card radii, button styles, spacing, and reveal animations
  are preserved.
- Activity grid: 3 columns on desktop, 2 at ≤780px, 1 at ≤360px.
- Music-format grid uses an auto-fitting 150px minimum so it wraps cleanly.
- Results collapse from a two-column top pick to a single column below 780px;
  alternate and favorite grids stack down to one column.
- The **Keep exploring** bar keeps its copy and both actions on one row above
  900px, stacks the copy above a two-column action grid at ≤900px, and switches
  to full-width stacked actions at ≤400px.
- History mini-posters stay in a five-column row with reduced gaps on mobile.
- Favorite tabs scroll horizontally rather than breaking the toolbar.
- `prefers-reduced-motion` shortens animations.
- Interactive cards are real buttons, selection uses `aria-pressed`, results and
  favorite changes are announced through a live region, and city search remains
  a keyboard-accessible combobox.

## Verification checklist

Current status: passing in the browser.

- Existing movie, TV, and book flows still return five picks.
- Album, song, and podcast flows return five picks of the selected type.
- Music format selection shows only for music and gates progression.
- Music · Surprise resolves to one format for the whole shortlist.
- Individual activities never mix media types.
- **Surprise me** always returns exactly five unique picks.
- **Surprise me** produces multiple media types and varied spreads.
- Mixed shortlists never contain both an album and a song.
- Favorites work for all six media types and preserve older saved items.
- History stores and restores all six media types, music format, and original
  top pick.
- The History list marks each discovery's stored top pick with a **Top pick**
  badge and shows no recommendation count.
- The top pick is the first recommendation in the ranked shortlist, not a random
  draw.
- History detail supports rotate, make top pick, and favorites without Keep
  Exploring.
- Delete/Undo and Clear all behave correctly.
- Legacy history records still load.
- Daily quota consumption and the limit screen remain correct.
- Starting the quiz with zero sessions goes straight to the limit screen; the
  questions are never shown.
- Adjust the vibe and empty-state start CTAs also redirect to the limit screen
  when zero sessions remain.
- The limit screen's **Explore your History** action opens History and returns
  to the limit screen on Back.
- The prototype-only **Reset limit** control restores 5/5 sessions from the
  landing, form, results, or limit screen and leaves history/favorites intact.
- No console errors in the main flows.
- The 250-generation stress check produced no duplicate, wrong-count, or
  album-plus-song shortlists.

## Known limitations

- All data and "verification" source labels are mocked.
- Artwork is gradient/emoji placeholder styling.
- Ratings and "why this pick" lines are curated samples, not live data.
- The catalogue is small and curated; repeated generations can eventually reuse
  titles.
- State is browser-local only; favorites, history, and quota do not sync across
  devices or browsers.
- There is no automated test suite for the static prototype; verification is
  manual plus the browser stress checks above.
- Mobile layouts are covered by CSS breakpoints, not a formal device-lab run.

## Next step

`SPECS.md` is the definitive plan for the production build. The static prototype
remains the behavioural reference for the UI and interaction rules. The earlier
full-stack attempt is archived outside the repository and is not a starting
point.
