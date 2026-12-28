import { expect, test } from "../helpers/test";
import { groupState, mockLiveBackend, practicalInfoResponse } from "../helpers/live-backend";
import { seedLiveSession } from "../helpers/live-session";
import {
  TESTKOKET_GROUP_ID,
  TESTKOKET_PLACE_ID,
  TESTKOKET_PROVIDER_PLACE_ID,
  TESTKOKET_USER_ID,
  testkoketPlace,
} from "../helpers/testkoket";

const USER_ID = TESTKOKET_USER_ID;
const GROUP_ID = TESTKOKET_GROUP_ID;
const PLACE_ID = TESTKOKET_PLACE_ID;

test("matställets webbplats ligger på samma rad som karta och öppettider på mobil", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedLiveSession(page, USER_ID);
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Testgruppen" }],
    groupState: groupState({
      currentUserId: USER_ID,
      group: { id: GROUP_ID, name: "Testgruppen", city: "Stockholm" },
      places: [
        testkoketPlace({
          website: "https://www.testkoket.se/meny",
          canonicalWebsite: "https://www.testkoket.se/meny",
          sources: [
            {
              provider: "geoapify",
              providerPlaceId: TESTKOKET_PROVIDER_PLACE_ID,
              status: "active",
            },
            { provider: "openstreetmap", providerPlaceId: "node:123456", status: "active" },
          ],
        }),
      ],
    }),
    practicalInfo: practicalInfoResponse(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);

  await expect(page.getByRole("heading", { name: "Testköket" })).toBeVisible();
  const practicalInfo = page.getByTestId("place-practical-info");
  const maps = page.getByRole("link", { name: "Öppna Testköket i Google Maps" });
  const website = page.getByRole("link", { name: "Öppna webbplatsen för Testköket" });
  const openingHours = page.getByLabel(/^Öppettider:/);
  await expect(practicalInfo).toBeVisible();
  await expect(maps).toBeVisible();
  await expect(website).toBeVisible();
  await expect(website).toHaveAttribute("href", "https://www.testkoket.se/meny");
  await expect(openingHours).toBeVisible();

  const [practicalInfoBox, mapsBox, websiteBox, openingHoursBox] = await Promise.all([
    practicalInfo.boundingBox(),
    maps.boundingBox(),
    website.boundingBox(),
    openingHours.boundingBox(),
  ]);
  expect(practicalInfoBox).not.toBeNull();
  expect(mapsBox).not.toBeNull();
  expect(websiteBox).not.toBeNull();
  expect(openingHoursBox).not.toBeNull();
  expect(mapsBox!.height).toBeGreaterThanOrEqual(44);
  expect(websiteBox!.height).toBeGreaterThanOrEqual(44);
  expect(openingHoursBox!.height).toBeGreaterThanOrEqual(44);
  expect(mapsBox!.x).toBeGreaterThanOrEqual(practicalInfoBox!.x);
  expect(mapsBox!.x + mapsBox!.width).toBeLessThanOrEqual(
    practicalInfoBox!.x + practicalInfoBox!.width + 1,
  );
  expect(websiteBox!.x).toBeGreaterThanOrEqual(practicalInfoBox!.x);
  expect(websiteBox!.x + websiteBox!.width).toBeLessThanOrEqual(
    practicalInfoBox!.x + practicalInfoBox!.width + 1,
  );
  expect(Math.abs(websiteBox!.y - mapsBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(websiteBox!.y - openingHoursBox!.y)).toBeLessThanOrEqual(1);

  await expect(page.getByTestId("place-address")).toBeVisible();

  const widths = await page.evaluate(() => ({
    documentClient: document.documentElement.clientWidth,
    documentScroll: document.documentElement.scrollWidth,
    bodyClient: document.body.clientWidth,
    bodyScroll: document.body.scrollWidth,
  }));
  expect(widths.documentScroll).toBeLessThanOrEqual(widths.documentClient);
  expect(widths.bodyScroll).toBeLessThanOrEqual(widths.bodyClient);
});
