/* =====================================================================
   VibePick — shared card-copy editorial rules.

   Used by both copy prompts (nomination and fallback card copy) so the
   voice stays consistent without adding another LLM call or a larger
   output budget.
   ===================================================================== */

export const COPY_VOICE_RULES =
  'Sound like a sharp human critic, never ad copy:\n' +
  '- "tagline": lowercase, max 8 words; one concrete image or honest feeling specific to this work ' +
  '(like "a warm marmalade hug of a movie", not vague alliteration like "luxury, love, and lavish laughs"). ' +
  'No quotes, emoji, stacked adjectives or hype.\n' +
  '- "blurb": ONE crisp sentence, 12-16 words, plain specific English grounded in the overview; say what it is ' +
  'or the feeling it leaves. Never repeat the tagline, use "sparks a ... vibe" filler, or invent plot points, ' +
  'names, awards or facts. Vary sentence openings across picks.'
