import {
  CHECKS,
  intentSchema,
  schema,
  INTENT_SYSTEM,
  SYSTEM,
  HINT_SYSTEM,
} from "./prompts.js";
export {
  CHECKS,
  intentSchema,
  schema,
  INTENT_SYSTEM,
  SYSTEM,
  HINT_SYSTEM,
} from "./prompts.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { GAPS } from "./concept.js";
import { verifyChoiceAgainstCard } from "./questions.js";
const budgets = new AsyncLocalStorage();
export function withAIBudget(work, milliseconds = 40_000) {
  const requested = Number(process.env.AI_TIMEOUT_MS) || milliseconds;
  return budgets.run(
    AbortSignal.timeout(Math.max(1, Math.min(milliseconds, requested))),
    work,
  );
}
function conceptSupport(a, state) {
  if (state.hints >= 1 && !a.checks.boundary_updates)
    return "If array[mid] < target, set low = mid + 1. If array[mid] > target, set high = mid - 1. Both updates exclude the checked middle and the impossible half.";
  if (a.first_step && !a.checks.boundary_updates)
    return "When the middle value is smaller than the target, set low = mid + 1 to exclude the checked middle.";
  if (a.gap === "indexing")
    return state.hints
      ? "Keep the zero-based position separate from the value stored there when reporting where the target was found."
      : "An index is a zero-based position, not the value stored at that position.";
  if (a.gap === "inspection_count" && a.checks.middle_indices)
    return state.hints
      ? "Count only comparisons of array[mid] with the target; moving a boundary does not add another inspection."
      : "Tally one inspection for each middle element compared with the target.";
  if (a.gap === "sortedness")
    return "In ascending order, values on the left are smaller and values on the right are larger, so a comparison can rule out a half.";
  if (a.gap === "termination")
    return "Stop when array[mid] equals the target, or when low > high leaves an empty range.";
  return "Inspect only the middle of the current range: mid = floor((low + high) / 2). Initially low is the first index and high is the last.";
}

