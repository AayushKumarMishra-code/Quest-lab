# Quest Lab

A concept-first Binary Search learning companion for **The AI Learning Companion — Teach, Don’t Tell**. Learners read the supplied Concept Card, explain the exact practice trace, receive Socratic hints, and finish with an evidence-based understanding label and one next step.

The existing course map, lesson, paired MCQ/written response, feedback, visual walkthrough, and reflection screens are retained. The default interaction now follows the PDF's **automatic hint** flow.

## Run locally

Requires Node.js 22 or newer. The application has no third-party runtime dependencies.

```sh
cp .env.example .env
# Edit .env and set GEMINI_API_KEY and a model available to your project.
npm start
```

Open <http://127.0.0.1:3000>. `npm run dev` restarts the server when source changes. `npm run doctor` verifies an actual Gemini request. Never put a real key in a command you intend to share, browser code, or Git.

Local progress uses bounded, single-process memory. It expires one hour after creation or the latest successful mutation, and is lost on restart. Local development needs no Redis account.

## Deploy to Vercel

Vercel functions share one authoritative session store. Full conversation cookies have been removed: the browser receives only an opaque random session ID. **Existing deployments need Redis configuration before deploying this revision.** Without it, the API returns an explicit setup error instead of silently using unsafe per-instance memory. Old full-state cookies expire naturally; users start a fresh run after this upgrade.

1. Create an Upstash Redis database using an eligible free plan. Check the current plan and usage limits yourself; this project does not create accounts, purchase services, or enable paid usage.
2. Copy the database's **REST URL** and **REST token** from its console. Use the standard token, not a read-only token; the app must update sessions atomically.
3. Add these **server environment variables** in the Vercel project settings:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (a model available on your eligible no-cost tier)
   - `AI_TIMEOUT_MS=40000`
4. Deploy this repository with the included `vercel.json`. No framework build is needed. Static assets are in `public`; API entry points are in `api`.
5. Visit the live app, check the connection, and run every scenario in [the demo script](docs/DEMO_SCRIPT.md).

Only use no-cost services for the hackathon. Public repository access, event registration, original event-window commits, code freeze, and the final live URL require participant verification. The code cannot certify those conditions.

Redis REST protocol reference: <https://upstash.com/docs/redis/features/restapi>. Session records have an explicit one-hour TTL; leases and request counters also expire. Use a separate database per deployment/environment so preview traffic cannot interfere with production sessions or rate limits.

## Tutoring flow

- Exact array: `[3, 8, 12, 17, 23, 31, 38, 42, 56]`; target: `31`.
- Maximum three submitted learner turns, including empty, off-topic, and injection-style inputs.
- Correct trace: summary immediately. Equivalent prose or tables are accepted.
- Partial or incorrect trace: automatic, counted hint on turns one and two.
- At most one neutral clarification on turn one. If used, only one hint may follow.
- Empty/off-topic/injection inputs receive a redirect with no hint.
- A plain solution request or Show Solution ends the run immediately and consumes the turn.
- Final unsuccessful turn reveals the exact reference solution and summary.
- Labels: **Demonstrated Understanding**, **Developing**, **Getting Started**. No invented mastery percentages.
- Exactly one next-step recommendation. Start New Run resets all assessment and conversation state.

The API retains explicit `hintMode: "on_request"` for optional practice and regression tests. It is **not** the PDF judging mode and is not selected by the normal UI. In that optional mode, a hint disclosure control does not submit another answer; a typed hint request does consume a turn.

## Architecture

| Module                                     | Responsibility                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| `public/app.js`                            | Interaction controller, keyboard/focus management and learning navigation |
| `public/views.js` / `public/ui.js`         | Pure snapshot-based templates and escaped UI primitives                   |
| `public/recovery.js`                       | Capped backoff for read-only recovery polling                             |
| `public/client.js`                         | Bounded JSON requests; no automatic POST replay                           |
| `public/styles.css`                        | Responsive layout, focus indicators, reduced-motion support               |
| `server/api.js`                            | Shared local/serverless API, revisions, locks, rate limits, cached health |
| `server/http.js`                           | Body limits, origin checks, security headers and opaque cookies           |
| `server/store.js`                          | Memory development store and Redis production store with atomic leases    |
| `server/engine.js`                         | Deterministic turn/hint/clarification budgets and final labels            |
| `server/provider.js` / `server/prompts.js` | Provider orchestration separated from trusted prompts and schemas         |
| `server/assets.js`                         | Allowlisted static assets, shared reads and conditional ETag responses    |
| `server/concept.js`                        | Trusted Concept Card, reference trace and next-step recommendations       |
| `server/questions.js`                      | Supplemental MCQs checked against the trusted answer key                  |
| `server/index.js` / `server/vercel.js`     | Thin transport adapters over the same API                                 |

### AI and prompt design

1. A dedicated intent classifier distinguishes attempts from unrelated requests, injection attempts, clarification and solution requests.
2. The grader checks six trace checkpoints against the trusted Concept Card. It assesses the latest answer first; an incomplete answer may also be assessed against earlier learner attempts. Tutor hints do not count as learner evidence.
3. A separate generative request writes a short Socratic question grounded in the detected gap. Trusted conceptual support accompanies it. Numeric answer leaks, invalid questions, and repeated questions are rejected; one repair is permitted.
4. The application controls the flow and summary labels. Structured output never grants the model authority to alter turn limits or execute code.

