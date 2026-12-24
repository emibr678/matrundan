import { expect, test, type Page } from "@playwright/test";

import {
  chooseVisitMeal,
  continueToReview,
  finishVisitReceipt,
  saveVisitButton,
  visitComment,
} from "./helpers/visit-registration";

/**
 * Issue #577 — Registrera besök i två steg. Täcker utkastskyddet (✕, Esc,
 * systemets bakåt), Tillbaka från steg 2, kvittot och 360 px i demoläget.
 */

async function resetDemo(page: Page, path: string) {
  await page.goto(`${path}${path.includes("?") ? "&" : "?"}demo=1`);
  await page.evaluate(() => {
    localStorage.removeItem("matrundan.state.v1");
    sessionStorage.clear();
  });
  await page.goto(`${path}${path.includes("?") ? "&" : "?"}demo=1`);
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const metrics = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(metrics.scroll, context).toBeLessThanOrEqual(metrics.client);
}

function flow(page: Page) {
  return page.getByRole("dialog", { name: "Registrera besök" });
}

test("två steg med kvitto i ett helskärmslager på 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await resetDemo(page, "/matstallen/p5");
  const opener = page.getByRole("button", { name: /^Registrera besök/ }).first();
  await opener.click();

  const dialog = flow(page);
  await expect(dialog.getByRole("heading", { name: "Registrera besök" })).toBeFocused();
  await expect(dialog.getByText("Steg 1 av 2 · Nästa: betyg och kommentar")).toBeVisible();
  await expect(dialog.getByRole("progressbar")).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.width).toBe(360);
  await expectNoHorizontalOverflow(page, "steg 1");

  await chooseVisitMeal(dialog, "Lunch");
  await continueToReview(dialog);
  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeFocused();
  await expect(dialog.getByText("Steg 2 av 2", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Ändra besöket: I dag · Lunch/ })).toBeVisible();
  await expectNoHorizontalOverflow(page, "steg 2");

  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await dialog.getByRole("radio", { name: `${dimension}: 4 av 5` }).click();
  }
  await visitComment(dialog).fill("Krispig och god.");
  await saveVisitButton(dialog).click();

  await expect(dialog.getByRole("heading", { name: /^Besöket på .+ är sparat$/ })).toBeVisible();
  await expect(dialog.getByText("4,0 av 5", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Krispig och god.")).toBeVisible();
  await expectNoHorizontalOverflow(page, "kvittot");
  // Inget utkast kvar: Esc stänger kvittot utan fråga.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrera besök igen" })).toBeFocused();
});

test("Tillbaka från steg 2 behåller det ifyllda och ändrar besöket", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await resetDemo(page, "/matstallen/p5");
  await page
    .getByRole("button", { name: /^Registrera besök/ })
    .first()
    .click();
  const dialog = flow(page);

  await continueToReview(dialog);
  await dialog.getByRole("radio", { name: "Smak: 5 av 5" }).click();
  await visitComment(dialog).fill("Mer chili nästa gång.");

  await dialog.getByRole("button", { name: /^Ändra besöket:/ }).click();
  await expect(dialog.getByRole("heading", { name: "Registrera besök" })).toBeVisible();
  await chooseVisitMeal(dialog, "Lunch");
  // Ett gästnamn som skrivits utan Lägg till följer också med.
  await dialog.getByRole("button", { name: "Lägg till gäst" }).click();
  await dialog.getByLabel("Gästens namn").fill("Bo");
  await continueToReview(dialog);
  await expect(dialog.getByRole("button", { name: /^Ändra besöket:.* 2 med$/ })).toBeVisible();
  await expect(visitComment(dialog)).toHaveValue("Mer chili nästa gång.");
  await expect(dialog.getByRole("radio", { name: "Smak: 5 av 5" })).toBeChecked();
  await expect(dialog.getByText("3 kvar, sedan räknas helheten ut.")).toBeVisible();
  await expect(saveVisitButton(dialog)).toBeDisabled();
  await expect(dialog.getByText("Fyll i alla betyg eller rensa för att spara.")).toBeVisible();

  // Systemets bakåt går ett steg bakåt, inte ut ur flödet.
  await page.goBack();
  await expect(dialog.getByRole("heading", { name: "Registrera besök" })).toBeVisible();
  await expect(page).toHaveURL(/\/matstallen\/p5/);
});

test("ett ändrat utkast frågar innan det släpps via ✕, Esc och bakåt", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await resetDemo(page, "/matstallen/p5");
  const opener = page.getByRole("button", { name: /^Registrera besök/ }).first();

  // Orört utkast: ✕ stänger direkt.
  await opener.click();
  await flow(page).getByRole("button", { name: "Stäng" }).click();
  await expect(flow(page)).toBeHidden();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await opener.click();
  const dialog = flow(page);
  await chooseVisitMeal(dialog, "Lunch");

  await dialog.getByRole("button", { name: "Stäng" }).click();
  const discard = page.getByRole("alertdialog", { name: "Släng utkastet?" });
  await expect(discard).toContainText("Det du har fyllt i om besöket på");
  await discard.getByRole("button", { name: "Fortsätt skriva" }).click();
  await expect(discard).toHaveCount(0);
  await expect(
    dialog.getByRole("group", { name: "Tillfälle" }).getByRole("button", { name: "Lunch" }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("Escape");
  await expect(discard).toBeVisible();
  await discard.getByRole("button", { name: "Fortsätt skriva" }).click();

  // Klick utanför lagret stänger aldrig (desktop): bara i steg 1 går systemets bakåt till frågan.
  await page.goBack();
  await expect(discard).toBeVisible();
  await expect(page).toHaveURL(/\/matstallen\/p5/);
  await discard.getByRole("button", { name: "Släng", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Öppnas på nytt utan det slängda utkastet.
  await opener.click();
  await expect(
    flow(page).getByRole("group", { name: "Tillfälle" }).getByRole("button", { name: "Lunch" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("Ett glas har inget betyg och kvittot nämner övriga deltagare", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await resetDemo(page, "/matstallen/p5");
  await page
    .getByRole("button", { name: /^Registrera besök/ })
    .first()
    .click();
  const dialog = flow(page);

  const participants = dialog.getByRole("button", { name: /^Lägg till .+ som deltagare$/ });
  await participants.first().click();
  await chooseVisitMeal(dialog, "Ett glas");
  await expect(dialog.getByRole("switch", { name: "Markera besöket som Hämtmat" })).toHaveCount(0);
  await expect(dialog.getByText("Steg 1 av 2 · Nästa: kommentar och bilder")).toBeVisible();
  await continueToReview(dialog);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(saveVisitButton(dialog)).toBeEnabled();
  await saveVisitButton(dialog).click();
  await expect(dialog.getByText(/kan lägga till sina egna kommentarer\.$/)).toBeVisible();
  await expect(dialog.getByText("Inget betyg för Ett glas", { exact: true })).toBeVisible();
  await finishVisitReceipt(dialog);
});
