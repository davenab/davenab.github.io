// Pure helpers for the study tools: question-type categories, mistake extraction and the deterministic
// study planner. No database access here, so every rule can be unit-tested.
import { grade } from "./content.js";
import { parseJson } from "./core.js";

export const CATEGORIES = {
  tfng: "True / False / Not Given",
  ynng: "Yes / No / Not Given",
  "matching-headings": "Matching headings",
  "matching-information": "Matching information",
  mcq: "Multiple choice",
  sentence: "Sentence completion",
  summary: "Summary completion",
  short: "Short answer",
};
// Below this many marked answers, a category shows "Not enough practice yet" instead of a judgement.
export const MIN_ANSWERS = 5;

// A manifest may name the category ("category": "summary"); otherwise it is worked out from the question type
// and its wording. Optional and additive: older manifests keep working unchanged.
export function questionCategory(q) {
  if (q && CATEGORIES[q.category]) return q.category;
  const words = `${q?.prompt || ""} ${q?.group || ""} ${q?.heading || ""} ${q?.instructions || ""}`;
  switch (q?.type) {
    case "tfng": return "tfng";
    case "ynng": return "ynng";
    case "mcq": return "mcq";
    case "matching": return /heading/i.test(words) ? "matching-headings" : "matching-information";
    case "gap": return /summary/i.test(words) ? "summary" : "sentence";
    case "short": return "short";
    default: return "short";
  }
}

// Plain-language level for a category. Insufficient data is never shown as poor performance.
export function performanceLevel(got, points) {
  if (points < MIN_ANSWERS) return "insufficient";
  const p = got / points;
  return p >= 0.8 ? "strong" : p >= 0.6 ? "developing" : "focus";
}

// From one graded attempt: the wrong answers, with what the student wrote and the key. Only ever called for
// an attempt the student has already submitted, so nothing is revealed that the lesson page doesn't show.
export function mistakesFromAttempt(activity, answers) {
  const data = parseJson(activity.data, {});
  const qs = data.questions || [];
  const g = grade(activity, answers);
  const out = [];
  g.results.forEach((r, i) => {
    if (r.correct) return;
    const q = qs.find((x) => x.id === r.id) || {};
    const given = answers?.[r.id];
    const base = { question_id: q.id, number: q.number || i + 1, type: q.type, category: questionCategory(q), prompt: q.prompt || "", explanation: r.explanation || "" };
    if (q.type === "matching") {
      base.items = (q.items || []).map((it) => ({ id: it.id, text: it.text, given: given?.[it.id] || "", answer: it.answer, correct: !!r.detail?.[it.id]?.correct }));
    } else {
      base.given = typeof given === "string" ? given : "";
      base.answer = q.answer;
      if (q.type === "mcq") base.options = q.options || [];
      if (q.type === "tfng") base.options = ["TRUE", "FALSE", "NOT GIVEN"];
      if (q.type === "ynng") base.options = ["YES", "NO", "NOT GIVEN"];
    }
    out.push(base);
  });
  return out;
}

// Points per category from one graded attempt: { tfng: {got, points}, ... }.
export function categoryPoints(activity, answers) {
  const data = parseJson(activity.data, {});
  const qs = data.questions || [];
  const out = {};
  for (const r of grade(activity, answers).results) {
    const cat = questionCategory(qs.find((x) => x.id === r.id));
    out[cat] = out[cat] || { got: 0, points: 0 };
    out[cat].got += r.got; out[cat].points += r.points;
  }
  return out;
}

// ---------- study planner ----------
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const isoDay = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

export function cleanPlanSettings(b = {}) {
  const days = Array.isArray(b.days) ? DAY_KEYS.filter((k) => b.days.includes(k)) : ["mon", "wed", "fri"];
  const mins = Math.round(Number(b.weekly_minutes));
  const band = Number(b.target_band);
  const exam = typeof b.exam_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.exam_date) ? b.exam_date : null;
  return {
    exam_date: exam,
    target_band: band >= 4 && band <= 9 && (band * 2) % 1 === 0 ? band : null,
    days: days.length ? days : ["mon", "wed", "fri"],
    weekly_minutes: mins >= 30 && mins <= 1500 ? mins : 150,
    goals: Array.isArray(b.goals) ? b.goals.filter((g) => typeof g === "string" && g.trim()).slice(0, 8).map((g) => g.trim().slice(0, 140)) : [],
  };
}

// Deterministic schedule: lessons in course order go onto the chosen study days, filling each day up to its share
// of the weekly minutes (a day always takes at least one lesson, so long lessons are never skipped).
// Same inputs always give the same plan. Returns weeks starting on Monday.
export function buildPlan(settings, lessons, todayIso) {
  const s = cleanPlanSettings(settings);
  const perDay = s.weekly_minutes / s.days.length;
  const start = new Date(todayIso + "T00:00:00Z");
  const queue = lessons.map((l) => ({ ...l, minutes: Math.max(1, Number(l.minutes) || 15) }));
  const days = [];
  for (let i = 0; queue.length && i < 366; i++) {
    const d = addDays(start, i);
    if (!s.days.includes(DAY_KEYS[d.getUTCDay()])) continue;
    const day = { date: isoDay(d), lessons: [], minutes: 0 };
    while (queue.length && (day.lessons.length === 0 || day.minutes + queue[0].minutes <= perDay)) {
      const l = queue.shift(); day.lessons.push(l); day.minutes += l.minutes;
    }
    days.push(day);
  }
  const weeks = [];
  for (const d of days) {
    const dt = new Date(d.date + "T00:00:00Z");
    const monday = isoDay(addDays(dt, -((dt.getUTCDay() + 6) % 7)));
    let w = weeks[weeks.length - 1];
    if (!w || w.start !== monday) { w = { start: monday, days: [], minutes: 0, lessons: 0 }; weeks.push(w); }
    w.days.push(d); w.minutes += d.minutes; w.lessons += d.lessons.length;
  }
  const finish = days.length ? days[days.length - 1].date : null;
  const examDaysLeft = s.exam_date ? Math.ceil((new Date(s.exam_date + "T00:00:00Z") - start) / 86400000) : null;
  return {
    settings: s, weeks, finish_date: finish, unscheduled: queue.length,
    total_minutes: lessons.reduce((t, l) => t + Math.max(1, Number(l.minutes) || 15), 0),
    exam_days_left: examDaysLeft,
    fits_before_exam: s.exam_date && finish ? finish <= s.exam_date : null,
  };
}
