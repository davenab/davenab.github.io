# Accessibility review (target WCAG 2.2 AA; self-review, not tested with a screen reader)

Done in the code:
- Skip link, landmarks (`header`, `nav`, `main`), one `h1` per page, focus moved to `main` on every page change.
- Visible focus ring (3px amber), focus never removed.
- All form fields have labels; errors appear in `role="alert"` boxes; toasts use `aria-live`.
- Radio questions are grouped in `fieldset`/`legend`; matching uses dropdowns, so there is no drag-and-drop to replace.
- Progress bars are `role="progressbar"` with values; the weekly chart has a text alternative.
- Videos support captions (`<track>`), transcripts, speed control and native keyboard controls.
- Reading splitter is a `role="separator"` that works with arrow keys; on phones, Passage/Questions tabs instead of a squeezed split.
- Highlighting works with any selection method plus a button; highlights are focusable and removable with Enter/Space.
- Touch targets at least 40–44 px; respects `prefers-reduced-motion`; light and dark themes from the site's tokens.

Not yet verified (needs a real browser and a person):
- Screen-reader pass (VoiceOver iOS/macOS, NVDA) of sign-up, lesson player, reading and quiz.
- Keyboard-only run through every page (designed for it; only checked by code review and a DOM smoke test).
- Colour contrast measured in the browser for every state (tokens were taken from davenab.com; `--accent` was darkened to #b8661a for text contrast on light backgrounds).
- Text selection for highlighting with keyboard only is browser-dependent (caret browsing); a sentence-picker alternative is proposed.
- 200% zoom and 320 px width reflow.
