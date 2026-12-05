import { esc, icon, values } from "./ui.js";

const PATH_NAMES = Object.freeze([
  "Learn the idea",
  "Explain your search",
  "Work on the gap",
  "One final attempt",
  "Your next discovery",
]);
const PATH_DESC = Object.freeze([
  "The Concept Card, brought to life",
  "One MCQ. Your own reasoning.",
  "A page shaped by your answer",
  "Apply what changed",
  "Reflect, then see what comes next",
]);
const DEFAULT_QUESTION = Object.freeze({
  id: "sortedness",
  title: "Check the foundation",
  prompt: "Which input fits the Binary Search Concept Card?",
  options: [
    "An ascending array with distinct values",
    "An array in any order",
    "Only an array containing the target",
    "Only an array with an even number of values",
  ],
});
const CHECK_LABELS = Object.freeze({
  initial_bounds: "Initial low and high",
  middle_indices: "Middle indices",
  middle_values: "Middle values",
  boundary_updates: "Boundary updates",
  final_index: "Final index",
  inspection_count: "Middle elements inspected",
});
const REVIEW_NOTES = Object.freeze({
  boundaries:
    "When array[mid] is smaller than the target, set low = mid + 1. When it is larger, set high = mid − 1. Exclude the checked middle.",
  indexing:
    "An index is a zero-based position. Keep the target value separate from its position.",
  inspection_count:
    "Count one inspection for each comparison of array[mid] with the target. Boundary moves are not extra inspections.",
  sortedness:
    "The card assumes ascending, distinct values. Sorted order lets one comparison rule out a half.",
  midpoint:
    "Inspect the middle of the current range using mid = floor((low + high) / 2).",
});

function renderNumberBlocks({
  symbols = false,
  mid = -1,
  low = 0,
  high = 8,
} = {}) {
  let cells = "";
  for (let i = 0; i < values.length; i++) {
    let pointer = "";
    if (i === low) pointer = "low";
    if (i === mid) pointer = pointer ? `${pointer} · mid` : "mid";
    if (i === high) pointer = pointer ? `${pointer} · high` : "high";
    const cellClass =
      i === mid ? " inspecting" : i < low || i > high ? " outside-range" : "";
    const cellValue = symbols ? (i === 4 ? "m" : "·") : values[i];
    const cellIndex = symbols ? "" : i;
    cells += `<div class="number-cell${cellClass}"><span class="cell-pointer">${pointer}</span><strong>${cellValue}</strong><span class="cell-index">${cellIndex}</span></div>`;
  }
  return `<div class="number-array ${symbols ? "symbol-array" : ""}" role="group" aria-label="${symbols ? "Symbolic search range" : "Array values and zero-based indices"}">${cells}</div>`;
}

