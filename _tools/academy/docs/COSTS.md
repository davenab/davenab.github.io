# Operating costs (estimates)

Prices are Cloudflare's and Resend's published list prices as last known to Claude (mid 2026), **not re-checked
today**: confirm on their pricing pages before deciding. AUD at about A$1.55 per US$1 (assumption).

## Current cost: A$0
Staging D1 and R2 were created on the free tier and are empty. Nothing was bought. The A$40 setup budget is untouched.

## Platform (Workers + D1 + R2)
| Students | Workers requests/day (est.) | D1 | R2 files (no video) | Likely monthly cost |
|---|---|---|---|---|
| 10 | < 2,000 | tiny | < 1 GB | A$0 (free tier) |
| 100 | ~15,000 | < 100 MB | < 1 GB | A$0, or A$8 (Workers Paid US$5) if the free 10 ms CPU limit is hit by password hashing |
| 500 | ~75,000 | < 500 MB | ~1–2 GB | ~A$8 (Workers Paid: 10M requests, generous D1 included) |
| 1,000 | ~150,000 (over the free 100k/day) | < 1 GB | ~2–3 GB | ~A$8 |

Email: Resend free tier covers about 3,000 emails/month (100/day); about A$31 (US$20)/month beyond that.

## Video (separate)
Assume the course is about 40 lessons × 12 min ≈ 8 hours of video, and each active student watches about 4 hours a month.
| Option | Storage | Delivery | 10 / 100 / 500 / 1,000 students per month |
|---|---|---|---|
| R2 (MP4 files, current code) | ~5–8 GB ≈ A$0–1 | no egress fees; streamed via Worker | ≈ A$0–2 / A$1–3 / A$3–8 / A$8–15 (mostly Worker requests and R2 reads) |
| Cloudflare Stream (adaptive quality, better on phones) | US$5 per 1,000 min stored ≈ A$4 | US$1 per 1,000 min watched | ≈ A$8 / A$42 / A$190 / A$380 |
| YouTube unlisted or Vimeo | free / from US$12 month | included | A$0 / ~A$19 flat (unlisted links can be shared; weaker protection) |

Recommendation: start with MP4 on R2 (already supported, near zero cost); move to Stream only if students on slow
connections need adaptive quality. The player already accepts an external `src` URL for any host.
