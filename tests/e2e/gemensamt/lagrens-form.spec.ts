import { type Locator, type Page } from "@playwright/test";

import { openExample } from "../helpers/example-group";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

// Gemensam form för dialoger, ark och bekräftelser (Issue #578, PR 2):
// rubrik och Stäng i samma rad, innehåll som scrollar under den, knappar i
// samma ordning för syn och tangentbord och en enda dimning.

/** Mäter tryckytan när lagret har glidit in klart. */
async function expectTouchTarget(button: Locator) {
  await button.evaluate((element) =>
    Promise.all(
      element
        .closest("[role=dialog], [role=alertdialog]")!
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    ),
  );
  const box = await button.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

/** Antal dimningar som syns, när övergångarna har gått klart. */
function visibleDims(page: Page) {
  return expect.poll(() =>
    page.evaluate(
      () =>
        [...document.querySelectorAll("[data-layer-dim]")].filter(
          (dim) => getComputedStyle(dim).opacity !== "0",
        ).length,
    ),
  );
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
});

test("rubriken och Stäng ligger kvar när en lång ruta scrollas", async ({ page }) => {
  await openExample(page, "/");
  await page.getByRole("button", { name: /Profil och grupp/ }).click();
  await page.getByRole("menuitem", { name: /Så funkar/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Om Matrundan/ })
    .click();

  const about = page.getByRole("dialog", { name: "Om Matrundan" });
  await expect(about.getByRole("heading", { name: "Om Matrundan" })).toBeFocused();
  const close = about.getByRole("button", { name: "Stäng" });
  await expectTouchTarget(close);

  const box = (await about.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 20_000);
  await expect(about.getByText(/^v0\.1\.0/).first()).toBeInViewport();
  await expect(close).toBeInViewport();
  await expectNoHorizontalOverflow(page, "Om Matrundan");

  await close.click();
  await expect(about).toHaveCount(0);
});

test("knapparna läses i samma ordning som de syns och bara översta lagret dimmar", async ({
  page,
}) => {
  await openExample(page, "/matstallen/p1");
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();

  const edit = page.getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" });
  await expect(
    edit.getByRole("heading", { name: "Ändra gruppens uppgifter om stället" }),
  ).toBeFocused();
  await expectTouchTarget(edit.getByRole("button", { name: "Stäng" }));

  const cancel = edit.getByRole("button", { name: "Avbryt" });
  const save = edit.getByRole("button", { name: "Spara ändringar" });
  await expect(save).toBeInViewport();
  expect((await cancel.boundingBox())!.x).toBeLessThan((await save.boundingBox())!.x);
  await cancel.focus();
  await page.keyboard.press("Tab");
  await expect(save).toBeFocused();
  await visibleDims(page).toBe(1);

  await edit.getByRole("button", { name: "Ta bort från gruppens lista" }).click();
  const question = page.getByRole("alertdialog", { name: "Ta bort från gruppens lista?" });
  await expect(question.getByRole("button", { name: "Avbryt" })).toBeFocused();
  await visibleDims(page).toBe(1);
  const card = (await question.boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(16);
  expect(card.x + card.width).toBeLessThanOrEqual(360 - 16);
  await expectNoHorizontalOverflow(page, "bekräftelse över Ändra");

  await question.getByRole("button", { name: "Avbryt" }).click();
  await expect(question).toHaveCount(0);
  await visibleDims(page).toBe(1);
});

test("den fasta knappraden visar när innehållet fortsätter under den", async ({ page }) => {
  // Låg telefonhöjd där Ta bort hamnar under knappraden (#578).
  await page.setViewportSize({ width: 412, height: 640 });
  await openExample(page, "/matstallen/p1");
  await page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" }).click();
  const edit = page.getByRole("dialog", { name: "Ändra gruppens uppgifter om stället" });
  const remove = edit.getByRole("button", { name: "Ta bort från gruppens lista" });
  const footerShadow = () =>
    edit
      .getByRole("button", { name: "Spara ändringar" })
      .evaluate((button) => getComputedStyle(button.parentElement!).boxShadow);

  await expect(remove).not.toBeInViewport();
  await expect.poll(footerShadow).not.toBe("none");

  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport();
  await expect.poll(footerShadow).toBe("none");
});

test("ett nytt steg i samma ruta får fokus på sin rubrik", async ({ page }) => {
  await openExample(page, "/matstallen/p1");
  await page.getByRole("button", { name: /Ett liknande ställe finns i kartan/ }).click();

  const merge = page.getByRole("dialog", { name: "Är det här samma ställe?" });
  await expect(merge.getByRole("heading", { name: "Är det här samma ställe?" })).toBeFocused();
  await merge.getByRole("button", { name: "Granska skillnader" }).click();
  await expect(page.getByRole("heading", { name: "Vad vill ni behålla?" })).toBeFocused();
});

test("gruppinställningarna har samma rubrikrad och fokus följer avsnitten", async ({ page }) => {
  await openExample(page, "/gruppen");
  await page.getByRole("button", { name: "Gruppinställningar" }).first().click();

  const settings = page.getByRole("dialog", { name: "Gruppinställningar" });
  await expect(settings.getByRole("heading", { name: "Gruppinställningar" })).toBeFocused();
  await expectTouchTarget(settings.getByRole("button", { name: "Stäng" }));

  await settings.getByRole("button", { name: /^Medlemmar och inbjudningar/ }).click();
  await expect(page.getByRole("heading", { name: "Medlemmar och inbjudningar" })).toBeFocused();
  await expectTouchTarget(page.getByRole("button", { name: "Till inställningar" }));
  await page.getByRole("button", { name: "Till inställningar" }).click();
  await expect(page.getByRole("button", { name: /^Medlemmar och inbjudningar/ })).toBeFocused();
  await expectNoHorizontalOverflow(page, "gruppinställningar");
});