const DEFAULT_BLOCKS_HTML = renderNumberBlocks();
const SYMBOLIC_BLOCKS_HTML = renderNumberBlocks({ symbols: true, mid: 4 });
const HOME_VIEW_HTML = `<section class="start-screen"><span class="eyebrow">A SMALL STEP. A NEW WAY TO THINK.</span><h1>Start learning<span class="title-dot">.</span></h1><p class="lead">Understand the idea. Try it yourself. Find your next step.</p><article class="course-card"><div class="course-cover" aria-hidden="true"><div class="cover-label">THE SEARCH LAB</div><div class="cover-blocks">${[3, 8, 12, "?", 23, 31, 38].map((n, i) => `<span class="tile tile-${i}">${n}</span>`).join("")}</div><div class="cover-range"><i></i><span>A smaller search, every step</span><i></i></div></div><div class="course-copy"><span class="course-kicker">YOUR FIRST LEARNING ADVENTURE</span><h2>Learn Binary Search</h2><p>Turn a sorted row of numbers into a search you can explain.</p><div class="course-tags"><span>Visual explanations</span><span>MCQ + written reasoning</span><span>Gemini feedback</span></div><button class="primary wide" id="start-learning">Start learning ${icon("arrow")}</button></div></article><p class="privacy-line">No account. No student profile. Anonymous session progress expires after one hour. Please do not include personal information. Answers are sent to Google Gemini for assessment.</p></section>`;
const PROBLEM_CARD_HTML = `<section class="problem-card" aria-label="Practice problem"><div class="problem-head"><span class="eyebrow">THE PRACTICE PROBLEM</span><span class="target-badge">TARGET <strong>31</strong></span></div>${DEFAULT_BLOCKS_HTML}<p>Explain how Binary Search locates <strong>31</strong> in this sorted, distinct array.</p><div class="requirements"><span>Initial low & high</span><span>Every mid & value</span><span>Boundary updates</span><span>Final index</span><span>Middle elements inspected</span></div></section>`;
const CONCEPT_PREFIX_HTML = `<section class="concept-layout" aria-label="Binary Search Concept Card"><div class="concept-reading"><span class="eyebrow">THE CONCEPT CARD · LINE BY LINE</span><h2>One comparison.<br><em>Half the possibilities.</em></h2><p class="objective">Your goal: explain Binary Search on a sorted array, trace its boundaries, and identify the target’s position.</p><ol class="concept-lines"><li><strong>Use a sorted collection.</strong><p>Binary Search finds an element in an ascending collection. This card assumes distinct values. Sorted order puts smaller values to the left and larger values to the right, so a comparison can rule out a half.</p></li><li><strong>Start at both ends.</strong><p>Set <code>low</code> to the first index and <code>high</code> to the last. Indexing starts at zero.</p></li><li><strong>Calculate the middle.</strong><p><code>mid = floor((low + high) / 2)</code>. Floor rounds down to a whole index.</p></li><li><strong>Compare the middle value.</strong><p>If <code>array[mid] = target</code>, the target has been found. Return the middle index.</p></li><li><strong>Keep the right half when the middle is smaller.</strong><p>Update <code>low = mid + 1</code>. The checked middle is excluded.</p></li><li><strong>Keep the left half when the middle is larger.</strong><p>Update <code>high = mid − 1</code>. The checked middle is excluded.</p></li><li><strong>Repeat while the range exists.</strong><p>Continue while <code>low ≤ high</code>. If <code>low > high</code>, the target is absent.</p></li></ol><div class="complexity-strip"><span>Each iteration removes approximately half the range.</span><strong>Time O(log n)</strong><strong>Iterative space O(1)</strong></div></div><div class="concept-visuals"><section class="visual-box"><span class="visual-label">01 / SEE THE POSITIONS</span><h3>A value has an address.</h3>${DEFAULT_BLOCKS_HTML}<p>The top boxes contain values. The numbers below are their zero-based indices.</p></section><section class="visual-box sand"><span class="visual-label">02 / BUILD THE MIDDLE</span><div class="formula-box"><span>mid</span><b>=</b><strong>⌊ (low + high) / 2 ⌋</strong></div><div class="boundary-boxes"><span>low<small>first index</small></span><i></i><span class="middle-bound">mid<small>middle index</small></span><i></i><span>high<small>last index</small></span></div></section>`;

function buildConceptNotes(half) {
  let tiles = "";
  for (let i = 0; i < 9; i++) {
    const midClass = i === 4 ? " mid-tile" : "";
    const outClass =
      (half === "right" && i <= 4) || (half === "left" && i >= 4)
        ? " ruled-out"
        : "";
    tiles += `<span class="symbol-tile${midClass}${outClass}">${i === 4 ? "mid" : "·"}</span>`;
  }
  return `${CONCEPT_PREFIX_HTML}<section class="visual-box blue"><span class="visual-label">03 / MOVE THE BOUNDARY</span><h3>Choose a comparison.</h3><div class="symbol-row">${tiles}</div><div class="comparison-buttons"><button data-half="right" aria-pressed="${half === "right"}">Middle is smaller<strong>low = mid + 1 →</strong></button><button data-half="left" aria-pressed="${half === "left"}">Middle is larger<strong>← high = mid − 1</strong></button></div><p>${half ? "The crossed boxes are ruled out. Keep searching in the remaining range." : "Try either comparison. Notice that the checked middle is excluded."}</p></section></div></section>`;
}

