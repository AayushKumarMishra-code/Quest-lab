#!/bin/zsh
# Double-click on macOS, or run from Terminal. Respects the project's .env.
set -e
trap 'echo "Startup stopped. Read the message above, then try again."; read "?Press Return to close."' ZERR
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null 2>&1 || ! node -e 'if(+process.versions.node.split(".")[0]<22)process.exit(1)'; then
  echo 'Node.js 22+ is required. Install it from https://nodejs.org and try again.'
  read '?Press Return to close.'
  exit 1
fi
if [[ ! -f .env ]]; then cp .env.example .env; fi
quest_port="$(node --env-file=.env -p 'process.env.PORT || "3000"')"
if ! node --env-file=.env -e 'if(!process.env.GEMINI_API_KEY?.trim())process.exit(1)'; then
  echo 'Add your Gemini API key as GEMINI_API_KEY in .env, save it, then restart.'
  open -e .env
  read '?Press Return after saving the key.'
fi
npm run doctor
if curl --silent --fail --max-time 2 "http://127.0.0.1:$quest_port/api/health" >/dev/null; then
  echo 'Quest Lab is already running. Restart its existing terminal after code changes.'
  open "http://127.0.0.1:$quest_port"
  exit 0
fi
echo "Opening Quest Lab at http://127.0.0.1:$quest_port. Keep this terminal open."
(sleep 2; open "http://127.0.0.1:$quest_port") &
npm start
