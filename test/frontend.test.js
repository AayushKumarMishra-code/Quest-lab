import { pollDelay } from "../public/recovery.js";
import { createViews } from "../public/views.js";
import { icon } from "../public/ui.js";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { SOLUTION } from "../server/concept.js";
import { newRun, publicRun } from "../server/engine.js";
const clientSource = readFileSync(
  new URL("../public/client.js", import.meta.url),
  "utf8",
).replace("export async function", "async function");
const source =
  clientSource +
  "\n" +
  readFileSync(new URL("../public/app.js", import.meta.url), "utf8").replace(
    /^import .*;\n/gm,
    "",
  );
function frontend() {
  const element = {
    innerHTML: "",
    textContent: "",
    classList: { add() {}, remove() {} },
    addEventListener() {},
    focus() {},
    scrollTo() {},
  };
  const ctx = vm.createContext({
    document: { querySelector: () => element, querySelectorAll: () => [] },
    window: { scrollTo() {} },
    fetch: async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: "No run" }),
    }),
    setTimeout: () => 0,
    setInterval: () => 0,
    clearInterval() {},
    clearTimeout() {},
    requestAnimationFrame: () => 0,
    console,
    AbortSignal,
    createViews,
    icon,
    pollDelay,
  });
  vm.runInContext(source, ctx);
  vm.runInContext(
    "function homeView(...args){return views().homeView(...args);}\nfunction pathView(...args){return views().pathView(...args);}\nfunction numberBlocks(...args){return views().numberBlocks(...args);}\nfunction conceptNotes(...args){return views().conceptNotes(...args);}\nfunction learnView(...args){return views().learnView(...args);}\nfunction problemCard(...args){return views().problemCard(...args);}\nfunction currentQuestion(...args){return views().currentQuestion(...args);}\nfunction questionView(...args){return views().questionView(...args);}\nfunction adaptiveVisual(...args){return views().adaptiveVisual(...args);}\nfunction adaptiveContent(...args){return views().adaptiveContent(...args);}\nfunction assessmentView(...args){return views().assessmentView(...args);}\nfunction feedbackView(...args){return views().feedbackView(...args);}\nfunction reviewView(...args){return views().reviewView(...args);}\nfunction practiceView(...args){return views().practiceView(...args);}\nfunction messageView(...args){return views().messageView(...args);}\nfunction reflectionView(...args){return views().reflectionView(...args);}\nfunction solutionView(...args){return views().solutionView(...args);}\nfunction extensionView(...args){return views().extensionView(...args);}\nfunction setupModal(...args){return views().setupModal(...args);}",
    ctx,
  );
  return ctx;
}
test("first page is a focused Start learning course card without the removed panels", () => {
  const ctx = frontend(),
    html = vm.runInContext("homeView()", ctx);
  assert.match(html, /Start learning/);
  assert.match(html, /Learn Binary Search/);
  assert.match(html, /id="start-learning"/);
  assert.doesNotMatch(
    html,
    /sidebar|Hey, I’m Nova|A DIFFERENT KIND OF LEARNING|Big ideas/,
  );
  assert.equal(vm.runInContext("view", ctx), "home");
});
test("map contains the bottom starting point and a locked progressive journey", () => {
  const html = vm.runInContext("pathView()", frontend());
  assert.match(html, /Start at the bottom/);
  assert.match(html, /START HERE/);
  assert.match(html, /data-stage="0"/);
  assert.match(html, /Level 3 — One final attempt/);
  assert.match(html, /data-stage="4" disabled/);
});
test("line-by-line lesson includes the full learning card and paired question fields", () => {
  const ctx = frontend();
  ctx.state = publicRun(newRun());
  const html = vm.runInContext("run=state;learnView()", ctx);
  for (const text of [
    "ascending",
    "distinct",
    "Indexing starts at zero",
    "floor((low + high) / 2)",
    "array[mid] = target",
    "low = mid + 1",
    "high = mid − 1",
    "low ≤ high",
    "low > high",
    "Time O(log n)",
    "Iterative space O(1)",
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /type="radio"/);
  assert.match(html, /id="answer"/);
  assert.doesNotMatch(html, /Found at index|Complete reference trace/);
});
test("practice keeps the exact task visible and uses one form for MCQ plus written reasoning", () => {
  const ctx = frontend();
  ctx.state = publicRun(newRun());
  const html = vm.runInContext("run=state;practiceView()", ctx);
  for (const n of [3, 8, 12, 17, 23, 31, 38, 42, 56])
    assert.match(html, new RegExp(`<strong>${n}</strong>`));
  for (const label of [
    "Initial low & high",
    "Every mid & value",
    "Boundary updates",
    "Final index",
    "Middle elements inspected",
  ])
    assert.ok(html.includes(label));
  assert.equal((html.match(/id="answer-form"/g) || []).length, 1);
  assert.match(html, /name="choice"/);
  assert.match(html, /maxlength="6000"/);
  assert.match(html, /Empty answers also use a turn/);
});
test("second page contains the latest AI hint and the matching block visual", () => {
  const ctx = frontend();
  const html = vm.runInContext(
    `run={turns:1,hints:1,ended:false,messages:[{role:'learner',text:'first attempt',turn:1},{role:'tutor',kind:'hint',number:1,text:'Which boundary changes?',focus:'boundaries'}],question:{prompt:'Which update?',options:['low = mid + 1','low = mid']}};practiceView()`,
    ctx,
  );
  assert.match(html, /STAGE 02/);
  assert.match(html, /Which boundary changes/);
  assert.match(html, /split-range/);
  assert.match(html, /Which update/);
  assert.match(html, /first attempt/);
});
test("neutral clarification and redirects add neither clue visuals nor MCQs", () => {
  const ctx = frontend();
  for (const kind of ["clarification", "redirect"]) {
    const html = vm.runInContext(
      `run={turns:1,hints:0,clarified:true,ended:false,messages:[{role:'tutor',kind:'${kind}',text:'Please share your attempt.'}],question:null};practiceView()`,
      ctx,
    );
    assert.doesNotMatch(html, /class="mcq"|class="focus-visual"/);
    assert.match(html, /Hints <strong>0 \/ 1/);
  }
});
test("learner, model and MCQ text cannot execute HTML", () => {
  const ctx = frontend();
  ctx.payload = '<img src=x onerror=alert(1)> & "text"';
  const html = vm.runInContext(
    'messageView({role:"learner",text:payload,turn:1,choice:{answer:payload}})',
    ctx,
  );
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
  assert.match(html, /&amp;/);
});
test("worked solution is gated to the ended-run result and explains every actual calculation", () => {
  const ctx = frontend();
  ctx.solution = SOLUTION;
  for (let i = 0; i < 3; i++) {
    const r = SOLUTION.rows[i];
    const html = vm.runInContext(
      `run={solution};anim=${i};solutionView()`,
      ctx,
    );
    assert.ok(html.includes(`floor((${r.low} + ${r.high}) / 2) = ${r.mid}`));
    assert.ok(html.includes(`array[${r.mid}] = ${r.value}`));
    assert.match(html, /3 middle elements inspected/);
    assert.match(html, /Target 31 → index 5/);
    assert.match(html, /class="table-wrap" tabindex="0" role="region"/);
  }
});
test("reflection provides exactly one recommendation and the required fresh-run control", () => {
  const ctx = frontend();
  ctx.solution = SOLUTION;
  const html = vm.runInContext(
    `run={turns:3,hints:2,ended:true,messages:[],solution,summary:{label:'Getting Started',explanation:'Three turns used.',nextStep:'Trace the bounds.'}};reflectionView()`,
    ctx,
  );
  assert.equal((html.match(/ONE PERSONALIZED NEXT STEP/g) || []).length, 1);
  assert.match(html, /Start New Run/);
  assert.match(html, /Getting Started/);
});
test("active assessed runs cannot navigate back to uncounted lesson facts", () => {
  const ctx = frontend();
  vm.runInContext(
    'view="practice";run={turns:1,ended:false};navigate("learn");navigate("extension");navigate("home");navigate("path")',
    ctx,
  );
  assert.equal(vm.runInContext("view", ctx), "practice");
});
test("lost response recovers pending server state without resubmitting or unlocking", async () => {
  const ctx = frontend();
  await new Promise((r) => setImmediate(r));
  let calls = 0;
  ctx.fetch = async () => {
    if (++calls === 1) throw new Error("Connection interrupted");
    return {
      ok: true,
      json: async () => ({
        turns: 1,
        hints: 0,
        ended: false,
        pending: true,
        messages: [],
      }),
    };
  };
  await vm.runInContext(
    'view="practice";run={turns:0,ended:false,messages:[]};send()',
    ctx,
  );
  assert.equal(vm.runInContext("busy", ctx), true);
  assert.equal(calls, 2);
  assert.equal(vm.runInContext("run.turns", ctx), 1);
});
test("expired session returns to the usable map", async () => {
  const ctx = frontend();
  await new Promise((r) => setImmediate(r));
  ctx.fetch = async () => ({
    ok: false,
    status: 404,
    json: async () => ({ error: "Run expired" }),
  });
  await vm.runInContext(
    'view="practice";run={turns:1,ended:false,messages:[]};send()',
    ctx,
  );
  assert.equal(vm.runInContext("run", ctx), null);
  assert.equal(vm.runInContext("view", ctx), "path");
  assert.equal(vm.runInContext("busy", ctx), false);
});

test("feedback page offers optional hint and an explicit next step without clue visuals", () => {
  const ctx = frontend();
  ctx.state = {
    turns: 1,
    hints: 0,
    hintMode: "on_request",
    hintAvailable: true,
    feedback: {
      status: "partial",
      checks: {
        initial_bounds: true,
        middle_indices: false,
        middle_values: false,
        boundary_updates: false,
        final_index: true,
        inspection_count: false,
      },
    },
    messages: [
      { role: "learner", text: "My trace", turn: 1 },
      {
        role: "tutor",
        kind: "feedback",
        text: "Your complete trace is not yet demonstrated.",
      },
    ],
  };
  const html = vm.runInContext("run=state;feedbackView()", ctx);
  assert.match(html, /Ask for a hint/);
  assert.match(html, /id="continue-attempt"/);
  assert.match(html, /Demonstrated/);
  assert.match(html, /Not yet demonstrated/);
  assert.doesNotMatch(html, /class="focus-visual"|HINT 1|class="mcq"/);
});
test("hint control disappears after a disclosed hint and no key is embedded in the client", () => {
  const ctx = frontend();
  const html = vm.runInContext(
    `run={turns:1,hints:1,hintAvailable:false,messages:[{role:'tutor',kind:'hint',number:1,text:'Which range remains?',focus:'boundaries'}]};feedbackView()`,
    ctx,
  );
  assert.doesNotMatch(html, /id="request-hint"/);
  assert.match(html, /split-range/);
  assert.doesNotMatch(
    source,
    /x-goog-api-key|generativelanguage.googleapis.com|AQ\./,
  );
});

test("pending optional-hint requests recover into a locked thinking screen", async () => {
  const ctx = frontend();
  await new Promise((r) => setImmediate(r));
  let calls = 0;
  ctx.fetch = async () => {
    if (++calls === 1) throw new Error("Connection interrupted");
    return {
      ok: true,
      json: async () => ({
        turns: 1,
        hints: 0,
        hintMode: "on_request",
        ended: false,
        pending: true,
        messages: [],
      }),
    };
  };
  await vm.runInContext(
    'view="practice";run={turns:0,hintMode:"on_request",ended:false,messages:[]};send()',
    ctx,
  );
  assert.equal(vm.runInContext("view", ctx), "practice");
  assert.equal(vm.runInContext("busy", ctx), true);
});

test("background health checks preserve the lesson DOM; an open dialog still refreshes", async () => {
  const ctx = frontend();
  await new Promise((resolve) => setImmediate(resolve));
  ctx.fetch = async () => ({
    ok: true,
    json: async () => ({ ready: true, status: "ready", model: "fixture" }),
  });
  await vm.runInContext(
    'view="learn"; modal=false; let renders=0; app=()=>{renders++;}; checkHealth()',
    ctx,
  );
  assert.equal(vm.runInContext("renders", ctx), 0);
  await vm.runInContext("modal=true; checkHealth()", ctx);
  assert.equal(vm.runInContext("renders", ctx), 1);
});
