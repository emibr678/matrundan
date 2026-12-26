import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetDemoStateBeforeNavigation } from "./helpers/demo-state";

/**
 * Lägg till ditt omdöme, Redigera omdöme och Redigera besök i samma skal som
 * Registrera besök (Issue #577, leveransdel 3).
 */
test.use({ viewport: { width: 360, height: 800 } });

async function expectNoOverflow(page: Page, dialog: Locator) {
  const widths = await dialog.evaluate((element) => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    dialog: element.scrollWidth - element.clientWidth,
  }));
  expect(widths).toEqual({ page: 0, dialog: 0 });
  await expect(page.getByRole("dialog").last()).toBeVisible();
}

const discardPrompt = (page: Page) => page.getByRole("alertdialog", { name: "Släng utkastet?" });

async function openExample(page: Page, path: string) {
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto(path);
}

async function openEditVisit(page: Page) {
  await page.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Redigera besök" }).click();
  const edit = page.getByRole("dialog", { name: "Redigera besök" });
  await expect(edit).toBeVisible();
  return edit;
}

test("nytt omdöme börjar på rubriken, skyddar utkastet och återför fokus", async ({ page }) => {
  await openExample(page, "/matstallen/p3?visit=v2");
  const trigger = page.getByRole("button", { name: "Lägg till ditt omdöme" });
  await trigger.click();

  const review = page.getByRole("dialog", { name: "Ditt omdöme" });
  await expect(review.getByRole("heading", { name: "Ditt omdöme" })).toBeFocused();
  await expect(review.getByText("Tacoateljén", { exact: true })).toBeVisible();
  // Besöket går inte att ändra härifrån.
  await expect(review.getByRole("button", { name: /^Ändra besöket/ })).toHaveCount(0);
  await expectNoOverflow(page, review);

  // Ett halvt betyg går inte att spara, och Rensa tar bort det.
  await review.getByRole("radio", { name: "Smak: 4 av 5" }).click();
  await expect(review.getByText("Fyll i alla betyg för att spara.")).toBeVisible();
  await expect(review.getByRole("button", { name: "Spara omdöme" })).toBeDisabled();
  await review.getByRole("button", { name: "Rensa" }).click();
  await expect(review.getByText("Fyll i alla betyg för att spara.")).toHaveCount(0);

  await review.getByLabel("Din kommentar").fill("Ett utkast");
  await page.goBack();
  await discardPrompt(page).getByRole("button", { name: "Fortsätt skriva" }).click();
  await expect(discardPrompt(page)).toHaveCount(0);
  await expect(review.getByLabel("Din kommentar")).toHaveValue("Ett utkast");
  await page.keyboard.press("Escape");
  await discardPrompt(page).getByRole("button", { name: "Släng" }).click();
  await expect(review).toHaveCount(0);
  await expect(page).toHaveURL(/\/matstallen\/p3\?visit=v2$/);
  await expect(trigger).toBeFocused();
});

