import { expect, test, type Page } from "@playwright/test";

import {
  continueToReview,
  finishVisitReceipt,
  saveVisitButton,
} from "./helpers/visit-registration";

// Issue #565: platsdetaljen svarar på vad stället är och hur det varit för
// gruppen, vad gruppen kan göra härnäst och vilka besök som finns – i den
// ordningen, med Ändra i sidans topprad.

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const metrics = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(metrics.scrollWidth, `${context}: ingen horisontell overflow`).toBeLessThanOrEqual(
    metrics.clientWidth,
  );
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
});

test("obesökt Nästa stopp visar gruppens beskrivning före handlingarna utan tom besökssektion", async ({
  page,
}) => {
  await page.goto("/matstallen/p5?demo=1");

  const status = page.getByTestId("place-planning-status");
  await expect(status).toHaveText("Nästa stopp");
  await expect(page.getByRole("button", { name: "Nästa stopp" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Föreslå som nästa stopp" })).toHaveCount(0);

  const description = page.getByTestId("place-group-description");
  await expect(description.getByRole("list", { name: "Kök och inriktning" })).toBeVisible();
  const note = description.getByText(/Menyn ser ut att passa hela gänget/);
  await expect(note).toBeInViewport();

  const edit = page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" });
  await expect(edit).toBeInViewport();
  const [editBox, practicalBox] = await Promise.all([
    edit.boundingBox(),
    page.getByTestId("place-practical-info").boundingBox(),
  ]);
  expect(editBox!.y).toBeLessThan(practicalBox!.y);

  await expect(page.getByTestId("place-visit-summary")).toHaveText("Inga besök än");
  await expect(page.getByRole("heading", { name: /^Besök/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Om stället" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrera besök" })).toBeInViewport();
  await expectNoHorizontalOverflow(page, "Obesökt Nästa stopp");
});

test("Ändra-dialogen börjar med kök, slutar med anteckningen och fäller ut symbolerna vid behov", async ({
  page,
}) => {
  await page.goto("/matstallen/p2?demo=1");
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" });
  await expect(dialog).toBeVisible();

  const [title, close] = await Promise.all([
    dialog.getByRole("heading", { name: "Ändra gruppens uppgifter om stället" }).boundingBox(),
    dialog.getByRole("button", { name: /Close|Stäng/ }).boundingBox(),
  ]);
  expect(title!.x + title!.width, "titeln krockar inte med stängkrysset").toBeLessThanOrEqual(
    close!.x,
  );

  const cuisines = dialog.getByRole("combobox", { name: "Kök och inriktning" });
  const category = dialog.getByRole("combobox", { name: "Typ av ställe" });
  await expect(cuisines).toBeInViewport();
  await expect(dialog.getByLabel("Gruppens anteckning")).toBeVisible();
  // Det som beskriver stället först, gruppens fria anteckning sist.
  const note = dialog.getByLabel("Gruppens anteckning");
  expect((await cuisines.boundingBox())!.y).toBeLessThan((await category.boundingBox())!.y);
  expect((await category.boundingBox())!.y).toBeLessThan((await note.boundingBox())!.y);

  await expect(dialog.getByRole("button", { name: "Automatisk" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Byt symbol" }).click();
  await expect(dialog.getByRole("button", { name: "Automatisk" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Ändra-dialogen");
});

test("besöken använder Hems besöksrad med kommentarens upphov och betygsdetaljer", async ({
  page,
}) => {
  await page.goto("/matstallen/p2?demo=1");

  await expect(page.getByRole("heading", { name: "Besök (3)" })).toBeVisible();
  // Samma besöksrad som Senaste besöken på Hem: tillfälle, när, betyg,
  // deltagare och kommentaren med sitt upphov.
  const rows = page
    .locator("article")
    .filter({ has: page.getByRole("link", { name: /Öppna besöket/ }) });
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "Tredje rundan" })).toContainText(
    "Sara · Tredje rundan bekräftade",
  );
  await expect(rows.first().getByRole("heading", { level: 3 })).toHaveText("Fika");

  // Gruppens betyg per del är ett eget kort före besöken, med underlaget.
  const groupRating = page.getByRole("region", { name: "Gruppens betyg" });
  await expect(groupRating).toContainText("3 omdömen från 3 besök");
  const details = groupRating.getByLabel("Betygsdetaljer");
  await expect(details).toContainText("Smak5,0");
  await expect(details).toContainText("Prisvärt4,0");
  expect((await details.boundingBox())!.y).toBeLessThan((await rows.first().boundingBox())!.y);
  await expectNoHorizontalOverflow(page, "Besökt ställe");

  // Helhetsbetyg utan delbetyg: sammanfattningen finns men inget tomt detaljblock.
  await page.goto("/matstallen/p7?demo=1");
  await expect(page.getByTestId("place-visit-summary")).toContainText("4,0");
  await expect(page.getByLabel("Betygsdetaljer")).toHaveCount(0);
});

test("ägare når fortfarande Ändra för att lägga tillbaka ett borttaget ställe", async ({
  page,
}) => {
  await page.goto("/matstallen/p5?demo=1");
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();
  await page
    .getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" })
    .getByRole("button", { name: "Ta bort från gruppen" })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Ta bort från gruppen" }).click();

  await expect(
    page.getByText("Inte längre i gruppens lista", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrera besök" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" });
  await dialog.getByRole("button", { name: "Lägg tillbaka i gruppen" }).click();
  await expect(page.getByRole("button", { name: "Registrera besök" })).toBeVisible();
});

test("gruppens betyg räknar nya omdömen och visar atmosfär först när underlag finns", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto("/matstallen/p9");

  // Kvartersbordets historiska omdöme är tredimensionellt och saknar atmosfär.
  const details = page.getByLabel("Betygsdetaljer");
  await expect(details).toContainText("Smak4,0");
  await expect(details).not.toContainText("Atmosfär");
  await expect(page.getByRole("region", { name: "Gruppens betyg" })).toContainText(
    "1 omdöme från 1 besök",
  );

  await page.getByRole("button", { name: "Registrera besök" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await continueToReview(dialog);
  for (const [dimension, value] of [
    ["Smak", 5],
    ["Service", 3],
    ["Prisvärdhet", 4],
    ["Atmosfär", 2],
  ] as const) {
    await dialog.getByRole("radio", { name: `${dimension}: ${value} av 5` }).click();
  }
  await saveVisitButton(dialog).click();
  await finishVisitReceipt(dialog);

  // Snittet omfattar alla besök; atmosfär kommer bara från det nya omdömet.
  await expect(details).toContainText("Smak4,5");
  await expect(details).toContainText("Service3,5");
  await expect(details).toContainText("Atmosfär2,0");
  // Helhetsbetyget står som första kolumn i kortet: (4,0 + 3,5) / 2.
  await expect(details).toContainText("Helhet3,8");
  await expect(page.getByRole("region", { name: "Gruppens betyg" })).toContainText(
    "2 omdömen från 2 besök",
  );
  await expect(page.getByTestId("place-visit-summary")).toContainText("senast idag");

  // Varje rad visar sitt eget besöks betyg.
  const rows = page
    .locator("article")
    .filter({ has: page.getByRole("link", { name: /Öppna besöket/ }) });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Idag");
  await expect(rows.first().getByText("Betyg 3,5 av 5")).toBeAttached();
  await expect(rows.nth(1).getByText("Betyg 4,0 av 5")).toBeAttached();

  // Helheten och fyra delbetyg ryms på en rad även på smal mobil.
  const items = details.locator(":scope > div");
  await expect(items).toHaveCount(5);
  const boxes = await Promise.all(
    [0, 1, 2, 3, 4].map(async (index) => (await items.nth(index).boundingBox())!),
  );
  const [overall, ...parts] = boxes;
  for (const box of parts) expect(Math.round(box.y)).toBe(Math.round(parts[0].y));
  expect(overall.x + overall.width).toBeLessThanOrEqual(parts[0].x);
  expect(overall.y).toBeLessThan(parts[0].y + parts[0].height);
  await expectNoHorizontalOverflow(page, "Gruppens betyg med fyra delbetyg");
});

test("ett möjligt dubblettställe förklaras i en egen rad före huvudhandlingen", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto("/matstallen/p1");

  const duplicate = page.getByRole("button", { name: /Ett liknande ställe finns i kartan/ });
  await expect(duplicate).toBeVisible();
  await expect(duplicate).toContainText("Jämför och avgör om det är samma. Besöken följer med.");
  const register = page.getByRole("button", { name: "Registrera besök igen" });
  await expect(register).toBeVisible();
  expect((await duplicate.boundingBox())!.y).toBeLessThan((await register.boundingBox())!.y);
  await expectNoHorizontalOverflow(page, "dubblettraden på platsdetaljen");

  await duplicate.click();
  await expect(page.getByRole("dialog", { name: "Är det här samma ställe?" })).toBeVisible();
});

test("delbetygen följer helhetsbetyget när en middag blir Ett glas och tillbaka", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto("/matstallen/p1");

  const card = page.getByRole("region", { name: "Gruppens betyg" });
  const details = card.getByLabel("Betygsdetaljer");
  await expect(card).toContainText("4 omdömen från 2 besök");
  await expect(details).toContainText("Smak4,7");
  await expect(details).toContainText("Atmosfär4,0");

  async function changeMeal(from: RegExp, to: string) {
    await page
      .locator("article")
      .filter({ hasText: from })
      .getByRole("link", { name: /Öppna besöket/ })
      .first()
      .click();
    const sheet = page.getByRole("dialog").first();
    await sheet.getByRole("button", { name: "Besöksalternativ" }).click();
    await page.getByRole("menuitem", { name: "Redigera besök" }).click();
    const edit = page.getByRole("dialog", { name: "Redigera besök" });
    await edit.getByRole("button", { name: to, exact: true }).click();
    await edit.getByRole("button", { name: "Spara ändringar" }).click();
    await expect(edit).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  // Senaste middagen blir Ett glas: helhet, underlag och delar räknas om tillsammans.
  await changeMeal(/Middag[\s\S]*För en vecka sedan/, "Ett glas");
  await expect(card).toContainText("2 omdömen från 1 besök");
  await expect(details).toContainText("Smak4,5");
  await expect(details).toContainText("Service5,0");
  await expect(details).toContainText("Prisvärt5,0");
  await expect(details).not.toContainText("Atmosfär");
  // Besöket finns kvar i historiken.
  await expect(page.getByRole("heading", { name: "Besök (3)" })).toBeVisible();

  // Tillbaka till middag: de bevarade omdömena räknas igen.
  await changeMeal(/Ett glas/, "Middag");
  await expect(card).toContainText("4 omdömen från 2 besök");
  await expect(details).toContainText("Smak4,7");
  await expect(details).toContainText("Atmosfär4,0");
});
