# Google Analytics 4 for davenab.com: release steps

Status (11 Dec 2026): built and tested on branch `ga4/davenab`. **Not merged and not live.** GitHub Pages publishes main,
so merging is the release. Owner approval first.

GA4: account "Davenab", property 569177124, stream "Davenab Web" (16526504649), measurement ID G-0YGGXE9JBB. Separate from
ByDave; nothing here touches the ByDave sites or the IELTSDAVE property.

- `assets/ga.js`: consent defaults (ads denied; analytics denied by default in the EEA, UK and Switzerland), Google signals
  off, page addresses cleaned to utm_* only, "Analytics choices" footer link, consent bar for European visitors, and
  `window.dnLead(service)` for the booking form (course picked only, nothing typed).
- `_tools/build.py`: adds the tag, the footer links and `/privacy/` only when built with `DAVENAB_GA4=on`. A normal build is
  byte-for-byte unchanged. Apps are not built by `page()` and set `DN_NO_BEACON`, so they never load GA ("no tracking in apps").
- `assets/book.js`: calls `dnLead` after a booking request is sent, only if GA is loaded.
- Tests: `node _tools/test_ga.mjs` (12 checks). Cloudflare Web Analytics stays as it is.

## GA4 settings first (Admin, Davenab property)

1. Enhanced measurement: turn off Form interactions (duplicates the booking lead), Site search and Page changes based on
   browser history events. Keep page views, scrolls, outbound clicks (PayPal and course links), file downloads and video.
2. Data retention: 14 months (the privacy page says 14 months; today it is 2 months).
3. Key events: mark `generate_lead` once it first appears.
No Measurement Protocol secret is needed for davenab.com.

## Release

1. Change the default in `_tools/build.py` so `GA4_ON` is on (or always build with `DAVENAB_GA4=on`), run
   `python3 _tools/build.py .`, add `privacy/` to `sitemap.xml`, commit, merge to main.
2. Check GA4 Realtime with your own visit and one test booking.
Roll back: set it off, rebuild, push. The tag, links and privacy page disappear.
