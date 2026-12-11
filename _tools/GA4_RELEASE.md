# Google Analytics 4 for davenab.com: release steps

Status (11 Dec 2026): built and tested on branch `ga4/davenab`. **Not merged and not live.** GitHub Pages publishes main,
so merging is the release. The owner is holding the release until the GA4 settings are done; every step needs a go-ahead.

GA4: account "Davenab", property 569177124, stream "Davenab Web" (16526504649), measurement ID G-0YGGXE9JBB. Separate from
ByDave; nothing here touches the ByDave sites or the IELTSDAVE property. davenab.com takes no payments through its own code,
so it sends no purchase events and needs no database change or Measurement Protocol secret.

- `assets/ga.js`: ads denied on every hit; analytics denied by default in the EEA, UK and Switzerland. A device set to a
  European time zone loads nothing from Google until "Allow analytics" is pressed. After "No thanks" nothing loads and GA's
  cookies are removed. Google signals off. One page_view per page load, sent by hand. Page addresses keep only utm_*.
  `window.dnLead(service)` for the booking form sends the course picked only, nothing typed, and does nothing unless GA
  is running. Refuses to run outside davenab.com.
- `_tools/build.py`: adds the tag, footer links and `/privacy/` only when built with `DAVENAB_GA4=on`. A normal build is
  byte-for-byte unchanged. Apps set `DN_NO_BEACON` and never load GA ("no tracking in apps").
- Tests: `node _tools/test_ga.mjs` (16 checks). Cloudflare Web Analytics stays as it is.

## GA4 settings first (Admin, Davenab property)

1. Enhanced measurement: turn off Form interactions, Site search and Page changes based on browser history events. Keep
   page views, scrolls, outbound clicks, file downloads and video.
2. Data retention: 14 months (the privacy page says 14 months).
3. Key events: mark `generate_lead` once it first appears.

## Staged release

1. Preview (nothing live): in a copy of the branch, `DAVENAB_GA4=on python3 _tools/build.py .` and serve it locally
   (`python3 -m http.server`). The tag sends nothing there because it only runs on davenab.com; check the footer links, the
   privacy page and that apps carry no tag.
2. Release: build with `DAVENAB_GA4=on` (or make it the default in `_tools/build.py`), add `privacy/` to `sitemap.xml`,
   commit on the branch, merge to main.
3. Verify once Pages has published, with Google Tag Assistant: one page_view per page; no GA on any app; the bar shows
   with the time zone set to Europe/Berlin and nothing loads before Allow; after No thanks nothing loads; one test
   booking gives one generate_lead with the course only.
4. Watch for 7 days: page views in GA4 against Cloudflare Web Analytics (GA4 lower, because of consent and blockers).

Roll back: revert the merge commit on main (or build without `DAVENAB_GA4` and push). The tag, links and privacy page
disappear when Pages republishes.
