# Content import and course production guide

## Workflow for the IELTS Reading course
1. Upload media in Admin → Courses → (course) → Upload a file. Each upload returns a `media_id` (videos, audio,
   captions `.vtt`, slide images) or a `resource_slug` (PDF downloads). Files over 95 MB: upload with
   `wrangler r2 object put` and add a `media` row (ask a developer), or use an external video host URL in `src`.
2. Write the manifest (below). Keep it outside the public repo (`content-private/` is git-ignored).
3. Admin → Content import → Check (dry run): shows what will be created/updated and every error, changing nothing.
4. Apply. New items are drafts. Preview them as a student ("Preview as student"), then publish.
5. Fix and re-import as often as needed: items are matched by slug, so nothing is duplicated and student progress stays.
   Items removed from the manifest are listed under `not_in_manifest`, never deleted.

## Manifest format (`manifest_version: 1`)
```json
{
  "manifest_version": 1,
  "course": { "slug": "ielts-reading", "title": "IELTS Reading Masterclass", "subtitle": "", "description": "Markdown", "category": "ielts", "level": "B2–C1", "is_free": false, "cover_url": "https://…" },
  "modules": [
    { "slug": "m1-skimming", "title": "Module 1: Skimming", "summary": "",
      "lessons": [
        { "slug": "l01-intro", "title": "Lesson 1", "summary": "", "preview": true, "est_minutes": 12,
          "activities": [
            { "slug": "intro",   "type": "video", "title": "Introduction", "data": { "role": "intro", "media": "med_…", "captions": "med_…", "transcript": "Markdown" } },
            { "slug": "main",    "type": "video", "title": "Main lesson",  "data": { "role": "main",  "media": "med_…", "captions": "med_…" } },
            { "slug": "deck",    "type": "slides", "title": "Slides", "data": { "slides": [ { "image": "med_…", "alt": "What the slide says" } ], "narration": "med_…" } },
            { "slug": "notes",   "type": "text",  "title": "Key points", "data": { "body": "Markdown" } },
            { "slug": "passage", "type": "reading", "title": "Practice", "required": true, "data": { "passage_title": "", "instructions": "", "passage": "Plain text, blank line between paragraphs", "questions": [ … ] } },
            { "slug": "outro",   "type": "video", "title": "Summary", "data": { "role": "outro", "media": "med_…" } }
          ] } ] } ],
  "resources": [ { "slug": "l01-worksheet", "title": "Worksheet", "lesson": "l01-intro", "access": "entitled", "watermark": true } ]
}
```
Other activity types: `audio` (`media` or `src`), `image` (`src`, `alt`), `pdf` (`resource_id`), `external` (`url` https, `label`),
`questions` (a question set without a passage). Video/audio `src` may be an external https URL instead of `media`.

### Questions
| type | fields | marking |
|---|---|---|
| `mcq` | `options[]`, `answer` (one of the options) | exact (case-insensitive) |
| `tfng` / `ynng` | `answer`: TRUE/FALSE/NOT GIVEN or YES/NO/NOT GIVEN | exact |
| `matching` | `options[]`, `items[] {id, text, answer}` | 1 point per item; shown as dropdowns (no drag and drop) |
| `gap` / `short` | `answer`, optional `accept[]`, optional `max_words` | case/space-insensitive; over the word limit = wrong |

Every question needs a unique `id` within its activity and may have an `explanation` (shown after submitting).
Answer keys and explanations are never sent to the browser before the student submits.

### Mapping the owner's production files
| Production file | Manifest field |
|---|---|
| Intro face video / main slide video / outro face video | three `video` activities with `role` intro / main / outro |
| Slides (PNG/WebP export) + narration MP3 | `slides` activity (`slides[].image`, `narration`) |
| Captions (.vtt) / script | `captions` / `transcript` |
| Reading passage, questions, answer key, explanations | `reading` activity |
| Worksheets | `resources[]` (+ upload with matching slug) |
