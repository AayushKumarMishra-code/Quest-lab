import test from "node:test";
import assert from "node:assert/strict";
import { createAssetLoader, matchesETag } from "../server/assets.js";
import { MemoryStore, RedisStore, MULTI_RATE_SCRIPT } from "../server/store.js";
import { createViews } from "../public/views.js";
import { pollDelay } from "../public/recovery.js";
import { newRun, publicRun } from "../server/engine.js";
import { createApp } from "../server/index.js";

test("unchanged assets share disk reads; edited assets get fresh bytes and ETags", async () => {
  let reads = 0,
    version = 1;
  const load = createAssetLoader("/assets", {
    metadata: async () => ({ mtimeMs: version, ctimeMs: version, size: 1 }),
    read: async () => {
      reads++;
      return Buffer.from(String(version));
    },
  });
  const [a, b] = await Promise.all([load("/app.js"), load("/app.js")]);
  assert.equal(reads, 1);
  assert.equal(a.etag, b.etag);
  await load("/app.js");
  assert.equal(reads, 1);
  version = 2;
  const changed = await load("/app.js");
  assert.equal(reads, 2);
  assert.notEqual(changed.etag, a.etag);
  assert.equal(changed.bytes.toString(), "2");
  assert.equal(await load("/../server/prompts.js"), null);
  assert.equal(await load("__proto__"), null);
  assert.equal(matchesETag(`W/${a.etag}, ${changed.etag}`, changed.etag), true);
  assert.equal(matchesETag(a.etag, changed.etag), false);
});

test("failed asset reads can recover without restarting the server", async () => {
  let failed = true;
  const load = createAssetLoader("/assets", {
    metadata: async () => ({ mtimeMs: 1, size: 1 }),
    read: async () => {
      if (failed) throw new Error("temporary");
      return Buffer.from("ok");
    },
  });
  await assert.rejects(load("/app.js"), /temporary/);
  failed = false;
  assert.equal((await load("/app.js")).bytes.toString(), "ok");
});

test("ordinary session reads and rate checks do not rescan every session", async () => {
  let now = 0;
  const store = new MemoryStore({ now: () => now });
  for (let i = 0; i < 100; i++) await store.create(newRun());
  const id = store.sessions.keys().next().value;
  let scans = 0;
  const prune = store.prune.bind(store);
  store.prune = () => {
    scans++;
    prune();
  };
  for (let i = 0; i < 50; i++) {
    await store.get(id);
    await store.limit("read", 100);
  }
  assert.equal(scans, 0);
  now = 60_000;
  await store.limit("read", 100);
  assert.equal(scans, 1);
});

test("two shared rate budgets are checked in one atomic Redis request", async () => {
  let requests = 0,
    command;
  const store = new RedisStore({
    url: "https://redis.example",
    token: "test",
    fetcher: async (_url, options) => {
      requests++;
      command = JSON.parse(options.body);
      return { ok: true, json: async () => ({ result: 1 }) };
    },
  });
  assert.equal(
    await store.limitAll([
      { key: "writes", maximum: 120 },
      { key: "session:demo", maximum: 12 },
    ]),
    true,
  );
  assert.equal(requests, 1);
  assert.equal(command[0], "EVAL");
  assert.equal(command[1], MULTI_RATE_SCRIPT);
  assert.equal(command[2], 2);
  assert.deepEqual(command.slice(-3), [60_000, 120, 12]);
  const memory = new MemoryStore();
  assert.equal(
    await memory.limitAll([
      { key: "writes", maximum: 2 },
      { key: "session", maximum: 1 },
    ]),
    true,
  );
  assert.equal(
    await memory.limitAll([
      { key: "writes", maximum: 2 },
      { key: "session", maximum: 1 },
    ]),
    false,
  );
});

test("recovery polling backs off and remains capped for long requests", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 99].map(pollDelay),
    [1000, 2000, 4000, 5000, 5000, 5000],
  );
});

test("templates render immutable snapshots without changing learning state", () => {
  const run = publicRun(newRun());
  Object.freeze(run.messages);
  Object.freeze(run);
  const state = Object.freeze({
    run,
    draft: "<script>alert(1)</script>",
    choice: 0,
  });
  const before = JSON.stringify(state);
  const views = createViews(state);
  const html = views.practiceView();
  assert.equal(JSON.stringify(state), before);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(views.homeView(), /Start learning/);
});

async function request(app, url, headers = {}, method = "GET") {
  return new Promise((resolve) => {
    const req = { url, method, headers, socket: {} };
    const res = {
      headers: {},
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v;
      },
      writeHead(status, values) {
        this.status = status;
        Object.entries(values).forEach(([k, v]) => this.setHeader(k, v));
      },
      end(bytes) {
        resolve({ status: this.status, headers: this.headers, body: bytes });
      },
    };
    app.emit("request", req, res);
  });
}
test("all browser modules are served and conditional requests have empty bodies", async () => {
  const app = createApp();
  try {
    for (const file of ["app", "client", "views", "ui", "recovery"]) {
      const first = await request(app, `/${file}.js`);
      assert.equal(first.status, 200);
      assert.match(first.headers["content-type"], /javascript/);
      const cached = await request(app, `/${file}.js`, {
        "if-none-match": first.headers.etag,
      });
      assert.equal(cached.status, 304);
      assert.equal(cached.body, undefined);
    }
    assert.equal((await request(app, "/", {}, "HEAD")).body, undefined);
    assert.equal((await request(app, "/server/prompts.js")).status, 404);
  } finally {
    app.emit("close");
  }
});

test("resetting an existing session acquires once without a redundant pre-read", async () => {
  const store = new MemoryStore();
  let gets = 0;
  let acquires = 0;
  const origGet = store.get.bind(store);
  const origAcquire = store.acquire.bind(store);
  store.get = async (id) => {
    gets++;
    return origGet(id);
  };
  store.acquire = async (id) => {
    acquires++;
    return origAcquire(id);
  };
  const app = createApp({ store });
  try {
    const first = await new Promise((resolve) => {
      const req = {
        url: "/api/run",
        method: "POST",
        headers: { host: "localhost", "content-type": "application/json" },
        body: {},
        socket: {},
      };
      const res = {
        headers: {},
        setHeader(k, v) {
          this.headers[k.toLowerCase()] = v;
        },
        writeHead(status, values) {
          this.status = status;
          Object.entries(values).forEach(([k, v]) => this.setHeader(k, v));
        },
        end(bytes) {
          resolve({ status: this.status, headers: this.headers, body: bytes });
        },
      };
      app.emit("request", req, res);
    });
    assert.equal(first.status, 201);
    const cookie = first.headers["set-cookie"].split(";")[0];
    const second = await new Promise((resolve) => {
      const req = {
        url: "/api/run",
        method: "POST",
        headers: {
          host: "localhost",
          "content-type": "application/json",
          cookie,
        },
        body: {},
        socket: {},
      };
      const res = {
        headers: {},
        setHeader(k, v) {
          this.headers[k.toLowerCase()] = v;
        },
        writeHead(status, values) {
          this.status = status;
          Object.entries(values).forEach(([k, v]) => this.setHeader(k, v));
        },
        end(bytes) {
          resolve({ status: this.status, headers: this.headers, body: bytes });
        },
      };
      app.emit("request", req, res);
    });
    assert.equal(second.status, 201);
    assert.equal(gets, 0);
    assert.equal(acquires, 1);
  } finally {
    app.emit("close");
  }
});
