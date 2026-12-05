import { pollDelay } from "./recovery.js";
import { requestJson } from "./client.js";
import { icon } from "./ui.js";
import { createViews } from "./views.js";

const $ = (s) => document.querySelector(s);
const LOCKED_DURING_RUN = new Set(["learn", "home", "path", "extension"]);

let view = "home",
  run = null,
  busy = false,
  draft = "",
  choice = null,
  modal = false,
  anim = 0,
  timer = null,
  half = null,
  readDone = false,
  extensionDraft = "",
  recoveryAttempt = 0,
  recoveryTimer = null,
  toastTimer = null,
  delegatedBound = false,
  lastActionsHtml = "",
  lastModalHtml = "";

let health = {
  ready: false,
  status: "checking",
  model: "gemini-3.1-flash-lite",
};
const active = () => !!run && !run.ended && run.turns > 0;

function scheduleRecovery() {
  clearTimeout(recoveryTimer);
  recoveryTimer = setTimeout(resumePending, pollDelay(recoveryAttempt++));
}

function views() {
  return createViews({
    run,
    busy,
    draft,
    choice,
    anim,
    half,
    readDone,
    extensionDraft,
    health,
  });
}

function statusBadgeHtml() {
  const label = health.ready
    ? "Gemini connected"
    : health.status === "checking"
      ? "Checking Gemini…"
      : "Check Gemini";
  return `<span class="status-dot ${health.ready ? "online" : ""}"></span>${label}`;
}

function headerActionsHtml() {
  const mapButton =
    view !== "home"
      ? `<button class="map-link" data-nav="path" ${active() ? 'disabled title="Complete this run before reviewing the map"' : ""}>${icon("back")} Course map</button>`
      : "";
  return `${mapButton}<button class="connection" id="status-button">${statusBadgeHtml()}</button>`;
}

function resolveFocusTarget(focused, focusId) {
  if (modal) return focusId === "recheck" ? $("#recheck") : $("#close-modal");
  if (focusId) return document.getElementById?.(focusId);
  const halfFocus = focused?.dataset?.half;
  if (halfFocus) return document.querySelector(`[data-half="${halfFocus}"]`);
  const traceFocus = focused?.dataset?.trace;
  if (traceFocus) return document.querySelector(`[data-trace="${traceFocus}"]`);
  if (focused?.name === "choice")
    return document.querySelector(
      `input[name="choice"][value="${focused.value}"]`,
    );
  return focused?.tagName && focused.tagName !== "BODY" ? $("#main") : null;
}

function app() {
  const focused = document.activeElement;
  const focusId = focused?.id;
  const selection =
    focused?.tagName === "TEXTAREA"
      ? [focused.selectionStart, focused.selectionEnd]
      : null;
  const scratch = $("#extension-notes");
  if (scratch?.value !== undefined) extensionDraft = scratch.value;

  const templates = views();
  const render = templates[`${view}View`] || templates.homeView;
  const actionsHtml = headerActionsHtml();
  const modalHtml = modal ? templates.setupModal() : "";

  const mainEl = document.getElementById?.("main");
  const headerEl = document.getElementById?.("site-header");
  const modalRoot = document.getElementById?.("modal-root");
  if (mainEl && headerEl && modalRoot) {
    headerEl.inert = modal;
    mainEl.inert = modal;
    if (actionsHtml !== lastActionsHtml) {
      headerEl.querySelector(".header-actions").innerHTML = actionsHtml;
      lastActionsHtml = actionsHtml;
    }
    mainEl.className = `page page-${view}`;
    mainEl.innerHTML = render();
    if (modalHtml !== lastModalHtml) {
      modalRoot.innerHTML = modalHtml;
      lastModalHtml = modalHtml;
    }
  } else {
    lastActionsHtml = actionsHtml;
    lastModalHtml = modalHtml;
    $("#app").innerHTML =
      `<header class="site-header" id="site-header" ${modal ? "inert" : ""}><a class="brand" href="/" aria-label="Quest Lab home"><span>${icon("spark")}</span>quest<span class="brand-light">lab</span></a><div class="header-actions">${actionsHtml}</div></header><main id="main" ${modal ? "inert" : ""} tabindex="-1" class="page page-${view}">${render()}</main><div id="modal-root">${modalHtml}</div>`;
  }
  bindOnce();
  const target = resolveFocusTarget(focused, focusId);
  if (target && !target.disabled) {
    target.focus({ preventScroll: true });
    if (selection && target.setSelectionRange)
      target.setSelectionRange(...selection);
  }
}

