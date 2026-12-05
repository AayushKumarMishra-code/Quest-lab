import { randomUUID } from "node:crypto";

export const SESSION_TTL_MS = 60 * 60 * 1000;
export const LEASE_MS = 55_000;
export const httpError = (status, message) =>
  Object.assign(new Error(message), { status });
const clone = (value) => (value ? structuredClone(value) : null);

/** Single-process development store. Production serverless instances must share Redis. */
export class MemoryStore {
  constructor({ now = Date.now, capacity = 500 } = {}) {
    this.now = now;
    this.capacity = capacity;
    this.sessions = new Map();
    this.rates = new Map();
    this.lastSweep = now();
  }
  prune() {
    const current = this.now();
    this.lastSweep = current;
    for (const [id, entry] of this.sessions)
      if (entry.expiresAt <= current) this.sessions.delete(id);
    for (const [key, entry] of this.rates)
      if (entry.until <= current) this.rates.delete(key);
  }
  sweepIfDue() {
    if (this.now() - this.lastSweep >= 60_000) this.prune();
  }
  liveEntry(id) {
    const entry = this.sessions.get(id);
    if (entry && entry.expiresAt <= this.now()) {
      this.sessions.delete(id);
      return null;
    }
    return entry;
  }
  incrementLimit(key, maximum, windowMs = 60_000, current = this.now()) {
    const existing = this.rates.get(key);
    const entry =
      existing && existing.until > current
        ? existing
        : { count: 0, until: current + windowMs };
    entry.count++;
    if (existing !== entry) this.rates.set(key, entry);
    return entry.count <= maximum;
  }
  async create(state) {
    this.sweepIfDue();
    if (this.sessions.size >= this.capacity) this.prune();
    if (this.sessions.size >= this.capacity)
      throw httpError(503, "The demo is busy. Please try again shortly.");
    this.sessions.set(state.id, {
      state: clone(state),
      token: null,
      leaseUntil: 0,
      expiresAt: this.now() + SESSION_TTL_MS,
    });
  }
  async get(id) {
    return clone(this.liveEntry(id));
  }
  async acquire(id) {
    const entry = this.liveEntry(id);
    if (!entry) throw httpError(404, "Your run expired. Start a new run.");
    const current = this.now();
    if (entry.leaseUntil > current)
      throw httpError(409, "A response is already being prepared.");
    entry.token = randomUUID();
    entry.leaseUntil = current + LEASE_MS;
    return clone(entry);
  }
  async commit(id, token, state) {
    const entry = this.liveEntry(id);
    const current = this.now();
    if (!entry || entry.token !== token || entry.leaseUntil <= current)
      throw httpError(
        409,
        "This request expired. Refresh to recover your progress.",
      );
    this.sessions.set(id, {
      state: clone(state),
      token: null,
      leaseUntil: 0,
      expiresAt: current + SESSION_TTL_MS,
    });
  }
  async release(id, token, remove = false) {
    const entry = this.sessions.get(id);
    if (entry?.token !== token) return;
    if (remove) this.sessions.delete(id);
    else {
      entry.token = null;
      entry.leaseUntil = 0;
    }
  }
  async limit(key, maximum, windowMs = 60_000) {
    this.sweepIfDue();
    return this.incrementLimit(key, maximum, windowMs);
  }
  async limitAll(limits) {
    this.sweepIfDue();
    const current = this.now();
    let allowed = true;
    for (const { key, maximum } of limits) {
      if (!this.incrementLimit(key, maximum, 60_000, current)) allowed = false;
    }
    return allowed;
  }
}

// A lease serializes mutations; its unique token fences late workers after expiry.
// The state never leaves the server. Replaying a cookie reads the latest revision.
export const ACQUIRE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {404} end
local entry = cjson.decode(raw)
if entry.leaseUntil > tonumber(ARGV[1]) then return {409} end
entry.token = ARGV[2]
entry.leaseUntil = tonumber(ARGV[1]) + tonumber(ARGV[3])
redis.call('SET', KEYS[1], cjson.encode(entry), 'KEEPTTL')
return {200, cjson.encode(entry)}`;
export const COMMIT_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local entry = cjson.decode(raw)
if entry.token ~= ARGV[1] or entry.leaseUntil <= tonumber(ARGV[2]) then return 0 end
redis.call('SET', KEYS[1], ARGV[3], 'PX', ARGV[4])
return 1`;
export const RELEASE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return 0 end
local entry = cjson.decode(raw)
if entry.token ~= ARGV[1] then return 0 end
if ARGV[2] == 'delete' then return redis.call('DEL', KEYS[1]) end
entry.token = cjson.null
entry.leaseUntil = 0
redis.call('SET', KEYS[1], cjson.encode(entry), 'KEEPTTL')
return 1`;
export const RATE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return count`;

