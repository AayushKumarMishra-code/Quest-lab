import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createVercelHandler } from "../server/vercel.js";
import { MemoryStore } from "../server/store.js";
import { CHECKS } from "../server/provider.js";

function invoke(
  handler,
  { method = "GET", body, preParsedBody, headers = {} } = {},
) {
  return new Promise((resolve) => {
    const req = Readable.from(
      body === undefined
        ? []
        : [typeof body === "string" ? body : JSON.stringify(body)],
    );
    if (preParsedBody !== undefined) req.body = preParsedBody;
    Object.assign(req, {
      method,
      headers: {
        host: "quest-lab.vercel.app",
        "x-forwarded-proto": "https",
        "content-type": "application/json",
        ...headers,
      },
      socket: { encrypted: true },
    });
    const res = {
      headers: {},
      status: 200,
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      writeHead(status, heads) {
        this.status = status;
        Object.entries(heads).forEach(([k, v]) => this.setHeader(k, v));
      },
      end(data) {
        resolve({
          status: this.status,
          headers: this.headers,
          data: JSON.parse(String(data)),
        });
      },
    };
    handler(req, res);
  });
}
const wrong = async () => ({
  verdict: "incorrect",
  gap: "midpoint",
  checks: Object.fromEntries(CHECKS.map((k) => [k, false])),
  evidence: "Missing trace",
  hint: "Which middle element will you inspect?",
});
const cookieOf = (response) => response.headers["set-cookie"].split(";")[0];
function handlers(options = {}) {
  const store = new MemoryStore();
  const opts = { store, evaluate: wrong, ...options };
  return Object.fromEntries(
    ["run", "turn", "hint", "health"].map((route) => [
      route,
      createVercelHandler(route, opts),
    ]),
  );
}

test("serverless invocations share authoritative state; old cookies cannot rewind revisions", async () => {
  const h = handlers();
  const created = await invoke(h.run, { method: "POST", body: {} });
  assert.equal(created.status, 201);
  assert.match(created.headers["set-cookie"], /HttpOnly; SameSite=Strict/);
  assert.match(created.headers["set-cookie"], /Secure/);
  const cookie = cookieOf(created);
  assert.ok(cookie.length < 100);
  const one = await invoke(h.turn, {
    method: "POST",
    headers: { cookie },
    body: { message: "My attempt", expectedTurn: 0 },
  });
  assert.equal(one.status, 200);
  assert.equal(one.data.turns, 1);
  assert.equal(one.data.hints, 1);
  const replay = await invoke(h.turn, {
    method: "POST",
    headers: { cookie },
    body: { message: "Different attempt", expectedTurn: 0 },
  });
  assert.equal(replay.status, 409);
  const restored = await invoke(h.run, { headers: { cookie } });
  assert.equal(restored.data.turns, 1);
  const reset = await invoke(h.run, {
    method: "POST",
    headers: { cookie },
    body: {},
  });
  assert.equal(reset.status, 201);
  assert.equal((await invoke(h.run, { headers: { cookie } })).status, 404);
});

test("concurrent serverless writes are locked across handlers and pending is recoverable", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const h = handlers({
    evaluate: async () => {
      await gate;
      return wrong();
    },
  });
  const created = await invoke(h.run, { method: "POST", body: {} }),
    cookie = cookieOf(created);
  const first = invoke(h.turn, {
    method: "POST",
    headers: { cookie },
    body: { message: "Attempt", expectedTurn: 0 },
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(
    (await invoke(h.run, { headers: { cookie } })).data.pending,
    true,
  );
  assert.equal(
    (
      await invoke(h.turn, {
        method: "POST",
        headers: { cookie },
        body: { message: "Retry", expectedTurn: 0 },
      })
    ).status,
    409,
  );
  release();
  assert.equal((await first).status, 200);
  assert.equal(
    (await invoke(h.run, { headers: { cookie } })).data.pending,
    false,
  );
});

test("large transcripts stay server-side and fake cookies cannot load sessions", async () => {
  const h = handlers();
  const created = await invoke(h.run, { method: "POST", body: {} }),
    cookie = cookieOf(created);
  const one = await invoke(h.turn, {
    method: "POST",
    headers: { cookie },
    body: { message: "a".repeat(6000), expectedTurn: 0 },
  });
  assert.equal(one.status, 200);
  assert.equal(cookieOf(one), cookie);
  assert.equal(
    (
      await invoke(h.run, {
        headers: { cookie: "quest_session=not-a-session" },
      })
    ).status,
    404,
  );
});

test("preparsed oversized bodies, malformed JSON, origin spoofing, and methods are rejected", async () => {
  const h = handlers({ healthCheck: async () => ({ ready: true }) });
  assert.equal((await invoke(h.health)).data.ready, true);
  assert.equal(
    (await invoke(h.health, { method: "POST", body: {} })).status,
    405,
  );
  assert.equal(
    (
      await invoke(h.run, {
        method: "POST",
        body: {},
        headers: {
          origin: "https://evil.example",
          "x-forwarded-host": "evil.example",
        },
      })
    ).status,
    403,
  );
  assert.equal(
    (await invoke(h.run, { method: "POST", body: "{bad" })).status,
    400,
  );
  assert.equal(
    (
      await invoke(h.run, {
        method: "POST",
        preParsedBody: { message: "x".repeat(32001) },
      })
    ).status,
    413,
  );
});

test("serverless fails closed when shared storage is unconfigured", async () => {
  const url = process.env.UPSTASH_REDIS_REST_URL,
    token = process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    assert.equal(
      (await invoke(createVercelHandler("run"), { method: "POST", body: {} }))
        .status,
      503,
    );
  } finally {
    if (url !== undefined) process.env.UPSTASH_REDIS_REST_URL = url;
    if (token !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = token;
  }
});
