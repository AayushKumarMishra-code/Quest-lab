# Quest Lab — Teach, Don’t Tell

An AI-powered Binary Search learning companion that guides learners toward understanding through Socratic questioning, progressive hints, and six-checkpoint semantic assessment rather than simply revealing answers. The supplied Binary Search Concept Card (`server/concept.js`) is the sole curriculum source.

> **Repository:** https://github.com/AayushKumarMishra-code/Quest-lab  
> **150-Word Project Description:** See [docs/PROJECT_DESCRIPTION.md](docs/PROJECT_DESCRIPTION.md) (145 words)

---

## Project Description

Quest Lab turns the supplied Binary Search Concept Card into a visual learning journey. Learners enter through a focused course card, follow a bottom-up map, read short numbered explanations, and submit an MCQ with their own written trace.

A server-side Gemini model classifies input, assesses six reasoning checkpoints, detects gaps, and generates contextual Socratic questions. Each answer opens a checkpoint review; requested hints add targeted guidance and block visuals. Closed-choice facts are verified against the card to prevent small-model mistakes.

The server enforces three submissions, two progressive hints, one neutral clarification, secure solution reveal, and the prescribed understanding labels. A worked walkthrough explains actual calculations when reveal is permitted. Every run ends with one evidence-based next step and a clean restart.

Anonymous temporary sessions, accessible forms, responsive design, labelled failure handling, and automated scenario tests support reliable judging without a paid API.

---

## Technology Stack

- **Frontend:** Vanilla HTML5, CSS3, and ES6+ JavaScript (`public/index.html`, `public/styles.css`, `public/app.js`) — zero build step, accessible forms, interactive box-elimination diagrams, and worked-solution replay.
- **Backend:** Node.js 22+ built-in `node:http` server (`server/index.js`) with zero external npm runtime dependencies.
- **Generative AI:** Google Gemini API (`generateContent` over HTTPS) using JSON Schema structured outputs (`responseMimeType: "application/json"`, `responseJsonSchema`). Default model: `gemini-3.8-flash` (configurable via `GEMINI_MODEL`, compatible with free-tier Google AI Studio projects).
- **Testing:** Built-in Node test runner (`node --test test/*.test.js`) + live provider verification (`scripts/check-ai.js`, `test/live-provider.js`).

---

## Setup Instructions

Requires **Node.js 22+** and a Google AI Studio **Gemini API key**. No `npm install` or build step is required.

1. **Clone and configure environment variables:**
   ```sh
   git clone https://github.com/AayushKumarMishra-code/Quest-lab.git
   cd Quest-lab
   cp .env.example .env
   ```
2. **Add your server-side API key** in `.env`:
   ```env
   PORT=3000
   HOST=127.0.0.1
   GEMINI_API_KEY=your_google_ai_studio_key_here
   GEMINI_MODEL=gemini-3.8-flash
   AI_TIMEOUT_MS=60000
   ```
   Keep `.env` private and uncommitted (excluded in `.gitignore`). Never place API keys in browser code.
3. **Start the server:**
   ```sh
   npm run dev
   # or
   npm start
   ```
   On macOS, you can also double-click `Start-Quest-Lab.command`, which verifies Node.js 22+, `.env`, and `npm run doctor` before opening the browser.
4. **Open the app:** Visit **http://127.0.0.1:3000/**. The header reports **Gemini connected** only after a real inference probe succeeds.
5. **Run verification suites:**
   ```sh
   npm test          # 94 deterministic unit, engine, frontend, and HTTP tests
   npm run doctor    # Real Gemini health and inference probe
   npm run test:live # End-to-end live Gemini scenario tests
   ```
   *(Note: `npm test` uses controlled provider stubs; `doctor` and `test:live` require outbound HTTPS access to `generativelanguage.googleapis.com`.)*

---

## Prescribed Interaction Flow

Every run keeps the practice problem (`[3, 8, 12, 17, 23, 31, 38, 42, 56]`, target `31`) visible and strictly enforces server-owned limits:

```text
Turn 1 (Initial Attempt)
  ├── Correct (all 6 checkpoints) ──────────────────────▶ Understanding Summary (Demonstrated Understanding)
  ├── Ambiguous (Turn 1 only, missing referent) ────────▶ 1 Neutral Clarifying Question (0 hints; max 1 hint later)
  ├── Off-topic / Empty / Prompt-injection ─────────────▶ Neutral Redirect (consumes turn, 0 hints)
  ├── Show Solution (button or plain request) ──────────▶ Worked Solution + Summary (Getting Started)
  └── Incorrect / Partial ──────────────────────────────▶ Checkpoint Review (Hint 1 available)
         │
Turn 2 (Learner Response)
  ├── Correct ──────────────────────────────────────────▶ Understanding Summary (Demonstrated Understanding if 0 hints, else Developing)
  ├── Off-topic / Empty / Injection ────────────────────▶ Neutral Redirect (consumes turn, 0 hints)
  ├── Show Solution ────────────────────────────────────▶ Worked Solution + Summary (Getting Started)
  └── Incorrect / Partial ──────────────────────────────▶ Checkpoint Review (next hint if budget remains)
         │
Turn 3 (Final Learner Turn)
  ├── Correct ──────────────────────────────────────────▶ Understanding Summary (Demonstrated Understanding if 0 hints, else Developing)
  └── Incorrect / Partial / Redirect / Show Solution ───▶ Reference Solution + Summary (Getting Started)
```