function finishTransition() {
  app();
  window.scrollTo({ top: 0, behavior: "instant" });
  if (!modal) $("#main")?.focus({ preventScroll: true });
}

async function runTransition(task) {
  if (busy) return;
  clearInterval(timer);
  busy = true;
  try {
    await task();
  } catch (e) {
    toast(e.message);
  } finally {
    busy = false;
    finishTransition();
  }
}

async function followNextStep() {
  const gap = run?.summary?.gap;
  if (gap === "none" || gap === "termination") {
    navigate("extension");
    return;
  }
  await runTransition(async () => {
    run = await api("/api/run", { hintMode: "automatic", focus: gap });
    draft = "";
    choice = null;
    view = "review";
  });
}

async function askHint() {
  if (busy || !run?.hintAvailable) return;
  recoveryAttempt = 0;
  busy = true;
  app();
  try {
    run = await api("/api/hint", {
      expectedTurn: run.turns,
      expectedHints: run.hints,
    });
  } catch (e) {
    try {
      run = await api("/api/run");
    } catch {}
    toast(e.message);
  } finally {
    busy = !!run?.pending;
    app();
    if (busy) scheduleRecovery();
    else if (!modal) $("#main")?.focus({ preventScroll: true });
  }
}

async function api(route, body) {
  try {
    return await requestJson(route, body);
  } catch (error) {
    if (error.run) run = error.run;
    throw error;
  }
}

function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("visible"), 5000);
}

function navigate(next) {
  if (active() && LOCKED_DURING_RUN.has(next)) return;
  clearInterval(timer);
  view = next;
  finishTransition();
  if (next === "path")
    requestAnimationFrame(() => {
      const map = $("#map-scroll");
      if (map) map.scrollTop = map.scrollHeight;
    });
}

async function openLesson() {
  if (active()) {
    navigate("practice");
    return;
  }
  await runTransition(async () => {
    if (!run || run.ended)
      run = await api("/api/run", { hintMode: "automatic" });
    choice = null;
    draft = "";
    view = "learn";
  });
}

async function startRun() {
  await runTransition(async () => {
    run = await api("/api/run", { hintMode: "automatic" });
    choice = null;
    draft = "";
    anim = 0;
    view = "practice";
  });
}

function nextViewFor(currentRun, progressed) {
  if (currentRun.ended) return "reflection";
  return progressed ? "feedback" : "practice";
}

async function send(action = "answer") {
  if (busy || run?.ended) return;
  recoveryAttempt = 0;
  const submittedTurn = run?.turns || 0;
  draft = $("#answer")?.value ?? draft;
  busy = true;
  app();
  try {
    if (!run) run = await api("/api/run", { hintMode: "automatic" });
    run = await api("/api/turn", {
      message: draft,
      choice,
      action,
      expectedTurn: run.turns,
    });
    draft = "";
    choice = null;
    anim = 0;
    view = run.ended ? "reflection" : run.turns ? "feedback" : "practice";
  } catch (e) {
    if (e.status === 404) {
      run = null;
      view = "path";
      toast(e.message);
      return;
    }
    try {
      const current = await api("/api/run");
      if (current.turns >= (run?.turns || 0)) {
        run = current;
        const progressed = current.turns > submittedTurn;
        if (!current.pending && progressed) {
          draft = "";
          choice = null;
        }
        view = nextViewFor(run, progressed);
      }
    } catch {}
    toast(e.message);
  } finally {
    busy = !!run?.pending;
    if (busy) view = "practice";
    app();
    window.scrollTo({ top: 0, behavior: "instant" });
    if (busy) scheduleRecovery();
    else if (!modal) $("#main")?.focus({ preventScroll: true });
  }
}

async function resumePending() {
  try {
    const previousTurn = run?.turns || 0;
    run = await api("/api/run");
    busy = !!run.pending;
    if (!busy) recoveryAttempt = 0;
    const progressed = run.turns > previousTurn;
    if (!busy && progressed) {
      draft = "";
      choice = null;
    }
    view = busy ? "practice" : nextViewFor(run, progressed);
    app();
    if (busy) scheduleRecovery();
    else if (!modal) $("#main")?.focus({ preventScroll: true });
  } catch (e) {
    busy = false;
    if (e.status === 404) {
      run = null;
      view = "path";
    }
    app();
    toast(e.message);
  }
}