export const MULTI_RATE_SCRIPT = `
local allowed = 1
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('PEXPIRE', key, ARGV[1]) end
  if count > tonumber(ARGV[i + 1]) then allowed = 0 end
end
return allowed`;

function encodeEnvelope(state, expiresAt) {
  return JSON.stringify({
    state: JSON.stringify(state),
    token: null,
    leaseUntil: 0,
    expiresAt,
  });
}

function decodeEnvelope(raw) {
  const entry = JSON.parse(raw);
  return { ...entry, state: JSON.parse(entry.state) };
}

export class RedisStore {
  constructor({
    url = process.env.UPSTASH_REDIS_REST_URL,
    token = process.env.UPSTASH_REDIS_REST_TOKEN,
    fetcher = fetch,
    now = Date.now,
  } = {}) {
    if (!url || !token || new URL(url).protocol !== "https:")
      throw httpError(
        503,
        "Shared session storage is not configured. Follow the deployment setup instructions.",
      );
    this.url = url;
    this.token = token;
    this.fetcher = fetcher;
    this.now = now;
  }
  async command(...args) {
    try {
      const response = await this.fetcher(this.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new Error("Storage unavailable");
      const data = await response.json();
      if (data.error || !Object.hasOwn(data, "result"))
        throw new Error("Invalid storage response");
      return data.result;
    } catch {
      throw httpError(
        503,
        "Session storage is temporarily unavailable. Please retry.",
      );
    }
  }
  key(id) {
    return `quest:v2:session:${id}`;
  }
  async create(state) {
    const result = await this.command(
      "SET",
      this.key(state.id),
      encodeEnvelope(state, this.now() + SESSION_TTL_MS),
      "PX",
      SESSION_TTL_MS,
      "NX",
    );
    if (result !== "OK")
      throw httpError(503, "Could not start a run. Please retry.");
  }
  async get(id) {
    if (!id) return null;
    const raw = await this.command("GET", this.key(id));
    return raw ? decodeEnvelope(raw) : null;
  }
  async acquire(id) {
    const [status, raw] = await this.command(
      "EVAL",
      ACQUIRE_SCRIPT,
      1,
      this.key(id),
      this.now(),
      randomUUID(),
      LEASE_MS,
    );
    if (status === 404)
      throw httpError(404, "Your run expired. Start a new run.");
    if (status !== 200)
      throw httpError(409, "A response is already being prepared.");
    return decodeEnvelope(raw);
  }
  async commit(id, token, state) {
    const current = this.now();
    if (
      !(await this.command(
        "EVAL",
        COMMIT_SCRIPT,
        1,
        this.key(id),
        token,
        current,
        encodeEnvelope(state, current + SESSION_TTL_MS),
        SESSION_TTL_MS,
      ))
    )
      throw httpError(
        409,
        "This request expired. Refresh to recover your progress.",
      );
  }
  async release(id, token, remove = false) {
    await this.command(
      "EVAL",
      RELEASE_SCRIPT,
      1,
      this.key(id),
      token,
      remove ? "delete" : "release",
    );
  }
  async limit(key, maximum, windowMs = 60_000) {
    return (
      (await this.command(
        "EVAL",
        RATE_SCRIPT,
        1,
        `quest:v2:rate:${key}`,
        windowMs,
      )) <= maximum
    );
  }
  async limitAll(limits) {
    return (
      (await this.command(
        "EVAL",
        MULTI_RATE_SCRIPT,
        limits.length,
        ...limits.map(({ key }) => `quest:v2:rate:${key}`),
        60_000,
        ...limits.map(({ maximum }) => maximum),
      )) === 1
    );
  }
}
