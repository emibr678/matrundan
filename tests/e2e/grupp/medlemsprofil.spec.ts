import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

async function openExampleGroup(page: Page) {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/gruppen");
  await expect(page.getByRole("heading", { name: "Fredagsgänget" })).toBeVisible();
}

async function openMemberSettings(page: Page) {
  const memberSettings = page.getByRole("dialog", { name: "Medlemmar och inbjudningar" });
  if (await memberSettings.isVisible()) return memberSettings;

  const menu = page.getByRole("dialog", { name: "Gruppinställningar" });
  if (!(await menu.isVisible())) {
    await page.getByRole("button", { name: "Gruppinställningar" }).click();
    await expect(menu).toBeVisible();
  }
  await menu.getByRole("button", { name: /Medlemmar och inbjudningar/ }).click();
  await expect(memberSettings).toBeVisible();
  return memberSettings;
}

test("exempelgruppen använder samma medlemsprofil och rollhantering som live", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openExampleGroup(page);

  let settings = await openMemberSettings(page);
  const profileButton = settings.getByRole("button", { name: "Öppna profil för Robin" });
  const manageButton = settings.getByRole("button", { name: "Hantera Robin" });
  await expect(profileButton).toBeVisible();
  await expect(manageButton).toBeVisible();

  for (const [name, button] of [
    ["profilraden", profileButton],
    ["Hantera", manageButton],
  ] as const) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0, `${name} ska ha minst 44 px tryckyta`).toBeGreaterThanOrEqual(44);
  }

  await profileButton.click();
  const profile = page.getByRole("dialog", { name: "Robin", exact: true });
  await expect(profile.getByRole("heading", { name: "Robin", exact: true })).toBeVisible();
  await expect(profile.getByText("Besök", { exact: true })).toBeVisible();
  await profile.getByRole("button", { name: "Medlemmar", exact: true }).click();
  await expect(settings).toBeVisible();

  await manageButton.click();
  await page.getByRole("menuitem", { name: "Gör till administratör" }).click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Gör Robin till administratör?",
  });
  await confirmation.getByRole("button", { name: "Gör till administratör" }).click();
  await expect(page.getByText("Robin är nu administratör.", { exact: true })).toBeVisible();

  settings = await openMemberSettings(page);
  const updatedRobin = settings.getByRole("button", { name: "Öppna profil för Robin" });
  await expect(updatedRobin).toContainText(/admin/i);
  await settings.getByRole("button", { name: "Hantera Robin" }).click();
  await expect(page.getByRole("menuitem", { name: "Gör till medlem" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await page.reload();
  settings = await openMemberSettings(page);
  await expect(settings.getByRole("button", { name: "Öppna profil för Robin" })).toContainText(
    /admin/i,
  );
  await expectNoHorizontalOverflow(page, "exempelgruppens medlemshantering");
});

test("Issue #578: profilen från inställningarna visas i samma panel och tillbaka står listan kvar", async ({
  page,
}) => {
  // Låg höjd, så att medlemslistan scrollar.
  await page.setViewportSize({ width: 393, height: 440 });
  await openExampleGroup(page);
  const settings = await openMemberSettings(page);
  const list = settings.locator("[data-layer-body]");
  await list.evaluate((element) => (element.scrollTop = element.scrollHeight));
  const position = await list.evaluate((element) => element.scrollTop);
  expect(position, "listan ska scrolla vid låg höjd").toBeGreaterThan(0);

  const rows = settings.getByRole("button", { name: /^Öppna profil för/ });
  const row = rows.last();
  const name = (await row.getAttribute("aria-label"))!.replace("Öppna profil för ", "");
  await row.focus();
  await page.keyboard.press("Enter");

  // Samma panel, inget nytt lager ovanpå, och fokus på profilens rubrik.
  const profile = page.getByRole("dialog", { name, exact: true });
  await expect(profile.getByRole("heading", { name, exact: true })).toBeFocused();
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await expect(page.locator("[data-layer-dim]")).toHaveCount(1);

  await profile.getByRole("button", { name: "Medlemmar", exact: true }).click();
  await expect(settings).toBeVisible();
  await expect(row).toBeFocused();
  expect(await list.evaluate((element) => element.scrollTop)).toBe(position);

  // Esc i profilen stänger hela panelen.
  await page.keyboard.press("Enter");
  await expect(profile).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gruppinställningar" })).toBeFocused();

  // Från Gruppen öppnas profilen fortfarande direkt, utan väg till listan.
  await page.getByRole("button", { name: `Öppna profil för ${name}` }).click();
  const direct = page.getByRole("dialog", { name, exact: true });
  await expect(direct).toBeVisible();
  await expect(direct.getByRole("button", { name: "Medlemmar", exact: true })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("profilen visar samma bild som medlemslistan", async ({ page }) => {
  await openExampleGroup(page);
  const row = page.getByRole("button", { name: "Öppna profil för Sam" });
  await expect(row.locator("img")).toBeVisible();
  await row.click();
  const profile = page.getByRole("dialog", { name: "Sam", exact: true });
  await expect(profile.locator("img").first()).toBeVisible();
});
