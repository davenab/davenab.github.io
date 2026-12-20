// My IELTS Roadmap: learning profile validation and the deterministic recommended plan
// (docs/STUDY-PLAN-ALGORITHM.md). Pure functions only: the same inputs always give the same plan.
import { DAY_KEYS } from "./practice.js";

export const SKILLS = ["listening", "reading", "writing", "speaking"];
export const WEAKNESSES = ["tfng", "ynng", "matching-headings", "matching-information", "mcq", "sentence", "summary", "short", "timing", "vocabulary", "spelling", "grammar"];
const band = (v) => { const n = Number(v); return v !== "" && v != null && n >= 1 && n <= 9 && (n * 2) % 1 === 0 ? n : null; };
const pick = (v, list, d = null) => (list.includes(v) ? v : d);
const bands = (o) => Object.fromEntries(SKILLS.map((s) => [s, band(o?.[s])]));

// Every field is optional; anything invalid is dropped rather than guessed.
export function cleanProfile(b = {}) {
  const days = Array.isArray(b.days) ? DAY_KEYS.filter((k) => b.days.includes(k)) : [];
  const mpd = Math.round(Number(b.minutes_per_day));
  const share = Number(b.vocab_share);
  const npd = Math.round(Number(b.new_cards_per_day));
  return {
    module: pick(b.module, ["academic", "general"]),
    current_overall: b.current_overall === "unknown" ? "unknown" : band(b.current_overall),
    current_skills: bands(b.current_skills),
    score_source: pick(b.score_source, ["test", "self", "unknown"], "unknown"),
    target_overall: band(b.target_overall),
    target_skills: bands(b.target_skills),
    exam_date: typeof b.exam_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.exam_date) && !isNaN(Date.parse(b.exam_date)) ? b.exam_date : null,
    minutes_per_day: mpd >= 10 && mpd <= 240 ? mpd : 30,
    days: days.length ? days : ["mon", "tue", "wed", "thu", "fri"],
    preferred_time: pick(b.preferred_time, ["morning", "afternoon", "evening"]),
    priority_skills: Array.isArray(b.priority_skills) ? SKILLS.filter((s) => b.priority_skills.includes(s)) : [],
    weaknesses: Array.isArray(b.weaknesses) ? WEAKNESSES.filter((s) => b.weaknesses.includes(s)) : [],
    vocab_share: share >= 0.1 && share <= 0.3 ? Math.round(share * 100) / 100 : 0.15,
    new_cards_per_day: npd >= 0 && npd <= 30 ? npd : 10,
    goals: Array.isArray(b.goals) ? b.goals.filter((g) => typeof g === "string" && g.trim()).slice(0, 8).map((g) => g.trim().slice(0, 140)) : [],
  };
}
// Fields whose change alters future schedules (the student approves the new plan before it applies).
export const PLAN_FIELDS = ["exam_date", "minutes_per_day", "days", "vocab_share", "new_cards_per_day", "priority_skills", "weaknesses"];
export const materialChange = (a, b) => PLAN_FIELDS.some((k) => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));

const iso = (d) => d.toISOString().slice(0, 10);
const add = (d, n) => new Date(d.getTime() + n * 86400000);
const mondayOf = (isoDay) => { const d = new Date(isoDay + "T00:00:00Z"); return iso(add(d, -((d.getUTCDay() + 6) % 7))); };
export const SECONDS_PER_CARD = 30;

