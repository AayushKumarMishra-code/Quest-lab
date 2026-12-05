# Final submission checklist

## Before the code freeze

- [ ] Confirm registration and the exact deadline in IST with the organisers.
- [ ] Confirm all commits were actually made within the event window.
- [ ] Run `npm test` and save the pass result.
- [ ] Run `npm run test:live` with the model used for judging; inspect generated hints if any case fails.
- [ ] Confirm “Gemini connected”; do not present fallback as the main AI tutor.
- [ ] Walk through concept → practice → reflection on desktop and phone-sized windows.
- [ ] Verify first-attempt correctness gives Demonstrated Understanding.
- [ ] Verify incorrect then correct gives Developing.
- [ ] Verify unsuccessful third turn reveals the exact solution with Getting Started.
- [ ] Verify Show solution consumes a turn and ends immediately.
- [ ] Verify off-topic and injection submissions do not add hints.
- [ ] Verify Start new run clears all conversation and counters.
- [ ] Create a public GitHub repository and push the complete source, tests and documentation.
- [ ] Do not include `.env`, keys, local model files, private transcripts or credentials.
- [ ] Start the public application tunnel; keep Node and the tunnel running.
- [ ] Open the public demo URL and GitHub repository in a private browser window without logging in.
- [ ] Replace the pending URL entries in README before the deadline.
- [ ] Submit the live URL, GitHub URL and the under-150-word project description using the organisers’ official portal.
- [ ] After the deadline, freeze source and deployment; keep the existing demo alive without changing code.

## GitHub publishing commands

Create an empty public repository in your own GitHub account, then run the following from this folder. Replace the placeholder URL with the actual repository URL. If the repository has already been initialized and committed, skip the first four commands.

```sh
git init -b main
git add .
git commit -m "Build Quest Lab AI learning companion"
git branch -M main
git remote add origin https://github.com/AayushKumarMishra-code/Quest-lab.git
git push -u origin main
```

Do not alter commit dates. If Git requests identity, configure your own name and email; do not copy someone else’s identity.
