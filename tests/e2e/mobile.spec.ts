import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("mobile: full-screen layout, no sidebars or horizontal overflow, core interactions", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("onboarding-start").waitFor({ state: "visible" });
  await page.getByTestId("onboarding-start").click();
  await expect(page.getByTestId("tab-image")).toBeVisible();

  await expect(page.locator(".stage-side-left")).toBeHidden();
  await expect(page.locator(".stage-side-right")).toBeHidden();
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    window: window.innerWidth,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.window);
  await expect(page.locator(".stage-side-left")).toBeHidden();

  await page.getByTestId("reveal-all").click();
  await expect(page.getByTestId("rating-panel")).toBeVisible();
  await expect(page.getByTestId("rating-panel")).toBeInViewport();
  await page.getByTestId("rate-3").click();
  await expect(page.getByTestId("tab-count-image")).toHaveText("2");

  await page.getByTestId("tab-drill").click();
  await expect(page.getByTestId("feed-pane-drill")).toHaveClass(/is-visible/);
  await page.getByTestId("drill-option-0").click();
  await expect(page.getByTestId("drill-feedback")).toBeVisible();

  await page.getByTestId("tab-case").click();
  await page.getByTestId("start-case").click();
  await expect(page.getByTestId("case-player")).toBeVisible();
  await expect(page.getByTestId("case-continue")).toBeInViewport();
});
