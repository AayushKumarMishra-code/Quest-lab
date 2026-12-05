# Submission checklist

- [ ] Confirm registration, event window, original-work and code-freeze rules before submission.
- [ ] Confirm eligible no-cost Gemini and hosting/database plans; do not enable paid usage.
- [ ] Configure server-side Gemini and Redis environment variables; never commit secrets.
- [ ] Run `npm ci`, `npx playwright install chromium`, and `npm run check` in a normal terminal/CI.
- [ ] Run `npm run test:live`; inspect actual AI hints and all final labels.
- [ ] Deploy and run every scenario in `DEMO_SCRIPT.md` using the normal automatic-hint UI.
- [ ] Test replay/concurrent requests on the live shared store, reload recovery, keyboard access and mobile/zoom layouts.
- [ ] Confirm anonymous data expiry and that no personal information is collected.
- [ ] Verify the public repository and live URL work without login.
- [ ] Submit the README and project description (under 150 words), and verify all final links.
- [ ] Respect the deadline. Do not alter code or deployment after the event's code freeze.

A passing automated suite is evidence for the cases it tests, not a guarantee of a 100% judge score, full accessibility conformance, live provider quality, or eligibility.
