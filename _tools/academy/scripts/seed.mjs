// Loads the demo course, sample media and demo accounts into a development or staging Worker.
// Usage: node scripts/seed.mjs http://127.0.0.1:8787            (local)
//        DEV_SEED_KEY=... node scripts/seed.mjs https://<staging-url>
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { client } from "./client.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] || "http://127.0.0.1:8787";
const media = join(root, "seed", "media");
const video = join(media, "sample-video.mp4");
if (!existsSync(video)) {
  // 8-second placeholder test pattern with a tone (no real course content).
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=8", "-f", "lavfi", "-i", "sine=frequency=440:duration=8",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "36", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "32k", "-shortest", "-movflags", "+faststart", video]);
}
const demo = JSON.parse(readFileSync(join(root, "seed", "demo-course.json"), "utf8"));
const unpublished = JSON.parse(readFileSync(join(root, "seed", "unpublished-course.json"), "utf8"));

const c = client(base);
const seedHeaders = { headers: process.env.DEV_SEED_KEY ? { "X-Seed-Key": process.env.DEV_SEED_KEY } : {} };
let r = await c.post("/api/dev/seed", { manifests: [demo, unpublished], publish: [true, false] }, seedHeaders);
if (r.status !== 200) throw new Error(`seed failed: ${r.status} ${JSON.stringify(r.data)}`);
const courseId = r.data.courses[0];
r = await c.demo("admin@demo.davenab.invalid");
if (r.status !== 200) throw new Error("demo admin sign-in failed");

async function upload(file, type, kind, extra = {}) {
  const fd = new FormData();
  fd.set("file", new Blob([readFileSync(join(media, file))], { type }), file);
  fd.set("kind", kind); fd.set("course_id", courseId);
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  const res = await c.post("/api/admin/files", fd);
  if (res.status !== 200) throw new Error(`upload ${file}: ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}
const ids = {
  "@video": (await upload("sample-video.mp4", "video/mp4", "media")).media_id,
  "@captions": (await upload("captions.vtt", "text/vtt", "media")).media_id,
  "@slide1": (await upload("slide-1.png", "image/png", "media")).media_id,
  "@slide2": (await upload("slide-2.png", "image/png", "media")).media_id,
  "@slide3": (await upload("slide-3.png", "image/png", "media")).media_id,
};
await upload("sample-worksheet.pdf", "application/pdf", "resource", { slug: "sample-worksheet", title: "Sample worksheet (premium, watermarked)", access: "entitled", watermark: "1" });
await upload("sample-study-guide.pdf", "application/pdf", "resource", { slug: "sample-study-guide", title: "Sample study guide (free)", access: "free" });

const filled = JSON.parse(JSON.stringify(demo).replace(/"@(video|captions|slide\d)"/g, (m) => JSON.stringify(ids[m.slice(1, -1)])));
r = await c.post("/api/admin/import?dry_run=0", filled);
if (r.status !== 200) throw new Error(`import failed: ${JSON.stringify(r.data)}`);
await c.post("/api/auth/logout", {});
console.log(JSON.stringify({ ok: true, course_id: courseId, media: ids, plan: r.data.plan }, null, 1));
