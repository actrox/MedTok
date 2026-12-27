import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

test.use({ acceptDownloads: true });

async function dismissOnboarding(page: Page) {
  const onboarding = page.getByTestId("onboarding-start");
  await onboarding.waitFor({ state: "visible", timeout: 30_000 });
  await onboarding.click();
  await expect(page.getByTestId("tab-image")).toBeVisible();
}

async function openApp(page: Page) {
  await page.goto("/");
  await dismissOnboarding(page);
}

async function waitForApp(page: Page) {
  await expect(page.getByTestId("tab-image")).toBeVisible();
}

async function counts(page: Page) {
  return {
    image: Number(await page.getByTestId("tab-count-image").innerText()),
    drill: Number(await page.getByTestId("tab-count-drill").innerText()),
    case: Number(await page.getByTestId("tab-count-case").innerText()),
  };
}

const fixtureImage = path.resolve(
  process.cwd(),
  "tests",
  "e2e",
  "fixtures",
  "upload.png",
);

test.describe("MedTok desktop", () => {
  test("first launch: onboarding, three tabs, starter content, no external requests", async ({
    page,
  }) => {
    const requests: string[] = [];
    const failed: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (url.startsWith("http://") || url.startsWith("https://")) {
        requests.push(url);
      }
    });
    page.on("requestfailed", (request) => failed.push(request.url()));

    await page.goto("/");
    await expect(page.getByTestId("onboarding")).toBeVisible();
    await expect(page.getByTestId("onboarding")).toContainText("仅供医学教育");
    await expect(page.getByTestId("onboarding")).toContainText("不是医疗器械");
    await page.getByTestId("onboarding-start").click();

    await expect(page.getByTestId("tab-image")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("tab-drill")).toBeVisible();
    await expect(page.getByTestId("tab-case")).toBeVisible();
    await expect(page.getByTestId("feed-pane-image")).toHaveClass(/is-visible/);

    expect(await counts(page)).toEqual({ image: 3, drill: 8, case: 1 });
    await expect(page.getByTestId("feed-slide-active")).toContainText("示例");
    await expect(page.getByTestId("feed-pane-drill")).not.toHaveClass(/is-visible/);

    const origin = new URL(page.url()).origin;
    const external = requests.filter((url) => {
      try {
        return new URL(url).origin !== origin;
      } catch {
        return false;
      }
    });
    expect(external).toEqual([]);
    expect(failed).toEqual([]);
  });

  test("image occlusion: reveal, self-rate, queue advances and persists", async ({
    page,
  }) => {
    await openApp(page);
    expect(await counts(page)).toEqual({ image: 3, drill: 8, case: 1 });

    await page.getByTestId("reveal-all").click();
    await expect(page.getByTestId("rating-panel")).toBeVisible();
    await expect(page.locator(".revealed-list li")).toHaveCount(3);
    await page.getByTestId("rate-3").click();
    await expect(page.getByTestId("tab-count-image")).toHaveText("2");
    await expect(page.getByTestId("feed-slide-active")).toBeVisible();

    await page.reload();
    await waitForApp(page);
    await expect(page.getByTestId("onboarding")).toHaveCount(0);
    await expect(page.getByTestId("tab-count-image")).toHaveText("2");
    expect((await counts(page)).drill).toBe(8);
  });

  test("ABG drill: answer, feedback, stepwise explanation, rating", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("tab-drill").click();
    await expect(page.getByTestId("feed-pane-drill")).toHaveClass(/is-visible/);

    await expect(page.getByTestId("feed-slide-active")).toContainText("ABG");
    await page.getByTestId("drill-option-0").click();
    await expect(page.getByTestId("drill-feedback")).toBeVisible();
    await expect(page.locator('[data-correct="true"]')).toHaveCount(1);
    await expect(page.getByTestId("rating-panel")).toBeVisible();

    await page.locator(".feed-pane.is-visible .explanation-details summary").click();
    await expect(page.locator(".explanation-panel")).toContainText("第 1 步");
    await expect(page.locator(".explanation-panel")).toContainText("结论");

    await page.getByTestId("rate-3").click();
    await expect(page.getByTestId("tab-count-drill")).toHaveText("7");

    await page.reload();
    await waitForApp(page);
    await expect(page.getByTestId("onboarding")).toHaveCount(0);
    expect(await counts(page)).toEqual({ image: 3, drill: 7, case: 1 });
  });

  test("case: exit, refresh, resume, complete with full score", async ({ page }) => {
    await openApp(page);
    await page.getByTestId("tab-case").click();
    await expect(page.getByTestId("feed-pane-case")).toHaveClass(/is-visible/);
    await page.getByTestId("start-case").click();
    await expect(page.getByTestId("case-player")).toBeVisible();

    await page.getByTestId("case-continue").click();
    await page.locator('[data-testid="case-choice"][data-choice-id="xray"]').click();
    await expect(page.getByTestId("case-feedback")).toBeVisible();
    await page.getByTestId("case-exit").click();
    await expect(page.getByTestId("case-player")).toHaveCount(0);

    await page.reload();
    await waitForApp(page);
    await expect(page.getByTestId("onboarding")).toHaveCount(0);
    await expect(page.getByTestId("tab-case")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("feed-pane-case")).toHaveClass(/is-visible/);
    await expect(page.getByTestId("start-case")).toContainText("继续病例");

    await page.getByTestId("start-case").click();
    await expect(page.getByTestId("case-player")).toBeVisible();
    await expect(page.locator(".case-progress-text")).toContainText("第 3 / 7 步");

    await page.getByTestId("case-continue").click();
    await page.locator('[data-testid="case-choice"][data-choice-id="curb"]').click();
    await page.getByTestId("case-continue-after-feedback").click();
    await page.getByTestId("case-continue").click();
    await page.locator('[data-testid="case-choice"][data-choice-id="admit"]').click();
    await page.getByTestId("case-continue-after-feedback").click();
    await expect(page.getByTestId("case-ending")).toBeVisible();
    await expect(page.getByTestId("case-score")).toHaveText(/15\s*\/\s*15/);
    await expect(page.getByTestId("case-ending")).toContainText("仅供医学教育");

    await page.getByTestId("case-rate-3").click();
    await expect(page.getByTestId("case-player")).toHaveCount(0);
    await expect(page.getByTestId("tab-count-case")).toHaveText("0");
  });

  test("image import: privacy notice, mask editor, save, viewer and edit", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await page.getByTestId("new-image-library").click();
    await expect(page.getByTestId("confirm-privacy")).toBeVisible();
    await expect(page.getByTestId("confirm-privacy")).toContainText(
      "不要放入患者可识别信息",
    );

    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByTestId("confirm-ok").click();
    const chooser = await chooserPromise;
    await chooser.setFiles(fixtureImage);
    await expect(page.getByTestId("mask-editor")).toBeVisible();

    const wrap = page.locator(".mask-editor .mask-image-wrap");
    await expect(wrap).toBeVisible();
    const box = await wrap.boundingBox();
    if (!box) throw new Error("image box not available");
    await page.getByTestId("shape-ellipse").click();
    const start = {
      x: box.x + box.width * 0.28,
      y: box.y + box.height * 0.25,
    };
    const end = {
      x: box.x + box.width * 0.56,
      y: box.y + box.height * 0.58,
    };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, {
      steps: 5,
    });
    await page.mouse.move(end.x, end.y, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator(".mask-row")).toHaveCount(1);

    await page.getByTestId("editor-title").fill("E2E 新图卡");
    await page.getByTestId("mask-label-0").fill("测试结构");
    await expect(page.getByTestId("editor-save")).toBeEnabled();
    await page.getByTestId("editor-save").click();
    await expect(page.getByTestId("mask-editor")).toHaveCount(0);
    await expect(page.getByTestId("feed-pane-image")).toHaveClass(/is-visible/);
    await expect(page.getByTestId("tab-count-image")).toHaveText("4");

    const activeSlide = page.getByTestId("feed-slide-active");
    await expect(activeSlide.locator(".mask-card-title h2")).toHaveText(
      "E2E 新图卡",
    );
    await expect(activeSlide.locator(".mask-block.mask-ellipse")).toHaveCount(1);

    await activeSlide.getByTestId("open-viewer").click();
    await expect(page.getByTestId("image-viewer")).toBeVisible();
    await page.getByTestId("viewer-close").click();
    await expect(page.getByTestId("image-viewer")).toHaveCount(0);

    await activeSlide.getByTestId("edit-image-card").click();
    await expect(page.getByTestId("mask-editor")).toBeVisible();
    await expect(page.getByTestId("editor-title")).toHaveValue("E2E 新图卡");
    await page.getByTestId("editor-title").fill("E2E 新图卡（已编辑）");
    await page.getByTestId("editor-save").click();
    await expect(page.getByTestId("mask-editor")).toHaveCount(0);
    await expect(
      page.getByTestId("feed-slide-active").locator(".mask-card-title h2"),
    ).toHaveText("E2E 新图卡（已编辑）");

    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await expect(page.getByTestId("library-image-row")).toHaveCount(4);
  });

  test("library: search, pause/resume, status filter and template toggle", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await expect(page.getByTestId("library-image-row")).toHaveCount(3);

    await page.getByTestId("library-search").fill("神经");
    await expect(page.getByTestId("library-image-row")).toHaveCount(1);
    await page.getByTestId("library-search").fill("");
    await expect(page.getByTestId("library-image-row")).toHaveCount(3);

    const firstRow = page.getByTestId("library-image-row").first();
    await firstRow.getByRole("button", { name: "暂停这张卡" }).click();
    await expect(firstRow).toContainText("已暂停");
    await page.getByTestId("sheet-close").click();
    await expect(page.getByTestId("tab-count-image")).toHaveText("2");

    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await page.getByTestId("library-status").selectOption("suspended");
    await expect(page.getByTestId("library-image-row")).toHaveCount(1);
    await page
      .getByTestId("library-image-row")
      .first()
      .getByRole("button", { name: "恢复这张卡" })
      .click();
    await page.getByTestId("sheet-close").click();
    await expect(page.getByTestId("tab-count-image")).toHaveText("3");

    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await page.getByTestId("library-tab-drill").click();
    await expect(page.getByTestId("library-template-row")).toHaveCount(8);
    await page.getByTestId("template-toggle").first().click();
    await page.getByTestId("sheet-close").click();
    await expect(page.getByTestId("tab-count-drill")).toHaveText("7");

    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await page.getByTestId("library-tab-case").click();
    await expect(page.getByTestId("library-case-row")).toHaveCount(1);
    await expect(page.getByTestId("import-case-pack")).toBeVisible();
    await expect(page.getByTestId("download-case-pack-template")).toBeVisible();
  });

  test("case pack: download template and import it into the library", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("open-library").click();
    await page.getByTestId("library-sheet").waitFor();
    await page.getByTestId("library-tab-case").click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("download-case-pack-template").click();
    const download = await downloadPromise;
    const templatePath = await download.path();
    expect(templatePath).toBeTruthy();

    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByTestId("import-case-pack").click();
    const chooser = await chooserPromise;
    await chooser.setFiles(templatePath as string);
    await expect(page.getByTestId("toast")).toContainText("病例包已导入");
    await expect(page.getByTestId("library-case-row")).toHaveCount(2);
    await expect(page.getByTestId("library-sheet")).toContainText(
      "病例标题（请替换）",
    );
  });

  test("backup: export, clear, replace-import restores content and progress", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("reveal-all").click();
    await page.getByTestId("rate-3").click();
    await expect(page.getByTestId("tab-count-image")).toHaveText("2");
    const before = await counts(page);

    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-sheet").waitFor();
    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("export-backup").click();
    const download = await downloadPromise;
    const backupPath = await download.path();
    expect(backupPath).toBeTruthy();
    await expect(page.getByTestId("toast")).toContainText("已导出备份");
    await page.getByTestId("sheet-close").click();

    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-sheet").waitFor();
    await page.getByTestId("clear-all").click();
    await expect(page.getByTestId("confirm-clear")).toBeVisible();
    await page.getByTestId("confirm-ok").click();
    await expect(page.getByTestId("toast")).toContainText("已清空本地数据");
    await page.getByTestId("sheet-close").click();
    expect(await counts(page)).toEqual({ image: 0, drill: 0, case: 0 });

    await page.getByTestId("open-settings").click();
    await page.getByTestId("settings-sheet").waitFor();
    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByTestId("import-backup-replace").click();
    const chooser = await chooserPromise;
    await chooser.setFiles(backupPath as string);
    await expect(page.getByTestId("confirm-backup-replace")).toBeVisible();
    await page.getByTestId("confirm-ok").click();
    await expect(page.getByTestId("toast")).toContainText("导入完成");
    await page.getByTestId("sheet-close").click();
    expect(await counts(page)).toEqual(before);

    await page.reload();
    await waitForApp(page);
    await expect(page.getByTestId("onboarding")).toHaveCount(0);
    expect(await counts(page)).toEqual(before);
  });

  test("keyboard: arrows navigate, space reveals, number selects a drill option", async ({
    page,
  }) => {
    await openApp(page);
    await page.locator(".feed-pane.is-visible .feed-scroll").focus();
    const firstId = await page
      .getByTestId("feed-slide-active")
      .getAttribute("data-item-id");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () =>
        page.getByTestId("feed-slide-active").getAttribute("data-item-id"),
      )
      .not.toBe(firstId);
    await page.keyboard.press("ArrowUp");
    await expect
      .poll(async () =>
        page.getByTestId("feed-slide-active").getAttribute("data-item-id"),
      )
      .toBe(firstId);

    await page.locator(".feed-pane.is-visible .feed-scroll").focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("rating-panel")).toBeVisible();

    await page.getByTestId("tab-drill").click();
    await expect(page.getByTestId("feed-pane-drill")).toHaveClass(/is-visible/);
    await page.keyboard.press("1");
    await expect(page.getByTestId("drill-feedback")).toBeVisible();
  });
});
