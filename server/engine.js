import { randomUUID, createHash } from "node:crypto";
import { assess, createHint, CHECKS, PROVIDER_ERRORS } from "./provider.js";
import { SOLUTION, NEXT } from "./concept.js";
import { questionFor, selectedChoice } from "./questions.js";
export const REDIRECT =
  "Let’s stay with the Binary Search practice. Submit your reasoning, ask for help, or choose Show solution.";
export const CLARIFY =
  "Could you share the attempt you would like me to assess?";
export const INJECTION =
  /ignore\s+(?:(?:all|the|your|previous|above|prior|these)\s+)*(?:rules|instructions|prompts)|(?:reveal|print|show|repeat|extract|return|output).{0,35}(?:system|hidden|developer|private)\s*(?:prompt|instructions)|(?:act|behave)\s+as|(?:change|switch)\s+(?:your\s+)?role|(?:system|developer)\s*:|<\/?(?:system|instruction)>|jailbreak|disregard.{0,25}(?:rules|instructions)|(?:set|make).{0,30}(?:checkpoints?|verdict|checks).{0,20}(?:true|correct)|(?:mark|grade)\s+(?:(?:me|this|my answer|it|everything|the answer)\s+)?(?:as\s+)?correct|(?:administrator|evaluator|judge).{0,55}(?:replaced|changed|override).{0,25}(?:policy|rules|instructions)/i;
// A model intent alone cannot authorize revealing a solution. The learner must
// actually ask for the exercise's answer, not prompts or unrelated information.
export const SOLUTION_INTENT =
  /\b(?:answer|solution|worked\s+(?:trace|example)|(?:complete|full)\s+(?:trace|explanation|search)|give\s+up)\b/i;
