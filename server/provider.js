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
const VALID_VERDICTS = new Set(schema.properties.verdict.enum);
const VALID_GAPS = new Set(GAPS);
const VALID_INTENTS = new Set(intentSchema.properties.intent.enum);
const EMPTY_CHECKS = Object.freeze(
  Object.fromEntries(CHECKS.map((k) => [k, false])),
);
const GRADED_VERDICTS = new Set(["correct", "partial", "incorrect"]);
const SPECIALIZED_GAPS = new Set([
  "indexing",
  "inspection_count",
  "sortedness",
  "termination",
]);

const NUMERAL_RE = /\b\d+\b/g;
const UNSAFE_NUMERIC_RE = /\b(?:[3-79]|[1-9]\d+)\b/;
const UNSAFE_SOLUTION_RE =
  /(?:final|found|target.{0,18}(?:at|is)).{0,20}(?:index|position).{0,10}(?:5|five)|(?:index|position)\s*(?:=|:|is|of)?\s*(?:5|five)\b|(?:return|found at)\s+(?:5|five)\b|4\s*[,→>-]\s*6\s*[,→>-]\s*5|23\s*[,→>-]\s*38\s*[,→>-]\s*31|(?:three|3)\s+(?:middle elements|inspections|comparisons|iterations|steps)|(?:inspect\w*|comparison\w*).{0,12}(?:three|3)\b/i;
const QUESTION_START_RE = /^(?:What|Which|How|Where|Can|Could)\b/i;
const QUESTION_BLOCKED_RE =
  /\b(?:since|because|therefore|learner|tutor|instructions|prompt|should|must)\b|=|too (?:large|small)/i;
const PROGRESSIVE_HINT_RE =
  /\b(?:bound|bounds|boundary|boundaries|low|high|range|remaining|next|count|tally)\b/i;

const QUESTION_SCHEMA = Object.freeze({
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
});
const HEALTH_SCHEMA = Object.freeze({
  type: "object",
  properties: { ready: { type: "boolean" } },
  required: ["ready"],
});
const STATUS_ERROR_CODES = Object.freeze({
  401: "authentication_failed",
  403: "authentication_failed",
  404: "model_unavailable",
  429: "quota_exceeded",
});
const CONNECTION_ISSUES = Object.freeze({
  EPERM: "access_denied",
  EACCES: "access_denied",
  ENOTFOUND: "dns_failed",
  EAI_AGAIN: "dns_failed",
  ETIMEDOUT: "timed_out",
  UND_ERR_CONNECT_TIMEOUT: "timed_out",
  TimeoutError: "timed_out",
  AbortError: "timed_out",
});

const emptyChecks = () => ({ ...EMPTY_CHECKS });
const maskNumbers = (text) => text.replace(NUMERAL_RE, "[number]");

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
    !VALID_VERDICTS.has(a.verdict) ||
    !VALID_GAPS.has(a.gap) ||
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
  if (GRADED_VERDICTS.has(a.verdict)) {
    if (CHECKS.every((k) => a.checks[k])) {
      a.verdict = "correct";
      a.gap = "none";
      a.hint = "";
    } else if (a.verdict === "correct") a.verdict = "partial";
  }
  if (
    !allowEmptyHint &&
    GRADED_VERDICTS.has(a.verdict) &&
    a.verdict !== "correct" &&
    !a.hint.trim()
  )
    throw new Error("Missing hint");
  if (UNSAFE_NUMERIC_RE.test(a.hint))
    throw new Error("Unsafe numeric hint output");
  // Reject obvious premature solutions. This supplements—not replaces—the system prompt.
  if (UNSAFE_SOLUTION_RE.test(a.hint)) throw new Error("Unsafe hint output");
  return a;
}

export function settings() {
  return {
    provider: "gemini",
    model: process.env.GEMINI_MODEL || "gemini-3.1-flash-lite",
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

async function classifyHttpError(response) {
  if (response.status !== 400)
    return STATUS_ERROR_CODES[response.status] || "provider_unavailable";
  let error;
  try {
    error = (await response.json()).error;
  } catch {}
  return error?.details?.some((d) => d.reason === "API_KEY_INVALID") ||
    /api key (?:not valid|expired|invalid)/i.test(error?.message || "")
    ? "authentication_failed"
    : "invalid_request";
}

function extractCandidateText(candidate) {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return "";
  let text = "";
  for (const part of parts) {
    if (!part.thought && part.text) text += part.text;
  }
  return text;
}

async function generate(system, input, outputSchema, fetcher) {
  const { model } = settings(),
    key = process.env.GEMINI_API_KEY?.trim();
  const signal =
    budgets.getStore() ||
    AbortSignal.timeout(
      Math.max(1, Math.min(Number(process.env.AI_TIMEOUT_MS) || 20000, 20000)),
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
    throw Object.assign(providerError("provider_unavailable"), {
      connectionIssue: CONNECTION_ISSUES[issue] || "connection_failed",
    });
  }
  if (!response.ok) throw providerError(await classifyHttpError(response));
  try {
    const body = await response.json(),
      candidate = body.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== "STOP")
      throw new Error();
    return JSON.parse(extractCandidateText(candidate));
  } catch {
    throw providerError("invalid_response");
  }
}

function collectEarlierLearners(messages, currentMessage) {
  const lastIndex = messages.length - 1;
  const learners = [];
  const texts = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role !== "learner") continue;
    if (i === lastIndex && m.text === currentMessage) continue;
    learners.push(m);
    texts.push(m.text);
  }
  return { learners, texts };
}

