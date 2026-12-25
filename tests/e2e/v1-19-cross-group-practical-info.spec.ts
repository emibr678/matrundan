import { expect, test, type Page } from "@playwright/test";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../src/lib/matrundan/read-model-version";

const SUPABASE_AUTH_STORAGE_KEY = "sb-127-auth-token";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const PLACE_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_PLACE_ID = "geo-testkoket";

function openingHours() {
  return {
    days: [
      { code: "Mo", label: "Måndag", intervals: ["10–21"], closed: false, known: true },
      { code: "Tu", label: "Tisdag", intervals: ["10–21"], closed: false, known: true },
      { code: "We", label: "Onsdag", intervals: ["10–21"], closed: false, known: true },
      { code: "Th", label: "Torsdag", intervals: ["10–21"], closed: false, known: true },
      { code: "Fr", label: "Fredag", intervals: ["10–22"], closed: false, known: true },
      { code: "Sa", label: "Lördag", intervals: ["11–22"], closed: false, known: true },
      { code: "Su", label: "Söndag", intervals: [], closed: true, known: true },
    ],
    partiallyParsed: false,
  };
}

async function seedSession(page: Page) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  await page.addInitScript(
    ({ storageKey, session, cacheKey, cacheValue }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
      window.sessionStorage.setItem(cacheKey, JSON.stringify(cacheValue));
    },
    {
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      cacheKey: `matrundan.place-external-info.v3.${PROVIDER_PLACE_ID}`,
      cacheValue: {
        cachedAt: now,
        details: {
          openingHours: null,
          website: null,
          timezone: "Europe/Stockholm",
          fetchedAt: now,
          attribution: "Platsdata från Geoapify och © OpenStreetMap-bidragsgivare.",
        },
      },
      session: {
        access_token: `test.${btoa(
          JSON.stringify({
            sub: USER_ID,
            aud: "authenticated",
            role: "authenticated",
            email: "test@example.com",
            exp: expiresAt,
          }),
        )}.signature`,
        token_type: "bearer",
        expires_in: 3600,
        expires_at: expiresAt,
        refresh_token: "test-refresh-token",
        user: {
          id: USER_ID,
          aud: "authenticated",
          role: "authenticated",
          email: "test@example.com",
          email_confirmed_at: now,
          phone: "",
          confirmed_at: now,
          last_sign_in_at: now,
          app_metadata: { provider: "google", providers: ["google"] },
          user_metadata: { full_name: "Testanvändare" },
          identities: [],
          created_at: now,
          updated_at: now,
          is_anonymous: false,
        },
      },
    },
  );
}

