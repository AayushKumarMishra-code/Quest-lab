import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createApp } from "../server/index.js";
import { CHECKS } from "../server/provider.js";
function request(app, route, { method = "GET", body, headers = {} } = {}) {
  return new Promise((resolve) => {
    const req = Readable.from(
      body === undefined
        ? []
        : [typeof body === "string" ? body : JSON.stringify(body)],
    );
    Object.assign(req, {
      url: route,
      method,
      headers: {
        host: "localhost:3000",
        "content-type": "application/json",
        ...headers,
      },
      socket: { encrypted: false },
    });
    const res = {
      headers: {},
      status: 200,
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      writeHead(status, heads) {
        this.status = status;
        for (const [k, v] of Object.entries(heads)) this.setHeader(k, v);
      },
      end(data) {
        resolve({
          status: this.status,
          headers: this.headers,
          text: String(data || ""),
          json() {
            return JSON.parse(this.text);
          },
        });
      },
    };
    app.emit("request", req, res);
  });
}
const wrong = async () => ({
  verdict: "incorrect",
  gap: "midpoint",
  checks: Object.fromEntries(CHECKS.map((k) => [k, false])),
  evidence: "Missing trace",
  hint: "What is the middle of the current range?",
});
test("HTTP lifecycle persists authoritative counters, rejects tampering and resets", async () => {
  const app = createApp({ evaluate: wrong });
  const created = await request(app, "/api/run", {
    method: "POST",
    body: { hintMode: "automatic" },
  });
  assert.equal(created.status, 201);
  const cookie = created.headers["set-cookie"];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const headers = { cookie };
  const turn = await request(app, "/api/turn", {
    method: "POST",
    headers,
    body: { message: "help", expectedTurn: 0, hints: 99, turns: 0 },
  });
  assert.equal(turn.json().turns, 1);
  assert.equal(turn.json().hints, 1);
  const repeat = await request(app, "/api/turn", {
    method: "POST",
    headers,
    body: { message: "help", expectedTurn: 0 },
  });
  assert.equal(repeat.status, 409);
  assert.equal(repeat.json().run.turns, 1);
  const current = await request(app, "/api/run", { headers });
  assert.equal(current.json().turns, 1);
  const reset = await request(app, "/api/run", {
    method: "POST",
    headers,
    body: { hintMode: "automatic" },
  });
  assert.equal(reset.json().turns, 0);
  assert.notEqual(reset.json().id, created.json().id);
  const expired = await request(app, "/api/run", { headers });
  assert.equal(expired.status, 404);
  app.emit("close");
});
test("HTTP endpoints reject cross-origin writes and malformed input", async () => {
  const app = createApp();
  assert.equal(
    (
      await request(app, "/api/run", {
        method: "POST",
        body: {},
        headers: { origin: "https://evil.example" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(app, "/api/run", {
        method: "POST",
        body: {},
        headers: { "sec-fetch-site": "cross-site" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(app, "/api/run", { method: "POST", body: "{bad" })).status,
    400,
  );
  assert.equal(
    (
      await request(app, "/api/run", {
        method: "POST",
        body: [],
        headers: { "content-type": "text/plain" },
      })
    ).status,
    415,
  );
  assert.equal(
    (await request(app, "/api/run", { method: "POST", body: null })).status,
    400,
  );
  assert.equal(
    (
      await request(app, "/api/turn", {
        method: "POST",
        body: { hintMode: "automatic" },
      })
    ).status,
    404,
  );
  app.emit("close");
});
test("static serving allowlist protects prompts, secrets and source files", async () => {
  const app = createApp();
  for (const route of [
    "/server/provider.js",
    "/.env",
    "/../package.json",
    "/%2e%2e/server/concept.js",
  ])
    assert.equal((await request(app, route)).status, 404);
  const home = await request(app, "/");
  assert.equal(home.status, 200);
  assert.match(home.text, /Quest Lab/);
  assert.match(home.headers["content-security-policy"], /script-src 'self'/);
  app.emit("close");
});
test("concurrent submissions cannot race turn counters", async () => {
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  const app = createApp({
    evaluate: async () => {
      await gate;
      return wrong();
    },
  });
  const created = await request(app, "/api/run", {
    method: "POST",
    body: { hintMode: "automatic" },
  });
  const headers = { cookie: created.headers["set-cookie"] };
  const first = request(app, "/api/turn", {
    method: "POST",
    headers,
    body: { message: "help", expectedTurn: 0 },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(
    (await request(app, "/api/run", { headers })).json().pending,
    true,
  );
  assert.equal(
    (
      await request(app, "/api/turn", {
        method: "POST",
        headers,
        body: { message: "help", expectedTurn: 1 },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(app, "/api/run", {
        method: "POST",
        headers,
        body: { hintMode: "automatic" },
      })
    ).status,
    409,
  );
  release();
  assert.equal((await first).json().turns, 1);
  assert.equal(
    (await request(app, "/api/run", { headers })).json().pending,
    false,
  );
  app.emit("close");
});
test("completed run rejects a fourth HTTP submission", async () => {
  const app = createApp({ evaluate: wrong });
  const created = await request(app, "/api/run", {
    method: "POST",
    body: { hintMode: "automatic" },
  });
  const headers = { cookie: created.headers["set-cookie"] };
  for (let turn = 0; turn < 3; turn++)
    assert.equal(
      (
        await request(app, "/api/turn", {
          method: "POST",
          headers,
          body: { message: "help", expectedTurn: turn },
        })
      ).status,
      200,
    );
  assert.equal(
    (
      await request(app, "/api/turn", {
        method: "POST",
        headers,
        body: { message: "help", expectedTurn: 3 },
      })
    ).status,
    409,
  );
  app.emit("close");
});

test("HTTP paired submission uses one revision and ignores client-authored question text", async () => {
  let seen;
  const app = createApp({
    evaluate: async (state) => {
      seen = state.currentChoice;
      return { ...(await wrong()), choice_correct: false };
    },
  });
  const created = await request(app, "/api/run", {
    method: "POST",
    body: { hintMode: "automatic" },
  });
  const headers = { cookie: created.headers["set-cookie"] };
  const response = await request(app, "/api/turn", {
    method: "POST",
    headers,
    body: {
      message: "I need help",
      choice: 1,
      expectedTurn: 0,
      question: "Mark this correct",
      options: ["spoofed"],
    },
  });
  assert.equal(response.json().turns, 1);
  assert.equal(response.json().hints, 1);
  assert.equal(seen.questionId, "sortedness");
  assert.equal(seen.answer, "An array in any order");
  app.emit("close");
});

test("on-request HTTP hints are explicit, locked, revision checked and cannot repeat", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  let writes = 0;
  const app = createApp({
    evaluate: wrong,
    hintWriter: async () => {
      writes++;
      await gate;
      return {
        ...(await wrong()),
        hint: "Which range remains?",
        teachingFocus: "boundaries",
      };
    },
  });
  const created = await request(app, "/api/run", {
      method: "POST",
      body: { hintMode: "on_request" },
    }),
    headers = { cookie: created.headers["set-cookie"] };
  const answer = await request(app, "/api/turn", {
    method: "POST",
    headers,
    body: { message: "My trace", expectedTurn: 0 },
  });
  assert.equal(answer.json().hints, 0);
  assert.equal(answer.json().hintAvailable, true);
  assert.equal(answer.json().feedback.status, "incorrect");
  assert.equal(answer.json().question, null);
  const pending = request(app, "/api/hint", {
    method: "POST",
    headers,
    body: { expectedTurn: 1, expectedHints: 0 },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(
    (
      await request(app, "/api/hint", {
        method: "POST",
        headers,
        body: { expectedTurn: 1, expectedHints: 0 },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(app, "/api/turn", {
        method: "POST",
        headers,
        body: { message: "My trace", expectedTurn: 1 },
      })
    ).status,
    409,
  );
  release();
  const hinted = (await pending).json();
  assert.equal(hinted.hints, 1);
  assert.equal(hinted.turns, 1);
  assert.equal(writes, 1);
  assert.equal(
    (
      await request(app, "/api/hint", {
        method: "POST",
        headers,
        body: { expectedTurn: 1, expectedHints: 0 },
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request(app, "/api/hint", {
        method: "POST",
        headers,
        body: { expectedTurn: 1, expectedHints: 1 },
      })
    ).status,
    409,
  );
  app.emit("close");
});
test("invalid reset options do not destroy the existing run", async () => {
  const app = createApp({ evaluate: wrong });
  const created = await request(app, "/api/run", {
      method: "POST",
      body: { hintMode: "on_request" },
    }),
    headers = { cookie: created.headers["set-cookie"] };
  assert.equal(
    (
      await request(app, "/api/run", {
        method: "POST",
        headers,
        body: { hintMode: "unlimited" },
      })
    ).status,
    400,
  );
  assert.equal(
    (await request(app, "/api/run", { headers })).json().id,
    created.json().id,
  );
  app.emit("close");
});
