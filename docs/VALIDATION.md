# Validation — Gemini migration

94 automated checks pass. They use controlled responses, not live Gemini. The recorded test output is in TEST_RESULTS.txt. Coverage includes the original PDF state machine, Gemini request/header/schema handling, real-inference health probing, safe credential/quota/model errors, default on-request hints, retained grading after hint failure, negated hint requests, no hidden hints in public state, disclosure budgets, replay/concurrency protection, focused next-step reset, frontend feedback controls and protected secrets.

The browser at http://127.0.0.1:3000/ was checked after the migration. The course card shows Gemini; connection setup reports missing configuration clearly. With no key, submitting an answer produced an ungraded fallback notice with zero hints. Only clicking Ask for a hint disclosed a counted fallback hint and its visual. Next step opened attempt two. This verifies UI and fallback behavior, not actual Gemini grading.

Live Gemini verification status is recorded below after the connection test. The task shell cannot connect to external sockets, so direct doctor checks from it report a connection failure. Browser checks reach the user's running Node server.

The default on-request hint timing follows the user's latest instruction and intentionally differs from the PDF's automatic hint timing. Original automatic mode remains available for the live judge scenarios. Three submissions, at most two hints, one clarification, exact labels, protected reveals and full reset are retained. Public deployment and GitHub publication remain the participant's tasks.

Live Gemini result: a supplied key was saved privately in the server .env. The running app attempted real Gemini requests, but the connectivity check returned provider_unavailable; actual credentials and free-form Gemini grading could not be verified here. No successful Gemini inference is claimed. Run npm run doctor, then npm run test:live in the regular project terminal with network access.
