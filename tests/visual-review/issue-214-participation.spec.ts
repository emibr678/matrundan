import { expect, test, type Page } from "@playwright/test";
import { captureScreens as capture } from "./capture";

// The live guest-to-member flows (#214, #497) are asserted in
// tests/e2e/issue-214-guest-member-confirmation.spec.ts at 360 px and desktop.
// This file keeps the example group's received participation prompt.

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

test("fånga exempelgruppens mottagna deltagandefråga", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/exempel", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Återställ" }).click();
  await expect(page.getByText("Exempelgruppen är återställd.", { exact: true })).toBeVisible();

  await page.goto("/matstallen/p9?visit=v9", { waitUntil: "domcontentloaded" });
  const visitDialog = page.getByRole("dialog").first();
  const prompt = visitDialog.getByLabel("Bekräfta deltagande");
  await expect(prompt).toBeVisible();
  await expect(visitDialog.getByRole("button", { name: "Lägg till deltagare" })).toHaveCount(0);
  await stabilize(page);
  await capture(page, testInfo, "issue-214-bekrafta-deltagande");
});
