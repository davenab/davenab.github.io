// Vocabulary Studio spaced repetition: a small deterministic ladder (docs/SPACED-REPETITION-ALGORITHM.md).
// Pure functions with an explicit clock, so every rule is testable.
export const RATINGS = ["again", "hard", "good"];
export const LADDER_DAYS = [3, 7, 14, 30];   // intervals after 1, 2, 3, 4+ consecutive Good ratings
export const AGAIN_MINUTES = 10;
export const HARD_DAYS = 1;
export const MASTERED_STEP = LADDER_DAYS.length; // a card whose next interval is 30 days counts as mastered
const MIN = 60_000, DAY = 86_400_000;

// card: { step, reps, lapses } ; returns the new state and the next due time.
export function schedule(card, rating, nowMs) {
  if (!RATINGS.includes(rating)) throw new Error("rating must be again, hard or good");
  const step = Math.max(0, Math.min(MASTERED_STEP, Number(card.step) || 0));
  let next = step, dueMs, lapses = Number(card.lapses) || 0;
  if (rating === "again") { next = 0; dueMs = nowMs + AGAIN_MINUTES * MIN; if (step > 0) lapses += 1; }
  else if (rating === "hard") { next = step; dueMs = nowMs + HARD_DAYS * DAY; }
  else { next = Math.min(MASTERED_STEP, step + 1); dueMs = nowMs + LADDER_DAYS[next - 1] * DAY; }
  return { step: next, reps: (Number(card.reps) || 0) + 1, lapses, last_rating: rating, due_at: new Date(dueMs).toISOString(), last_reviewed_at: new Date(nowMs).toISOString() };
}

export function cardStatus(card) {
  if (!card.reps) return "new";
  return (card.step || 0) >= MASTERED_STEP ? "mastered" : "learning";
}
// Difficult: forgotten at least twice, or the latest rating was Again or Hard.
export const isDifficult = (card) => (card.lapses || 0) >= 2 || card.last_rating === "again" || card.last_rating === "hard";
export const isDue = (card, nowMs) => !!card.due_at && Date.parse(card.due_at) <= nowMs;
// A card needs a definition before definition-based review; context review needs the original sentence.
export const needsDefinition = (card) => !String(card.meaning || "").trim();

// Blank out the target word or expression in its sentence (case-insensitive, whole words, flexible spacing).
export function clozeFor(term, sentence) {
  const t = String(term || "").trim(), s = String(sentence || "");
  if (!t || !s) return null;
  const pattern = t.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\-]+");
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${pattern})(?=$|[^\\p{L}\\p{N}])`, "iu");
  const m = s.match(re);
  if (!m) return null;
  const at = m.index + m[1].length;
  return { before: s.slice(0, at), answer: m[2], after: s.slice(at + m[2].length) };
}
// Answer check for typed recall: ignore case, outer punctuation, curly quotes and repeated spaces.
export const normAnswer = (s) => String(s || "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}'\s-]/gu, " ").replace(/[\s-]+/g, " ").trim();
