import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import {
  MemoryStore,
  RedisStore,
  SESSION_TTL_MS,
  LEASE_MS,
} from "../server/store.js";
import { cachedHealth, createApi } from "../server/api.js";
import { newRun, submit } from "../server/engine.js";
import { assess, CHECKS, withAIBudget } from "../server/provider.js";
import { readJsonBody } from "../server/http.js";
import { requestJson } from "../public/client.js";

const partial = {
  verdict: "partial",
  gap: "boundaries",
  first_step: true,
  choice_correct: false,
  checks: Object.fromEntries(CHECKS.map((k) => [k, false])),
  evidence: "Missing boundary updates.",
  hint: "Which remaining range will you inspect?",
};
const reply = (data) => ({
  ok: true,
  json: async () => ({
    candidates: [
      {
        finishReason: "STOP",
        content: { parts: [{ text: JSON.stringify(data) }] },
      },
    ],
  }),
});

test("PDF default gives progressive hints and reveals solution on third unsuccessful turn", async () => {
  const state = newRun();
  assert.equal(state.hintMode, "automatic");
  for (let i = 0; i < 3; i++)
    await submit(state, "An incomplete attempt", "answer", async () => ({
      ...partial,
      hint:
        i === 0
          ? "Which middle element will you compare?"
          : "Which boundary excludes the checked middle?",
    }));
  assert.equal(state.turns, 3);
  assert.equal(state.hints, 2);
  assert.equal(state.ended, true);
  assert.equal(state.summary.label, "Getting Started");
  assert.equal(state.solution.index, 5);
  await assert.rejects(submit(state, "Another answer"), { status: 409 });
});

test("expired worker cannot overwrite progress after a new lease is acquired", async () => {
  let now = 1000;
  const store = new MemoryStore({ now: () => now });
  const state = newRun();
  await store.create(state);
  const old = await store.acquire(state.id);
  await assert.rejects(store.acquire(state.id), { status: 409 });
  now += LEASE_MS + 1;
  const next = await store.acquire(state.id);
  next.state.turns = 1;
  await assert.rejects(store.commit(state.id, old.token, old.state), {
    status: 409,
  });
  await store.release(state.id, old.token); // An expired worker must not unlock the new worker.
  await assert.rejects(store.acquire(state.id), { status: 409 });
  await store.commit(state.id, next.token, next.state);
  assert.equal((await store.get(state.id)).state.turns, 1);
  now += SESSION_TTL_MS + 1;
  assert.equal(await store.get(state.id), null);
});

test("memory capacity and rate windows are bounded and recover after expiry", async () => {
  let now = 0;
  const store = new MemoryStore({ now: () => now, capacity: 1 });
  await store.create(newRun());
  await assert.rejects(store.create(newRun()), { status: 503 });
  assert.equal(await store.limit("writes", 2), true);
  assert.equal(await store.limit("writes", 2), true);
  assert.equal(await store.limit("writes", 2), false);
  now = 60001;
  assert.equal(await store.limit("writes", 2), true);
  now += SESSION_TTL_MS;
  await store.create(newRun());
  assert.equal(store.sessions.size, 1);
});

test("concurrent health checks share a request and refresh after the cache expires", async () => {
  let calls = 0,
    now = 0;
  const check = cachedHealth(
    async () => {
      calls++;
      return { ready: true };
    },
    { now: () => now, ttl: 30 },
  );
  await Promise.all([check(), check(), check()]);
  assert.equal(calls, 1);
  now = 31;
  await check();
  assert.equal(calls, 2);
});

test("failed health checks are not cached across retries", async () => {
  let calls = 0;
  const check = cachedHealth(async () => ({
    ready: ++calls > 1,
    status: calls > 1 ? "ready" : "provider_unavailable",
  }));
  assert.equal((await check()).ready, false);
  assert.equal((await check()).ready, true);
  assert.equal(calls, 2);
});

test("all model requests in one assessment share a single deadline", async () => {
  process.env.GEMINI_API_KEY = "test-only";
  const signals = [];
  const responses = [
    { intent: "attempt" },
    partial,
    { hint: "Which remaining range can you trace?" },
  ];
  await withAIBudget(() =>
    assess(newRun(), "My trace", async (_url, options) => {
      signals.push(options.signal);
      return reply(responses.shift());
    }),
  );
  assert.equal(signals.length, 3);
  assert.ok(signals.every((s) => s === signals[0]));
});

test("expired AI budget makes no additional provider request", async () => {
  process.env.GEMINI_API_KEY = "test-only";
  let calls = 0;
  await withAIBudget(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await assert.rejects(
      assess(newRun(), "My trace", async () => {
        calls++;
        return reply({ intent: "attempt" });
      }),
    );
  }, 1);
  assert.equal(calls, 0);
});

