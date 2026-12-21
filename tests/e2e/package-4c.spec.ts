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

async function removeCurrentPlace(page: Page) {
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();
  await page
    .getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" })
    .getByRole("button", { name: "Ta bort från gruppen" })
    .click();
}

async function openManualAdd(page: Page) {
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const searchDialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await searchDialog
    .getByRole("button", { name: "Lägg till ett ställe som saknas", exact: true })
    .click();
  const manualDialog = page.getByRole("dialog", { name: "Lägg till manuellt" });
  await expect(manualDialog).toBeVisible();
  return manualDialog;
}

test("ställe utan besök tas bort från aktiva flöden och kan läggas tillbaka utan tappad metadata", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const note =
    "Menyn ser ut att passa hela gänget – flera vegetariska smårätter och grillat på vedeld. Öppnar först 17 på vardagar men har lunch på lördagar. Boka gärna bord till fredagar, det blir snabbt fullt.";
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen/p5?demo=1");

  await removeCurrentPlace(page);
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(
    "Stället tas bort från gruppens lista. Du kan lägga till det igen senare.",
  );
  await confirm.getByRole("button", { name: "Ta bort från gruppen" }).click();

  await expect(
    page.getByText("Inte längre i gruppens lista", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.locator("p").filter({ hasText: note })).toHaveText(note);
  await expect(page.getByText(/kanonisk/i)).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Borttaget matställe utan besök");

  await page.goto("/?demo=1");
  const suggest = page.getByRole("link", { name: "Föreslå ett ställe" });
  await expect(suggest).toBeVisible();
  await expect(suggest).toHaveAttribute("href", /^\/matstallen/);
  await expect(page.getByText("Glöd & Grönska", { exact: true })).toHaveCount(0);

  await page.goto("/matstallen?demo=1");
  await expect(page.getByText("8 ställen som gruppen vill prova eller har besökt")).toBeVisible();
  await expect(page.getByText("Glöd & Grönska", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Arkiverade ställen", { exact: true })).toHaveCount(0);

  const addDialog = await openManualAdd(page);
  await addDialog.getByLabel("Namn").fill("Glöd & Grönska");
  await addDialog.getByPlaceholder("Sök adress eller plats").fill("Grönskans gränd 3");
  await addDialog.getByRole("button", { name: "Fler uppgifter (valfritt)", exact: true }).click();
  await addDialog
    .getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true })
    .click();
  await addDialog.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await addDialog
    .getByRole("button", { name: "Lägg till utan verifierad plats", exact: true })
    .click();

  const restoredLink = page.getByRole("link", { name: /Glöd & Grönska/ });
  await expect(restoredLink).toHaveCount(1);
  await restoredLink.click();
  await expect(page.locator("p").filter({ hasText: note })).toHaveText(note);
  await expect(page.getByText("Vegetariskt/veganskt", { exact: true })).toBeVisible();
  await expect(page.getByText("Grillat", { exact: true })).toBeVisible();
  await expect(page.getByText("Något extra", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrera besök" }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page, "Återlagt matställe via vanliga Lägg till");
});

test("ställe med besök behåller historiken när det tas bort", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen/p2?demo=1");

  await removeCurrentPlace(page);
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText(
    "Stället tas bort från gruppens lista. Tidigare besök och omdömen finns kvar i historiken, och du kan lägga till stället igen senare.",
  );
  await confirm.getByRole("button", { name: "Ta bort från gruppen" }).click();

  await expect(
    page.getByText("Inte längre i gruppens lista", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Besök (3)" })).toBeVisible();
  await page
    .getByRole("button", { name: /Öppna besöket/ })
    .first()
    .click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Kvarterets Kardemumma" }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page, "Historik för borttaget matställe");
});

test("kök och inriktning fungerar med mobilt tangentbord och utan fri text", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/matstallen?demo=1");

  const dialog = await openManualAdd(page);
  await dialog.getByRole("combobox", { name: "Kök och inriktning" }).click();

  const drawer = page.getByRole("dialog", { name: "Kök och inriktning" });
  const search = drawer.getByPlaceholder("Sök kök eller inriktning…");
  await expect(drawer).toBeVisible();
  await search.focus();

  await page.setViewportSize({ width: 360, height: 480 });
  await expect
    .poll(async () => {
      const box = await drawer.boundingBox();
      return box ? Math.ceil(box.y + box.height) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThanOrEqual(481);
  await expect(search).toBeVisible();
  await expectNoHorizontalOverflow(page, "Öppen köksväljare med reducerad mobilhöjd");

  await search.fill("japan");
  await drawer.getByRole("option", { name: "Japanskt" }).click();
  await search.fill("sushi");
  await drawer.getByRole("option", { name: "Sushi" }).click();
  await search.fill("egen påhittad etikett");
  await expect(drawer.getByText("Ingen matchande etikett.")).toBeVisible();
  await drawer.getByRole("button", { name: "Klar" }).click();

  await expect(dialog.getByText("Japanskt", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Sushi", { exact: true })).toBeVisible();
  await expect(dialog.getByText("egen påhittad etikett", { exact: true })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Sökbar multiväljare");
});
