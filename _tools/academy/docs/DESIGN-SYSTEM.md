# DaveNab Academy design system (Dec 2026)

All student and admin pages use one stylesheet, `public/app.css`. Tokens live on `:root`; dark mode uses the same
names under `prefers-color-scheme: dark` and `:root[data-theme="dark"]`. A live reference page is at `#/design`
(development and staging only; it shows "Page not found" in production).

## Direction
Warm, calm study product built on the davenab.com brand: navy ink for actions and links, amber for progress and
small accents, warm paper backgrounds, white content cards. `#FFFF00` is used only for reading highlights, text
selection and the tiny eyebrow dot (davenab.com rule). Headings stay moderate in size (Dave's preference).

## Tokens
| Group | Tokens |
|---|---|
| Colour | `--bg` page, `--bg-2` sidebar, `--surface` cards, `--surface-2/3` quiet panels, `--text`, `--muted`, `--faint`, `--border`, `--border-strong`, `--ink` (primary), `--ink-soft`, `--accent` (amber text), `--accent-fill` (amber fills: ring, bars, segments), `--accent-soft`, `--ok*`, `--bad*`, `--warn*`, `--sun` (#FFFF00) |
| Type | `--f-sans` (Inter if installed, otherwise the system UI font; no web fonts are downloaded because the CSP allows only `font-src 'self'`), `--f-serif` (accent word and reading passages), sizes `--fs-xs` … `--fs-xl` |
| Space | `--s1` 4px … `--s8` 44px |
| Shape | `--r-xs` 8, `--r-sm` 12, `--r` 16, `--r-lg` 22, `--pill` |
| Depth | `--sh-1` hairline, `--sh-2` card hover/stage, `--sh-3` dialogs and toasts (no shadows in dark mode) |
| Layout | `--nav-w` 252px, `--nav-w-c` 76px (collapsed), `--top-h` 64px |
| Reading | `--reading-size`, set by `data-size="s|m|l|xl"` on `<html>` |

Contrast was checked for every text/background pair in both themes (all at least 4.5:1; see the premium UX report).

## Components (class names)
- Shell: `.app` (grid), `.sidenav` (grouped, collapsible: `.nav-collapsed` on `.app`, tooltips from `data-tip`), `.topbar` (search, avatar), `.bottomnav` (phones, under 900px), `.scrim`.
- Buttons: `button`/`.btn` (secondary), `.btn-primary`, `.btn-ghost`, `.btn-danger`, `.btn-small`, `.icon-btn` (always with `aria-label`; tooltip via `data-tip`).
- Forms: inputs 44px high, `.check`, `.field-row`, `.chips`/`.chip[aria-pressed]`, `.daypick`.
- Surfaces: `.card`, `.card-head`, `.panel`, `.grid`, `.dash` (two-column dashboard grid), `.page-head`, `.section-title`.
- Status: `.badge` (+ `-ok`, `-warn`, `-bad`, `-ink`, `-line`), `.alert` (+ `-info`, `-ok`), `.error`, `.empty` (icon, title, next step), `.skel` (loading), `.toast`, `dialog.modal` (via `confirmBox()` in app.js).
- Progress: `.bar` (+ `-accent`, `-ok`, `-warn`, `-bad`, `-none`), `.seg` (segmented, like the reference's task bars), `.ring` (`ring()` in app.js: SVG with `role="img"` and the value in words), `.week` (7-day bars with a text alternative), `.kv` (label/value list).
- Courses: `.cover` (`coverEl()`), `.course-card`, `.meta`, `.facts`, `.outcomes`, `.curriculum` (`<details>` modules), `.lesson-list`, `.state` (done / in progress / locked dots).
- Lesson player: `.player-shell` (curriculum + main; `.curr-closed`), `.curr`, `.stage`, `.parts`/`.part-btn` (intro, main, summary), `.media-tools`, `.lesson-nav`, `.tabs` (WAI-ARIA tabs, arrow keys), `.focus-mode` on `<body>`.
- Reading: `.reading-wrap`, `.reading-bar` (text size, highlight, focus), `.reading` (resizable split, `--split`), `.splitter` (role=separator, arrow keys, Home/End), `.qnav` (question navigator: answered / right / wrong), `.hl-pop` (selection bar), `mark.hl`, `.reading-tabs` (phones).
- Study tools: `.review .ans.right/.wrong` (mistake review), `.perf-row` + `.lvl-*` (question types), `.weekgrid`/`.block` (planner), `.vocab-item`, `.settings`/`.settings-nav` (account), `details.faq`.

## Course covers
`coverEl(course)` draws an editorial SVG cover for the course's skill (reading, writing, listening, speaking,
general English, academic English, grammar, vocabulary; IELTS courses are labelled "IELTS …"). The skill is worked
out from the course slug, title and category. Covers are placeholders: outside production they carry a
"Placeholder cover" tag. A course with a `cover_url` (https or a site path) shows that image instead, so real
artwork needs no code change.

## Motion and accessibility
- Motion is limited to a short fade on new pages and 1–2px hover lifts. Everything stops under
  `prefers-reduced-motion` or the student's "Reduce movement" preference (`data-motion="reduce"`).
- Focus: 3px amber outline everywhere. Skip link. Every icon has `aria-hidden`; icon-only buttons have labels.
- Touch targets: 44px buttons and inputs (36px for small secondary buttons on desktop), 54px bottom-bar items.
- `[hidden]{display:none!important}` so CSS can't reveal hidden panels.

## Personalised learning components (Dec 2026)

Same tokens, typography and colours as the rest of the portal; highlights stay exactly `#FFFF00`.

- **Step indicator** (`.steps`): segmented bar for the 5-step learning profile; current step amber, finished steps green.
  On phones only the current step's name shows. `aria-current="step"` marks the current step.
- **Workload bar** (`.wl`, `.wl-row`, `.wl-legend`): one row per week, segments by kind. Colours: lessons navy
  (`--ink`), targeted practice `--ink-2`, mistake review `--bad`, vocabulary amber (`--accent-fill`), revision
  `--ok`. The bar has a text alternative listing each kind with minutes; the legend repeats it visually.
- **Task list** (`.tasks .task`): reused from the dashboard. Missed tasks get a dashed red circle, done tasks a green tick.
- **Flashcard** (`.flashcard`): a single large button, so it works with a tap, a click, Space or Enter. The answer
  appears below a dashed rule. Rating buttons (`.rate`) show the key (1, 2, 3) and the next interval. Respects reduced motion.
- **Choice** (`.choice`): full-width answer buttons for multiple choice, green and red after answering, with a text result.
- **Cloze blank** (`.blank`) and **sentence quote** (`blockquote.ctx`, amber left rule) for original sentences.
- **Stat tiles** (`.vs-stats`): saved, due, learning, mastered.

Checked in light and dark token sets for contrast (text tokens unchanged from stage 1). Not checked in a real browser:
see the report.
