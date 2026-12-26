import { expect, test, type Page } from "@playwright/test";

function isExternalPlaceProviderRequest(requestUrl: string): boolean {
  try {
    const hostname = new URL(requestUrl).hostname;
    return (
      hostname === "geoapify.com" ||
      hostname.endsWith(".geoapify.com") ||
      hostname === "openstreetmap.org" ||
      hostname.endsWith(".openstreetmap.org")
    );
  } catch {
    return false;
  }
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const widths = await page.evaluate(() => ({
    documentClient: document.documentElement.clientWidth,
    documentScroll: document.documentElement.scrollWidth,
    bodyClient: document.body.clientWidth,
    bodyScroll: document.body.scrollWidth,
  }));

  expect(
    widths.documentScroll,
    `${context}: dokumentet får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(widths.documentClient);
  expect(
    widths.bodyScroll,
    `${context}: body får inte ha horisontell overflow`,
  ).toBeLessThanOrEqual(widths.bodyClient);
}

test("en ny adress på kartan är en ja- och nej-fråga under länkarna", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (isExternalPlaceProviderRequest(request.url())) externalRequests.push(request.url());
  });

  await page.goto("/exempel");
  await expect(page.getByText(/Du testar gruppen som Alex/)).toBeVisible();
  await page.getByRole("link", { name: "Matställen" }).last().click();
  await page.getByRole("link", { name: /Gröna Terrassen/ }).click();

  const practicalInfo = page.getByTestId("place-practical-info");
  const compactRow = page.getByTestId("place-practical-links");
  const website = page.getByRole("link", { name: "Öppna webbplatsen för Gröna Terrassen" });
  const openingHours = page.getByLabel(/^Öppettider:/);
  const question = page.getByRole("group", { name: "Ny adress på kartan. Stämmer den?" });
  const yes = question.getByRole("button", { name: "Ja" });
  const no = question.getByRole("button", { name: "Nej" });

  await expect(practicalInfo).toBeVisible();
  await expect(compactRow).toBeVisible();
  await expect(website).toBeVisible();
  await expect(openingHours).toBeVisible();
  await expect(question).toBeVisible();
  await expect(page.getByTestId("next-stop-accent")).toHaveCount(0);

  const [compactBox, websiteBox, openingBox, questionBox, yesBox, noBox] = await Promise.all([
    compactRow.boundingBox(),
    website.boundingBox(),
    openingHours.boundingBox(),
    question.boundingBox(),
    yes.boundingBox(),
    no.boundingBox(),
  ]);
  expect(compactBox).not.toBeNull();
  expect(websiteBox).not.toBeNull();
  expect(openingBox).not.toBeNull();
  expect(websiteBox!.height).toBeGreaterThanOrEqual(44);
  expect(openingBox!.height).toBeGreaterThanOrEqual(44);
  for (const box of [yesBox, noBox]) {
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  expect(Math.abs(websiteBox!.y - openingBox!.y)).toBeLessThanOrEqual(1);
  // Frågan är en egen rad under karta, webbplats och tid.
  expect(questionBox!.y).toBeGreaterThanOrEqual(compactBox!.y + compactBox!.height - 1);
  await expectNoHorizontalOverflow(page, "Kompakt platsinformation i exempelgruppen");

  // Ett nej behåller adressen, och samma fråga kommer inte tillbaka.
  await no.click();
  await expect(question).toHaveCount(0);
  await expect(page.getByTestId("place-address")).toContainText("Utsiktsgränd 23");
  await page.reload();
  await expect(practicalInfo).toBeVisible();
  await expect(openingHours).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(externalRequests).toEqual([]);
});
