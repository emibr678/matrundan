import { type Locator, type Page } from "@playwright/test";
import { expect, test } from "../helpers/test";

import { resetDemoStateBeforeNavigation } from "../helpers/demo-state";
import { openExample } from "../helpers/example-group";

/**
 * Fokus tillbaka när ett lager stängs (Issue #578, leverans 1).
 *
 * Varje test öppnar ett lager på ett sätt som Radix själv inte kan återföra
 * fokus från: utan egen Trigger, från en meny, från ett annat lager, via
 * adressen eller när öppnaren försvinner efter en lyckad åtgärd. Testen
 * använder tangentbordet, eftersom det är där ett tappat fokus märks.
 */
test.use({ viewport: { width: 360, height: 800 } });

async function press(page: Page, target: Locator, key = "Enter") {
  await target.focus();
  await page.keyboard.press(key);
}

function futureDate(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

test("Issue #578: ett lager utan egen öppnarknapp lämnar tillbaka fokus till öppnaren", async ({
  page,
}) => {
  await page.goto("/exempel");
  await page.getByRole("link", { name: "Gruppen", exact: true }).click();
  const opener = page.getByRole("button", { name: "Öppna profil för Sam" });
  await press(page, opener);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("Issue #578: en fråga i ett lager lämnar fokus kvar i lagret", async ({ page }) => {
  await openExample(page, "/matstallen/p1");
  const edit = page.getByRole("button", { name: "Ändra gruppens uppgifter om stället" });
  await press(page, edit);
  const dialog = page.getByRole("dialog");
  const remove = dialog.getByRole("button", { name: "Ta bort från gruppens lista" });
  await press(page, remove);
  await page.getByRole("alertdialog").getByRole("button", { name: "Avbryt" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(remove).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
});

test("Issue #578: ett lager som öppnas från en meny lämnar fokus till menyknappen", async ({
  page,
}) => {
  await page.goto("/exempel");
  const menu = page.getByRole("button", { name: "Fler val för nästa ställe" });
  await press(page, menu);
  await page.keyboard.press("Enter");
  const dayDialog = page.getByRole("dialog");
  await expect(dayDialog.getByLabel("Dag")).toBeVisible();
  // Menyn ska vara helt borta, annars lämnar den själv fokus till sin knapp
  // när den avmonteras. Dialogen döljer den för hjälpmedel, så räkna i DOM.
  await expect(page.locator('[role="menu"]')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dayDialog).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test("Issue #578: när ett lager ersätts går fokus till det första lagrets öppnare", async ({
  page,
}) => {
  await page.goto("/exempel");

  // Dagsvaren → Ändra dag: arket stängs och dagvalet tar dess plats.
  const dayRow = page.getByRole("button", { name: /Öppna dagsvaren för/ });
  await press(page, dayRow);
  await press(page, page.getByRole("dialog").getByRole("button", { name: "Ändra dag" }));
  const dayDialog = page.getByRole("dialog");
  await expect(dayDialog.getByLabel("Dag")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(dayRow).toBeFocused();

  // Menyval → Ändra dag → bekräftelse: två lager bakåt till menyknappen.
  const menu = page.getByRole("button", { name: "Fler val för nästa ställe" });
  await press(page, menu);
  await page.keyboard.press("Enter");
  await dayDialog.getByLabel("Dag").fill(futureDate(9));
  await press(page, dayDialog.getByRole("button", { name: "Fortsätt" }));
  const confirm = page.getByRole("alertdialog", { name: /^Ändra till/ });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Avbryt" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(menu).toBeFocused();
});

test.describe("besöksarket via adressen", () => {
  test.beforeEach(async ({ page }) => {
    await resetDemoStateBeforeNavigation(page);
  });

  test("Issue #578: besöksarket lämnar fokus till raden utan att flytta listan", async ({
    page,
  }) => {
    await page.goto("/besok?demo=1");
    const rows = page.getByRole("button", { name: /^Öppna besöket på/ });
    const row = rows.nth(4);
    await row.scrollIntoViewIfNeeded();
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(0);

    await press(page, row);
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Besök", { exact: true })).toBeFocused();
    expect(await scrollY(page)).toBe(before);

    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(row).toBeFocused();
    expect(await scrollY(page)).toBe(before);
  });

  test("Issue #578: en fråga från arkets meny lämnar fokus till menyknappen", async ({ page }) => {
    await page.goto("/besok?demo=1");
    await press(page, page.getByRole("button", { name: /^Öppna besöket på/ }).first());
    const menu = page.getByRole("button", { name: "Besöksalternativ" });
    await press(page, menu);
    await press(page, page.getByRole("menuitem", { name: "Radera besöket" }));
    await expect(page.locator('[role="menu"]')).toHaveCount(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "Avbryt" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(menu).toBeFocused();
  });

  test("Issue #578: när besöket är raderat hamnar fokus i sidans innehåll", async ({ page }) => {
    await page.goto("/besok?demo=1");
    const rows = page.getByRole("button", { name: /^Öppna besöket på/ });
    const row = rows.nth(4);
    await expect(row).toBeVisible();
    const count = await rows.count();
    await row.scrollIntoViewIfNeeded();
    const before = await scrollY(page);

    await press(page, row);
    await press(page, page.getByRole("button", { name: "Besöksalternativ" }));
    await press(page, page.getByRole("menuitem", { name: "Radera besöket" }));
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Radera", exact: true })
      .click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(rows).toHaveCount(count - 1);
    // Öppnaren och menyn finns inte kvar. Fokus läggs på innehållet i stället
    // för att tappas, och listan står still. Sidan har blivit en rad kortare,
    // så scrollen kan bara ha flyttats av att den nu når botten.
    await expect(page.locator("main#innehall")).toBeFocused();
    const maxScroll = await page.evaluate(() =>
      Math.round(document.documentElement.scrollHeight - window.innerHeight),
    );
    expect(await scrollY(page)).toBe(Math.min(before, maxScroll));
  });
});
