# PDF audit — redesigned Quest Lab

All 13 pages of “The AI Learning Companion — Teach, Don’t Tell” were reviewed. This audit distinguishes application behavior from event requirements that code cannot certify.

| PDF source | Requirement | Current implementation |
| --- | --- | --- |
| pp. 1–2 | Generative AI guides understanding and recommends a next step | Gemini intent analysis, semantic trace assessment, generated Socratic questions, one gap-based recommendation |
| pp. 2–3 | Exact Concept Card learning objective and notes | Seven numbered explanations and box visuals cover sorted/distinct ascending data, zero-based indexing, bounds, floor midpoint, equality, left/right updates, termination, halving, O(log n), O(1) |
| p. 3 | Exact practice array and target 31; five response requirements | Original array and task remain visible during every assessed stage; written trace requires all specified parts |
| pp. 3–4 | Exact reference trace | Server-only canonical rows: (0,8,4,23) → low 5; (5,8,6,38) → high 5; (5,5,5,31) found; index 5, three inspections |
| p. 4 | Correct equivalent explanations and tables accepted | Six semantic AI checkpoints; no extra complexity or sortedness essay is required for a complete trace |
| pp. 4–5 | Optional coding extension | Not implemented; no arbitrary learner code executes |
| pp. 5–6 | Correct, partial and sequential-search examples | Automated and real-model scenarios included; a known first comparison is represented separately to target the remaining trace |
| pp. 6–7 | Maximum three learner turns, including bad inputs | Server increments once for each accepted paired MCQ/text submission; fourth turn is rejected |
| pp. 6–7 | Two progressive hints maximum | Only an explicit hint request reveals a counted hint with its question, related visual and MCQ; default timing overrides the PDF as requested |
| pp. 6–7 | One neutral clarification; only one subsequent hint | Server flag and branch; clarification pages contain no clue diagram or MCQ |
| p. 7 | Partial answers are incorrect for flow | Partial traces open a checkpoint review; hints wait for explicit request; final unsuccessful turn reveals the solution |
| p. 7 | Empty, off-topic and injection messages use a turn but no hint | Pre-inference guards, separate AI intent check, neutral redirect; no clue-bearing MCQ or visual on redirect pages |
| p. 7 | Show Solution ends immediately and consumes current turn | Exact button and plain requests; instruction overrides do not authorize a reveal |
| p. 7 | Final unsuccessful attempt reveals reference solution | Ended-run worked walkthrough includes actual midpoint arithmetic, highlighted boxes, comparison decisions and reference table |
| p. 7 | Fresh run resets context, counters and assessment | New backend session; transcript, hints, clarification, solution, assessment and MCQ state reset |
| pp. 7–8 | Three exact labels with brief evidence, no mastery percentages | Deterministic labels based on correctness, hints and need for solution; no invented score |
| p. 8 | One next step targets observed gap or extends the card | One recommendation opens a fresh focused MCQ/text run; mistaken supplemental MCQ can identify a gap; absent-target extension if no gap |
| p. 8 | AI must power primary tutoring | Free-form reasoning and contextual questions require actual model requests; closed-choice source facts are verified against the card to prevent small-model mistakes |
| pp. 8–9 | App-owned limits and structured output | Backend counters, JSON Schema constraints, runtime validation, revision checks and request locks |
| p. 9 | Misconception detection, context, injection and failure tests | Gap/first-step assessment; learner-only cumulative reasoning; explicit correction precedence; automated guards and failure paths |
| p. 9 | Visual explanations | Strong contrast box diagrams; comparison interaction; adaptive range visual; worked-solution replay |
| p. 9 | Multilingual stretch | Not implemented; interface and tutor are English |
| pp. 9–10 | AI mandatory; labelled fallback only on failures | Gemini primary; failures and invalid outputs produce a labelled limited fallback and final disclosure |
| p. 10 | No paid API/hosting requirement | Eligible Gemini free-tier inference; no npm runtime dependencies; participant must verify any chosen public host/tunnel terms |
| p. 10 | Secure server-side provider access | Browser calls the Node backend; the Gemini API key stays in environment variables and outside public assets |
| p. 10 | Concept-only material | All learning facts, questions, practice and extension derive from the supplied card |
| p. 10 | No real student data or unsafe execution | No accounts/profile/analytics/database; temporary anonymous memory; no code execution |
| p. 11 | Usability and accessibility | Focus styles, semantic form/fieldset labels, keyboard submission, responsive layout, reduced-motion support and readable solid surfaces |
| pp. 11–12 | Finalist scenario categories | Tests cover first correct, correction after hint, three misses, solution request, unrelated input and instruction overrides |
| p. 12 | README and <=150-word description | Included, together with demo script and final checklist |
| pp. 12–13 | Public app URL, public repository, final link checks | GitHub repository target: `https://github.com/AayushKumarMishra-code/Quest-lab`; public app URL verification pending tunnel launch |
| pp. 9, 12–13 | Individual entrant, registration, original work in event window, code freeze | Participant must verify actual eligibility and event timestamps; code cannot certify these; no timestamps were rewritten |

## Resolving the requested MCQ journey with the prescribed flow

MCQs are supplemental fields in the same three-turn written assessment, not an unlimited lesson-testing mode. Reading the card precedes the initial answer. Afterwards, concept directions, related visuals and MCQs appear together within the counted hint page. Clarification and redirect pages intentionally omit them because those responses must be neutral and must not consume hints. A complete written reference trace is still sufficient for the required understanding label. A full worked example is not shown before a permitted reveal.

A longer curriculum with an independently assessed MCQ/text submission after every concept paragraph would exceed this PDF’s three-turn flow. That alternative has deliberately not been represented as compliant.

## Latest requested changes

Gemini replaces Ollama throughout runtime, launcher, diagnostics and UI. Keys remain server-side. Default hints are now **only on request**, overriding the PDF's automatic response timing. `hintMode: automatic` preserves the original state machine for the judge scenario script, while the normal UI explicitly selects `on_request`. Requested disclosure of a pending tutor hint is not another learner answer; a typed hint request is a learner turn. All budgets and reveal conditions remain server-owned. A failed hint request never discards the completed assessment. Checkpoint statuses are assessment feedback, not additional worked numeric clues.
