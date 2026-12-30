import { type Page } from "@playwright/test";
import { groupState, mockLiveBackend } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

/**
 * Påminnelsen om hemskärmen efter andra Inte nu (Issue #578, A09).
 *
 * Valen visas i kortet i stället för i en dialog. Frågan får fokus, så att
 * ett Enter till inte skjuter upp eller stänger av påminnelsen, och Avbryt
 * lämnar allt som det var.
 */

const USER = "11111111-1111-4111-8111-111111111111";
const GROUP = "22222222-2222-4222-8222-222222222222";
const NUDGES = "matrundan.nudges.v1";

test.use({
  viewport: { width: 360, height: 800 },
  // På iPhone visas kortet om hemskärmen.
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});

async function openHomeAfterOneDismissal(page: Page) {
  await seedLiveSession(page, USER, { fullName: "Kalle", activeGroupId: GROUP });
  await page.addInitScript((key) => {
    if (window.sessionStorage.getItem("test.prepared")) return;
    window.sessionStorage.setItem("test.prepared", "1");
    // Påminnelsen har skjutits upp en gång och visas igen.
    window.localStorage.setItem(
      key,
      JSON.stringify({ install: { dismissCount: 1, dismissedAt: 0 } }),
    );
  }, NUDGES);
  await mockLiveBackend(page, {
    groups: [{ id: GROUP, name: "Kompisgänget" }],
    groupState: groupState({ currentUserId: USER, group: { id: GROUP, name: "Kompisgänget" } }),
    unknownRpc: "empty-list",
  });
  await page.goto("/");
  await expect(page.getByText("Lägg Matrundan på hemskärmen")).toBeVisible({ timeout: 20_000 });
}

const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "{}"), NUDGES);

test("Issue #578: andra Inte nu frågar i kortet och ett extra Enter väljer inget", async ({
  page,
}) => {
  await openHomeAfterOneDismissal(page);
  const later = page.getByRole("button", { name: "Inte nu" });
  await later.focus();
  await page.keyboard.press("Enter");

  const question = page.getByText("Vill du få påminnelsen igen?");
  await expect(question).toBeFocused();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(question).toBeVisible();
  expect(await stored(page)).toEqual({ install: { dismissCount: 1, dismissedAt: 0 } });
  await expectNoHorizontalOverflow(page);

  // Avbryt lämnar påminnelsen som den var.
  await page.getByRole("button", { name: "Avbryt" }).click();
  await expect(page.getByText("Lägg Matrundan på hemskärmen")).toBeVisible();
  await expect(later).toBeFocused();
  expect(await stored(page)).toEqual({ install: { dismissCount: 1, dismissedAt: 0 } });

  // Påminn om 30 dagar skjuter upp den en gång till.
  await later.click();
  await page.getByRole("button", { name: "Påminn om 30 dagar" }).click();
  await expect(page.getByText("Du blir påmind igen om 30 dagar.")).toBeVisible();
  await expect(page.getByText("Lägg Matrundan på hemskärmen")).toHaveCount(0);
  const after = await stored(page);
  expect(after.install.dismissCount).toBe(2);
  expect(after.install.muted).toBeFalsy();
});

test("Issue #578: Visa inte igen stänger av påminnelsen på enheten", async ({ page }) => {
  await openHomeAfterOneDismissal(page);
  await page.getByRole("button", { name: "Inte nu" }).click();
  await page.getByRole("button", { name: "Visa inte igen" }).click();
  await expect(page.getByText("Påminnelsen visas inte igen på den här enheten.")).toBeVisible();
  await expect(page.getByText("Lägg Matrundan på hemskärmen")).toHaveCount(0);
  expect((await stored(page)).install.muted).toBe(true);
});