const CONCEPT_NOTES_BY_HALF = Object.freeze({
  none: buildConceptNotes(null),
  left: buildConceptNotes("left"),
  right: buildConceptNotes("right"),
});

const ADAPTIVE_VISUALS = Object.freeze({
  boundaries: `<div class="focus-visual"><div class="range-block">remaining range</div><div class="boundary-boxes"><span>low</span><i></i><span class="middle-bound">mid</span><i></i><span>high</span></div><div class="split-range"><div>smaller values</div><b>checked middle</b><div>larger values</div></div><p>Use the update rule in your hint to decide which range remains.</p></div>`,
  indexing: `<div class="focus-visual"><div class="address-block"><small>ARRAY VALUE</small><strong>array[index]</strong><span>stored at a zero-based position</span></div></div>`,
  inspection_count: `<div class="focus-visual"><div class="inspection-block">${icon("target")}<span>Compare array[mid]<strong>one inspection</strong></span></div></div>`,
  termination: `<div class="focus-visual"><div class="stop-block"><span>FOUND</span><strong>array[mid] = target</strong></div><div class="stop-block"><span>EMPTY RANGE</span><strong>low > high</strong></div></div>`,
  default: `<div class="focus-visual"><span class="visual-label">THE CURRENT SEARCH RANGE</span>${SYMBOLIC_BLOCKS_HTML}<div class="formula-box compact"><span>mid</span><b>=</b><strong>⌊ (low + high) / 2 ⌋</strong></div></div>`,
});

const CHECK_ENTRIES = Object.entries(CHECK_LABELS);