test("Redis wire format preserves empty arrays through Lua envelope updates", async () => {
  let stored, seen;
  const store = new RedisStore({
    url: "https://redis.example",
    token: "private-token",
    fetcher: async (_url, options) => {
      seen = options;
      const cmd = JSON.parse(options.body);
      if (cmd[0] === "SET") {
        stored = cmd[2];
        return { ok: true, json: async () => ({ result: "OK" }) };
      }
      return { ok: true, json: async () => ({ result: stored }) };
    },
  });
  const state = newRun();
  await store.create(state);
  assert.equal(typeof JSON.parse(stored).state, "string");
  assert.deepEqual((await store.get(state.id)).state.messages, []);
  assert.equal(seen.headers.Authorization, "Bearer private-token");
});

test("Redis errors do not expose credentials or provider details", async () => {
  const store = new RedisStore({
    url: "https://redis.example",
    token: "private-token",
    fetcher: async () => ({
      ok: true,
      json: async () => ({ error: "secret private-token details" }),
    }),
  });
  await assert.rejects(
    store.get("id"),
    (error) =>
      error.status === 503 && !/private-token|details/.test(error.message),
  );
  assert.throws(
    () => new RedisStore({ url: "http://insecure.example", token: "secret" }),
    { status: 503 },
  );
});

test("body parser preserves Unicode split across network chunks and checks preparsed size", async () => {
  const bytes = Buffer.from(JSON.stringify({ message: "Try → midpoint" }));
  const i = bytes.indexOf(Buffer.from("→")) + 1;
  const req = Readable.from([bytes.subarray(0, i), bytes.subarray(i)]);
  req.headers = { "content-type": "application/json; charset=utf-8" };
  assert.equal((await readJsonBody(req)).message, "Try → midpoint");
  await assert.rejects(
    readJsonBody({
      headers: req.headers,
      body: { message: "a".repeat(32000) },
    }),
    { status: 413 },
  );
});

test("client never retries a failed POST and sanitizes non-JSON proxy errors", async () => {
  let calls = 0;
  await assert.rejects(
    requestJson("/api/turn", {}, async () => {
      calls++;
      throw new Error("network");
    }),
    /Connection interrupted/,
  );
  assert.equal(calls, 1);
  await assert.rejects(
    requestJson("/api/turn", {}, async () => ({
      status: 502,
      json: async () => {
        throw new Error("Proxy HTML");
      },
    })),
    /unreadable response/,
  );
});

test("request flood is rejected with Retry-After before additional health inference", async () => {
  let calls = 0;
  const api = createApi({
    healthCheck: async () => {
      calls++;
      return { ready: true };
    },
  });
  let last;
  for (let i = 0; i < 121; i++) {
    const req = { method: "GET", headers: {}, socket: {} };
    const res = {
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v;
      },
      writeHead(status) {
        this.status = status;
      },
      end() {
        last = this;
      },
    };
    await api(req, res, "health");
  }
  assert.equal(last.status, 429);
  assert.equal(last.headers["Retry-After"], "60");
  assert.equal(calls, 1);
});

test("public run correlation ID does not expose the session bearer token", async () => {
  const { publicRun } = await import("../server/engine.js");
  const state = newRun();
  assert.notEqual(publicRun(state).id, state.id);
  assert.equal(JSON.stringify(publicRun(state)).includes(state.id), false);
});

test("client attaches a recovered revision without resubmitting an answer", async () => {
  await assert.rejects(
    requestJson("/api/turn", {}, async () => ({
      ok: false,
      status: 409,
      json: async () => ({ error: "Stale revision", run: { turns: 1 } }),
    })),
    (error) => error.status === 409 && error.run.turns === 1,
  );
});

test("Redis lease adapter preserves state, rejects contention, and fences late commits", async () => {
  const { ACQUIRE_SCRIPT, COMMIT_SCRIPT, RELEASE_SCRIPT, RATE_SCRIPT } =
    await import("../server/store.js");
  const state = newRun();
  const envelope = {
    state: JSON.stringify(state),
    token: "lease",
    leaseUntil: 55000,
    expiresAt: 3600000,
  };
  let acquireStatus = 200,
    commitResult = 1;
  const commands = [];
  const store = new RedisStore({
    url: "https://redis.example",
    token: "test",
    now: () => 100,
    fetcher: async (_url, options) => {
      const command = JSON.parse(options.body);
      commands.push(command);
      let result;
      if (command[1] === ACQUIRE_SCRIPT)
        result = [acquireStatus, JSON.stringify(envelope)];
      else if (command[1] === COMMIT_SCRIPT) result = commitResult;
      else if (command[1] === RELEASE_SCRIPT) result = 1;
      else if (command[1] === RATE_SCRIPT) result = 3;
      return { ok: true, json: async () => ({ result }) };
    },
  });
  const lease = await store.acquire(state.id);
  assert.deepEqual(lease.state.messages, []);
  await store.commit(state.id, lease.token, state);
  assert.equal(typeof JSON.parse(commands.at(-1)[6]).state, "string");
  await store.release(state.id, lease.token, true);
  assert.equal(commands.at(-1).at(-1), "delete");
  assert.equal(await store.limit("health", 2), false);
  acquireStatus = 409;
  await assert.rejects(store.acquire(state.id), { status: 409 });
  acquireStatus = 404;
  await assert.rejects(store.acquire(state.id), { status: 404 });
  commitResult = 0;
  await assert.rejects(store.commit(state.id, "old", state), { status: 409 });
});
