// Capture README screenshots from the built static app.
// Usage: start `npm run preview` (or any static server for out/) then run this script.
import { chromium, firefox } from "@playwright/test";

const URL = process.env.MEDTOK_URL || "http://127.0.0.1:4174/";
const useChromium = process.env.ENGINE === "chromium";
const browser = await (useChromium ? chromium : firefox).launch(
  useChromium
    ? { args: ["--disable-gpu", "--use-gl=swiftshader"] }
    : {
        firefoxUserPrefs: {
          "security.sandbox.content.level": 0,
          "gfx.webrender.software": true,
          "dom.ipc.processCount": 1,
        },
      },
);

const contextOptions = {
  locale: "zh-CN",
  serviceWorkers: "block",
  acceptDownloads: true,
};

async function openOnboarding(page) {
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.getByTestId("onboarding-start").waitFor({ state: "visible" });
}

/* ---------------------------------------------------------------- */
/* Desktop: home + image + drill + case + sheets                     */
/* ---------------------------------------------------------------- */

{
  const context = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1440, height: 960 },
  });
  const page = await context.newPage();
  await openOnboarding(page);
  await page.screenshot({ path: "shots/feature-onboarding.png" });
  await page.getByTestId("onboarding-start").click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "shots/feature-home.png" });

  // Image occlusion reveal + rating
  await page.getByTestId("reveal-all").click();
  await page.getByTestId("rating-panel").waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: "shots/feature-image.png" });
  await page.getByTestId("rate-3").click();
  await page.waitForTimeout(600);

  // ABG question, then answer + explanation
  await page.getByTestId("tab-drill").click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "shots/feature-drill-question.png" });
  await page.getByTestId("drill-option-0").click();
  await page.getByTestId("drill-feedback").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "shots/feature-drill.png" });
  await page
    .locator('.feed-pane.is-visible [data-testid="feed-slide-active"] .explanation-details summary')
    .click();
  await page.waitForTimeout(250);
  await page
    .locator('.feed-pane.is-visible [data-testid="feed-slide-active"] .drill-scroll')
    .evaluate((element) => {
      element.scrollTop = Math.min(
        element.scrollHeight - element.clientHeight,
        element.scrollTop + 220,
      );
    });
  await page.waitForTimeout(250);
  await page.screenshot({ path: "shots/feature-drill-explanation.png" });
  await page.getByTestId("rate-3").click();
  await page.waitForTimeout(600);

  // Case cover + complete path + result
  await page.getByTestId("tab-case").click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "shots/feature-case.png" });
  await page.getByTestId("start-case").click();
  await page.getByTestId("case-player").waitFor();
  await page.waitForTimeout(400);
  await page.getByTestId("case-continue").click();
  await page.locator('[data-testid="case-choice"][data-choice-id="xray"]').click();
  await page.getByTestId("case-continue-after-feedback").click();
  await page.getByTestId("case-continue").click();
  await page.locator('[data-testid="case-choice"][data-choice-id="curb"]').click();
  await page.getByTestId("case-continue-after-feedback").click();
  await page.getByTestId("case-continue").click();
  await page.locator('[data-testid="case-choice"][data-choice-id="admit"]').click();
  await page.getByTestId("case-continue-after-feedback").click();
  await page.getByTestId("case-ending").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "shots/feature-case-result.png" });
  await page.getByTestId("case-rate-3").click();
  await page.waitForTimeout(3600);

  // Library
  await page.getByTestId("open-library").click();
  await page.getByTestId("library-sheet").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "shots/feature-library.png" });
  await page.getByTestId("sheet-close").click();

  // Stats
  await page.getByTestId("open-stats").click();
  await page.getByTestId("stats-sheet").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "shots/feature-stats.png" });
  await page.getByTestId("sheet-close").click();

  // Settings
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-sheet").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "shots/feature-settings.png" });
  await context.close();
}

/* ---------------------------------------------------------------- */
/* Desktop: image upload editor                                      */
/* ---------------------------------------------------------------- */

{
  const context = await browser.newContext({
    ...contextOptions,
    viewport: { width: 1440, height: 960 },
  });
  const page = await context.newPage();
  await openOnboarding(page);
  await page.getByTestId("onboarding-start").click();
  await page.waitForTimeout(500);
  await page.getByTestId("open-library").click();
  await page.getByTestId("library-sheet").waitFor();
  await page.getByTestId("new-image-library").click();
  await page.getByTestId("confirm-privacy").waitFor();
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByTestId("confirm-ok").click();
  const chooser = await chooserPromise;
  await chooser.setFiles("tests/e2e/fixtures/upload.png");
  await page.getByTestId("mask-editor").waitFor();
  const wrap = page.locator(".mask-editor .mask-image-wrap");
  await wrap.waitFor({ state: "visible" });
  const box = await wrap.boundingBox();
  await page.getByTestId("shape-ellipse").click();
  if (box) {
    const start = {
      x: box.x + box.width * 0.3,
      y: box.y + box.height * 0.25,
    };
    const end = {
      x: box.x + box.width * 0.58,
      y: box.y + box.height * 0.58,
    };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, {
      steps: 5,
    });
    await page.mouse.move(end.x, end.y, { steps: 5 });
    await page.mouse.up();
  }
  await page.getByTestId("editor-title").fill("示例：上肢主要神经");
  await page.getByTestId("editor-tags").fill("解剖，神经");
  await page.getByTestId("mask-label-0").fill("肌皮神经");
  await page.waitForTimeout(300);
  await page.screenshot({ path: "shots/feature-editor.png" });
  await context.close();
}

/* ---------------------------------------------------------------- */
/* Mobile                                                            */
/* ---------------------------------------------------------------- */

{
  const context = await browser.newContext({
    ...contextOptions,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await openOnboarding(page);
  await page.getByTestId("onboarding-start").click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "shots/feature-mobile.png" });
  await context.close();
}

await browser.close();
console.log("Screenshots written to shots/.");
