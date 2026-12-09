---
'happiness': minor
---

Donations carry a `source` (`stripe` or `external`, default `stripe`). The root-only `POST /v1/donations` records an `external` donation, a gift paid outside Stripe: it requires a caller-supplied `id` and a `createdAt` (date received, not in the future), allows no fee, tip or Stripe transaction, and counts toward the page's `raised` total and the stats endpoint. A donation's source cannot change after creation. External donations are skipped by the page refund and have no receipt. Requires a schema push (`bun db:push`) before deploying.