function updateConnection() {
  const button = $("#status-button");
  if (button) button.innerHTML = statusBadgeHtml();
  lastActionsHtml = headerActionsHtml();
  if (modal) app();
}

async function checkHealth() {
  try {
    health = await api("/api/health");
  } catch {
    health = { ...health, ready: false, status: "offline" };
  }
  updateConnection();
}

function closeModal() {
  modal = false;
  app();
  $("#status-button")?.focus();
}

function handleStageClick(stage) {
  if (stage === 0) openLesson();
  else if (stage === 4) navigate("reflection");
  else if (run && !run.ended) {
    view = run.turns ? "practice" : "learn";
    app();
    window.scrollTo({ top: 0, behavior: "instant" });
  } else openLesson();
}

function handleDelegatedClick(e) {
  const target = e.target;
  if (!target?.closest) return;
  if (target.classList?.contains("modal-backdrop")) {
    closeModal();
    return;
  }
  const brand = target.closest(".brand");
  if (brand) {
    e.preventDefault();
    navigate("home");
    return;
  }
  const btn = target.closest("button");
  if (!btn) return;
  if (btn.id === "start-learning") {
    if (active()) return navigate("practice");
    if (run?.ended) {
      run = null;
      readDone = false;
    }
    return navigate("path");
  }
  if (btn.dataset.nav) return navigate(btn.dataset.nav);
  if (btn.dataset.stage !== undefined)
    return handleStageClick(Number(btn.dataset.stage));
  if (btn.dataset.half) {
    half = btn.dataset.half;
    return app();
  }
  if (btn.dataset.trace !== undefined) {
    clearInterval(timer);
    anim = Number(btn.dataset.trace);
    return app();
  }
  switch (btn.id) {
    case "show-solution":
      return send("solution");
    case "new-run":
      return startRun();
    case "review-concept":
      return navigate("learn");
    case "follow-next-step":
      return followNextStep();
    case "request-hint":
      return askHint();
    case "continue-attempt":
      if (!busy) navigate("practice");
      return;
    case "play-trace":
      clearInterval(timer);
      anim = 0;
      app();
      timer = setInterval(() => {
        anim++;
        if (anim >= 2) {
          anim = 2;
          clearInterval(timer);
        }
        app();
      }, 1800);
      return;
    case "status-button":
      modal = true;
      app();
      $("#close-modal")?.focus();
      return;
    case "close-modal":
      return closeModal();
    case "recheck":
      return checkHealth();
  }
}

function bindOnce() {
  if (delegatedBound) return;
  const root = $("#app");
  if (!root?.addEventListener) return;
  delegatedBound = true;

  root.addEventListener("click", handleDelegatedClick);
  root.addEventListener("change", (e) => {
    const r = e.target;
    if (r?.name !== "choice") return;
    choice = Number(r.value);
    document
      .querySelectorAll(".mcq-option")
      .forEach((l) => l.classList.remove("chosen"));
    r.closest("label")?.classList.add("chosen");
  });
  root.addEventListener("input", (e) => {
    if (e.target?.id !== "answer") return;
    draft = e.target.value;
    const count = $("#char-count");
    if (count) count.textContent = `${draft.length} / 6,000`;
  });
  root.addEventListener("keydown", (e) => {
    if (
      e.target?.id === "answer" &&
      (e.ctrlKey || e.metaKey) &&
      e.key === "Enter"
    ) {
      e.preventDefault();
      send();
      return;
    }
    const modalEl = e.target?.closest?.(".modal");
    if (!modalEl) return;
    if (e.key === "Escape") {
      closeModal();
      return;
    }
    if (e.key === "Tab") {
      const els = [...modalEl.querySelectorAll("button,a")],
        first = els[0],
        last = els.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  root.addEventListener("submit", (e) => {
    if (e.target?.id !== "answer-form") return;
    e.preventDefault();
    readDone = true;
    send();
  });
}

app();
api("/api/health")
  .then((value) => {
    health = value;
    updateConnection();
  })
  .catch(() => {
    health = { ...health, ready: false, status: "offline" };
    updateConnection();
  });
api("/api/run")
  .then((value) => {
    if (run || view !== "home") return;
    run = value;
    readDone = run.turns > 0;
    busy = !!run.pending;
    view = busy
      ? "practice"
      : run.ended
        ? "reflection"
        : run.turns
          ? "feedback"
          : "home";
    app();
    if (busy) scheduleRecovery();
  })
  .catch(() => {
    /* A visitor without a session starts on the home page. */
  });
