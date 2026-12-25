import { expect, test, type Page } from "@playwright/test";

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

async function openMaintenanceItem(page: Page, name: string) {
  await page
    .getByRole("region", { name: "Att göra" })
    .getByRole("button", { name: new RegExp(name) })
    .first()
    .click();
  await expect(
    page.getByRole("region", { name: "Ställe att kontrollera" }).getByRole("heading", { name }),
  ).toBeVisible();
}

test("rapporten lämnar gruppens privata arbetskö och hanteras centralt", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen/p5?demo=1");
  await page.evaluate(() => {
    window.localStorage.removeItem("matrundan.state.v1");
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (
        key?.startsWith("matrundan.place-data-reports.v1.") ||
        key?.startsWith("matrundan.place-data-reports.v2.")
      ) {
        window.localStorage.removeItem(key);
      }
    }
  });
  await page.goto("/matstallen/p5?demo=1");

  await expect(page.getByTestId("place-group-description")).toBeVisible();
  await page.getByRole("button", { name: "Rapportera fel" }).click();
  const reportDialog = page.getByRole("dialog", { name: "Rapportera fel" });
  await expect(reportDialog.getByRole("radio")).toHaveCount(4);
  // Varken fritext eller löfte om att någon rättar snart (#590).
  await expect(reportDialog.getByRole("textbox")).toHaveCount(0);
  await expect(
    reportDialog.getByText("Det kan dröja innan det rättas. Ingen ser vem som har rapporterat."),
  ).toBeVisible();
  const send = reportDialog.getByRole("button", { name: "Skicka" });
  await expect(send).toBeDisabled();
  await reportDialog.getByLabel("Adressen är fel").check();
  await expectNoHorizontalOverflow(page, "Rapportdialog på mobil");
  await send.click();
  await expect(reportDialog).toBeHidden();
  await expect(page.getByText("Vi har tagit emot rapporten.")).toBeVisible();

  await page.goto("/rapporterade-fel?demo=1");
  await expect(page.getByRole("heading", { name: "Rapporterade fel", level: 1 })).toBeVisible();
  await expect(
    page.getByText("Den tidigare gruppspecifika arbetskön används inte längre."),
  ).toBeVisible();
  await expect(page.getByText(/handläggningen sker centralt i Platsunderhåll/)).toBeVisible();
  await expect(
    page.getByText(/Gruppnamn, medlemskap och historisk privat rapporttext skickas inte/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Att granska/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Skicka rättelseförslag/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Pensionerad grupparbetskö");

  await page.goto("/platsunderhall?demo=1");
  await expect(page.getByRole("heading", { name: "Platsunderhåll" })).toBeVisible();
  await expect(
    page.getByText(/Här visas aldrig grupper, medlemmar eller privata kommentarer/),
  ).toBeVisible();

  await openMaintenanceItem(page, "Bryggans Bageri");

  const detail = page.getByRole("region", { name: "Ställe att kontrollera" });
  await expect(detail.getByText(/Markera som klart när ändringen syns i kartdatan/)).toBeVisible();
  await expect(
    detail.getByRole("link", { name: "Visa anteckningen i OpenStreetMap" }),
  ).toHaveAttribute("href", "https://www.openstreetmap.org/note/123456");
  await expectNoHorizontalOverflow(page, "Central platsunderhållsdetalj");
});