### Understanding Labels & Rules

| Learner Written Performance | Understanding Label |
| --- | --- |
| Correct before receiving any hint | **Demonstrated Understanding** |
| Correct after receiving one or more hints | **Developing** |
| Requested or required the worked solution | **Getting Started** |

- **Turn, Hint & Clarification Budgets:** Maximum **3 learner turns**, **2 progressive hints**, and **1 neutral clarification** per run. If clarification is used on Turn 1, at most **1 hint** is permitted during the run.
- **No Fourth Turn:** Completed runs reject further submissions (`409 Conflict`) until **Start New Run** resets all counters, flags, context, and assessment state.
- **Hint Timing (`on_request` default vs. `automatic`):** In the default UI (`hintMode: "on_request"`), submitting a partial or incorrect trace opens a 6-checkpoint review without displaying a hint immediately; clicking **Ask for a hint** reveals the counted hint, matching block diagram, and supplemental MCQ without consuming another answer turn. Explicit typed hint requests consume their submitted turn as usual. The PDF's original automatic hint timing remains available via `POST /api/run {"hintMode":"automatic"}` for scripted evaluation.
- **MCQ + Written Pairing:** Selecting a supplemental MCQ and writing the trace share one server-owned submission (`POST /api/turn`). An MCQ alone without written reasoning is treated as an empty attempt and redirected; skipping or missing an MCQ never fails a complete written trace, while an incorrect MCQ informs the post-run next-step recommendation.

---

## AI Integration & Prompt Structure

All Gemini calls go through `server/provider.js` using `systemInstruction`, untrusted JSON user payloads, `temperature: 0`, and strict `responseJsonSchema` enforcement.

1. **Intent Classification (`INTENT_SYSTEM` + `intentSchema`):**
   - Classifies the submission into `attempt`, `ambiguous`, `off_topic`, `injection`, or `solution_request` **before** trace grading runs, preventing unrelated messages from being misgraded as partial Binary Search traces.
2. **Independent MCQ Evaluation (`choiceSchema`):**
   - When an MCQ option is selected, a separate AI request evaluates the choice independently of the written trace and cross-checks closed-choice card facts against `server/questions.js` so small-model flips cannot misstate Concept Card rules.
3. **Concept-Grounded Trace Assessment (`SYSTEM` + `schema`):**
   - Evaluates the learner's written explanation against six explicit boolean checkpoints: `initial_bounds`, `middle_indices`, `middle_values`, `boundary_updates`, `final_index`, and `inspection_count`, plus a separate `first_step` teaching signal.
   - Configured with `ASSESS ONLY`: grading never generates hints directly, and `validateAssessment()` reconciles contradictions between boolean checkpoints and verdict while blocking premature numeric/answer leaks.
   - Considers latest explicit learner corrections over earlier mistakes and never credits tutor-provided clues as learner evidence.
4. **Socratic Hint Generation (`HINT_SYSTEM`):**
   - Triggered only when a hint is actually disclosed. Receives the Concept Card rule retrieved for the assessed gap (`conceptSupport()`), masked numerals (preventing accidental numeric solution leaks), and `first_step` status.
   - Constrained to a single learner-facing question (`<= 35` words in `HINT_SYSTEM`, checked `<= 350` chars, ending in `?`). Output is checked by `verifyQuestion()` and `validateAssessment()`; an unsafe or malformed hint receives one AI repair attempt before failing safely.

---

## Key Technical Decisions

- **Application-Owned State Machine:** Turn counts, hint budgets, clarification flags, understanding labels, and solution-reveal authorization live strictly in `server/engine.js`—model outputs cannot alter budgets or trigger a reveal on their own.
- **Separated Prompt Pipeline:** Splitting intent detection, MCQ checking, rubric grading, and Socratic hint generation prevents answer-withholding rules from biasing checkpoint assessment and prevents off-topic text from entering the grading rubric.
- **Server-Side API Key Proxy:** `GEMINI_API_KEY` stays strictly in server environment variables and headers (`x-goog-api-key`), never exposed in `/api/health`, `/api/run`, or frontend assets.
- **Deterministic Guardrails Around AI:** Regex pre-filters catch known prompt-injection patterns (`INJECTION`) and validate genuine answer requests (`SOLUTION_INTENT`); numeric leak checks ensure hints never disclose `index 5`, `4 -> 6 -> 5`, or `3` inspections.
- **Explicit Labelled Fallback:** If Gemini is unreachable, misconfigured, rate-limited, or returns invalid structured JSON, the UI displays a **Temporary fallback** notice, enforces all turn/hint budgets without fabricating correctness, and discloses fallback usage in the final summary.

---

## Security & Privacy

