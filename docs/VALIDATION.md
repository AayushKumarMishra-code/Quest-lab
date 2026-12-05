# Validation status

This revision was reviewed against the 13-page final hackathon problem statement. Scores are not hard-coded or presented as guaranteed judge outcomes.

## Executed in this workspace

- Unit, engine, provider, frontend-rendering, HTTP-adapter and session tests: see `TEST_RESULTS.txt` for the final command output.
- Targeted regressions include the automatic-hint default, stale-cookie replay, concurrent mutations, session reset/expiry, expired-worker fencing, rate limits, shared health checks, a single AI deadline, Unicode chunk parsing, draft recovery, and secret-free public correlation IDs.
- Redis REST serialization and error handling were exercised with controlled responses. These tests do not execute Lua on a real Redis server.
- Formatting and diff whitespace checks are recorded alongside the tests.

## Not verified here

- **Browser and axe execution:** the workspace denies opening a local server (`listen EPERM`) and launching Chrome. Seven real-browser test scenarios are included under `test/browser`, but no browser/accessibility pass is claimed. Run `npm run test:browser` in a normal terminal or CI after `npx playwright install chromium`.
- **Live Gemini:** `npm run doctor` reports a missing `GEMINI_API_KEY` in this checkout. No real-model success is claimed. Set the key and available model, then run `npm run doctor` and `npm run test:live`.
- **Live Redis/Vercel:** no Redis credentials are configured. Follow README deployment instructions and verify concurrent tabs, refresh recovery and session expiry against the live deployment. The serverless API fails closed until storage is configured.
- **Dependency audit:** registry DNS access was unavailable. Development packages available locally were used for formatting; exact versions and a lockfile are included. Run a fresh `npm ci` and `npm audit` with registry access. A zero-vulnerability output from an offline install is not treated as a vulnerability audit.
- **Manual accessibility:** screen readers, zoom, actual responsive rendering and touch-device behavior still need hands-on verification.
- **Eligibility:** registration, event-window originality, code freeze, no-cost plan eligibility and submitted public links cannot be established by code tests.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run check
npm run test:coverage
npm run doctor
npm run test:live
```

The CI workflow performs formatting, unit/adapter, browser/axe and coverage checks. It is supplied but has not been run on a remote CI service in this session. Browser tests use a test-only deterministic evaluator; live-provider tests explicitly reject fallback as a successful evaluation.

The coverage command excludes test files. Pure view modules are now imported directly and included in source coverage; the DOM controller exercised inside a VM is still not attributed as direct browser coverage. Do not present the aggregate as full browser or accessibility coverage.

## Second verification pass

The source templates and prompt definitions were extracted into separate modules without changing the PDF flow. Added tests verify shared asset reads, cache invalidation, HTTP 304 behavior, module availability, constant-time routine memory lookups, one-request atomic rate budgets, bounded polling backoff and immutable template rendering. Final unit/adapter output is recorded in `TEST_RESULTS.txt`.

The external screenshot's six displayed scores (86, 99, 80, 99, 98, 100) average to 93.67 with equal weights. Its reported 94.12 therefore cannot be reproduced from those six numbers alone; weighting or additional precision was not supplied. No replacement external score is claimed.

The second-pass browser command was retried and stopped in its setup hook with `listen EPERM: operation not permitted 127.0.0.1`; no browser test body executed. Formatting and JavaScript syntax checks passed. The latest instrumented source line coverage is reported by `npm run test:coverage`; this is a test metric, not the external AI evaluation score.