// inputs: { profile, lessons[], practice[], mistakes_open, vocab {total, due_now, new_available, needs_definition}, scope {skills[], reading_only}, assessments[] }
export function buildRoadmap(inputs, todayIso) {
  const p = cleanProfile(inputs.profile || {});
  const B = p.minutes_per_day;
  const lessons = (inputs.lessons || []).map((l) => ({ ...l, minutes: Math.max(1, Number(l.minutes) || 15) }));
  const queue = [...lessons];
  const weak = (inputs.practice || []).filter((x) => ["focus", "developing"].includes(x.level) && x.lessons?.length)
    .sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0)).slice(0, 3);
  const V0 = inputs.vocab || { total: 0, due_now: 0, new_available: 0, needs_definition: 0 };
  let mistakes = Math.max(0, inputs.mistakes_open || 0);
  const start = new Date(todayIso + "T00:00:00Z");
  const examLeft = p.exam_date ? Math.ceil((new Date(p.exam_date + "T00:00:00Z") - start) / 86400000) : null;
  const examFuture = examLeft != null && examLeft > 0;
  const days = [], warnings = [], recs = [];
  let lessonsDoneOn = null, revisionDays = 0, weekKey = null, dayInWeek = 0, weakIdx = 0;
  const maxRevision = examFuture ? 20 : 3;
  for (let i = 0; i < 26 * 7; i++) {
    const d = add(start, i), date = iso(d);
    if (examFuture && date > p.exam_date) break;
    if (!p.days.includes(DAY_KEYS[d.getUTCDay()])) continue;
    if (!queue.length && revisionDays >= maxRevision) break;
    const wk = mondayOf(date); if (wk !== weekKey) { weekKey = wk; dayInWeek = 0; } dayInWeek++;
    const tasks = []; let left = B;
    // vocabulary: about vocab_share of the day (min 5 min, max 30%), more on the first day when cards are overdue
    if (V0.total > 0) {
      let v = Math.max(5, Math.round(B * p.vocab_share));
      if (i === 0 || !days.length) v = Math.min(Math.round(B * 0.3), Math.max(v, Math.ceil(((V0.due_now || 0) * SECONDS_PER_CARD) / 60)));
      v = Math.min(v, Math.max(5, Math.round(B * 0.3)));
      const cards = Math.floor((v * 60) / SECONDS_PER_CARD);
      tasks.push({ kind: "vocab", minutes: v, cards, new_cards: Math.min(p.new_cards_per_day, V0.new_available || 0) });
      left -= v;
    }
    // mistake review: first study day of each week while there are open mistakes (about 1 minute each)
    if (mistakes > 0 && dayInWeek === 1 && left > 5) {
      const m = Math.min(15, Math.round(B * 0.2), mistakes, left - 5); if (m > 0) { tasks.push({ kind: "mistakes", minutes: m, count: m }); mistakes -= m; left -= m; }
    }
    // targeted practice: second study day of the week, redo a real lesson with the weakest question type
    if (weak.length && dayInWeek === 2 && left > 10) {
      const w = weak[weakIdx++ % weak.length], m = Math.min(20, Math.round(B * 0.25), left - 5);
      tasks.push({ kind: "practice", minutes: m, category: w.category, label: w.label, lesson: w.lessons[0] }); left -= m;
    }
    if (queue.length) {
      while (queue.length && (left >= queue[0].minutes || (!tasks.some((t) => t.kind === "lesson") && left >= 10))) {
        const l = queue.shift(); tasks.push({ kind: "lesson", minutes: l.minutes, course_slug: l.course_slug, course_title: l.course_title, slug: l.slug, title: l.title, module_title: l.module_title, estimated: !!l.estimated });
        left -= l.minutes; if (!queue.length) lessonsDoneOn = date;
      }
    } else if (left > 0) {
      revisionDays++;
      tasks.push({ kind: "revision", minutes: left, label: examFuture ? "Exam revision: redo practice you found hard, then review your notes" : "Consolidation: review your notes and redo practice you found hard" });
      left = 0;
    }
    if (tasks.length) days.push({ date, minutes: B - Math.max(0, left), tasks });
  }
  const weeks = [];
  for (const d of days) {
    const m = mondayOf(d.date); let w = weeks[weeks.length - 1];
    if (!w || w.start !== m) { w = { start: m, minutes: 0, by_kind: { lesson: 0, vocab: 0, mistakes: 0, practice: 0, revision: 0 }, lessons: 0, days: [] }; weeks.push(w); }
    w.days.push(d); w.minutes += d.minutes; d.tasks.forEach((t) => { w.by_kind[t.kind] += t.minutes; if (t.kind === "lesson") w.lessons++; });
  }
  const skills = inputs.scope?.skills || [];
  const readingOnly = !!inputs.scope?.reading_only;
  const title = readingOnly ? "Reading study plan" : skills.length === 1 ? `${skills[0][0].toUpperCase() + skills[0].slice(1)} study plan` : "IELTS study plan";
  if (readingOnly) warnings.push({ code: "reading_only", text: "Only Reading courses are available to you, so this is a Reading study plan, not a complete four-skill IELTS programme." });
  if (!lessons.length) warnings.push({ code: "no_lessons", text: "There are no lessons left for you to plan. Explore courses to add one, or use this plan for revision." });
  if (p.exam_date && examLeft != null && examLeft <= 0) warnings.push({ code: "exam_past", text: "Your exam date has passed. Update it in your learning profile to plan towards a new date." });
  if (examFuture && queue.length) warnings.push({ code: "deadline", text: `At ${B} minutes on ${p.days.length} days a week, ${queue.length} of your ${lessons.length} lessons won't fit before your exam. You could add study days or time, or choose which lessons matter most.` });
  if (!(inputs.assessments || []).length) recs.push({ code: "no_assessments", text: "There are no timed practice tests in the academy yet, so the plan doesn't include any." });
  if (p.current_overall === "unknown" || p.current_overall == null) recs.push({ code: "level_unknown", text: "You haven't added your current level. A diagnostic test isn't available in the academy yet, so the plan is based on your target, your time and your progress." });
  if (!V0.total) recs.push({ code: "no_vocab", text: "Save useful words from reading passages and lessons. Vocabulary review is added to your plan once you have some." });
  if (V0.needs_definition) recs.push({ code: "needs_definition", text: `${V0.needs_definition} saved word${V0.needs_definition === 1 ? " needs" : "s need"} a definition before definition flashcards can use ${V0.needs_definition === 1 ? "it" : "them"}.` });
  weak.forEach((w) => recs.push({ code: "weak_" + w.category, text: `Practise ${w.label}: ${w.percent}% correct from your marked answers.` }));
  return {
    title, profile: p, days, weeks, unscheduled: queue.length,
    finish_date: lessons.length ? (queue.length ? null : lessonsDoneOn) : null,
    total_minutes: days.reduce((t, d) => t + d.minutes, 0),
    lesson_minutes: lessons.reduce((t, l) => t + l.minutes, 0),
    exam_days_left: examLeft, fits_before_exam: examFuture && lessons.length ? queue.length === 0 : null,
    warnings, recommendations: recs, generated_for: todayIso,
  };
}