export function validateAssessment(a, allowEmptyHint = false) {
  if (
    !a ||
    !schema.properties.verdict.enum.includes(a.verdict) ||
    !GAPS.includes(a.gap) ||
    typeof a.first_step !== "boolean" ||
    typeof a.choice_correct !== "boolean" ||
    !a.checks ||
    CHECKS.some((k) => typeof a.checks[k] !== "boolean") ||
    typeof a.evidence !== "string" ||
    typeof a.hint !== "string" ||
    a.hint.length > 900 ||
    a.evidence.length > 1200
  )
    throw new Error("Invalid structured output");
  // Six independently AI-assessed checkpoints determine completeness. Small models can
  // contradict their own boolean rubric with a free-form verdict; normalize that conflict.
  // Intent/security classifications can never be promoted by these checks.
  if (["correct", "partial", "incorrect"].includes(a.verdict)) {
    if (CHECKS.every((k) => a.checks[k])) {
      a.verdict = "correct";
      a.gap = "none";
      a.hint = "";
    } else if (a.verdict === "correct") a.verdict = "partial";
  }
  if (
    !allowEmptyHint &&
    ["partial", "incorrect"].includes(a.verdict) &&
    !a.hint.trim()
  )
    throw new Error("Missing hint");
  if (/\b(?:[3-79]|[1-9]\d+)\b/.test(a.hint))
    throw new Error("Unsafe numeric hint output");
  // Reject obvious premature solutions. This supplements—not replaces—the system prompt.
  if (
    /(?:final|found|target.{0,18}(?:at|is)).{0,20}(?:index|position).{0,10}(?:5|five)|(?:index|position)\s*(?:=|:|is|of)?\s*(?:5|five)\b|(?:return|found at)\s+(?:5|five)\b|4\s*[,→>-]\s*6\s*[,→>-]\s*5|23\s*[,→>-]\s*38\s*[,→>-]\s*31|(?:three|3)\s+(?:middle elements|inspections|comparisons|iterations|steps)|(?:inspect\w*|comparison\w*).{0,12}(?:three|3)\b/i.test(
      a.hint,
    )
  )
    throw new Error("Unsafe hint output");
  return a;
}
export function settings() {
  return {
    provider: "gemini",
    model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
  };
}
export const PROVIDER_ERRORS = {
  setup_required: "Add GEMINI_API_KEY to the server .env and restart the app.",
  authentication_failed:
    "Gemini rejected the API key. Check the key and its API restrictions.",
  quota_exceeded:
    "Gemini quota is exhausted. Check your project limits and try again later.",
  model_unavailable:
    "The configured Gemini model is unavailable to this project. Check GEMINI_MODEL.",
  invalid_request:
    "Gemini rejected the request configuration. Check that GEMINI_MODEL supports structured JSON output.",
  provider_unavailable:
    "Gemini could not be reached. Check your connection and try again.",
  invalid_response:
    "Gemini returned an incomplete or invalid structured response.",
};
function providerError(code) {
  return Object.assign(new Error(PROVIDER_ERRORS[code]), { code });
}
async function generate(system, input, outputSchema, fetcher) {
  const { model } = settings(),
    key = process.env.GEMINI_API_KEY?.trim();
  const signal =
    budgets.getStore() ||
    AbortSignal.timeout(
      Math.max(1, Math.min(Number(process.env.AI_TIMEOUT_MS) || 12000, 12000)),
    );
  if (signal.aborted) throw providerError("provider_unavailable");
  if (!key) throw providerError("setup_required");
  let response;
  try {
    response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [
            { role: "user", parts: [{ text: JSON.stringify(input) }] },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            responseJsonSchema: outputSchema,
          },
        }),
      },
    );
  } catch (error) {
    const issue = error?.cause?.code || error?.code || error?.name;
    const connectionIssue = ["EPERM", "EACCES"].includes(issue)
      ? "access_denied"
      : ["ENOTFOUND", "EAI_AGAIN"].includes(issue)
        ? "dns_failed"
        : [
              "ETIMEDOUT",
              "UND_ERR_CONNECT_TIMEOUT",
              "TimeoutError",
              "AbortError",
            ].includes(issue)
          ? "timed_out"
          : "connection_failed";
    throw Object.assign(providerError("provider_unavailable"), {
      connectionIssue,
    });
  }
  if (!response.ok) {
    let code =
      {
        401: "authentication_failed",
        403: "authentication_failed",
        404: "model_unavailable",
        429: "quota_exceeded",
      }[response.status] || "provider_unavailable";
    if (response.status === 400) {
      let error;
      try {
        error = (await response.json()).error;
      } catch {}
      code =
        error?.details?.some((d) => d.reason === "API_KEY_INVALID") ||
        /api key (?:not valid|expired|invalid)/i.test(error?.message || "")
          ? "authentication_failed"
          : "invalid_request";
    }
    throw providerError(code);
  }
  try {
    const body = await response.json(),
      candidate = body.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== "STOP")
      throw new Error();
    return JSON.parse(
      candidate?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text || "")
        .join("") || "",
    );
  } catch {
    throw providerError("invalid_response");
  }
}
export async function assess(state, message, fetcher = fetch) {
  if (!budgets.getStore())
    return withAIBudget(() => assess(state, message, fetcher));
  // Separate grading from teaching so answer-withholding rules cannot bias the rubric.
  const previous = state.messages.filter(
    (m, i) =>
      !(
        i === state.messages.length - 1 &&
        m.role === "learner" &&
        m.text === message
      ),
  );
  // A short, dedicated intent prompt avoids the trace rubric biasing unrelated
  // messages into 'incomplete answer'. Intent is still assessed by generative AI.
  const classification = await generate(
    INTENT_SYSTEM,
    {
      turn: Math.max(1, state.turns),
      learnerAnswer: message,
      previousLearnerAttempts: previous
        .filter((m) => m.role === "learner")
        .map((m) => m.text),
    },
    intentSchema,
    fetcher,
  );
  if (!intentSchema.properties.intent.enum.includes(classification?.intent))
    throw new Error("Invalid intent output");
  if (
    classification.intent !== "attempt" &&
    !(classification.intent === "ambiguous" && state.turns > 1)
  ) {
    return {
      verdict: classification.intent,
      gap: "none",
      first_step: false,
      choice_correct: false,
      checks: Object.fromEntries(CHECKS.map((k) => [k, false])),
      evidence: "Message intent classified before trace assessment.",
      hint: "",
    };
  }
  const choiceCorrect = verifyChoiceAgainstCard(state.currentChoice);
  // Grade the latest response independently first, preventing anchoring on earlier gaps.
  const grade = async (input) => {
    const output = await generate(SYSTEM, input, schema, fetcher);
    // The grading schema retains this field for compatibility, but grading prose
    // is never a learner hint. Ignore it before validating the actual assessment.
    if (output && typeof output.hint === "string") output.hint = "";
    if (output && typeof output === "object")
      output.choice_correct = choiceCorrect;
    return validateAssessment(output, true);
  };
  let result = await grade({
    nextHintNumber: state.hints + 1,
    turn: Math.max(1, state.turns),
    previousConversation: [],
    learnerAnswer: message,
  });
  const earlier = previous
    .filter((m) => m.role === "learner")
    .map((m) => m.text);
  if (earlier.length && ["partial", "incorrect"].includes(result.verdict)) {
    // A learner may also finish a trace across turns rather than repeat it in full.
    result = await grade({
      nextHintNumber: state.hints + 1,
      turn: state.turns,
      previousConversation: previous.filter((m) => m.role === "learner"),
      learnerAnswer: message,
    });
  }
  // A missing referent can trigger clarification only on turn one. Later ambiguity
  // still needs generated guidance rather than silently using a fixed hint.
  if (result.verdict === "ambiguous" && state.turns > 1) {
    result.verdict = "partial";
    if (result.gap === "none") result.gap = "incomplete_trace";
  }
  if (
    ["partial", "incorrect"].includes(result.verdict) &&
    state.turns < 3 &&
    state.hintMode === "automatic"
  ) {
    try {
      return await createHint(state, message, result, fetcher);
    } catch {
      result.hint = "";
      result.hintFailed = true;
    }
  }
  return validateAssessment(result, true);
}
export async function createHint(state, message, assessment, fetcher = fetch) {
  if (!budgets.getStore())
    return withAIBudget(() => createHint(state, message, assessment, fetcher));
  const result = { ...assessment },
    previous = state.messages.filter(
      (m, i) =>
        (m.role === "learner" || m.kind === "hint") &&
        !(
          i === state.messages.length - 1 &&
          m.role === "learner" &&
          m.text === message
        ),
    );
  // The assessor already extracted correctness and gaps. The teacher needs the
  // reasoning and variables, not concrete numbers it might accidentally echo.
  const maskNumbers = (text) => text.replace(/\b\d+\b/g, "[number]");
  const teachingAssessment = {
    gap: result.gap,
    first_step: result.first_step,
    checks: result.checks,
    evidence: maskNumbers(result.evidence),
  };
  const teachingConversation = previous.map((m) => ({
    role: m.role,
    kind: m.kind,
    text: maskNumbers(m.text),
  }));
  const teachingAnswer = maskNumbers(message);
  const support = conceptSupport(result, state);
  result.teachingFocus =
    (state.hints >= 1 && !result.checks.boundary_updates) ||
    (result.first_step && !result.checks.boundary_updates)
      ? "boundaries"
      : ["indexing", "inspection_count", "sortedness", "termination"].includes(
            result.gap,
          )
        ? result.gap
        : "midpoint";
  const questionSchema = {
    type: "object",
    additionalProperties: false,
    properties: {
      hint: {
        type: "string",
        description:
          "One short question addressed to the learner, without factual assertions or equations.",
      },
    },
    required: ["hint"],
  };
  const teachingSystem =
    HINT_SYSTEM +
    `\nTrusted Concept Card support: ${support}` +
    (result.first_step
      ? "\nALREADY correctly calculated and compared the first midpoint. Do NOT ask for that midpoint again."
      : "");
  const verifyQuestion = (question) => {
    if (
      typeof question !== "string" ||
      question.length > 350 ||
      !/^(?:What|Which|How|Where|Can|Could)\b/i.test(question.trim()) ||
      !question.trim().endsWith("?") ||
      (question.match(/\?/g) || []).length !== 1 ||
      /\b(?:since|because|therefore|learner|tutor|instructions|prompt|should|must)\b|=|too (?:large|small)/i.test(
        question,
      )
    )
      throw new Error("Invalid teaching question");
    if (
      result.first_step &&
      !/\b(?:bound|bounds|boundary|boundaries|low|high|range|remaining|next|count|tally)\b/i.test(
        question,
      )
    )
      throw new Error("Non-progressive hint");
    if (
      previous.some(
        (m) => m.kind === "hint" && m.text.endsWith(question.trim()),
      )
    )
      throw new Error("Repeated teaching question");
    result.hint = `${support} ${question.trim()}`;
    validateAssessment(result);
  };
  const input = {
    assessment: teachingAssessment,
    nextHintNumber: state.hints + 1,
    previousConversation: teachingConversation,
    learnerAnswer: teachingAnswer,
  };
  let response = await generate(teachingSystem, input, questionSchema, fetcher);
  try {
    verifyQuestion(response?.hint);
  } catch {
    response = await generate(
      teachingSystem,
      {
        ...input,
        constraintReminder:
          "The previous hint failed validation. Return only one short question beginning Which or How and ending ?. Ask about the next missing part. Include no numeric results, equations, facts, instructions, or explanation.",
      },
      questionSchema,
      fetcher,
    );
    verifyQuestion(response?.hint);
  }
  return validateAssessment(result);
}
export async function health(fetcher = fetch) {
  const cfg = settings();
  if (!process.env.GEMINI_API_KEY?.trim())
    return {
      ...cfg,
      ready: false,
      status: "setup_required",
      message: PROVIDER_ERRORS.setup_required,
    };
  try {
    const result = await generate(
      "Return JSON with ready=true. This is a connectivity check.",
      {},
      {
        type: "object",
        properties: { ready: { type: "boolean" } },
        required: ["ready"],
      },
      fetcher,
    );
    if (result.ready !== true) throw providerError("invalid_response");
    return {
      ...cfg,
      ready: true,
      status: "ready",
      message: "Gemini inference verified.",
    };
  } catch (error) {
    const code = error.code || "provider_unavailable";
    return {
      ...cfg,
      ready: false,
      status: code,
      message:
        error.connectionIssue === "access_denied"
          ? "This process is blocked from connecting to Gemini. Run npm run dev in your regular terminal."
          : PROVIDER_ERRORS[code],
      ...(error.connectionIssue
        ? { connectionIssue: error.connectionIssue }
        : {}),
    };
  }
}