- **API Key Protection:** Keys are read from `.env` / environment variables on the server only; `public/` is served through an explicit static file allowlist (`/`, `/app.js`, `/styles.css`, `/favicon.svg`) so source files, prompts, tests, and `.env` cannot be fetched.
- **Origin & Concurrency Protection:** `POST /api/*` routes enforce same-origin checks (`Sec-Fetch-Site` and `Origin`/`Host`), body size limits, `expectedTurn` / `expectedHints` revision checks, and per-session `busy` locks to prevent double-submission races.
- **XSS & Execution Safety:** Learner and model outputs are escaped before DOM rendering; strict CSP headers (`default-src 'self'`) are set on all responses; no learner code is executed.
- **Ephemeral Anonymous Sessions:** Sessions reside solely in backend memory (`HttpOnly`, `SameSite=Strict` cookie) with 1-hour inactivity cleanup and zero persistent student profiles, transcripts, or analytics.

---

## Public Demonstration (Vercel or No-Cost Tunnel)

### Option A — Deploy to Vercel
This repository includes `vercel.json` and serverless endpoints (`api/health.js`, `api/run.js`, `api/turn.js`, `api/hint.js`) backed by `server/vercel.js`, which persists run state across serverless invocations inside AES-256-GCM encrypted `HttpOnly` cookies.

1. Import `https://github.com/AayushKumarMishra-code/Quest-lab` into Vercel.
2. Set Environment Variables in Vercel Project Settings:
   - `GEMINI_API_KEY` = your Google AI Studio key (required)
   - `GEMINI_MODEL` = `gemini-3.8-flash` (optional)
   - `AI_TIMEOUT_MS` = `60000` (optional)
   - `SESSION_SECRET` = random string for cookie encryption (optional; falls back to a server-side hash derived from `GEMINI_API_KEY`)
3. Deploy and verify the public URL in a private browser window without logging in.

### Option B — Local Server + Cloudflare Quick Tunnel
To expose the stateful single-process Node backend without paid hosting while keeping `GEMINI_API_KEY` on the server:

```sh
npm start
cloudflared tunnel --url http://127.0.0.1:3000
```

Keep both Node and `cloudflared` running during judging and verify the generated public URL in a private browser window without logging in. See [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

---

## API Overview

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Gemini model configuration and real inference reachability (no credentials) |
| `/api/run` | `POST` | Start or reset a run; accepts optional `focus` and `hintMode` (`on_request` or `automatic`) |
| `/api/run` | `GET` | Restore authoritative run state, current MCQ, and pending lock status |
| `/api/hint` | `POST` | Disclose guidance for the last graded attempt (`expectedTurn`, `expectedHints`) |
| `/api/turn` | `POST` | Submit paired `{ message, choice, action, expectedTurn }` |

---

## Repository Structure

```text
quest-lab/
├── api/                    # Vercel serverless function entrypoints (/api/*)
├── public/                 # Static frontend (HTML, CSS, vanilla JS, SVG icon)
├── server/
│   ├── index.js            # Standalone HTTP server, CSP, session store, API routes
│   ├── vercel.js           # Stateless AES-256-GCM cookie adapter for Vercel
│   ├── engine.js           # Deterministic 3-turn tutoring state machine & guards
│   ├── provider.js         # Gemini REST adapter, schemas, prompts, validation
│   ├── concept.js          # Supplied Binary Search Concept Card & reference trace
│   └── questions.js        # Card-grounded supplemental MCQs & verification
├── scripts/
│   └── check-ai.js         # Live Gemini diagnostic check (`npm run doctor`)
├── test/                   # Unit, engine, HTTP, frontend, Vercel, and live Gemini tests
├── docs/                   # PDF audit, demo script, validation log, submission checklist
├── vercel.json             # Vercel static output, headers, and function configuration
├── .env.example            # Environment variable template
├── Start-Quest-Lab.command # macOS one-click setup & launch script
└── package.json            # Scripts & Node >=22 engine requirement
```

---

## Known Limitations

- **Single-process ephemeral storage:** Sessions live in process memory and reset on server restart; suitable for single-instance demos, not multi-node horizontal scaling.
- **Model & quota dependency:** Grading accuracy, semantic nuance, and response latency depend on the configured Gemini model and Google AI Studio free-tier rate limits.
- **Scope:** English-only interface grounded strictly in the supplied Binary Search Concept Card. The optional stretch features for sandboxed learner code execution and multilingual tutoring are intentionally omitted; visual explanations and written reasoning assessment are implemented.
- **Tunnel persistence:** Quick Tunnel URLs are ephemeral and change if restarted.

---

## Additional Documentation

- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — Line-by-line audit against all 13 pages of the challenge PDF
- [docs/VALIDATION.md](docs/VALIDATION.md) — Test coverage, fallback checks, and live verification notes
- [docs/PROJECT_DESCRIPTION.md](docs/PROJECT_DESCRIPTION.md) — 145-word submission summary
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) — 3-minute live pitch and Q&A guide
- [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md) — Pre-freeze verification checklist