async function mockGroup(page: Page, sharedFacts: unknown) {
  const legacyCalls: string[] = [];
  for (const rpc of [
    "get_cross_group_practical_info_suggestions_v1",
    "apply_cross_group_practical_info_suggestion_v1",
  ]) {
    await page.route(`**/rest/v1/rpc/${rpc}`, async (route) => {
      legacyCalls.push(rpc);
      await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    });
  }
  const now = new Date().toISOString();
  const appState = {
    currentUserId: USER_ID,
    group: {
      id: GROUP_ID,
      name: "Testgruppen",
      emoji: "🍽️",
      city: "Stockholm",
      createdAt: now,
      ownerId: USER_ID,
      lifecycleStatus: "active",
      archivedAt: null,
      archivedBy: null,
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: 1,
      searchAreas: [],
      homeLocation: null,
    },
    members: [
      {
        id: USER_ID,
        name: "Testanvändare",
        avatar: "🙂",
        avatarImage: null,
        role: "member",
      },
    ],
    places: [
      {
        id: PLACE_ID,
        name: "Testköket",
        category: "restaurang",
        canonicalCategory: "restaurang",
        categoryOverride: null,
        cuisines: ["Svenskt"],
        canonicalCuisines: ["Svenskt"],
        cuisinesOverride: null,
        occasions: [],
        address: "Testgatan 1",
        area: "Enskede",
        city: "Stockholm",
        lat: 59.283,
        lng: 18.07,
        website: null,
        canonicalWebsite: null,
        websiteOverride: null,
        openingHoursOverride: null,
        practicalInfoSourceUrl: null,
        practicalInfoSourceNote: null,
        practicalInfoUpdatedBy: null,
        practicalInfoUpdatedByName: null,
        practicalInfoUpdatedAt: null,
        sources: [
          {
            provider: "geoapify",
            providerPlaceId: PROVIDER_PLACE_ID,
            status: "active",
          },
        ],
        photo: null,
        notes: null,
        addedBy: USER_ID,
        addedAt: now,
        origin: "provider",
        collectionStatus: "active",
        archivedAt: null,
        archivedBy: null,
      },
    ],
    visits: [],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  };

  await page.route("**/rest/v1/rpc/list_user_groups_v4b", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: GROUP_ID,
          name: "Testgruppen",
          emoji: "🍽️",
          role: "member",
          lifecycleStatus: "active",
        },
      ]),
    });
  });
  for (const rpc of [
    CURRENT_GROUP_STATE_RPC,
    PREVIOUS_GROUP_STATE_RPC,
    "get_group_app_state_v5m",
    "get_group_app_state_v5l",
    "get_group_app_state_v5k",
    "get_group_app_state_v5j",
    "get_group_app_state_v5i",
    "get_group_app_state_v5h",
    "get_group_app_state_v5g",
    "get_group_app_state_v5f",
  ]) {
    await page.route(`**/rest/v1/rpc/${rpc}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(appState),
      });
    });
  }
  await page.route("**/rest/v1/rpc/get_group_place_practical_info_v2", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        websiteOverride: null,
        openingHoursOverride: null,
        sourceUrl: null,
        sourceNote: null,
        updatedBy: null,
        updatedByName: null,
        updatedAt: null,
        sharedFacts,
      }),
    });
  });
  return { legacyCalls };
}

async function expectNoHorizontalOverflow(page: Page) {
  const widths = await page.evaluate(() => ({
    documentClient: document.documentElement.clientWidth,
    documentScroll: document.documentElement.scrollWidth,
    bodyClient: document.body.clientWidth,
    bodyScroll: document.body.scrollWidth,
  }));
  expect(widths.documentScroll).toBeLessThanOrEqual(widths.documentClient);
  expect(widths.bodyScroll).toBeLessThanOrEqual(widths.bodyClient);
}

async function openPracticalInfo(page: Page) {
  const openingHours = page.getByRole("button", { name: /^Öppettider:/ });
  await expect(openingHours).toBeVisible();
  await openingHours.click();
}

function monthLabel(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", { month: "short", year: "numeric" })
    .format(date)
    .replace(".", "");
}

test("en delad uppgift från en annan grupp visas med ärligt ursprung och utan gruppidentitet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSession(page);
  const enteredAt = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  const mocked = await mockGroup(page, {
    website: {
      value: "https://www.nya-testkoket.se/",
      enteredAt: enteredAt.toISOString(),
      confirmed: false,
    },
    openingHours: {
      value: openingHours(),
      enteredAt: enteredAt.toISOString(),
      expiresAt: new Date(Date.now() + 140 * 24 * 60 * 60 * 1000).toISOString(),
      confirmed: false,
    },
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toHaveAttribute(
    "href",
    "https://www.nya-testkoket.se/",
  );
  await openPracticalInfo(page);
  await expect(page.getByText("Fredag", { exact: true })).toBeVisible();
  await expect(
    page.getByTestId("place-opening-hours").getByText("10–22", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`Angivet i Matrundan · ${monthLabel(enteredAt)}`, { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText("Förslag från andra grupper", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Gruppens uppgift/)).toHaveCount(0);
  expect(mocked.legacyCalls).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("en utgången delad öppettid visas inte", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSession(page);
  await mockGroup(page, {
    website: null,
    openingHours: {
      value: openingHours(),
      enteredAt: new Date(Date.now() - 200 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString(),
      confirmed: false,
    },
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByRole("button", { name: "Lägg till öppettider" })).toBeVisible();
  await expect(page.getByText("10–22", { exact: true })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});
