import { expect, test, type Page } from "@playwright/test";

import {
  continueToReview,
  expectVisitReceipt,
  finishVisitReceipt,
  saveVisitButton,
} from "./helpers/visit-registration";

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth, `${context} ska inte ha horisontell overflow`).toBeLessThanOrEqual(
    overflow.clientWidth + 1,
  );
}

test.use({ viewport: { width: 360, height: 800 } });

test("exempelgruppen visar personlig status, gäster, historik och avsiktlig karta", async ({
  page,
}) => {
  await page.goto("/exempel");

  await expect(page.getByText("Du testar gruppen som Alex, gruppens ägare.")).toBeVisible();
  await expect(page.getByText("Du har inte svarat än").first()).toBeVisible();
  await expectNoHorizontalOverflow(page, "Hem i exempelgruppen");

  await page.getByRole("button", { name: /Öppna dagsvaren för/ }).click();
  const planning = page.getByRole("dialog");
  const canButton = planning.getByRole("button", { name: "Jag kan", exact: true });
  await canButton.click();
  await expect(canButton).toHaveAttribute("aria-pressed", "true");
  await expect(planning.getByText(/Kan:/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Du kan", { exact: true }).first()).toBeVisible();

  await page.goto("/matstallen/p1");
  await page.getByRole("button", { name: "Registrera besök" }).click();

  const flow = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(flow.getByRole("heading", { name: "Vilka var med?" })).toBeVisible();
  const registrar = flow.getByRole("button", { name: "Alex, du, deltagare" });
  await expect(registrar).toBeDisabled();
  await expect(registrar.getByText("Du", { exact: true })).toBeVisible();
  await expect(
    flow.getByText("Gäster hör bara till besöket och visas anonymt vid delning."),
  ).toHaveCount(0);
  await flow.getByRole("button", { name: "Lägg till gäst" }).click();
  await expect(
    flow.getByText("Gäster hör bara till besöket och visas anonymt vid delning."),
  ).toBeVisible();
  await flow.getByLabel("Gästens namn").fill("Maja");
  await flow.getByRole("button", { name: "Lägg till", exact: true }).click();
  await expect(flow.getByLabel("Gästens namn")).toHaveCount(0);
  await expect(flow.getByRole("button", { name: "Ta bort gästen Maja" })).toBeVisible();

  await continueToReview(flow);
  await expect(flow.getByText("I dag · Middag · 2 med")).toBeVisible();
  await expect(flow.getByText(/Bilden beskärs inte/)).toHaveCount(0);
  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await flow.getByRole("radio", { name: `${dimension}: 5 av 5` }).click();
  }
  await expect(flow.getByText("Helheten är snittet av dina betyg.")).toBeVisible();
  await saveVisitButton(flow).click();
  await expectVisitReceipt(flow, "Rundans Bistro");
  // Gäster räknas inte i raden om egna betyg; ingen annan medlem deltog.
  await expect(flow.getByText(/kan lägga till sina egna betyg/)).toHaveCount(0);
  await expect(flow.getByText("du, Maja", { exact: true })).toBeVisible();
  await finishVisitReceipt(flow);

  await page.goto("/besok");
  await expect(page.getByRole("heading", { name: "Alla besök" })).toBeVisible();
  await expect(page.getByText("Maja · Gäst")).toBeVisible();
  await expectNoHorizontalOverflow(page, "besökshistoriken");

  await page
    .getByRole("button", { name: /Öppna besöket på Rundans Bistro/ })
    .first()
    .click();
  const visitDialog = page.getByRole("dialog");
  const participants = visitDialog.getByRole("group", { name: "Deltagare" });
  await expect(participants.getByText("Maja", { exact: true })).toBeVisible();
  await expect(participants.getByText("Gäst", { exact: true })).toBeVisible();
  await expect(
    visitDialog.getByText("Gäster hör bara till besöket och räknas inte som gruppmedlemmar."),
  ).toHaveCount(0);
  await visitDialog.getByRole("button", { name: "Besöksalternativ" }).click();
  await expect(page.getByRole("menuitem", { name: "Redigera besök" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Jag var inte med" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await visitDialog.getByRole("button", { name: "Stäng", exact: true }).click();

  await page.goto("/matstallen");
  await page.getByRole("button", { name: "Karta" }).click();
  await expect(page.locator('[data-map-renderer="example-static"]')).toBeVisible();
  await expect(
    page.getByText(
      "Exempelgruppen använder fiktiva ställen. I riktiga grupper visas den vanliga kartbakgrunden här.",
    ),
  ).toBeVisible();
  await expect(page.getByText(/Kartan kunde inte/)).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "exempelgruppens demokarta");
});
