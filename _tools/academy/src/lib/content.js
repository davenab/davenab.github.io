// Course content: activity types, what students may see, grading, and the manifest importer.
import { fail, newId, now, sha256, SLUG_RE, parseJson } from "./core.js";

export const ACTIVITY_TYPES = ["video", "slides", "audio", "text", "reading", "questions", "image", "pdf", "external"];
export const QUESTION_TYPES = ["mcq", "tfng", "ynng", "matching", "gap", "short"];
const CHOICES = { tfng: ["TRUE", "FALSE", "NOT GIVEN"], ynng: ["YES", "NO", "NOT GIVEN"] };

// What a student may see of an activity. This is an allow-list: any field not named here (answer keys,
// accepted answers, explanations, evidence, teacher notes, or anything a future manifest adds) stays on the server.
const PUBLIC_DATA = ["alt", "body", "captions", "description", "instructions", "label", "media", "narration", "passage", "passage_title",
  "poster", "resource_id", "role", "slides", "src", "teaching", "transcript", "url", "chapters"];
const PUBLIC_Q = ["id", "type", "prompt", "options", "max_words", "number", "group", "heading", "instructions"];
export function publicActivity(a) {
  const data = parseJson(a.data, {});
  const out = { id: a.id, slug: a.slug, type: a.type, title: a.title, version: a.version, required: !!a.required, data: {} };
  for (const k of PUBLIC_DATA) if (data[k] !== undefined) out.data[k] = data[k];
  if (Array.isArray(data.questions)) out.data.questions = data.questions.map(stripQuestion);
  if (typeof data.passage === "string") out.data.passage_hash = a.content_hash;
  return out;
}
function stripQuestion(q) {
  const rest = {};
  for (const k of PUBLIC_Q) if (q[k] !== undefined) rest[k] = q[k];
  if (CHOICES[q.type]) rest.options = CHOICES[q.type];
  if (Array.isArray(q.items)) rest.items = q.items.map((it) => ({ id: it.id, text: it.text })); // matching keys stay on the server
  return rest;
}