/** Pure templates: no DOM, network, timers, or writes to application state. */
export function createViews({
  run = null,
  busy = false,
  draft = "",
  choice = null,
  anim = 0,
  half = null,
  readDone = false,
  extensionDraft = "",
  health = {},
} = {}) {
  const active = !!run && !run.ended && run.turns > 0;
  function homeView() {
    return HOME_VIEW_HTML;
  }
  function pathView() {
    const current = run?.ended
      ? 4
      : run?.turns
        ? run.turns + 1
        : readDone
          ? 1
          : 0;
    return `<div class="map-intro"><span class="eyebrow">BINARY SEARCH · LEARNING MAP</span><h1>Start at the bottom.<br><em>Build your way up.</em></h1><p>Each answer decides where your learning goes next. A complete answer can take you straight to the finish.</p></div><section class="map-shell" aria-label="Learning map starting at the bottom"><div class="summit-label">${icon("flag")} UNDERSTAND IT. MAKE IT YOURS.</div><div class="map-scroll" id="map-scroll"><ol class="learning-trail">${PATH_NAMES.map(
      (n, i) => {
        const done = i < current;
        const available =
          i === 0
            ? !active
            : i === 1
              ? (readDone && !active) || current === 1
              : i === 4
                ? !!run?.ended
                : i === current;
        return `<li class="map-node node-${i} ${done ? "done" : ""} ${i === current ? "current" : ""}"><button class="level-button color-${i}" data-stage="${i}" ${available ? "" : "disabled"} aria-label="${i === 0 ? "Start" : `Level ${i}`} — ${n}">${done ? icon("check") : !available ? icon("lock") : i === 4 ? icon("flag") : i + 1}</button><div><span class="stage-label">${i === 0 ? "START HERE" : i === 4 ? "THE FINISH" : `STAGE 0${i}`}</span><h2>${n}</h2><p>${PATH_DESC[i]}</p>${i === current ? '<span class="current-label">YOUR NEXT STEP</span>' : ""}</div></li>`;
      },
    ).join(
      "",
    )}</ol></div><div class="map-rule">Three submissions per run · at most two hints · one clear next step</div></section>`;
  }
  function numberBlocks(opts) {
    return opts ? renderNumberBlocks(opts) : DEFAULT_BLOCKS_HTML;
  }
  function conceptNotes() {
    return CONCEPT_NOTES_BY_HALF[half] || CONCEPT_NOTES_BY_HALF.none;
  }
  function learnView() {
    return `<div class="lesson-heading"><span class="eyebrow">STAGE 01 · EXPLAIN FIRST, THEN TRY</span><h1>Let’s make it <em>click.</em></h1><p>Read the idea in small steps. Then answer one MCQ and explain the search in your own words.</p></div>${conceptNotes()}<div class="section-divider"><span>NOW PUT THE IDEA TO WORK</span></div>${run?.ended ? '<button class="primary" id="new-run">Start New Run</button>' : practiceView(true)}`;
  }
  function problemCard() {
    return PROBLEM_CARD_HTML;
  }
  function currentQuestion() {
    return run?.question || (!run?.turns ? DEFAULT_QUESTION : null);
  }
  function questionView() {
    const q = currentQuestion();
    return q
      ? `<fieldset class="mcq"><legend><span class="question-number">01</span><span>${esc(q.prompt)}</span></legend><div class="mcq-options">${q.options.map((o, i) => `<label class="mcq-option ${choice === i ? "chosen" : ""}"><input type="radio" name="choice" value="${i}" ${choice === i ? "checked" : ""} ${busy ? "disabled" : ""}><span class="option-letter">${String.fromCharCode(65 + i)}</span><span>${esc(o)}</span><span class="choice-check">${icon("check")}</span></label>`).join("")}</div><p class="field-note">Your selection and written reasoning are reviewed together. The complete written trace determines the required understanding label.</p></fieldset>`
      : "";
  }
  function adaptiveVisual(focus) {
    return ADAPTIVE_VISUALS[focus] || ADAPTIVE_VISUALS.default;
  }
  function adaptiveContent() {
    if (!run?.turns) return "";
    const messages = run.messages || [],
      lastIndex = messages.findLastIndex((m) => m.role === "learner");
    let latestHtml = "";
    let hint = null;
    let hasClarification = false;
    for (let i = lastIndex + 1; i < messages.length; i++) {
      const m = messages[i];
      if (m.kind === "summary") continue;
      latestHtml += messageView(m);
      if (!hint && m.kind === "hint") hint = m;
      if (m.kind === "clarification") hasClarification = true;
    }
    return `<section class="adaptive-card" aria-label="Your adaptive learning page"><div class="adaptive-label"><span class="lesson-dot"></span>${hint ? `YOUR NEXT LEARNING STEP · HINT ${hint.number}` : hasClarification ? "ONE NEUTRAL CLARIFICATION" : run.feedback ? "YOUR ANSWER REVIEW" : "LET’S RETURN TO THE PROBLEM"}</div>${latestHtml}${assessmentView()}${run.hintAvailable ? `<button class="secondary" type="button" id="request-hint" ${busy ? "disabled" : ""}>${busy ? "Preparing…" : "Ask for a hint"}</button>` : ""}${hint ? adaptiveVisual(hint.focus) : ""}${run.choiceReview ? `<div class="choice-review"><span>Previous MCQ</span><strong>${run.choiceReview.status === "correct" ? "Your choice matches the Concept Card" : run.choiceReview.status === "review" ? "Review your selected idea" : "Not assessed on this turn"}</strong><p>${esc(run.choiceReview.answer)}</p></div>` : ""}</section>`;
  }
  function assessmentView() {
    const f = run?.feedback;
    if (!f) return "";
    if (!f.checks)
      return '<p class="fallback-banner">Assessment unavailable. This response has not been graded.</p>';
    let rows = "";
    for (let i = 0; i < CHECK_ENTRIES.length; i++) {
      const [key, label] = CHECK_ENTRIES[i];
      rows += `<div><span>${label}</span><strong>${f.checks[key] ? "Demonstrated" : "Not yet demonstrated"}</strong></div>`;
    }
    return `<div class="assessment-checks" role="group" aria-label="Gemini assessment"><p>Gemini reviewed your written reasoning against these six checkpoints.</p>${rows}</div>`;
  }
  function feedbackView() {
    let submittedHtml = "";
    const messages = run?.messages || [];
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].role === "learner")
        submittedHtml += messageView(messages[i]);
    }
    return `<div class="lesson-heading"><span class="eyebrow">SUBMISSION ${run?.turns} · GEMINI REVIEW</span><h1>Your thinking, <em>reviewed.</em></h1><p>Read your assessment, then take the next step. Use the hint to improve your next attempt.</p></div><div class="practice-layout"><aside class="problem-column">${PROBLEM_CARD_HTML}</aside><div class="answer-column">${adaptiveContent()}<button class="primary wide" id="continue-attempt" ${busy ? "disabled" : ""}>Next step · attempt ${Math.min((run?.turns || 0) + 1, 3)} ${icon("arrow")}</button><details class="transcript"><summary>Review what I submitted</summary>${submittedHtml}</details></div></div>`;
  }
  function reviewView() {
    const focus = run?.reviewFocus || "midpoint";
    return `<div class="lesson-heading"><span class="eyebrow">YOUR PERSONALIZED NEXT STEP</span><h1>Rebuild <em>this idea.</em></h1><p>A fresh run focused on the concept from your last assessment.</p></div><section class="adaptive-card"><h2>Review the idea</h2><p>${esc(REVIEW_NOTES[focus] || REVIEW_NOTES.midpoint)}</p>${adaptiveVisual(focus)}</section>${practiceView(true)}`;
  }

  function practiceView(embedded = false) {
    const n = Math.min((run?.turns || 0) + 1, 3),
      neutral =
        run?.messages?.filter((m) => m.role === "tutor").at(-1)?.kind ===
        "clarification";
    return `${embedded ? "" : `<div class="lesson-heading"><span class="eyebrow">STAGE 0${n} · ${run?.turns ? "ADAPTED TO YOUR LAST ANSWER" : "YOUR THINKING, IN YOUR WORDS"}</span><h1>${neutral ? "Tell me a little more." : n === 3 ? "Your final <em>attempt.</em>" : n === 2 ? "Let’s work on <em>the gap.</em>" : "Your turn to <em>explain.</em>"}</h1><p>${run?.turns ? "Apply the feedback below and update your written trace." : "One MCQ and one written answer make a single submission."}</p></div>`}<div class="practice-layout"><aside class="problem-column">${PROBLEM_CARD_HTML}<div class="run-budget"><span>Submission <strong>${n} / 3</strong></span><span>Hints <strong>${run?.hints || 0} / ${run?.clarified ? 1 : 2}</strong></span><span>Clarification <strong>${run?.clarified ? 1 : 0} / 1</strong></span></div></aside><div class="answer-column">${adaptiveContent()}<section class="answer-card" tabindex="-1"><form id="answer-form">${questionView()}<div class="written-question"><label for="answer"><span class="question-number">${currentQuestion() ? "02" : "01"}</span><span>${run?.turns ? "Update your explanation" : "Explain the complete search"}</span></label><p id="answer-help">Include the bounds, each midpoint and value, both boundary updates, the final index, and how many middle elements were inspected. Tables and explanations are both welcome.</p><textarea id="answer" aria-describedby="answer-help char-count" rows="7" maxlength="6000" placeholder="Write your trace here. If you’re stuck, tell me where…" ${busy ? "disabled" : ""}>${esc(draft)}</textarea><div class="composer-meta"><span id="char-count">${draft.length} / 6,000</span><span>Empty answers also use a turn.</span></div></div>${busy ? '<div class="thinking" role="status"><span></span>Gemini is reviewing your reasoning…</div>' : ""}<div class="composer-actions"><button type="button" class="text-button" id="show-solution" ${busy ? "disabled" : ""}>Show solution</button><button class="primary" type="submit" ${busy ? "disabled" : ""}>${busy ? "Reviewing…" : n === 3 ? "Submit final answer" : "Check my answers"} ${icon("arrow")}</button></div></form></section>${run?.turns ? `<details class="transcript"><summary>Review earlier thinking</summary>${(run.messages || []).map(messageView).join("")}</details>` : ""}</div></div>`;
  }
  function messageView(m) {
    if (m.kind === "summary") return "";
    return `<article class="message ${m.role === "learner" ? "learner" : ""} ${m.kind === "notice" ? "notice" : ""}"><span class="message-kind">${m.role === "learner" ? `YOUR SUBMISSION ${m.turn}` : m.kind === "hint" ? `HINT ${m.number}` : m.kind === "notice" ? "TEMPORARY FALLBACK" : "TUTOR"}</span><p>${esc(m.text)}</p>${m.choice ? `<small>MCQ: ${esc(m.choice.answer)}</small>` : ""}</article>`;
  }
  function reflectionView() {
    if (!run?.summary) return "<p>Finish a run to see your reflection.</p>";
    const s = run.summary;
    return `<div class="lesson-heading"><span class="eyebrow">THE FINISH · REFLECT & CONTINUE</span><h1>A clearer idea.<br><em>A next step for you.</em></h1></div><section class="reflection-card"><div class="reflection-icon">${icon(s.label === "Getting Started" ? "book" : "check")}</div><div><span class="eyebrow">YOUR UNDERSTANDING IN THIS RUN</span><h2>${esc(s.label)}</h2><p>${esc(s.explanation)}</p><div class="summary-chips"><span>${run.turns} ${run.turns === 1 ? "submission" : "submissions"}</span><span>${run.hints} ${run.hints === 1 ? "hint" : "hints"}</span><span>${run.clarified ? 1 : 0} neutral clarifications</span></div></div></section>${s.fallbackUsed ? '<div class="fallback-banner">Temporary fallback was used in this run. This is not a complete AI assessment. Restore Gemini and start a fresh run for judging.</div>' : ""}<section class="next-step"><span class="next-step-icon">${icon("flag")}</span><div><span class="eyebrow">ONE PERSONALIZED NEXT STEP</span><h3>${esc(s.nextStep)}</h3><button class="secondary" id="follow-next-step">Open my next step ${icon("arrow")}</button></div></section>${run.choiceReview ? `<p class="reflection-mcq">MCQ review: ${run.choiceReview.status === "correct" ? "your selection matched the card" : run.choiceReview.status === "review" ? "your selected concept needs review" : "not assessed"}. The understanding label above is based on your written trace.</p>` : ""}${assessmentView()}${run.solution ? solutionView() : ""}<details class="transcript"><summary>Review this run’s conversation</summary>${run.messages.map(messageView).join("")}</details><div class="reflection-actions"><button class="primary" id="new-run">${icon("reset")} Start New Run</button><button class="secondary" id="review-concept">Review the concept</button></div>`;
  }
  function solutionView() {
    const sol = run.solution,
      row = sol.rows[anim];
    return `<section class="worked-solution"><div class="solution-heading"><div><span class="eyebrow">SOLVE IT TOGETHER · THE WORKED EXAMPLE</span><h2>Watch the search shrink.</h2></div><button class="secondary" id="play-trace">${icon("reset")} Play walkthrough</button></div><div class="walkthrough-stage"><div class="walkthrough-top"><span>ITERATION ${anim + 1}</span><strong>low = ${row.low} · high = ${row.high}</strong></div>${renderNumberBlocks({ mid: row.mid, low: row.low, high: row.high })}<div class="calculation-block"><span>CALCULATE</span><strong>mid = floor((${row.low} + ${row.high}) / 2) = ${row.mid}</strong></div><div class="decision-block"><span>COMPARE & DECIDE</span><strong>array[${row.mid}] = ${row.value}</strong><p>${esc(row.decision)}</p></div><div class="trace-buttons">${sol.rows.map((r, i) => `<button data-trace="${i}" aria-pressed="${anim === i}" class="${anim === i ? "selected" : ""}">Step ${i + 1}</button>`).join("")}</div></div><div class="table-wrap" tabindex="0" role="region" aria-label="Complete reference trace table"><table><caption>Complete reference trace</caption><thead><tr>${["Iteration", "Low", "High", "Mid", "Value", "Decision"].map((t) => `<th>${t}</th>`).join("")}</tr></thead><tbody>${sol.rows.map((r) => `<tr><td>${r.iteration}</td><td>${r.low}</td><td>${r.high}</td><td>${r.mid}</td><td>${r.value}</td><td>${esc(r.decision)}</td></tr>`).join("")}</tbody></table></div><div class="solution-result"><strong>Target 31 → index ${sol.index}</strong><strong>${sol.inspected} middle elements inspected</strong></div><p class="solution-explanation">${esc(sol.explanation)}</p></section>`;
  }
  function extensionView() {
    return `<div class="lesson-heading"><span class="eyebrow">YOUR NEXT STEP · FROM THE CONCEPT CARD</span><h1>What if it <em>isn’t there?</em></h1></div><section class="extension-card"><h2>Find 6 in [1, 4, 7, 10, 13].</h2><p>Trace low, high, mid and the middle value. Explain when the range becomes empty.</p><label for="extension-notes">Your scratchpad · not AI-assessed</label><textarea id="extension-notes" rows="6" placeholder="Write a trace for this optional extension…">${esc(extensionDraft)}</textarea><details><summary>Compare with the worked trace</summary><div class="extension-steps"><p><b>1.</b> low = 0, high = 4, mid = 2, value = 7 → high = 1.</p><p><b>2.</b> low = 0, high = 1, mid = 0, value = 1 → low = 1.</p><p><b>3.</b> low = 1, high = 1, mid = 1, value = 4 → low = 2.</p><p>low = 2 > high = 1, so the target is absent. Return −1.</p></div></details><button class="secondary" data-nav="reflection">Back to my reflection</button></section>`;
  }
  function setupModal() {
    return `<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="connection-title"><button class="modal-close" id="close-modal" aria-label="Close">×</button><span class="eyebrow">GEMINI CONNECTION</span><h2 id="connection-title">${health.ready ? "Gemini is ready." : "Connect Gemini."}</h2><div class="connection-details"><strong>${esc(health.model)}</strong><span>${esc(health.status)}</span></div><p>${esc(health.message || "Checking the Gemini connection…")}</p><p>Add <code>GEMINI_API_KEY</code> to the project’s server <code>.env</code>, then restart <code>npm run dev</code>. The key stays on the server.</p><p>Your written answer is sent to Google Gemini. The supplemental MCQ is checked against the Concept Card. Hints follow an incorrect or partial answer, with at most two hints per run.</p><button class="primary" id="recheck">Check connection again</button></section></div>`;
  }

  return {
    homeView,
    pathView,
    numberBlocks,
    conceptNotes,
    learnView,
    problemCard,
    currentQuestion,
    questionView,
    adaptiveVisual,
    adaptiveContent,
    assessmentView,
    feedbackView,
    reviewView,
    practiceView,
    messageView,
    reflectionView,
    solutionView,
    extensionView,
    setupModal,
  };
}