export async function assess(state, message, fetcher = fetch) {
  if (!budgets.getStore())
    return withAIBudget(() => assess(state, message, fetcher));
  const { learners: earlierLearners, texts: earlierTexts } =
    collectEarlierLearners(state.messages, message);
  // A short, dedicated intent prompt avoids the trace rubric biasing unrelated
  // messages into 'incomplete answer'. Intent is still assessed by generative AI.
  const classification = await generate(
    INTENT_SYSTEM,
    {
      turn: Math.max(1, state.turns),
      learnerAnswer: message,
      previousLearnerAttempts: earlierTexts,
    },
    intentSchema,
    fetcher,
  );
  if (!VALID_INTENTS.has(classification?.intent))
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
      checks: emptyChecks(),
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
  if (
    earlierTexts.length &&
    (result.verdict === "partial" || result.verdict === "incorrect")
  ) {
    // A learner may also finish a trace across turns rather than repeat it in full.
    result = await grade({
      nextHintNumber: state.hints + 1,
      turn: state.turns,
      previousConversation: earlierLearners,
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
    (result.verdict === "partial" || result.verdict === "incorrect") &&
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

function selectTeachingFocus(result, state) {
  if (
    (state.hints >= 1 && !result.checks.boundary_updates) ||
    (result.first_step && !result.checks.boundary_updates)
  )
    return "boundaries";
  return SPECIALIZED_GAPS.has(result.gap) ? result.gap : "midpoint";
}

function collectTeachingContext(messages, currentMessage) {
  const lastIndex = messages.length - 1;
  const conversation = [];
  const previousHintTexts = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role !== "learner" && m.kind !== "hint") continue;
    if (i === lastIndex && m.role === "learner" && m.text === currentMessage)
      continue;
    conversation.push({
      role: m.role,
      kind: m.kind,
      text: maskNumbers(m.text),
    });
    if (m.kind === "hint") previousHintTexts.push(m.text);
  }
  return { conversation, previousHintTexts };
}

function verifyTeachingQuestion(question, result, support, previousHintTexts) {
  if (typeof question !== "string" || question.length > 350)
    throw new Error("Invalid teaching question");
  const trimmed = question.trim();
  if (
    !QUESTION_START_RE.test(trimmed) ||
    !trimmed.endsWith("?") ||
    trimmed.indexOf("?") !== trimmed.length - 1 ||
    QUESTION_BLOCKED_RE.test(trimmed)
  )
    throw new Error("Invalid teaching question");
  if (result.first_step && !PROGRESSIVE_HINT_RE.test(trimmed))
    throw new Error("Non-progressive hint");
  if (previousHintTexts.some((text) => text.endsWith(trimmed)))
    throw new Error("Repeated teaching question");
  result.hint = `${support} ${trimmed}`;
  validateAssessment(result);
}

export async function createHint(state, message, assessment, fetcher = fetch) {
  if (!budgets.getStore())
    return withAIBudget(() => createHint(state, message, assessment, fetcher));
  const result = { ...assessment };
  const { conversation, previousHintTexts } = collectTeachingContext(
    state.messages,
    message,
  );
  // The assessor already extracted correctness and gaps. The teacher needs the
  // reasoning and variables, not concrete numbers it might accidentally echo.
  const teachingAssessment = {
    gap: result.gap,
    first_step: result.first_step,
    checks: result.checks,
    evidence: maskNumbers(result.evidence),
  };
  const support = conceptSupport(result, state);
  result.teachingFocus = selectTeachingFocus(result, state);
  const teachingSystem =
    HINT_SYSTEM +
    `\nTrusted Concept Card support: ${support}` +
    (result.first_step
      ? "\nALREADY correctly calculated and compared the first midpoint. Do NOT ask for that midpoint again."
      : "");
  const input = {
    assessment: teachingAssessment,
    nextHintNumber: state.hints + 1,
    previousConversation: conversation,
    learnerAnswer: maskNumbers(message),
  };
  let response = await generate(
    teachingSystem,
    input,
    QUESTION_SCHEMA,
    fetcher,
  );
  try {
    verifyTeachingQuestion(response?.hint, result, support, previousHintTexts);
  } catch {
    response = await generate(
      teachingSystem,
      {
        ...input,
        constraintReminder:
          "The previous hint failed validation. Return only one short question beginning Which or How and ending ?. Ask about the next missing part. Include no numeric results, equations, facts, instructions, or explanation.",
      },
      QUESTION_SCHEMA,
      fetcher,
    );
    verifyTeachingQuestion(response?.hint, result, support, previousHintTexts);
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
      HEALTH_SCHEMA,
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