// Progress on a confirmed plan, from real activity only. facts: { completed: Set<"course/lesson">, reviews: {date: n},
// mistake_marks: {date: n}, attempts: {date: Set<"course/lesson">}, due_now, mistakes_open }
export function trackPlan(plan, facts, todayIso) {
  const missed = [];
  const days = (plan.days || []).map((d) => ({ ...d, tasks: d.tasks.map((t) => {
    let done = false;
    if (t.kind === "lesson") done = facts.completed.has(`${t.course_slug}/${t.slug}`);
    else if (t.kind === "vocab") done = (facts.reviews[d.date] || 0) >= Math.max(1, Math.min(t.cards, 10)) || (d.date === todayIso && !facts.due_now && (facts.reviews[d.date] || 0) > 0);
    else if (t.kind === "mistakes") done = (facts.mistake_marks[d.date] || 0) > 0 || (d.date <= todayIso && facts.mistakes_open === 0);
    else if (t.kind === "practice") done = !!facts.attempts[d.date]?.has(t.lesson?.path);
    else if (t.kind === "revision") done = (facts.reviews[d.date] || 0) + (facts.mistake_marks[d.date] || 0) > 0;
    const status = done ? "done" : d.date < todayIso ? "missed" : d.date === todayIso ? "today" : "upcoming";
    if (status === "missed" && t.kind === "lesson") missed.push({ date: d.date, title: t.title });
    return { ...t, status };
  }) }));
  const today = days.find((d) => d.date === todayIso) || null;
  const next = days.find((d) => d.date > todayIso) || null;
  const allLessons = days.flatMap((d) => d.tasks.filter((t) => t.kind === "lesson"));
  return { days, today, next, missed, lessons_done: allLessons.filter((t) => t.status === "done").length, lessons_total: allLessons.length };
}
