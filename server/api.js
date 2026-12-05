import { newRun, publicRun, submit, requestHint } from "./engine.js";
import { health, withAIBudget } from "./provider.js";
import { GAPS } from "./concept.js";
import { MemoryStore, httpError } from "./store.js";
import {
  checkOrigin,
  readJsonBody,
  sendJson,
  sessionId,
  setSecurityHeaders,
  setSessionCookie,
} from "./http.js";

const ALLOWED_METHODS = Object.freeze({
  health: ["GET"],
  run: ["GET", "POST"],
  turn: ["POST"],
  hint: ["POST"],
});
const VALID_HINT_MODES = new Set(["automatic", "on_request"]);
const VALID_ACTIONS = new Set(["answer", "solution"]);
const VALID_GAPS = new Set(GAPS);

export function cachedHealth(check, { now = Date.now, ttl = 30_000 } = {}) {
  let result,
    until = 0,
    pending;
  return async () => {
    if (result && now() < until) return result;
    if (!pending)
      pending = Promise.resolve()
        .then(check)
        .then((value) => {
          result = value;
          until = value?.ready ? now() + ttl : 0;
          return value;
        })
        .finally(() => {
          pending = null;
        });
    return pending;
  };
}

async function acquireExisting(store, id) {
  if (!id) return null;
  try {
    return await store.acquire(id);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

function validateMutationBody(route, body) {
  if (
    !Number.isInteger(body.expectedTurn) ||
    body.expectedTurn < 0 ||
    body.expectedTurn > 3
  )
    throw httpError(400, "Invalid turn revision.");
  if (route === "turn" && !VALID_ACTIONS.has(body.action || "answer"))
    throw httpError(400, "Unknown action.");
}

export function createApi({
  store = new MemoryStore(),
  evaluate,
  hintWriter,
  healthCheck = health,
} = {}) {
  const checkHealth = cachedHealth(healthCheck);
  return async function handle(req, res, route) {
    setSecurityHeaders(res);
    let lease, id;
    try {
      const allowed = Object.hasOwn(ALLOWED_METHODS, route)
        ? ALLOWED_METHODS[route]
        : null;
      if (!allowed) return sendJson(res, 404, { error: "Not found." });
      if (!allowed.includes(req.method)) {
        res.setHeader("Allow", allowed.join(", "));
        return sendJson(res, 405, { error: "Method not allowed." });
      }
      if (route === "health") {
        if (!(await store.limit("health", 120)))
          throw httpError(
            429,
            "Too many connection checks. Try again shortly.",
          );
        return sendJson(res, 200, await withAIBudget(checkHealth, 20_000));
      }
      id = sessionId(req);
      if (req.method === "GET") {
        if (!(await store.limit("reads", 600)))
          throw httpError(429, "Too many progress checks. Try again shortly.");
        const entry = await store.get(id);
        return entry
          ? sendJson(res, 200, {
              ...publicRun(entry.state),
              pending: entry.leaseUntil > Date.now(),
            })
          : sendJson(res, 404, {
              error: "No active run. Start a fresh quest.",
            });
      }
      checkOrigin(req);
      const body = await readJsonBody(req);
      const limits = [{ key: "writes", maximum: 120 }];
      if (route === "run") limits.push({ key: "new-runs", maximum: 30 });
      else if (id) limits.push({ key: `session:${id}`, maximum: 12 });
      if (!(await store.limitAll(limits)))
        throw httpError(429, "Too many requests. Try again shortly.");

      if (route === "run") {
        if (body.hintMode !== undefined && !VALID_HINT_MODES.has(body.hintMode))
          throw httpError(400, "Invalid hint mode.");
        if (body.focus != null && !VALID_GAPS.has(body.focus))
          throw httpError(400, "Invalid review focus.");
        lease = await acquireExisting(store, id);
        const state = newRun({
          hintMode: body.hintMode || "automatic",
          focus: body.focus || null,
        });
        await store.create(state);
        if (lease) {
          await store.release(id, lease.token, true);
          lease = null;
        }
        setSessionCookie(req, res, state.id);
        return sendJson(res, 201, publicRun(state));
      }

      if (!id) throw httpError(404, "Your run expired. Start a new run.");
      validateMutationBody(route, body);
      lease = await store.acquire(id);
      const state = lease.state;
      if (
        body.expectedTurn !== state.turns ||
        (route === "hint" && body.expectedHints !== state.hints)
      )
        return sendJson(res, 409, {
          error: "This run changed. Refresh to continue.",
          run: publicRun(state),
        });
      await withAIBudget(async () => {
        if (route === "hint") await requestHint(state, hintWriter);
        else
          await submit(
            state,
            body.message,
            body.action || "answer",
            evaluate,
            body.choice,
          );
      });
      await store.commit(id, lease.token, state);
      lease = null;
      setSessionCookie(req, res, id);
      return sendJson(res, 200, publicRun(state));
    } catch (error) {
      return sendJson(res, error.status || 500, {
        error: error.status
          ? error.message
          : "Something went wrong. Please retry or start a new run.",
      });
    } finally {
      if (lease) {
        try {
          await store.release(id, lease.token);
        } catch {
          /* Expiring lease recovers if storage is unavailable. */
        }
      }
    }
  };
}
