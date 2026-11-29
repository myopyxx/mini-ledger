---
name: ios-pwa-github-pages
description: Architect and verify a fully static Vanilla JS expense PWA for iOS Safari and GitHub Pages repository subpaths. Use for manifests, safe areas, offline workers, soft updates, IndexedDB, monetary calculations, import/export and buildless deployment.
---

# iOS PWA and GitHub Pages

Act as storage, calculation and deployment engineer alongside the other four roles.
Preserve the user's implementation stages and explicit confirmation gates.

## Workflow

1. Define module boundaries, schemas and civil-date arithmetic before code.
2. Use static HTML/CSS/ES modules, local assets and no runtime package dependency.
3. Test a non-root repository prefix, offline restart and an application update.
4. Verify recovery/export and document actual platform limits.

## Static and iOS rules

- Use relative asset/import/manifest/SW paths and hash navigation. Set manifest
  id, start_url and scope to './'; register './sw.js' with scope './'. Resolve SW
  assets against self.registration.scope and never assume a root deployment.
- Use viewport-fit=cover, 100dvh and env(safe-area-inset-*) with fallbacks. Include
  iOS capable/status-bar metadata and a local 180px apple-touch-icon.
- Declare portrait intent but keep landscape usable; Safari may ignore orientation.
- Precache same-origin shell assets under a namespaced CACHE_VERSION. Install
  atomically. Offer a waiting update after drafts are saved, then message the
  worker and reload once; never use unconditional skipWaiting on installation.
- Remove only this application's old caches, namespaced by repository path.
  Restrict navigation fallback to the worker scope. Do not cache arbitrary URLs.
- Report offline readiness only after successful caching and a first online visit.
  Keep financial records in IndexedDB rather than response caches.
- Show a dismissible Add to Home Screen hint after useful interaction; suppress it
  in standalone mode. Do not claim installation prevents every eviction or that
  seven days is a universal guarantee. Offer export and optional persist().
- Compute three-day recurring reminders on open/resume. Do not promise reliable
  scheduled background notifications in a static Safari app.
- Include .nojekyll and complete main/root branch deployment instructions. Add a
  workflow if packages or Actions deployment are selected. Do not imply a private
  repository automatically makes its Pages website private.

## Storage and calculation rules

- Store integer currency minor units in one ledger currency. Never combine
  different currencies without an explicit conversion policy.
- Use YYYY-MM-DD civil dates and UTC audit timestamps. Clamp monthly anchors to
  month ends; calculate fixed-day cycles using calendar days rather than DST hours.
- Represent a transfer by one operation with two account references; exclude it
  from expenses/income/category budgets. Commit related records atomically.
- Derive balances from opening balances and the ledger. Separate goal allocation
  from transfers to avoid counting money twice.
- Persist cycle snapshots and unique recurrence occurrence keys. Reconcile missed
  cycles idempotently; never duplicate rollover or scheduled payments.
- Define safe allowance as budget plus rollover minus unpaid reserved obligations,
  current-cycle goal allocations and expenses, divided by inclusive remaining days.
  Remove a bill's reservation when its linked payment is counted. Preserve negatives.
- Define IndexedDB stores, indexes, migrations and schemaVersion. Catch quota and
  API failures, use versioned localStorage fallback and show degraded durability.
  Treat same-device fallback snapshots as redundancy, not an external backup.
- Validate import size, schema, currency, dates, safe integers, IDs and references
  before mutation. Keep a backup and replace atomically. Export full JSON; define
  stable record types and identifiers for full-database CSV roundtrips.
- Namespace DB, keys and mutation locks by repository path. Serialize writes and
  handle cross-tab revision conflicts. Render imported/user text with textContent.
- Neutralize spreadsheet formulas in CSV without losing roundtrip data.

## Acceptance

Check subpath loads, hash refresh, warm offline restart, updates with open drafts,
fallback storage, import/export roundtrip, recurrence deduplication, month-end,
leap-year and DST periods, signed rollover and transfer/reservation accounting.
Run implementation checks only within the currently approved stage.

## Sources and provenance

- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps
- https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
- https://docs.github.com/en/pages
- https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/

Distinguish storage persistence, installation and site access control.
