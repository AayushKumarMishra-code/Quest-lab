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
          until = now() + ttl;
          return value;
        })
        .finally(() => {
          pending = null;
        });
    return pending;
  };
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
      if (!["run", "turn", "hint", "health"].includes(route))
        return sendJson(res, 404, { error: "Not found." });
      const allowed =
        route === "health"
          ? ["GET"]
          : route === "run"
            ? ["GET", "POST"]
            : ["POST"];
      if (!allowed.includes(req.method)) {
        res.setHeader("Allow", allowed.join(", "));
        return sendJson(res, 405, { error: "Method not allowed." });
      }
      id = sessionId(req);
      if (route === "health") {
        if (!(await store.limit("health", 120)))
          throw httpError(
            429,
            "Too many connection checks. Try again shortly.",
          );
        return sendJson(res, 200, await withAIBudget(checkHealth, 8000));
      }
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
        if (
          body.hintMode !== undefined &&
          !["automatic", "on_request"].includes(body.hintMode)
        )
          throw httpError(400, "Invalid hint mode.");
        if (body.focus != null && !GAPS.includes(body.focus))
          throw httpError(400, "Invalid review focus.");
        if (id && (await store.get(id))) lease = await store.acquire(id);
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
      if (
        !Number.isInteger(body.expectedTurn) ||
        body.expectedTurn < 0 ||
        body.expectedTurn > 3
      )
        throw httpError(400, "Invalid turn revision.");
      if (
        route === "turn" &&
        !["answer", "solution"].includes(body.action || "answer")
      )
        throw httpError(400, "Unknown action.");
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
