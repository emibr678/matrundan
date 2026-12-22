import { expect, test, type Page } from "@playwright/test";
import { captureScreens as capture } from "./capture";

// The live sharing and photo flows of #179/#522 are asserted and captured in
// tests/e2e/visit-sharing-consistency.spec.ts. This file keeps only the example
// group view that has no E2E counterpart.

async function stabilize(page: Page) {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-delay: 0s !important;
        animation-duration: 0s !important;
        caret-color: transparent !important;
        scroll-behavior: auto !important;
        transition-delay: 0s !important;
        transition-duration: 0s !important;
      }
    `,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  const widths = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

test("fånga delat besök med bild i exempelgruppen", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/exempel", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Återställ" }).click();
  await expect(page.getByText("Exempelgruppen är återställd.", { exact: true })).toBeVisible();

  await page.goto("/matstallen/p9?visit=v9", { waitUntil: "domcontentloaded" });
  const visitDialog = page.getByRole("dialog").first();
  await expect(visitDialog.getByText("Delat besök", { exact: true })).toBeVisible();
  await expect(
    visitDialog.getByRole("heading", { name: /Bild från besöket|Bilder från besöket/ }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-delat-besok-med-bild");
});