The supplemental fixed MCQ uses the card's answer key; an unnecessary independent model request has been removed. Written reasoning and Socratic tutoring still use generative AI. Provider failures produce a clearly labelled limited fallback, never a fabricated successful assessment.

All inference calls for a submitted turn share a **40-second budget**, rather than each starting a fresh 60-second timeout. Successful or failed health results are cached for 30 seconds per process, and concurrent checks share one request. Generated output is bounded to 2,048 tokens.

### Security and reliability

- Keys and Redis credentials remain server-side. No accounts, student profiles, analytics, or arbitrary code execution.
- Learner text is escaped before rendering. CSP disallows inline scripts; anti-framing, MIME, referrer, and permissions headers are set.
- JSON bodies are bounded to 32,000 bytes, including Vercel-preparsed bodies. The supported written answer is 6,000 characters; unsupported inputs still consume a turn but are not sent to AI.
- Same-origin browser writes, strict HttpOnly cookies, UUID validation, and static asset allowlisting.
- Server-authoritative revisions reject duplicate submissions. Redis leases serialize concurrent changes; unique lease tokens prevent a late worker from overwriting newer progress.
- Global fixed-window ceilings per minute: 120 writes, 30 new runs, 120 health checks. Each session permits 12 mutation attempts per minute. Progress reads have a global ceiling of 600 per minute. Related write budgets use one atomic Redis command. These are demo safeguards, not a substitute for host-level DDoS protection or provider budgets.
- Failed submissions recover with GET before allowing another attempt. Uncommitted drafts are preserved. Pending operations are polled; lost workers recover when the lease expires.
- Redis state is serialized inside its Lua-managed envelope to preserve empty arrays correctly.

### Accessibility

Semantic headings, labelled fields and radio groups, a skip link, visible focus styles, status announcements, keyboard submission, modal focus trapping, inert background content, and reduced-motion CSS are included. Rerenders restore focused controls and textarea selection; modal rechecks retain focus. Secondary text has been darkened and key small controls have 44px minimum targets.

Automated axe and responsive-browser tests are provided. They do not replace manual screen-reader, zoom, and device testing. See [validation status](docs/VALIDATION.md) for what was actually executed.

## Development checks

```sh
npm ci
npx playwright install chromium
npm test
npm run test:coverage
npm run test:browser
npm run format:check
# All formatting, unit/integration, and browser checks:
npm run check
# Uses your real provider account and consumes quota:
npm run test:live
```

`npm run format` formats maintained files. CI installs Chromium and runs the checks; its live Gemini test is deliberately not automatic to avoid requiring a secret or consuming quota on pull requests.

Unit/adapter tests cover the PDF branches, injection defenses, provider validation and failures, stale revisions, concurrent requests, session expiry, lease fencing, rate limiting, Unicode request parsing, health caching, and client failure handling. Browser tests use a deterministic test-only evaluator while exercising the real UI and backend; they do not prove real-model correctness. `test:live` separately checks real Gemini scenarios.

## Known limitations

- AI interpretation can vary; deterministic mocked tests do not establish live accuracy.
- Redis integration requires deployment credentials and live verification. Local memory must not be used to scale across processes.
- Rate limits deliberately favor a small demo and can temporarily reject legitimate bursts.
- Progress is anonymous and temporary. Users should not enter personal/sensitive data; written answers are sent to Google for assessment.
- Optional code execution and multilingual tutoring are not implemented; the PDF identifies them as stretch features.
- Public deployment, actual provider availability/free-tier eligibility, accessibility with assistive technology, and hackathon eligibility must be verified before submission. No score or judge outcome is guaranteed.

## Second-pass code quality and efficiency review

- Pure view templates receive a state snapshot; they do not access the DOM, fetch data, start timers, or mutate learning state. Network handling, recovery timing and UI primitives are separate modules.
- Provider prompts and JSON schemas are separated from request orchestration and runtime validation. Grading semantics and the PDF flow remain unchanged.
- Background connection checks update only the connection control unless its dialog is open. They no longer replace a lesson's DOM or discard its disclosure/scroll/focus state.
- Recovery polling backs off through 1, 2, 4 and then 5-second intervals, reducing repeated Redis reads during slow inference. Answer submissions are never automatically replayed.
- Local static assets share in-flight reads, remain cached while file metadata is unchanged, and support ETags/304 responses. Source edits invalidate the cache. The allowlist includes every frontend module and continues to deny server-source paths.
- Memory session reads and rate checks use direct lookups; bounded cleanup runs periodically instead of rescanning all sessions several times per request.
- Production global/session write limits are evaluated atomically in one Redis request rather than two sequential network requests.
- Teaching requests omit duplicate current answers and unrelated UI/MCQ metadata. Prior learner reasoning and previous hints remain available.

Operation-count regressions are tested directly. These changes do not constitute a measured live latency benchmark or a guarantee of an external evaluation score.
