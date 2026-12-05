# Problem statement alignment

Source: **The AI Learning Companion — Teach, Don’t Tell**, 13-page final problem statement.

| PDF requirement                                                       | Implementation and verification                                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Exact Concept Card, array and target (pp. 2–4)                        | `server/concept.js`, lesson/problem views; reference-trace tests                                        |
| Accept full prose or trace table (pp. 4–5)                            | Six AI rubric checkpoints; mocked tests and opt-in live scenarios                                       |
| Correct answer goes straight to summary (p. 6)                        | Engine tests; browser scenario                                                                          |
| Automatic Hint 1/next hint for incorrect/partial answers (pp. 6–7)    | `automatic` is now the engine, API and UI default; explicit regression test                             |
| Three turns, two hints, one neutral clarification (pp. 6–7)           | Engine-owned counters; fourth turn rejected; clarification reduces hint allowance                       |
| Empty/off-topic/injection input consumes a turn without a hint (p. 7) | Input guards, AI intent classification, redirect tests                                                  |
| Immediate requested solution / final unsuccessful reveal (p. 7)       | Engine-owned reveal; reference solution tests                                                           |
| Fresh-run reset (p. 7)                                                | New state and session ID; previous session revoked                                                      |
| Exact labels and explanation, no mastery percentage (p. 7)            | Deterministic summary labels; no arbitrary score in the learning UI                                     |
| One relevant next step (p. 8)                                         | Gap-based recommendation or absent-target extension                                                     |
| Generative primary tutor (p. 8)                                       | Gemini classifies/grades reasoning and generates Socratic questions; fixed MCQ uses the card answer key |
| Structured output and application-owned limits (pp. 8–9)              | JSON schema, output validation, authoritative revisions, atomic production leases                       |
| Injection tests and failure handling (p. 9)                           | Unit scenarios, request guards, labelled fallback, no arbitrary code execution                          |
| Key/privacy controls (p. 10)                                          | Server environment secrets, opaque cookies, temporary anonymous state; no profiles or analytics         |
| Accessible/responsive experience (p. 11)                              | Semantic forms, focus management, contrast improvements, reduced motion; browser/axe suite provided     |
| Documentation/deliverables (pp. 12–13)                                | README, project description, demo script and submission checklist                                       |

## Optional mode

`hintMode: on_request` remains an explicitly selected API option for optional practice. It does not implement the PDF's automatic hint timing. The normal UI and judging flow use `automatic`.

## Conditions that code cannot establish

Participant registration, starting from an empty repository after reveal, original work, event-window timestamps, the code-freeze deadline, no-cost plan eligibility, public repository access, and a working submitted live URL require participant verification. No timestamps have been rewritten and no claim of eligibility is made by this audit.
