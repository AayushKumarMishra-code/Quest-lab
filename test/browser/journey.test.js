import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { createApp } from "../../server/index.js";
import { CHECKS } from "../../server/provider.js";

const require = createRequire(import.meta.url);
const correct =
  "low=0 high=8; mid=4 value=23 low=5; mid=6 value=38 high=5; mid=5 value=31 found index 5; 3 inspections.";
const evaluate = async (_state, text) => ({
  verdict: text === correct ? "correct" : "partial",
  gap: text === correct ? "none" : "boundaries",
  first_step: true,
  choice_correct: true,
  checks: Object.fromEntries(CHECKS.map((k) => [k, text === correct])),
  evidence: "Browser fixture: model behavior is tested separately.",
  hint: "When the middle is smaller, exclude it with low = mid + 1. Which range remains?",
});
let app, browser, origin;
test.before(async () => {
  app = createApp({
    evaluate,
    healthCheck: async () => ({
      ready: true,
      status: "ready",
      model: "test-fixture",
    }),
  });
  await new Promise((resolve, reject) => {
    app.once("error", reject);
    app.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${app.address().port}`;
  browser = await chromium.launch({ headless: true });
});
test.after(async () => {
  await browser?.close();
  if (app?.listening) await new Promise((resolve) => app.close(resolve));
});
async function pageFor(t, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
  });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(origin);
  await page.getByRole("button", { name: "Gemini connected" }).waitFor();
  return page;
}
async function lesson(page) {
  await page
    .getByRole("button", { name: "Start learning", exact: true })
    .click();
  await page.getByRole("button", { name: "Start — Learn the idea" }).click();
  await page.locator("#answer").waitFor();
}
async function audit(page) {
  await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
  const result = await page.evaluate(async () =>
    axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    }),
  );
  assert.deepEqual(
    result.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        reason: n.failureSummary,
      })),
    })),
    [],
  );
}

test("full PDF journey: automatic hint, correction, summary, clean reset", async (t) => {
  const page = await pageFor(t);
  await lesson(page);
  await page.locator("#answer").fill("First midpoint is 4, then I am stuck.");
  await page.getByRole("button", { name: "Check my answers" }).click();
  await page.locator(".page-feedback").waitFor();
  assert.match(await page.locator(".adaptive-card").innerText(), /HINT 1/);
  await page.getByRole("button", { name: /Next step/ }).click();
  await page.locator("#answer").fill(correct);
  await page.getByRole("button", { name: "Check my answers" }).click();
  await page
    .getByRole("heading", { name: "Developing", exact: true })
    .waitFor();
  assert.equal(await page.locator(".worked-solution").count(), 0);
  await page
    .getByRole("button", { name: "Start New Run", exact: true })
    .click();
  await page.locator("#answer").waitFor();
  assert.match(await page.locator(".run-budget").innerText(), /1 \/ 3/);
});

test("correct first attempt and reload preserve completed summary", async (t) => {
  const page = await pageFor(t);
  await lesson(page);
  await page.locator("#answer").fill(correct);
  await page.getByRole("button", { name: "Check my answers" }).click();
  await page
    .getByRole("heading", { name: "Demonstrated Understanding", exact: true })
    .waitFor();
  await page.reload();
  await page
    .getByRole("heading", { name: "Demonstrated Understanding", exact: true })
    .waitFor();
});

test("solution control reveals the exact trace; dialog traps and restores keyboard focus", async (t) => {
  const page = await pageFor(t);
  await lesson(page);
  await page.locator("#status-button").click();
  assert.equal(
    await page
      .locator("#close-modal")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.keyboard.press("Shift+Tab");
  assert.equal(
    await page
      .locator("#recheck")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/health")),
    page.keyboard.press("Enter"),
  ]);
  assert.equal(
    await page
      .locator("#recheck")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .locator("#status-button")
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page
    .getByRole("button", { name: "Show solution", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Getting Started", exact: true })
    .waitFor();
  assert.match(await page.locator(".solution-result").innerText(), /index 5/);
});

test("failed request keeps the draft and lets the learner try again", async (t) => {
  const page = await pageFor(t);
  await lesson(page);
  await page.route("**/api/turn", (r) => r.abort());
  await page.locator("#answer").fill("Keep my unfinished explanation");
  await page.getByRole("button", { name: "Check my answers" }).click();
  await page.locator("#answer:not([disabled])").waitFor();
  assert.equal(
    await page.locator("#answer").inputValue(),
    "Keep my unfinished explanation",
  );
});

for (const width of [1280, 375, 320]) {
  test(`accessibility and no horizontal overflow at ${width}px`, async (t) => {
    // Bypass CSP only to inject axe; normal journey tests retain application CSP.
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      bypassCSP: true,
      reducedMotion: "reduce",
    });
    t.after(() => context.close());
    const audited = await context.newPage();
    await audited.goto(origin);
    await audited.getByRole("button", { name: "Gemini connected" }).waitFor();
    await audit(audited);
    await lesson(audited);
    assert.equal(
      await audited.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    await audit(audited);
    await audited
      .getByRole("button", { name: "Show solution", exact: true })
      .click();
    await audited.locator(".worked-solution").waitFor();
    await audit(audited);
  });
}
