# DaveNab Academy: student portal and LMS

A self-contained learning platform for davenab.com: student accounts, courses, a lesson player, a split-screen
reading environment with highlighting, progress, notes, bookmarks, downloads, an admin portal, a course import,
and test-mode Stripe billing. It runs as one Cloudflare Worker with a D1 database and an R2 file store.

**Status (20 Dec 2026):** built and tested on branch `academy-dev`. Not deployed anywhere public. The live
davenab.com site (branch `main`) is unchanged.

## How it works, in plain words
- **Students** create an account, confirm their email, and see a dashboard with "Continue learning", their courses,
  their real progress, and the next lesson.
- **Courses** are made of modules, lessons and activities (video, slides, audio, text, reading passage, questions,
  image, PDF, link). Lessons can be free previews; everything else needs access.
- **Access** comes from entitlements: a subscription, a purchase, or access you grant by hand (manual,
  complimentary, promotional, with or without an end date). When access ends, the student's history stays.
- **You** manage students, access and courses in the Admin section of the portal, and load whole courses from one
  file with the Content import (always checked first with a dry run; imported items start as drafts).

## Everyday tasks (once deployed)
| I want to… | Where |
|---|---|
| Give a student free access | Admin → Students → the student → Grant access |
| Take access away | Same page → Revoke |
| Publish or hide a lesson | Admin → Courses → the course → status menu next to the lesson |
| Make a lesson a free preview | Same page → tick Preview |
| Load the IELTS Reading course | Admin → Content import → choose the manifest → Check → Apply (see docs/CONTENT_IMPORT.md) |
| Upload a video or PDF | Admin → Courses → the course → Upload a file |
| See who's learning | Admin → Overview |
| Handle a deletion request | Admin → Overview → Data requests |

## For developers
```bash
cd _tools/academy
npm install
npm test            # fresh local DB, seed, 17 API acceptance tests + UI smoke test (no browser needed)
npm run dev         # http://127.0.0.1:8787 ; then in another shell: npm run seed
```
Demo personas (development and staging only, no passwords): free, subscribed, expired, manual access, admin.
Use the buttons on the sign-in page.

Docs: [ARCHITECTURE](docs/ARCHITECTURE.md) · [CONTENT_IMPORT](docs/CONTENT_IMPORT.md) · [ENVIRONMENT](docs/ENVIRONMENT.md) ·
[MIGRATIONS](docs/MIGRATIONS.md) · [DEPLOY](docs/DEPLOY.md) · [SECURITY](docs/SECURITY.md) · [ACCESSIBILITY](docs/ACCESSIBILITY.md) ·
[COSTS](docs/COSTS.md) · [HANDOVER](docs/HANDOVER.md) · [REPORT](docs/REPORT.md) · [AUDIT](docs/AUDIT.md)
