import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";
import { groupState, mockLiveBackend, practicalInfoResponse } from "../helpers/live-backend";
import {
  seedTestkoketExternalInfo,
  TESTKOKET_GROUP_ID,
  TESTKOKET_PLACE_ID,
  TESTKOKET_USER_ID,
  testkoketPlace,
} from "../helpers/testkoket";
import { seedLiveSession } from "../helpers/live-session";

const USER_ID = TESTKOKET_USER_ID;
const GROUP_ID = TESTKOKET_GROUP_ID;
const PLACE_ID = TESTKOKET_PLACE_ID;

async function seedAuthenticatedSession(page: Page, details: unknown) {
  await seedLiveSession(page, USER_ID);
  await seedTestkoketExternalInfo(page, details);
}

async function mockLiveGroup(
  page: Page,
  website: string | null,
  address = "Testgatan 1",
  placeName = "Testköket",
) {
  await mockLiveBackend(page, {
    groups: [{ id: GROUP_ID, name: "Testgruppen" }],
    groupState: groupState({
      currentUserId: USER_ID,
      group: { id: GROUP_ID, name: "Testgruppen", city: "Stockholm" },
      places: [testkoketPlace({ name: placeName, address, website, canonicalWebsite: website })],
    }),
    practicalInfo: practicalInfoResponse(),
  });
}

function weeklyDetails(now: string) {
  return {
    openingHours: {
      days: [
        { code: "Mo", label: "Måndag", intervals: ["11–22"], closed: false, known: true },
        { code: "Tu", label: "Tisdag", intervals: ["11–22"], closed: false, known: true },
        { code: "We", label: "Onsdag", intervals: ["11–22"], closed: false, known: true },
        { code: "Th", label: "Torsdag", intervals: ["11–22"], closed: false, known: true },
        { code: "Fr", label: "Fredag", intervals: ["11–22"], closed: false, known: true },
        { code: "Sa", label: "Lördag", intervals: ["12–23"], closed: false, known: true },
        { code: "Su", label: "Söndag", intervals: [], closed: true, known: true },
      ],
      partiallyParsed: false,
    },
    website: "https://www.testkoket.se/",
    timezone: "Europe/Stockholm",
    location: {
      address: "Testgatan 1",
      area: "Enskede",
      city: "Stockholm",
      lat: 59.283,
      lng: 18.07,
      osmType: "node",
      osmId: "123",
    },
    fetchedAt: now,
    attribution: "Platsdata från Geoapify och © OpenStreetMap-bidragsgivare.",
  };
}

test("karta, webbplats och tid delar en rad på mobil och desktop, med adressen längst ner", async ({
  page,
}) => {
  const now = new Date().toISOString();
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page, weeklyDetails(now));
  await mockLiveGroup(page, "https://www.testkoket.se/");

  await page.goto(`/matstallen/${PLACE_ID}`);

  const heading = page.getByRole("heading", { name: "Testköket" });
  const identity = page.getByTestId("place-identity-grid");
  const practicalInfo = page.getByTestId("place-practical-info");
  const mapsLink = page.getByRole("link", { name: "Öppna Testköket i Google Maps" });
  const websiteLink = page.getByRole("link", { name: "Öppna webbplatsen för Testköket" });
  const openingHours = page.getByRole("button", { name: /^Öppettider:/ });

  await expect(heading).toBeVisible();
  await expect(identity).toBeVisible();
  await expect(practicalInfo).toBeVisible();
  await expect(mapsLink).toBeVisible();
  await expect(websiteLink).toBeVisible();
  await expect(openingHours).toBeVisible();
  await expect(page.getByTestId("place-type-and-locality")).toHaveText(
    "Restaurang · Enskede, Stockholm",
  );
  await expect(page.getByTestId("place-question")).toHaveCount(0);

  const [mapsBox, websiteBox, openingBox] = await Promise.all([
    mapsLink.boundingBox(),
    websiteLink.boundingBox(),
    openingHours.boundingBox(),
  ]);
  for (const box of [mapsBox, websiteBox, openingBox]) {
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(box!.y - mapsBox!.y)).toBeLessThanOrEqual(1);
  }
  const address = page.getByTestId("place-address");
  await expect(address).toContainText("Testgatan 1");
  expect((await address.boundingBox())!.y).toBeGreaterThan(openingBox!.y);
  await expectNoHorizontalOverflow(page);

  await openingHours.click();
  await expect(page.getByText("Måndag", { exact: true })).toBeVisible();
  await expect(page.getByText("Söndag", { exact: true })).toBeVisible();
  await expect(openingHours).toHaveAttribute("aria-expanded", "true");
  const [openedBox, practicalBox] = await Promise.all([
    page.getByTestId("place-opening-hours").boundingBox(),
    practicalInfo.boundingBox(),
  ]);
  expect(openedBox!.width).toBeGreaterThanOrEqual(practicalBox!.width - 2);
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 1024, height: 900 });
  const [desktopPractical, desktopIdentity] = await Promise.all([
    practicalInfo.boundingBox(),
    identity.boundingBox(),
  ]);
  expect(desktopPractical).not.toBeNull();
  expect(desktopIdentity).not.toBeNull();
  expect(desktopPractical!.width).toBeGreaterThanOrEqual(desktopIdentity!.width - 1);
  await expectNoHorizontalOverflow(page);
});

test("saknad webbplats och öppettider går att lägga till från raden", async ({ page }) => {
  const now = new Date().toISOString();
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page, {
    openingHours: null,
    website: null,
    timezone: "Europe/Stockholm",
    location: {
      address: "Testgatan 1",
      area: "Enskede",
      city: "Stockholm",
      lat: 59.283,
      lng: 18.07,
      osmType: null,
      osmId: null,
    },
    fetchedAt: now,
    attribution: "Platsdata från Geoapify och © OpenStreetMap-bidragsgivare.",
  });
  await mockLiveGroup(page, null);

  await page.goto(`/matstallen/${PLACE_ID}`);

  const mapsLink = page.getByRole("link", { name: "Öppna Testköket i Google Maps" });
  const addWebsite = page.getByRole("button", { name: "Lägg till webbplats" });
  const openingHours = page.getByRole("button", { name: "Lägg till öppettider" });
  const register = page.getByRole("button", { name: "Registrera besök", exact: true });
  const propose = page.getByRole("button", { name: "Föreslå som nästa ställe", exact: true });

  await expect(mapsLink).toBeVisible();
  await expect(addWebsite).toBeVisible();
  await expect(openingHours).toBeVisible();
  await expect(register).toBeVisible();
  await expect(propose).toBeVisible();

  const [websiteBox, openingBox, registerBox, proposeBox] = await Promise.all([
    addWebsite.boundingBox(),
    openingHours.boundingBox(),
    register.boundingBox(),
    propose.boundingBox(),
  ]);
  expect(websiteBox).not.toBeNull();
  expect(openingBox).not.toBeNull();
  expect(registerBox).not.toBeNull();
  expect(proposeBox).not.toBeNull();
  expect(websiteBox!.height).toBeGreaterThanOrEqual(44);
  expect(openingBox!.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(websiteBox!.y - openingBox!.y)).toBeLessThanOrEqual(1);
  expect(openingBox!.y).toBeLessThan(registerBox!.y);
  expect(registerBox!.y).toBeLessThan(proposeBox!.y);

  await addWebsite.click();
  const dialog = page.getByRole("dialog", { name: "Webbplats och öppettider" });
  await expect(dialog.getByLabel("Webbplats")).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();

  await expectNoHorizontalOverflow(page);
});
