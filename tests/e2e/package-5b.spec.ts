import { expect, test, type Locator, type Page } from "@playwright/test";

test.setTimeout(60_000);

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const metrics = await page.evaluate(() => ({
    documentClientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyClientWidth: document.body.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));

  expect(
    metrics.documentScrollWidth,
    `${context}: dokumentet får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(metrics.documentClientWidth);
  expect(
    metrics.bodyScrollWidth,
    `${context}: body får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(metrics.bodyClientWidth);
}

function suggestionRow(dialog: Locator, name: string) {
  return dialog.locator("[data-bulk-selected]:visible").filter({ hasText: name }).first();
}

function existingSection(dialog: Locator, count: number) {
  return dialog.getByRole("button", {
    name: `Redan i gruppen (${count})`,
    exact: true,
  });
}

async function readExistingCount(dialog: Locator) {
  const trigger = dialog.getByRole("button", { name: /Redan i gruppen \(\d+\)/ }).first();
  await expect(trigger).toBeVisible();
  const match = (await trigger.innerText()).match(/\((\d+)\)/);
  if (!match) throw new Error("Kunde inte läsa antalet ställen som redan finns i gruppen.");
  return Number(match[1]);
}

async function selectForBulk(dialog: Locator, name: string) {
  await dialog
    .getByRole("checkbox", { name: `Välj ${name} för att lägga till flera`, exact: true })
    .click();
}

test("normalläget är enkelt och flera sökträffar kan väljas i ett separat läge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen?demo=1");

  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  const radius = dialog.getByRole("combobox", {
    name: "Avstånd runt adresser och platser",
    exact: true,
  });
  await radius.click();
  await page.getByRole("option", { name: "10 km" }).click();
  await expect(radius).toContainText("10 km");
  await dialog.getByRole("button", { name: "Dölj sökområden" }).click();
  const firstRow = suggestionRow(dialog, "Päronträdets Trattoria");
  await expect(firstRow).toBeVisible();
  const firstPlaceAction = firstRow.getByRole("button", {
    name: "Visa information om Päronträdets Trattoria",
    exact: true,
  });
  await expect(firstPlaceAction).toBeVisible();
  await expect(firstRow.getByRole("button")).toHaveCount(1);
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  const initialExistingCount = await readExistingCount(dialog);

  const resultHeading = dialog
    .getByRole("heading", { name: "Ställen att lägga till", exact: true })
    .first();
  const listToggle = dialog.getByRole("button", { name: "Lista", exact: true }).first();
  const bulkToggle = dialog.getByRole("button", { name: "Välj flera", exact: true }).first();
  await expect(resultHeading).toBeVisible();
  await expect(listToggle).toBeVisible();
  await expect(bulkToggle).toBeVisible();
  const [headingBox, listBox, bulkBox] = await Promise.all([
    resultHeading.boundingBox(),
    listToggle.boundingBox(),
    bulkToggle.boundingBox(),
  ]);
  if (!headingBox || !listBox || !bulkBox) {
    throw new Error("Kunde inte mäta de synliga mobilkontrollerna för sökresultaten.");
  }
  expect(headingBox.y).toBeLessThan(listBox.y);
  expect(listBox.y).toBeLessThan(bulkBox.y);

  await bulkToggle.click();
  await expect(dialog.getByRole("button", { name: "Avbryt", exact: true })).toBeVisible();
  await expect(firstPlaceAction).toHaveCount(0);
  await selectForBulk(dialog, "Päronträdets Trattoria");
  await expect(dialog.getByText("1 ställe valt", { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", {
      name: "Välj Päronträdets Trattoria för att lägga till flera",
      exact: true,
    }),
  ).toBeChecked();

  await dialog.getByRole("button", { name: "Avbryt", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Välj flera", exact: true })).toBeVisible();
  await expect(dialog.getByText("1 ställe valt", { exact: true })).toHaveCount(0);
  await expect(firstPlaceAction).toBeVisible();

  await dialog.getByRole("button", { name: "Välj flera", exact: true }).click();
  await selectForBulk(dialog, "Päronträdets Trattoria");
  await selectForBulk(dialog, "Deg & Dagg");
  await expect(dialog.getByText("2 ställen valda", { exact: true })).toBeVisible();

  const mapToggle = dialog.getByRole("button", { name: "Karta", exact: true });
  await mapToggle.click();
  await expect(mapToggle).toHaveAttribute("aria-pressed", "true");
  const selectedMap = dialog.locator('[data-bulk-selected-count="2"]:visible');
  await expect(selectedMap).toBeVisible();
  await expectNoHorizontalOverflow(page, "Valda sökträffar på kartan");

  await dialog.getByRole("button", { name: "Lägg till 2 ställen", exact: true }).click();
  await expect(
    dialog.getByText("2 ställen hanterade i den här omgången", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText(/ställen valda/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Välj flera", exact: true })).toBeVisible();
  await expect(mapToggle).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("button", { name: "Ändra sökområden" })).toContainText("10 km");

  await dialog.getByRole("button", { name: "Lista", exact: true }).click();
  const existing = existingSection(dialog, initialExistingCount + 2);
  await expect(existing).toBeVisible();
  await expect(existing).toHaveAttribute("data-state", "closed");
  await existing.click();
  await expect(existing).toHaveAttribute("data-state", "open");
  await expect(
    dialog.getByRole("checkbox", {
      name: "Välj Päronträdets Trattoria för att lägga till flera",
      exact: true,
    }),
  ).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Masstillägg och redan tillagda vid 360 px");

  await dialog.getByRole("button", { name: "Klar", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const reopened = page.getByRole("dialog", { name: "Lägg till matställe" });
  await reopened.getByRole("button", { name: "Ändra sökområden" }).click();
  await reopened
    .getByRole("combobox", { name: "Avstånd runt adresser och platser", exact: true })
    .click();
  await page.getByRole("option", { name: "10 km" }).click();
  await reopened.getByRole("button", { name: "Dölj sökområden" }).click();

  const reopenedExisting = existingSection(reopened, initialExistingCount + 2);
  await expect(reopenedExisting).toHaveAttribute("data-state", "closed");
  await reopenedExisting.click();
  await expect(reopenedExisting).toHaveAttribute("data-state", "open");
  await expectNoHorizontalOverflow(page, "Redan tillagda sökträffar på 360 px");
});
