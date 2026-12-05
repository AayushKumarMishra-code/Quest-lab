import test from "node:test";
import assert from "node:assert/strict";
import {
  newRun,
  submit,
  requestHint,
  publicRun,
  hintRequested,
} from "../server/engine.js";
import {
  assess,
  createHint,
  health,
  CHECKS,
  settings,
} from "../server/provider.js";
const a = (correct = false) => ({
  verdict: correct ? "correct" : "partial",
  gap: correct ? "none" : "boundaries",
  first_step: true,
  choice_correct: true,
  checks: Object.fromEntries(
    CHECKS.map((k) => [k, correct || k === "initial_bounds"]),
  ),
  evidence: "Untrusted assessment prose is not shown as teaching.",
  hint: "",
});
const reply = (value) => ({
  ok: true,
  json: async () => ({
    candidates: [
      {
        finishReason: "STOP",
        content: { parts: [{ text: JSON.stringify(value) }] },
      },
    ],
  }),
});
test("Gemini is the only provider even with obsolete Ollama environment settings", () => {
  const old = process.env.AI_PROVIDER;
  process.env.AI_PROVIDER = "ollama";
  assert.equal(settings().provider, "gemini");
  if (old === undefined) delete process.env.AI_PROVIDER;
  else process.env.AI_PROVIDER = old;
});
test("optional-mode wrong answer is assessed without a hint or clue-bearing followup MCQ", async () => {
  const s = newRun({ hintMode: "on_request" });
  await submit(s, "First attempt", "answer", async () => a());
  assert.equal(s.hintMode, "on_request");
  assert.equal(s.hints, 0);
  assert.equal(s.messages.at(-1).kind, "feedback");
  assert.equal(s.feedback.checks.initial_bounds, true);
  const pub = publicRun(s);
  assert.equal(pub.hintAvailable, true);
  assert.equal(pub.question, null);
  assert.equal("pendingHint" in pub, false);
  assert.equal(
    JSON.stringify(pub).includes("Untrusted assessment prose"),
    false,
  );
});
test("requesting a hint reveals exactly one without consuming another answer turn", async () => {
  const s = newRun({ hintMode: "on_request" });
  await submit(s, "First attempt", "answer", async () => a());
  let calls = 0;
  await requestHint(s, async () => {
    calls++;
    return {
      ...a(),
      hint: "Which range remains after your comparison?",
      teachingFocus: "boundaries",
    };
  });
  assert.equal(calls, 1);
  assert.equal(s.hints, 1);
  assert.equal(s.turns, 1);
  assert.equal(publicRun(s).hintAvailable, false);
  assert.equal(publicRun(s).question.id, "boundaries");
  await assert.rejects(requestHint(s), /No hint/);
  assert.equal(s.hints, 1);
});
test("second correct attempt without revealing a hint retains unhinted label", async () => {
  const s = newRun({ hintMode: "on_request" });
  await submit(s, "First attempt", "answer", async () => a());
  await submit(s, "Corrected full trace", "answer", async () => a(true));
  assert.equal(s.summary.label, "Demonstrated Understanding");
  assert.equal(s.hints, 0);
  assert.equal(s.pendingHint, null);
});
test("optional hints obey the two-hint budget and final turn reveals only the solution", async () => {
  const s = newRun({ hintMode: "on_request" }),
    writer = async () => ({ ...a(), hint: "Which range remains?" });
  for (let i = 0; i < 2; i++) {
    await submit(s, "My next trace", "answer", async () => a());
    assert.equal(s.hints, i);
    await requestHint(s, writer);
  }
  await submit(s, "My final trace", "answer", async () => a());
  assert.equal(s.hints, 2);
  assert.equal(s.ended, true);
  assert.ok(s.solution);
  assert.equal(publicRun(s).hintAvailable, false);
  await assert.rejects(requestHint(s), /No hint/);
});
test("unavailable requested hint retains successful assessment and labels fallback", async () => {
  const s = newRun({ hintMode: "on_request" });
  await submit(s, "Trace", "answer", async () => a());
  const before = structuredClone(s.feedback);
  await requestHint(s, async () => {
    throw new Error("network");
  });
  assert.deepEqual(s.feedback, before);
  assert.equal(s.fallbackUsed, true);
  assert.equal(s.hints, 1);
  assert.equal(s.turns, 1);
  assert.match(s.messages.at(-2).text, /fallback/);
});
test("failed grading never invents correctness and no hint appears automatically", async () => {
  const s = newRun({ hintMode: "on_request" });
  await submit(s, "Trace", "answer", async () => {
    throw Object.assign(new Error("contains private provider detail"), {
      code: "quota_exceeded",
    });
  });
  assert.equal(s.hints, 0);
  assert.equal(s.feedback.status, "unavailable");
  assert.equal(s.feedback.checks, null);
  assert.match(s.messages.at(-2).text, /quota/);
  assert.doesNotMatch(JSON.stringify(publicRun(s)), /private provider detail/);
});
test("negated hint requests and incidental hint mentions do not request assistance", () => {
  for (const text of [
    "Don't give me a hint",
    "I do not want hints",
    "No hints please",
    "Without any hints, I think mid is 4",
    "I used a hint yesterday",
  ])
    assert.equal(hintRequested(text), false, text);
  for (const text of [
    "Please give me a hint",
    "hint",
    "A hint please",
    "Can I have a hint?",
    "help me",
  ])
    assert.equal(hintRequested(text), true, text);
});
test("on-request provider grades without generating any unused hint", async () => {
  process.env.GEMINI_API_KEY = "test-only-key";
  let calls = 0;
  const result = await assess(
    newRun({ hintMode: "on_request" }),
    "My trace",
    async () => reply(++calls === 1 ? { intent: "attempt" } : a()),
  );
  assert.equal(calls, 2);
  assert.equal(result.hint, "");
  assert.equal(result.verdict, "partial");
});
test("Gemini connectivity actually verifies inference and sanitizes failures", async () => {
  process.env.GEMINI_API_KEY = "secret-test-value";
  let sent;
  assert.equal(
    (
      await health(async (url, options) => {
        sent = { url, options };
        return reply({ ready: true });
      })
    ).ready,
    true,
  );
  assert.equal(new URL(sent.url).search, "");
  assert.equal(sent.options.headers["x-goog-api-key"], "secret-test-value");
  for (const [status, code] of [
    [400, "invalid_request"],
    [401, "authentication_failed"],
    [403, "authentication_failed"],
    [404, "model_unavailable"],
    [429, "quota_exceeded"],
    [500, "provider_unavailable"],
  ]) {
    const result = await health(async () => ({
      ok: false,
      status,
      json: async () => ({ error: "secret-test-value" }),
    }));
    assert.equal(result.ready, false);
    assert.equal(result.status, code);
    assert.doesNotMatch(JSON.stringify(result), /secret-test-value/);
  }
  assert.equal(
    (await health(async () => reply("not schema"))).status,
    "invalid_response",
  );
});
test("missing API key fails before making a network request", async () => {
  const old = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  let called = false;
  const result = await health(async () => {
    called = true;
  });
  assert.equal(called, false);
  assert.equal(result.status, "setup_required");
  process.env.GEMINI_API_KEY = old;
});
test("focused next-step run resets counters and chooses the relevant quiz", () => {
  const s = publicRun(newRun({ focus: "boundaries" }));
  assert.equal(s.turns, 0);
  assert.equal(s.hints, 0);
  assert.equal(s.question.id, "boundaries");
  assert.deepEqual(s.messages, []);
});

test("connection diagnostics expose only a safe category", async () => {
  process.env.GEMINI_API_KEY = "test-only-key";
  const result = await health(async () => {
    throw Object.assign(new Error("private network configuration"), {
      cause: { code: "EPERM" },
    });
  });
  assert.equal(result.connectionIssue, "access_denied");
  assert.match(result.message, /regular terminal/);
  assert.doesNotMatch(JSON.stringify(result), /private network configuration/);
});

test("an invalid Gemini key is distinguished from malformed request configuration", async () => {
  process.env.GEMINI_API_KEY = "test-only-key";
  const result = await health(async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        message: "API key not valid. secret details",
        details: [{ reason: "API_KEY_INVALID" }],
      },
    }),
  }));
  assert.equal(result.status, "authentication_failed");
  assert.doesNotMatch(JSON.stringify(result), /secret details/);
});