const norm = (s) => String(s ?? "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();

// Grade one submission. Returns per-question results with explanations (shown only after submitting).
export function grade(activity, answers) {
  const data = parseJson(activity.data, {});
  const qs = data.questions || [];
  let score = 0, max = 0;
  const results = qs.map((q) => {
    const given = answers?.[q.id];
    let correct = false, points = 1, got = 0, detail;
    if (q.type === "matching") {
      const pairs = q.items || [];
      points = pairs.length; detail = {};
      for (const it of pairs) {
        const ok = norm(given?.[it.id]) === norm(it.answer);
        detail[it.id] = { correct: ok, answer: it.answer };
        if (ok) got++;
      }
      correct = got === points;
    } else if (q.type === "gap" || q.type === "short") {
      const accepted = [q.answer, ...(q.accept || [])].filter((x) => x != null).map(norm);
      let g = norm(given);
      if (q.max_words && g.split(" ").filter(Boolean).length > q.max_words) g = "\u0000"; // over the word limit is wrong
      correct = accepted.includes(g); got = correct ? 1 : 0;
    } else {
      correct = norm(given) === norm(q.answer); got = correct ? 1 : 0;
    }
    score += got; max += points;
    return { id: q.id, correct, points, got, answer: q.type === "matching" ? undefined : q.answer, detail, explanation: q.explanation || "" };
  });
  return { score, max, results };
}

// ---------- manifest validation ----------
function validateActivity(a, where, errors) {
  if (!a || typeof a !== "object") return errors.push(`${where}: activity must be an object`);
  if (!SLUG_RE.test(a.slug || "")) errors.push(`${where}: activity slug is missing or invalid`);
  if (!ACTIVITY_TYPES.includes(a.type)) errors.push(`${where}: unknown activity type "${a.type}"`);
  const d = a.data || {};
  if (["video", "audio"].includes(a.type) && !d.src && !d.media) errors.push(`${where}: ${a.type} needs data.src or data.media`);
  if (a.type === "reading" && typeof d.passage !== "string") errors.push(`${where}: reading needs data.passage (text)`);
  if (["reading", "questions"].includes(a.type)) {
    const qs = d.questions || [];
    if (a.type === "questions" && !qs.length) errors.push(`${where}: questions activity has no questions`);
    const seen = new Set();
    qs.forEach((q, i) => {
      const w = `${where} question ${i + 1}`;
      if (!q.id || seen.has(q.id)) errors.push(`${w}: id missing or repeated`);
      seen.add(q.id);
      if (!QUESTION_TYPES.includes(q.type)) errors.push(`${w}: unknown type "${q.type}"`);
      if (!q.prompt) errors.push(`${w}: prompt missing`);
      if (q.type === "matching") {
        if (!Array.isArray(q.items) || !q.items.length || !Array.isArray(q.options)) errors.push(`${w}: matching needs items and options`);
        else q.items.forEach((it) => { if (!it.id || !q.options.includes(it.answer)) errors.push(`${w}: item ${it.id || "?"} answer is not one of the options`); });
      } else if (q.answer === undefined || q.answer === "") errors.push(`${w}: answer key missing`);
      if (q.type === "mcq" && (!Array.isArray(q.options) || !q.options.includes(q.answer))) errors.push(`${w}: mcq answer must be one of the options`);
      if (CHOICES[q.type] && !CHOICES[q.type].includes(String(q.answer).toUpperCase())) errors.push(`${w}: answer must be ${CHOICES[q.type].join(" / ")}`);
    });
  }
}

export function validateManifest(m) {
  const errors = [];
  if (!m || typeof m !== "object") return ["Manifest must be a JSON object"];
  if (m.manifest_version !== 1) errors.push("manifest_version must be 1");
  const c = m.course || {};
  if (!SLUG_RE.test(c.slug || "")) errors.push("course.slug is missing or invalid");
  if (!c.title) errors.push("course.title is missing");
  const modSlugs = new Set(), lessonSlugs = new Set();
  (m.modules || []).forEach((mod, mi) => {
    const mw = `module ${mi + 1} (${mod.slug || "?"})`;
    if (!SLUG_RE.test(mod.slug || "") || modSlugs.has(mod.slug)) errors.push(`${mw}: slug missing, invalid or repeated`);
    modSlugs.add(mod.slug);
    if (!mod.title) errors.push(`${mw}: title missing`);
    (mod.lessons || []).forEach((l, li) => {
      const lw = `${mw} lesson ${li + 1} (${l.slug || "?"})`;
      if (!SLUG_RE.test(l.slug || "") || lessonSlugs.has(l.slug)) errors.push(`${lw}: slug missing, invalid or repeated in this course`);
      lessonSlugs.add(l.slug);
      if (!l.title) errors.push(`${lw}: title missing`);
      const aSlugs = new Set();
      (l.activities || []).forEach((a, ai) => {
        if (aSlugs.has(a.slug)) errors.push(`${lw} activity ${ai + 1}: slug repeated`);
        aSlugs.add(a.slug);
        validateActivity(a, `${lw} activity ${ai + 1}`, errors);
      });
    });
  });
  (m.resources || []).forEach((r, i) => {
    if (!SLUG_RE.test(r.slug || "")) errors.push(`resource ${i + 1}: slug invalid`);
    if (!["free", "registered", "entitled"].includes(r.access || "entitled")) errors.push(`resource ${i + 1}: access must be free, registered or entitled`);
    if (r.lesson && !lessonSlugs.has(r.lesson)) errors.push(`resource ${i + 1}: lesson "${r.lesson}" is not in this manifest`);
  });
  return errors;
}

const activityHash = async (a) => sha256(JSON.stringify([a.type, a.title || "", a.data || {}, !!a.required]));
export const passageHash = async (data) => (data && typeof data.passage === "string" ? sha256(data.passage) : "");

// Import (or dry-run) a manifest. Items are matched by slug, so re-imports update in place and keep student
// progress. New items are always created as drafts; nothing is published by an import.
export async function importManifest(env, m, { dryRun, actorId }) {
  const errors = validateManifest(m);
  if (errors.length) return { ok: false, errors };
  const t = now();
  const plan = { course: null, modules: { create: 0, update: 0, unchanged: 0 }, lessons: { create: 0, update: 0, unchanged: 0 },
    activities: { create: 0, update: 0, unchanged: 0 }, resources: { create: 0, update: 0, unchanged: 0 },
    not_in_manifest: { lessons: [], activities: [] } };
  const stmts = [];
  const db = env.DB;
  const c = m.course;
  let course = await db.prepare("SELECT * FROM courses WHERE slug = ?").bind(c.slug).first();
  const courseFields = [c.title, c.subtitle || "", c.description || "", c.cover_url || null, c.category || "general", c.level || "", c.is_free ? 1 : 0, c.sort || 0, m.demo === undefined ? null : m.demo ? 1 : 0];
  if (!course) {
    plan.course = "create";
    course = { id: newId("crs") };
    stmts.push(db.prepare(`INSERT INTO courses (id, slug, title, subtitle, description, cover_url, category, level, is_free, sort, is_demo, status, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,COALESCE(?, 0),'draft',?,?)`).bind(course.id, c.slug, ...courseFields, t, t));
  } else {
    plan.course = "update";
    stmts.push(db.prepare(`UPDATE courses SET title=?, subtitle=?, description=?, cover_url=?, category=?, level=?, is_free=?, sort=?, is_demo=COALESCE(?, is_demo), updated_at=? WHERE id=?`)
      .bind(...courseFields, t, course.id));
  }
  const existingMods = course.slug ? (await db.prepare("SELECT * FROM modules WHERE course_id = ?").bind(course.id).all()).results : [];
  const existingLessons = course.slug ? (await db.prepare("SELECT * FROM lessons WHERE course_id = ?").bind(course.id).all()).results : [];
  const lessonIds = existingLessons.map((l) => l.id);
  const existingActs = lessonIds.length
    ? (await db.prepare(`SELECT a.* FROM activities a JOIN lessons l ON l.id = a.lesson_id WHERE l.course_id = ?`).bind(course.id).all()).results : [];
  const seenLessons = new Set(), seenActs = new Set();
  const lessonIdBySlug = {};

  for (const [mi, mod] of (m.modules || []).entries()) {
    let em = existingMods.find((x) => x.slug === mod.slug);
    const modId = em ? em.id : newId("mod");
    if (!em) { plan.modules.create++; stmts.push(db.prepare("INSERT INTO modules (id, course_id, slug, title, summary, sort, status) VALUES (?,?,?,?,?,?, 'draft')").bind(modId, course.id, mod.slug, mod.title, mod.summary || "", mi)); }
    else if (em.title !== mod.title || em.summary !== (mod.summary || "") || em.sort !== mi) { plan.modules.update++; stmts.push(db.prepare("UPDATE modules SET title=?, summary=?, sort=? WHERE id=?").bind(mod.title, mod.summary || "", mi, modId)); }
    else plan.modules.unchanged++;

    for (const [li, l] of (mod.lessons || []).entries()) {
      const el = existingLessons.find((x) => x.slug === l.slug);
      const lessonId = el ? el.id : newId("les");
      lessonIdBySlug[l.slug] = lessonId; seenLessons.add(lessonId);
      let contentChanged = false;
      const acts = l.activities || [];
      const actRows = [];
      for (const [ai, a] of acts.entries()) {
        const h = await activityHash(a);
        const ph = await passageHash(a.data);
        const ea = el ? existingActs.find((x) => x.lesson_id === el.id && x.slug === a.slug) : null;
        const actId = ea ? ea.id : newId("act");
        seenActs.add(actId);
        const contentHash = ph || h;
        if (!ea) { plan.activities.create++; contentChanged = true;
          actRows.push(db.prepare("INSERT INTO activities (id, lesson_id, slug, type, title, sort, data, content_hash, version, required) VALUES (?,?,?,?,?,?,?,?,1,?)")
            .bind(actId, lessonId, a.slug, a.type, a.title || "", ai, JSON.stringify(a.data || {}), contentHash, a.required ? 1 : 0));
        } else if ((await activityHash({ type: ea.type, title: ea.title, data: parseJson(ea.data, {}), required: !!ea.required })) !== h || ea.sort !== ai) {
          plan.activities.update++; contentChanged = true;
          actRows.push(db.prepare("UPDATE activities SET type=?, title=?, sort=?, data=?, content_hash=?, version=version+1, required=? WHERE id=?")
            .bind(a.type, a.title || "", ai, JSON.stringify(a.data || {}), contentHash, a.required ? 1 : 0, actId));
        } else plan.activities.unchanged++;
      }
      const lf = [l.title, l.summary || "", li, l.preview ? 1 : 0, l.est_minutes || 0];
      if (!el) { plan.lessons.create++;
        stmts.push(db.prepare("INSERT INTO lessons (id, course_id, module_id, slug, title, summary, sort, is_preview, est_minutes, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?,'draft',?)").bind(lessonId, course.id, modId, l.slug, ...lf, t));
      } else if (contentChanged || el.title !== l.title || el.summary !== (l.summary || "") || el.sort !== li || el.module_id !== modId || el.is_preview !== lf[3] || el.est_minutes !== lf[4]) {
        plan.lessons.update++;
        stmts.push(db.prepare(`UPDATE lessons SET module_id=?, title=?, summary=?, sort=?, is_preview=?, est_minutes=?, content_version = content_version + ?, updated_at=? WHERE id=?`)
          .bind(modId, ...lf, contentChanged ? 1 : 0, t, lessonId));
      } else plan.lessons.unchanged++;
      stmts.push(...actRows);
    }
  }
  // Items no longer in the manifest are reported, never deleted (student progress may point at them).
  plan.not_in_manifest.lessons = existingLessons.filter((l) => !seenLessons.has(l.id)).map((l) => l.slug);
  plan.not_in_manifest.activities = existingActs.filter((a) => !seenActs.has(a.id)).map((a) => a.slug);

  for (const r of m.resources || []) {
    const er = await db.prepare("SELECT * FROM resources WHERE slug = ?").bind(r.slug).first();
    // Resource slugs are unique across the academy: never move another course's file into this one.
    if (er && er.course_id !== course.id) return { ok: false, errors: [`resource "${r.slug}" already belongs to another course; choose another slug`] };
    const lessonId = r.lesson ? lessonIdBySlug[r.lesson] : null;
    // An uploaded file stays attached when the manifest doesn't name one.
    const vals = [r.title || r.slug, r.description || "", course.id, lessonId, r.kind || "worksheet", r.file_key || er?.file_key || null, r.mime || er?.mime || null, r.access || "entitled", r.watermark ? 1 : 0];
    if (!er) { plan.resources.create++; stmts.push(db.prepare("INSERT INTO resources (id, slug, title, description, course_id, lesson_id, kind, file_key, mime, access, watermark, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'draft',?)").bind(newId("res"), r.slug, ...vals, t)); }
    else if (er.title !== vals[0] || er.description !== vals[1] || er.lesson_id !== lessonId || er.file_key !== vals[5] || er.access !== vals[7] || er.watermark !== vals[8]) {
      plan.resources.update++; stmts.push(db.prepare("UPDATE resources SET title=?, description=?, course_id=?, lesson_id=?, kind=?, file_key=?, mime=?, access=?, watermark=? WHERE id=?").bind(...vals, er.id)); }
    else plan.resources.unchanged++;
  }

  if (!dryRun) {
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  }
  return { ok: true, dry_run: !!dryRun, course_id: course.id, plan };
}
