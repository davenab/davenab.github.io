#!/usr/bin/env node
// Course package tool: turns a folder of finished recordings and materials into an academy import, with no
// lesson-by-lesson typing. Keep course folders OUTSIDE any public Git repository.
//
//   node scripts/course-package.mjs validate <course-folder>            check files and the generated manifest
//   node scripts/course-package.mjs build    <course-folder> [out.json] write the manifest (media as file: refs)
//   node scripts/course-package.mjs upload   <course-folder> <base-url>  upload changed media, dry-run, then ask to apply
//
// upload needs ACADEMY_COOKIE (a signed-in admin session cookie, "__Host-dna_s=...") and, on staging, STAGING_ACCESS.
// Uploaded files are remembered in <course-folder>/.academy-upload.json (path + SHA-256 -> media id), so a re-run
// only uploads new or changed files and a re-import updates lessons in place (student progress is kept).
// Layout: docs/CONTENT_IMPORT.md ("Course package").
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname, basename } from "node:path";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { validateManifest } from "../src/lib/content.js";

const MIME = { ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".vtt": "text/vtt", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf" };
const BIG = 95 * 1024 * 1024;
const [cmd, dir, arg3] = process.argv.slice(2);
if (!["validate", "build", "upload"].includes(cmd) || !dir) { console.error("usage: course-package.mjs validate|build|upload <course-folder> [out|base-url]"); process.exit(2); }

const readJson = (p, problems) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch (e) { problems.push(`${p}: not valid JSON (${e.message})`); return {}; } };
const dirs = (p) => readdirSync(p).filter((f) => !f.startsWith(".") && statSync(join(p, f)).isDirectory()).sort();
const files = (p) => (existsSync(p) ? readdirSync(p).filter((f) => !f.startsWith(".") && statSync(join(p, f)).isFile()).sort() : []);
const slugOf = (folder) => folder.replace(/^\d+[-_ ]*/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sortKey = (folder) => folder.match(/^\d+/)?.[0];

export function buildManifest(root) {
  const problems = [], warnings = [], fileRefs = [];
  const ref = (abs) => { const rel = relative(root, abs); const m = MIME[extname(abs).toLowerCase()]; if (!m) problems.push(`${rel}: file type not supported`);
    const size = statSync(abs).size; if (size > BIG) warnings.push(`${rel}: ${(size / 1048576).toFixed(0)} MB, uploaded with wrangler r2 (see guide)`);
    if (size === 0) problems.push(`${rel}: empty file`); fileRefs.push(rel); return `file:${rel}`; };
  const course = existsSync(join(root, "course.json")) ? readJson(join(root, "course.json"), problems) : (problems.push("course.json missing"), {});
  const manifest = { manifest_version: 1, course: { slug: course.slug, title: course.title, subtitle: course.subtitle || "", description: course.description || "",
    category: course.category || "ielts", level: course.level || "", is_free: !!course.is_free, cover_url: course.cover_url }, modules: [], resources: [] };
  for (const mf of dirs(root)) {
    if (!sortKey(mf)) { warnings.push(`${mf}/: skipped (module folders start with a number, e.g. 01-skimming)`); continue; }
    const mdir = join(root, mf), meta = existsSync(join(mdir, "module.json")) ? readJson(join(mdir, "module.json"), problems) : {};
    const mod = { slug: meta.slug || slugOf(mf), title: meta.title || mf.replace(/^\d+[-_ ]*/, ""), summary: meta.summary || "", lessons: [] };
    for (const lf of dirs(mdir)) {
      if (!sortKey(lf)) { warnings.push(`${mf}/${lf}/: skipped (lesson folders start with a number)`); continue; }
      const ldir = join(mdir, lf), lm = existsSync(join(ldir, "lesson.json")) ? readJson(join(ldir, "lesson.json"), problems) : {};
      const at = (n) => files(ldir).find((f) => basename(f, extname(f)).toLowerCase() === n && MIME[extname(f).toLowerCase()]?.match(/^(video|audio)/));
      const cap = (n) => (existsSync(join(ldir, `${n}.vtt`)) ? ref(join(ldir, `${n}.vtt`)) : undefined);
      const txt = (n) => (existsSync(join(ldir, n)) ? readFileSync(join(ldir, n), "utf8") : undefined);
      const acts = [];
      const vid = (name, role, title) => { const f = at(name); if (!f) return; const d = { role, media: ref(join(ldir, f)), captions: cap(name), transcript: txt(`${name}.transcript.md`) };
        acts.push({ slug: name, type: f.endsWith(".mp4") ? "video" : "audio", title: lm[`${name}_title`] || title, data: d }); };
      vid("intro", "intro", "Introduction");
      const slides = files(join(ldir, "slides")).filter((f) => MIME[extname(f).toLowerCase()]?.startsWith("image/"));
      if (slides.length) {
        const alts = existsSync(join(ldir, "slides", "alt.txt")) ? readFileSync(join(ldir, "slides", "alt.txt"), "utf8").split("\n") : [];
        const timing = existsSync(join(ldir, "slides", "timing.txt")) ? readFileSync(join(ldir, "slides", "timing.txt"), "utf8").split("\n").map(Number) : [];
        const narr = at("main");
        acts.push({ slug: "main", type: "slides", title: lm.main_title || "Main lesson", data: { role: "main",
          slides: slides.map((f, i) => ({ image: ref(join(ldir, "slides", f)), alt: alts[i]?.trim() || `Slide ${i + 1}`, ...(Number.isFinite(timing[i]) && timing.length ? { start: timing[i] } : {}) })),
          ...(narr ? { narration: ref(join(ldir, narr)), captions: cap("main"), transcript: txt("main.transcript.md") } : {}) } });
        if (!alts.length) warnings.push(`${mf}/${lf}/slides: no alt.txt (one line per slide describing it, for screen readers)`);
      } else vid("main", "main", "Main lesson");
      if (txt("notes.md")) acts.push({ slug: "notes", type: "text", title: lm.notes_title || "Key points", data: { body: txt("notes.md") } });
      if (existsSync(join(ldir, "reading.json"))) {
        const r = readJson(join(ldir, "reading.json"), problems);
        const passage = r.passage || txt("passage.txt");
        acts.push({ slug: r.slug || "reading", type: passage ? "reading" : "questions", title: r.title || "Practice", required: r.required !== false,
          data: { passage_title: r.passage_title || "", instructions: r.instructions || "", ...(passage ? { passage } : {}), questions: r.questions || [] } });
      }
      vid("outro", "outro", "Summary");
      if (!acts.length) warnings.push(`${mf}/${lf}/: no intro/main/outro, slides, notes.md or reading.json found`);
      const lesson = { slug: lm.slug || slugOf(lf), title: lm.title || lf.replace(/^\d+[-_ ]*/, ""), summary: lm.summary || "", preview: !!lm.preview, est_minutes: lm.est_minutes || 0, activities: acts };
      mod.lessons.push(lesson);
      for (const f of files(join(ldir, "resources")).filter((x) => x.toLowerCase().endsWith(".pdf")))
        manifest.resources.push({ slug: `${lesson.slug}-${slugOf(basename(f, ".pdf"))}`.slice(0, 80), title: basename(f, ".pdf").replace(/[-_]+/g, " "), lesson: lesson.slug,
          access: lm.resources_access || "entitled", watermark: lm.watermark !== false, file: ref(join(ldir, "resources", f)) });
    }
    manifest.modules.push(mod);
  }
  // Validate as the server will (file: refs stand in for media ids).
  for (const e of validateManifest(manifest)) problems.push(e);
  return { manifest, problems, warnings, fileRefs: [...new Set(fileRefs)] };
}

const root = dir;
const { manifest, problems, warnings, fileRefs } = buildManifest(root);
const lessons = manifest.modules.reduce((n, m) => n + m.lessons.length, 0);
console.log(`Course "${manifest.course.title || "?"}": ${manifest.modules.length} modules, ${lessons} lessons, ${fileRefs.length} files, ${manifest.resources.length} PDFs`);
warnings.forEach((w) => console.log("  warning:", w));
problems.forEach((p) => console.log("  PROBLEM:", p));
if (problems.length) { console.log(`${problems.length} problem(s). Nothing was uploaded or changed.`); process.exit(1); }
if (cmd === "validate") { console.log("OK: the package is valid."); process.exit(0); }
if (cmd === "build") { const out = arg3 || join(root, ".academy-manifest.json"); writeFileSync(out, JSON.stringify(manifest, null, 2)); console.log("Manifest written:", out); process.exit(0); }

// ---------- upload ----------
const base = (arg3 || "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) { console.error("upload needs the academy address, e.g. https://davenab-academy-staging.<account>.workers.dev"); process.exit(2); }
if (!process.env.ACADEMY_COOKIE) { console.error("Set ACADEMY_COOKIE to a signed-in admin session cookie first."); process.exit(2); }
const headers = { "X-DNA": "1", Cookie: process.env.ACADEMY_COOKIE, ...(process.env.STAGING_ACCESS ? { Authorization: "Basic " + Buffer.from("staging:" + process.env.STAGING_ACCESS).toString("base64") } : {}) };
const call = async (method, path, body) => { const r = await fetch(base + path, { method, headers: body instanceof FormData ? headers : { ...headers, "Content-Type": "application/json" }, body: body instanceof FormData ? body : body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${d.message || d.error || ""}`); return d; };
const statePath = join(root, ".academy-upload.json");
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { base, course: manifest.course.slug, files: {} };
if (state.base !== base) { console.log(`Note: last upload went to ${state.base}; uploading everything again for ${base}.`); state.base = base; state.files = {}; }
// The course must exist before files can be attached to it: a first dry run + apply of the bare course creates it (as a draft).
let courseId = (await call("GET", "/api/admin/courses")).courses.find((c) => c.slug === manifest.course.slug)?.id;
if (!courseId) courseId = (await call("POST", "/api/admin/import?dry_run=0", { ...manifest, modules: [], resources: [] })).course_id;
const ids = {};
for (const rel of fileRefs) {
  const abs = join(root, rel), buf = readFileSync(abs), sha = createHash("sha256").update(buf).digest("hex");
  const prev = state.files[rel];
  if (prev && prev.sha256 === sha) { ids[rel] = prev; continue; }
  const isRes = rel.split("/").includes("resources") && rel.endsWith(".pdf");
  if (buf.length > BIG) { console.log(`  ${rel}: too big for the browser upload. Run: npx wrangler r2 object put davenab-academy-staging-files/<key> --file "${abs}" --remote, then re-run with that key in .academy-upload.json`); process.exit(1); }
  const fd = new FormData();
  fd.set("file", new Blob([buf], { type: MIME[extname(rel).toLowerCase()] }), basename(rel)); fd.set("course_id", courseId); fd.set("kind", isRes ? "resource" : "media");
  if (isRes) { const r = manifest.resources.find((x) => x.file === `file:${rel}`); fd.set("slug", r.slug); fd.set("title", r.title); fd.set("access", r.access); fd.set("watermark", r.watermark ? "1" : "0"); }
  const d = await call("POST", "/api/admin/files", fd);
  ids[rel] = state.files[rel] = { sha256: sha, media_id: d.media_id, resource_slug: d.resource_slug, file_key: d.file_key, size: buf.length };
  writeFileSync(statePath, JSON.stringify(state, null, 2)); // saved after every file, so an interrupted run resumes
  console.log(`  uploaded ${rel}`);
}
// Swap file: refs for media ids.
const swap = (v) => (typeof v === "string" && v.startsWith("file:") ? ids[v.slice(5)]?.media_id : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
const final = swap({ ...manifest, resources: manifest.resources.map(({ file, ...r }) => ({ ...r, file_key: ids[file.slice(5)]?.file_key, mime: "application/pdf" })) });
const dry = await call("POST", "/api/admin/import?dry_run=1", final);
console.log("Dry run:", JSON.stringify(dry.plan, null, 1));
const rl = createInterface({ input: process.stdin, output: process.stdout });
const yes = (await rl.question("Apply these changes as drafts? (yes/no) ")).trim().toLowerCase() === "yes"; rl.close();
if (!yes) { console.log("Nothing applied."); process.exit(0); }
const done = await call("POST", "/api/admin/import?dry_run=0", final);
console.log("Applied as drafts. Preview in Admin → Courses, then publish.", JSON.stringify(done.plan.not_in_manifest));