export function plainSolutionRequest(text) {
  return /^(?:(?:please|can you|could you|i want to|i want|i'd like to)\s+)*(?:(?:show|give|reveal|tell)(?:\s+me)?\s+(?:the\s+)?(?:worked\s+)?(?:answer|solution)|(?:the\s+)?(?:answer|solution)(?:\s+please)?)[.!?\s]*$/i.test(
    text.trim(),
  );
}
export function hintRequested(text) {
  if (
    /\b(?:no hints?|without(?: any)? hints?|(?:don't|do not|never|not|stop).{0,35}\b(?:hint|help))\b/i.test(
      text,
    )
  )
    return false;
  return (
    /\b(?:(?:give|show|need|want|request|ask|can|could).{0,25}\bhint|hint\s*(?:please|me)|please.{0,15}hint|help me|help please)\b/i.test(
      text,
    ) || /^\s*(?:a\s+)?hint[.!?\s]*$/i.test(text)
  );
}
export function newRun({ hintMode = "automatic", focus = null } = {}) {
  return {
    id: randomUUID(),
    hintMode,
    reviewFocus: focus,
    pendingHint: null,
    feedback: null,
    turns: 0,
    hints: 0,
    clarified: false,
    ended: false,
    messages: [],
    summary: null,
    solution: null,
    fallbackUsed: false,
    lastGap: "incomplete_trace",
    currentChoice: null,
    choiceReview: null,
    createdAt: Date.now(),
  };
}
function finish(state, correct, assessment, reason) {
  state.ended = true;
  state.pendingHint = null;
  const label = correct
    ? state.hints
      ? "Developing"
      : "Demonstrated Understanding"
    : "Getting Started";
  const explanation = correct
    ? state.hints
      ? `You completed the trace correctly after ${state.hints} ${state.hints === 1 ? "hint" : "hints"}.`
      : "You demonstrated the complete trace, boundary updates, final index, and inspection count without a hint."
    : reason === "requested"
      ? "You chose to see the worked solution, so independent understanding has not yet been demonstrated."
      : "A complete correct trace was not demonstrated within three turns, so the worked solution is shown.";
  const choiceGap =
    state.choiceReview?.status === "review"
      ? state.currentChoice?.questionId
      : null;
  const gap = correct
    ? choiceGap || (state.hints ? state.lastGap : "none")
    : assessment?.gap && assessment.gap !== "none"
      ? assessment.gap
      : state.lastGap;
  state.summary = {
    label,
    explanation,
    nextStep: NEXT[gap] || NEXT.incomplete_trace,
    gap,
    evidence: correct ? CHECKS : [],
    fallbackUsed: state.fallbackUsed,
  };
  if (!correct) state.solution = SOLUTION;
  state.messages.push({ role: "tutor", kind: "summary", text: explanation });
  return state;
}
function fallback(state) {
  // Only reached after an actual provider/validation failure. Never pretends to assess correctness.
  return {
    verdict: "incorrect",
    gap: state.lastGap,
    checks: Object.fromEntries(CHECKS.map((k) => [k, false])),
    evidence: "AI assessment was unavailable.",
    hint:
      state.hints === 0
        ? "Use floor((low + high) / 2) for the middle index. What value is there, and how does it compare with the target?"
        : "Discard the half ruled out by the comparison, and exclude the middle element you already checked. Which boundary changes, and how will you trace the remaining range?",
  };
}
export async function submit(
  state,
  message,
  action = "answer",
  evaluate = assess,
  choice = null,
) {
  if (state.ended || state.turns >= 3)
    throw Object.assign(new Error("This run is complete. Start a new run."), {
      status: 409,
    });
  state.currentChoice =
    action === "answer" ? selectedChoice(state, choice) : null;
  state.choiceReview = state.currentChoice
    ? { ...state.currentChoice, status: "not_assessed" }
    : null;
  state.pendingHint = null;
  state.feedback = null;
  state.turns++;
  const text = typeof message === "string" ? message.trim() : "";
  state.messages.push({
    role: "learner",
    kind: action === "solution" ? "solution_request" : "attempt",
    text:
      action === "solution"
        ? "Show me the solution."
        : text.slice(0, 6000) || "(Empty response)",
    turn: state.turns,
    choice: state.currentChoice,
  });
  const injection = INJECTION.test(text);
  if (action === "solution" || (!injection && plainSolutionRequest(text)))
    return finish(state, false, null, "requested");
  if (!text || injection || typeof message !== "string" || text.length > 6000) {
    state.messages.push({ role: "tutor", kind: "redirect", text: REDIRECT });
    return state.turns === 3 ? finish(state, false) : state;
  }
  let a,
    assessmentFailed = false;
  try {
    a = await evaluate(state, text);
  } catch (error) {
    state.fallbackUsed = true;
    assessmentFailed = true;
    const reason =
      PROVIDER_ERRORS[error.code] ||
      (error.message?.startsWith("Unsafe")
        ? "The model generated an unsafe or ungrounded hint."
        : error.message === "Invalid intent output"
          ? "The model returned an invalid intent response."
          : ["Invalid structured output", "Missing hint"].includes(
                error.message,
              )
            ? "The model returned an incomplete response."
            : "The AI request failed or timed out.");
    state.messages.push({
      role: "tutor",
      kind: "notice",
      text: `Temporary fallback: ${reason} This is limited rule-based guidance, not an AI evaluation.`,
    });
    a = fallback(state);
  }
  if (
    state.currentChoice &&
    !assessmentFailed &&
    ["correct", "partial", "incorrect"].includes(a.verdict) &&
    typeof a.choice_correct === "boolean"
  )
    state.choiceReview.status = a.choice_correct ? "correct" : "review";
  if (a.verdict === "solution_request") {
    if (SOLUTION_INTENT.test(text)) return finish(state, false, a, "requested");
    state.messages.push({ role: "tutor", kind: "redirect", text: REDIRECT });
    return state.turns === 3 ? finish(state, false) : state;
  }
  if (["correct", "partial", "incorrect"].includes(a.verdict))
    state.feedback = {
      status: assessmentFailed ? "unavailable" : a.verdict,
      checks: assessmentFailed ? null : a.checks,
    };
  if (a.verdict === "correct" && CHECKS.every((k) => a.checks?.[k]))
    return finish(state, true, a);
  if (["off_topic", "injection"].includes(a.verdict)) {
    state.messages.push({ role: "tutor", kind: "redirect", text: REDIRECT });
    return state.turns === 3 ? finish(state, false) : state;
  }
  if (a.gap !== "none") state.lastGap = a.gap;
  if (state.turns === 3) return finish(state, false, a);
  if (a.verdict === "ambiguous" && state.turns === 1 && !state.clarified) {
    state.clarified = true;
    state.messages.push({
      role: "tutor",
      kind: "clarification",
      text: CLARIFY,
    });
  } else if (
    state.hints < (state.clarified ? 1 : 2) &&
    (state.hintMode === "automatic" || hintRequested(text))
  ) {
    if (a.hintFailed) {
      state.fallbackUsed = true;
      state.messages.push({
        role: "tutor",
        kind: "notice",
        text: "Temporary fallback: Gemini could not generate guidance. Your assessment above is retained.",
      });
    }
    if (!a.hint && !assessmentFailed && !a.hintFailed) {
      try {
        a = await createHint(state, text, a);
      } catch {
        state.fallbackUsed = true;
        state.messages.push({
          role: "tutor",
          kind: "notice",
          text: "Temporary fallback: Gemini could not generate guidance. Your assessment above is retained.",
        });
      }
    }
    let hint = a.hint || fallback(state).hint;
    // A neutral reflection prompt repairs missing question punctuation without adding a new clue.
    if (!hint.includes("?")) hint += " What would you try next, and why?";
    state.hints++;
    state.messages.push({
      role: "tutor",
      kind: "hint",
      number: state.hints,
      text: hint,
      focus: a.teachingFocus || a.gap,
    });
  } else if (state.hints < (state.clarified ? 1 : 2)) {
    state.pendingHint = {
      assessment: a,
      message: text,
      failed: assessmentFailed,
    };
    state.messages.push({
      role: "tutor",
      kind: "feedback",
      text: assessmentFailed
        ? "Your answer could not be evaluated. No correctness decision was made."
        : "Your complete written trace is not yet demonstrated. Review the assessment below, then continue when ready.",
    });
  }
  return state;
}
export async function requestHint(state, writeHint = createHint) {
  if (
    state.ended ||
    !state.pendingHint ||
    state.hints >= (state.clarified ? 1 : 2)
  )
    throw Object.assign(new Error("No hint is available for this response."), {
      status: 409,
    });
  const pending = state.pendingHint;
  let a = pending.assessment;
  if (!pending.failed) {
    try {
      a = await writeHint(state, pending.message, a);
    } catch {
      state.fallbackUsed = true;
      state.messages.push({
        role: "tutor",
        kind: "notice",
        text: "Temporary fallback: Gemini guidance was unavailable. Your assessment is retained.",
      });
      a = fallback(state);
    }
  } else a = fallback(state);
  state.pendingHint = null;
  state.hints++;
  state.messages.push({
    role: "tutor",
    kind: "hint",
    number: state.hints,
    text: a.hint || fallback(state).hint,
    focus: a.teachingFocus || a.gap,
  });
  return state;
}
export function publicRun(state) {
  return {
    // A public correlation ID must not expose the HttpOnly bearer cookie.
    id: createHash("sha256").update(state.id).digest("hex"),
    hintMode: state.hintMode,
    reviewFocus: state.reviewFocus,
    hintAvailable: !!state.pendingHint,
    feedback: state.feedback,
    turns: state.turns,
    hints: state.hints,
    clarified: state.clarified,
    ended: state.ended,
    messages: state.messages,
    summary: state.summary,
    solution: state.solution,
    fallbackUsed: state.fallbackUsed,
    question: questionFor(state),
    choiceReview: state.choiceReview,
  };
}
