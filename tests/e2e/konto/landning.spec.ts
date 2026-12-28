import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

async function expectTransparentBrandMark(
  scope: import("@playwright/test").Locator,
  variant: "lockup" | "mark",
) {
  const brand = scope.locator(`[data-matrundan-brand='${variant}']`).first();
  await expect(brand).toBeVisible();

  const mark = brand.locator("img[data-matrundan-brand-mark='image']").first();
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveAttribute("src", "/brand/matrundan-mark.png");
  await expect(brand.locator("svg.lucide-utensils")).toHaveCount(0);

  await expect
    .poll(() => mark.evaluate((node) => (node as HTMLImageElement).naturalWidth > 0))
    .toBe(true);
  const background = await mark.evaluate((node) => window.getComputedStyle(node).backgroundColor);
  expect(background).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
}

test("landningen använder central brand och gemensam Om-dialog", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  await expectTransparentBrandMark(page.locator("header"), "lockup");
  await expect(page.getByRole("link", { name: "Matrundan" }).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "Om Matrundan" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Om Matrundan" })).toBeVisible();
  await expectTransparentBrandMark(dialog, "mark");
});

test("exempelgruppen använder samma brand utan att ersätta gruppemojin", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/exempel");

  await expectTransparentBrandMark(page.locator("header"), "lockup");

  const groupMenu = page.getByRole("button", { name: /^Profil och grupp:/ });
  await expect(groupMenu).toBeVisible();
  await expect(groupMenu).toContainText("🍝");
  await expectNoHorizontalOverflow(page);

  await groupMenu.click();
  await page.getByRole("menuitem", { name: "Så funkar Matrundan" }).click();
  const help = page.getByRole("dialog", { name: "Så funkar Matrundan" });
  await help.getByRole("button", { name: "Om Matrundan" }).click();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Om Matrundan" }),
  ).toBeVisible();
});

test("utloggad användare möts av landningssidan i stället för en fiktiv grupp", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Hitta nästa ställe – och minns rundorna tillsammans." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortsätt med Google" })).toBeVisible();
  await expect(page.getByLabel("Inbjudningslänk eller kod")).toBeVisible();
  await expect(page.getByText("Exempelgrupp", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Öppna exempelgruppen/ })).toBeVisible();
  await expect(page.getByText("Fredagsgänget", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/skrivskydd/i)).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Landningssidan på 360 px");
});