test("telefonens bakåtknapp går från omdömet tillbaka till Hem", async ({ page }) => {
  await page.goto("/exempel");
  await page.getByRole("button", { name: "Välj besök att lämna omdöme på" }).click();
  await page
    .getByRole("dialog", { name: "Besök att tycka till om" })
    .getByRole("link", { name: /Tacoateljén/ })
    .click();
  await page.getByRole("button", { name: "Lägg till ditt omdöme" }).click();
  await expect(page.getByRole("dialog", { name: "Ditt omdöme" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/exempel$/);
  await expect(page.getByText("Du har 2 besök att tycka till om")).toBeVisible();
});

test("redigerat omdöme frågar bara när något är ändrat", async ({ page }) => {
  await openExample(page, "/matstallen/p1?visit=v10");
  const trigger = page
    .locator('[data-review-id="review-v10-alex"]')
    .getByRole("button", { name: "Ändra ditt omdöme" });
  await trigger.click();
  const review = page.getByRole("dialog", { name: "Redigera ditt omdöme" });
  await expect(review.getByRole("heading", { name: "Redigera ditt omdöme" })).toBeFocused();
  await expectNoOverflow(page, review);

  await page.goBack();
  await expect(review).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await review.getByRole("radio", { name: "Smak: 2 av 5" }).click();
  await review.getByRole("button", { name: "Stäng" }).click();
  await discardPrompt(page).getByRole("button", { name: "Släng" }).click();
  await expect(review).toHaveCount(0);

  // Det slängda utkastet får inte följa med till nästa gång.
  await trigger.click();
  await expect(review.getByRole("radio", { name: "Smak: 4 av 5" })).toBeChecked();
});

test("redigera besök skyddar ändringar och återför fokus till Besöksalternativ", async ({
  page,
}) => {
  await resetDemoStateBeforeNavigation(page);
  await page.goto("/matstallen/p2?demo=1&visit=v1");
  const menu = page.getByRole("button", { name: "Besöksalternativ" });

  let edit = await openEditVisit(page);
  await expect(edit.getByRole("heading", { name: "Redigera besök" })).toBeFocused();
  await expectNoOverflow(page, edit);
  await page.goBack();
  await expect(edit).toHaveCount(0);
  await expect(page).toHaveURL(/visit=v1/);
  await expect(menu).toBeFocused();

  // Fram och tillbaka till samma val är ingen ändring.
  edit = await openEditVisit(page);
  await edit.getByRole("button", { name: "Lunch", exact: true }).click();
  await edit.getByRole("button", { name: "Fika", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(edit).toHaveCount(0);

  edit = await openEditVisit(page);
  await edit.getByRole("button", { name: /^Lägg till Johan/ }).click();
  await edit.getByRole("button", { name: "Stäng" }).click();
  await discardPrompt(page).getByRole("button", { name: "Släng" }).click();
  await expect(edit).toHaveCount(0);
  await expect(menu).toBeFocused();

  edit = await openEditVisit(page);
  await expect(edit.getByRole("button", { name: /^Lägg till Johan/ })).toBeVisible();
});

test("redigera besök lägger till en gäst och sparar datum", async ({ page }) => {
  await resetDemoStateBeforeNavigation(page);
  await page.goto("/matstallen/p2?demo=1&visit=v1");

  let edit = await openEditVisit(page);
  await edit.getByRole("button", { name: "Lägg till gäst" }).click();
  await edit.getByLabel("Gästens namn").fill("  Aya   Berg ");
  await edit.getByLabel("Gästens namn").press("Enter");
  await edit.getByRole("button", { name: "I går", exact: true }).click();
  await expectNoOverflow(page, edit);
  // Ett namn som skrivits utan Lägg till följer också med.
  await edit.getByRole("button", { name: "Lägg till gäst" }).click();
  await edit.getByLabel("Gästens namn").fill("Bo");
  await edit.getByRole("button", { name: "Spara ändringar" }).click();
  await expect(edit).toHaveCount(0);

  edit = await openEditVisit(page);
  await expect(edit.getByRole("button", { name: "Ta bort gästen Aya Berg" })).toBeVisible();
  await expect(edit.getByRole("button", { name: "Ta bort gästen Bo" })).toBeVisible();
  await expect(edit.getByRole("button", { name: "I går", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("telefonens bakåtknapp stänger en fråga ovanpå flödet utan att röra ändringarna", async ({
  page,
}) => {
  await openExample(page, "/matstallen/p2?visit=v1");
  const edit = await openEditVisit(page);
  const takeaway = edit.getByRole("switch", { name: "Hämtmat" });
  await takeaway.click();
  await edit.getByRole("button", { name: "Spara ändringar" }).click();
  const question = page.getByRole("alertdialog", { name: "Spara som hämtmat?" });
  await expect(question).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(takeaway).toBeChecked();
  await expect(page).toHaveURL(/visit=v1/);

  // Nästa bakåt gäller flödet och skyddar ändringen.
  await page.goBack();
  await expect(discardPrompt(page)).toBeVisible();
  await page.goBack();
  await expect(discardPrompt(page)).toHaveCount(0);
  await expect(takeaway).toBeChecked();
});
