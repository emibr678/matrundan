import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../src/lib/matrundan/read-model-version";

const SUPABASE_AUTH_STORAGE_KEY = "sb-127-auth-token";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const GROUP_NAME = "Enskede med omnejd och ännu längre gruppnamn";
const PLACE_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_PLACE_ID = "geo-testkoket";
const REPORT_ID = "44444444-4444-4444-8444-444444444444";

interface PracticalInfoState {
  websiteOverride: string | null;
  openingHoursOverride: unknown | null;
  sourceUrl: string | null;
  sourceNote: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

function weeklySchedule(hours = "11–22") {
  return {
    days: [
      { code: "Mo", label: "Måndag", intervals: [hours], closed: false, known: true },
      { code: "Tu", label: "Tisdag", intervals: [hours], closed: false, known: true },
      { code: "We", label: "Onsdag", intervals: [hours], closed: false, known: true },
      { code: "Th", label: "Torsdag", intervals: [hours], closed: false, known: true },
      { code: "Fr", label: "Fredag", intervals: [hours], closed: false, known: true },
      { code: "Sa", label: "Lördag", intervals: [hours], closed: false, known: true },
      { code: "Su", label: "Söndag", intervals: [hours], closed: false, known: true },
    ],
    partiallyParsed: false,
  };
}

async function seedAuthenticatedSession(page: Page, externalHours = "11–22") {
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
          openingHours: weeklySchedule(externalHours),
          website: "https://kartdata.example/",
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
          user_metadata: { full_name: "Testanvändare med ett mycket långt fullständigt namn" },
          identities: [],
          created_at: now,
          updated_at: now,
          is_anonymous: false,
        },
      },
    },
  );
}

async function mockLiveGroup(page: Page, practical: PracticalInfoState) {
  const now = new Date().toISOString();
  let reportCount = 0;
  const updates: Record<string, unknown>[] = [];

  await page.route("**/rest/v1/rpc/list_user_groups_v4b", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: GROUP_ID,
          name: GROUP_NAME,
          emoji: "🍽️",
          role: "owner",
          lifecycleStatus: "active",
        },
      ]),
    });
  });

  const appState = {
    currentUserId: USER_ID,
    group: {
      id: GROUP_ID,
      name: GROUP_NAME,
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
        role: "owner",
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

  for (const rpc of [
    CURRENT_GROUP_STATE_RPC,
    PREVIOUS_GROUP_STATE_RPC,
    "get_group_app_state_v5m",
    "get_group_app_state_v5l",
    "get_group_app_state_v5k",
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
      body: JSON.stringify({ ...practical, sharedFacts: { website: null, openingHours: null } }),
    });
  });

  await page.route("**/rest/v1/rpc/update_group_place_practical_info_v3", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    updates.push(body);
    const fields = (body._fields as string[] | null) ?? [];
    const shareFields = (body._share_fields as string[] | null) ?? [];
    const outcome = (field: string, next: unknown, previous: unknown) => {
      if (!fields.includes(field)) return "unchanged";
      if (JSON.stringify(next ?? null) === JSON.stringify(previous ?? null)) return "unchanged";
      if (next == null) return "cleared";
      if (!shareFields.includes(field)) return "local";
      if (field === "opening_hours" && !body._share_source_url) return "local_insufficient";
      return "shared";
    };
    const now = new Date().toISOString();
    const result = {
      website: outcome("website", body._website_override, practical.websiteOverride),
      openingHours: outcome(
        "opening_hours",
        body._opening_hours_override,
        practical.openingHoursOverride,
      ),
      updatedAt: now,
    };
    if (fields.includes("website")) {
      practical.websiteOverride =
        result.website === "shared" ? null : ((body._website_override as string | null) ?? null);
    }
    if (fields.includes("opening_hours")) {
      practical.openingHoursOverride =
        result.openingHours === "shared" ? null : (body._opening_hours_override ?? null);
    }
    if (fields.includes("source")) {
      practical.sourceUrl = (body._source_url as string | null) ?? null;
      practical.sourceNote = (body._source_note as string | null) ?? null;
    }
    practical.updatedBy = USER_ID;
    practical.updatedByName = "Testanvändare";
    practical.updatedAt = now;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(result),
    });
  });

  for (const rpc of ["create_place_data_report_v1", "create_place_data_report_v2"]) {
    await page.route(`**/rest/v1/rpc/${rpc}`, async (route) => {
      reportCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ id: REPORT_ID, created: reportCount === 1 }),
      });
    });
  }

  return { practical, updates, reportCount: () => reportCount };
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

// Rubriken går från uppgiftens namn till den gemensamma när båda fälten visas.
const COMBINED_OR_HOURS_TITLE = /^(Ändra öppettider|Webbplats och öppettider)$/;

async function openPracticalInfo(page: Page) {
  const openingHours = page.getByText("Öppettider", { exact: true });
  await expect(openingHours).toBeVisible();
  await openingHours.click();
}

test("en aktiv medlem uppdaterar gruppens webbplats och öppettider utan tekniskt brus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByRole("button", { name: `Profil och grupp: ${GROUP_NAME}` })).toBeVisible();
  await expect(page.getByText("Öppettider", { exact: true })).toBeVisible();
  await expect(page.getByText("Praktiskt", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Öppna Testköket i Google Maps" })).toBeVisible();
  await expect(page.getByText("Google Maps", { exact: true })).toHaveCount(0);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: "Ändra öppettider" }).click();

  const dialog = page.getByRole("dialog", { name: COMBINED_OR_HOURS_TITLE });
  await expect(dialog.getByRole("radiogroup", { name: "Vem ska se ändringen?" })).toHaveCount(0);
  // Öppettidsuppgiften visar tiderna; webbplatsen läggs till uttryckligen.
  await expect(dialog.getByLabel("Webbplats")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Ändra webbplatsen också" }).click();
  // Rubriken följer med när båda uppgifterna visas.
  await expect(page.getByRole("dialog", { name: "Webbplats och öppettider" })).toBeVisible();
  await expect(dialog.getByLabel("Webbplats")).toBeFocused();
  await dialog.getByLabel("Webbplats").fill("https://gruppen.example");
  for (const day of ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"]) {
    await dialog.getByLabel(day).fill("12–23");
  }
  const share = dialog.getByRole("radio", { name: /Dela med andra grupper/ });
  await expect(share).toHaveAttribute("aria-checked", "true");
  // Valet säger vad som faktiskt kan delas innan en länk finns.
  await expect(
    dialog.getByText(
      "Webbplatsen kan delas. Öppettiderna sparas bara för gruppen tills du anger en länk.",
    ),
  ).toBeVisible();
  // Adressen i fältet upprepas inte under valet.
  await expect(dialog.getByText(/Delas som/)).toHaveCount(0);
  // Källan för delade tider anges uttryckligen; den gissas aldrig fram.
  const source = dialog.getByLabel("Var står tiderna?");
  await expect(source).toHaveValue("");
  await expect(dialog.getByText("Krävs för att dela öppettiderna.")).toBeVisible();
  await dialog.getByRole("radiogroup", { name: "Vem ska se ändringen?" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "visual-review/issue-563-combined-share-no-link.png" });
  await expect(
    dialog.getByRole("button", { name: "Använd ställets webbplats (gruppen.example)" }),
  ).toBeVisible();
  await source.fill("https://gruppen.example/oppettider");
  await expect(
    dialog.getByText("Webbplatsen och öppettiderna kan visas för samma ställe", { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByText("Inget om er grupp följer med.", { exact: false })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-combined-share-link.png" });
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Sparat och delat", { exact: true })).toBeVisible();

  expect(mocked.updates).toHaveLength(1);
  expect(mocked.updates[0]).toMatchObject({
    _group_id: GROUP_ID,
    _place_id: PLACE_ID,
    _fields: ["website", "opening_hours", "source"],
    _website_override: "https://gruppen.example/",
    _source_url: "https://gruppen.example/oppettider",
    _share_fields: ["website", "opening_hours"],
    _share_source_url: "https://gruppen.example/oppettider",
    _expected_updated_at: null,
  });
  await expect(page.getByText(/Öppettiderna delas nu med andra grupper/)).toBeVisible();
  await expect(page.getByText(/Webbplatsen delas nu med andra grupper/)).toBeVisible();
  expect(mocked.reportCount()).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("en ändring kan sparas bara för gruppen utan att delas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const updatedAt = new Date(Date.now() - 60_000).toISOString();
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  // Webbplatsen har en egen ingång och bara webbplatsen skickas.
  await page.getByRole("button", { name: "Ändra webbplats" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra webbplats" });
  await expect(dialog.getByLabel("Webbplats")).toBeFocused();
  // Webbplatsuppgiften visar bara webbplatsen.
  await expect(dialog.getByLabel("Måndag")).toHaveCount(0);
  await dialog.getByLabel("Webbplats").fill("https://egen.example");
  await dialog.getByRole("radio", { name: /Bara för gruppen/ }).click();
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Webbplatsen sparades för gruppen.", { exact: true })).toBeVisible();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website"],
    _website_override: "https://egen.example/",
    _share_fields: [],
    _share_source_url: null,
    _expected_updated_at: updatedAt,
  });
  await expectNoHorizontalOverflow(page);
});

test("nya uppgifter jämförs med verkliga värden innan gruppen väljer", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page, "11–22");
  const mocked = await mockLiveGroup(page, {
    websiteOverride: "https://gruppen.example/",
    openingHoursOverride: weeklySchedule("12–23"),
    sourceUrl: null,
    sourceNote: "Kontrollerat av gruppen.",
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date().toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  const trigger = page.getByRole("button", {
    name: "Kontrollera uppgifter – nya uppgifter finns",
  });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const comparison = page.getByTestId("place-info-check-sheet");
  await expect(comparison.getByRole("heading", { name: "Kontrollera uppgifter" })).toBeVisible();
  await expect(comparison.getByText("https://gruppen.example/", { exact: true })).toBeVisible();
  await expect(comparison.getByText("https://kartdata.example/", { exact: true })).toBeVisible();
  // Skillnaden visas först, dag för dag; hela veckan finns bakom ett val.
  await expect(comparison.getByText("Gruppen: 12–23 · Hittat: 11–22").first()).toBeVisible();
  await expect(comparison.getByText("Visa hela veckan")).toBeVisible();
  await expect(comparison.getByRole("button", { name: "Ändra" }).first()).toBeVisible();
  // Ändra i kontrollen öppnar samma uppgiftsanpassade dialog och återgår till kontrollen.
  await comparison.getByRole("button", { name: "Ändra" }).first().click();
  const websiteDialog = page.getByRole("dialog", { name: "Ändra webbplats" });
  await expect(websiteDialog.getByLabel("Webbplats")).toHaveValue("https://gruppen.example/");
  await expect(websiteDialog.getByLabel("Måndag")).toHaveCount(0);
  await websiteDialog.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  await page.screenshot({ path: "visual-review/issue-563-check-website.png" });
  await websiteDialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(websiteDialog).toBeHidden();
  await comparison.getByRole("button", { name: "Ändra" }).nth(1).click();
  const hoursDialog = page.getByRole("dialog", { name: "Ändra öppettider" });
  await expect(hoursDialog.getByLabel("Måndag")).toHaveValue("12–23");
  await expect(hoursDialog.getByLabel("Webbplats")).toHaveCount(0);
  await hoursDialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(hoursDialog).toBeHidden();
  await expect(comparison).toBeVisible();
  expect(mocked.updates).toHaveLength(0);
  await comparison.getByRole("button", { name: "Använd hittad webbplats" }).click();
  await comparison.getByRole("button", { name: "Använd hittade öppettider" }).click();
  await page.keyboard.press("Escape");
  await expect(comparison).toBeHidden();

  await expect(page.getByTestId("place-info-status-dot")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toHaveAttribute(
    "href",
    "https://kartdata.example/",
  );
  expect(mocked.practical.websiteOverride).toBeNull();
  expect(mocked.practical.openingHoursOverride).toBeNull();
  await expectNoHorizontalOverflow(page);
});

test("återgång till hittade uppgifter skapar inget nytt granskningsunderlag", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: "https://gruppen.example/",
    openingHoursOverride: weeklySchedule("12–23"),
    sourceUrl: "https://gruppen.example/",
    sourceNote: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date().toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: "Ändra öppettider" }).click();
  const dialog = page.getByRole("dialog", { name: COMBINED_OR_HOURS_TITLE });
  await dialog.getByRole("button", { name: "Ändra webbplatsen också" }).click();
  await dialog.getByLabel("Webbplats").fill("https://kartdata.example/");
  for (const day of ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"]) {
    await dialog.getByLabel(day).fill("11–22");
  }
  await expect(dialog.getByRole("radiogroup", { name: "Vem ska se ändringen?" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website", "opening_hours", "source"],
    _website_override: null,
    _opening_hours_override: null,
    _share_fields: [],
  });
  await expect(page.getByText(/Gruppen visar nu den gemensamma webbplatsen/)).toBeVisible();

  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toHaveAttribute(
    "href",
    "https://kartdata.example/",
  );
  expect(mocked.practical.websiteOverride).toBeNull();
  expect(mocked.practical.openingHoursOverride).toBeNull();
  expect(mocked.reportCount()).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("ett läsfel döljer inte redigeringen utan går att försöka igen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });
  let fail = true;
  await page.route("**/rest/v1/rpc/get_group_place_practical_info_v2", async (route) => {
    if (fail) {
      await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fallback();
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await expect(page.getByRole("button", { name: "Ändra öppettider" })).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Försök igen" });
  await expect(retry).toBeVisible();
  await expectNoHorizontalOverflow(page);
  fail = false;
  await retry.click();
  await expect(page.getByRole("button", { name: "Ändra öppettider" })).toBeVisible();
});

test("delade öppettider utan länk sparas bara för gruppen och en gammal källa föreslås inte", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: "https://privat.example/",
    openingHoursOverride: null,
    sourceUrl: "https://privat.example/gammal-kalla",
    sourceNote: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: "Ändra öppettider" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra öppettider" });
  for (const day of ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"]) {
    await dialog.getByLabel(day).fill("10–15");
  }
  await expect(dialog.getByLabel("Var står tiderna?")).toHaveValue("");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(/Öppettiderna sparades bara för gruppen. För att dela dem behövs en länk/),
  ).toBeVisible();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["opening_hours", "source"],
    _share_fields: ["opening_hours"],
    _share_source_url: null,
    _source_url: null,
  });
  // Webbplatsen skickades inte och ligger kvar orörd.
  expect(mocked.practical.websiteOverride).toBe("https://privat.example/");
});

test("ett formulär som blivit inaktuellt kan inte spara över en nyare ändring", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: "Ändra webbplats" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra webbplats" });
  await dialog.getByLabel("Webbplats").fill("https://min.example");
  // En annan medlem sparar medan formuläret är öppet.
  mocked.practical.websiteOverride = "https://annan.example/";
  mocked.practical.updatedAt = new Date().toISOString();
  await page.evaluate(() => window.dispatchEvent(new Event("matrundan:practical-info-changed")));
  await expect(dialog.getByText(/Någon i gruppen har just ändrat uppgifterna/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Spara", exact: true })).toBeDisabled();
  await expect(dialog.getByLabel("Webbplats")).toHaveValue("https://min.example");
  expect(mocked.updates).toHaveLength(0);
  await expectNoHorizontalOverflow(page);
});

// Android krymper normalt bara den visuella ytan när tangentbordet visas, inte
// layoutytan. Simuleringen gör samma sak och ritar en märkt platshållare; den
// ersätter inte ett prov med verkligt mjukvarutangentbord (#563).
async function installSimulatedKeyboard(page: Page) {
  await page.addInitScript(() => {
    const target = new EventTarget();
    let keyboard = 0;
    const viewport = {
      get height() {
        return window.innerHeight - keyboard;
      },
      get width() {
        return window.innerWidth;
      },
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };
    Object.defineProperty(window, "visualViewport", { get: () => viewport, configurable: true });
    (window as unknown as { setSimulatedKeyboard: (height: number) => void }).setSimulatedKeyboard =
      (height) => {
        keyboard = height;
        let element = document.getElementById("simulated-keyboard");
        if (!element) {
          element = document.createElement("div");
          element.id = "simulated-keyboard";
          element.textContent = "Simulerat tangentbord";
          element.style.cssText =
            "position:fixed;inset:auto 0 0 0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(32,32,40,.92);color:#ddd;font:13px sans-serif;pointer-events:none";
          document.documentElement.appendChild(element);
        }
        element.style.height = `${height}px`;
        element.style.display = height > 0 ? "flex" : "none";
        target.dispatchEvent(new Event("resize"));
      };
  });
}

async function setSimulatedKeyboard(page: Page, height: number) {
  await page.evaluate((value) => {
    (window as unknown as { setSimulatedKeyboard: (height: number) => void }).setSimulatedKeyboard(
      value,
    );
  }, height);
}

async function expectAboveSimulatedKeyboard(page: Page, locator: Locator, keyboard: number) {
  const box = await locator.boundingBox();
  const visibleBottom = (page.viewportSize()?.height ?? 0) - keyboard;
  expect(box, "elementet ska renderas").not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(visibleBottom);
}

test("webbplatsen redigeras i en kompakt dialog som stannar ovanför tangentbordet (#563)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await installSimulatedKeyboard(page);
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: "Ändra webbplats" }).click();
  const dialog = page.getByTestId("practical-info-dialog");
  await expect(dialog.getByRole("heading", { name: "Ändra webbplats" })).toBeVisible();
  const website = dialog.getByLabel("Webbplats");
  const save = dialog.getByRole("button", { name: "Spara", exact: true });
  await expect(website).toBeFocused();
  await expect(dialog.getByText("Testköket", { exact: true })).toBeVisible();
  await expect(dialog.getByLabel("Måndag")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Ändra öppettiderna också" })).toBeVisible();
  // Webbplatsen visas i fältet och upprepas inte i valet. Tomt fält förklaras.
  await dialog.getByRole("button", { name: "Ändra öppettiderna också" }).click();
  await expect(page.getByRole("dialog", { name: "Webbplats och öppettider" })).toBeVisible();
  await expect(dialog.getByLabel("Måndag")).toBeVisible();
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Ändra webbplats" }).click();
  // Rundade hörn även på mobil, som övriga dialoger.
  const radius = await dialog.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).borderTopLeftRadius),
  );
  expect(radius).toBeGreaterThanOrEqual(16);

  await setSimulatedKeyboard(page, 330);
  const longUrl =
    "https://en-mycket-lang-adress-till-stallets-egen-sida.example.se/meny-och-oppettider-for-hela-veckan";
  await website.fill(longUrl);
  await expect(dialog.getByRole("radio", { name: /Dela med andra grupper/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expectAboveSimulatedKeyboard(page, website, 330);
  await expectAboveSimulatedKeyboard(page, save, 330);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-website-keyboard-simulated.png" });

  // Enter och ett tryck utanför döljer tangentbordet utan att spara eller slänga utkastet.
  await website.press("Enter");
  await expect(website).not.toBeFocused();
  await page.mouse.click(180, 760);
  await expect(dialog).toBeVisible();
  await expect(website).toHaveValue(longUrl);
  expect(mocked.updates).toHaveLength(0);
  await setSimulatedKeyboard(page, 0);
  await page.screenshot({ path: "visual-review/issue-563-website-share.png" });

  // Avbryt sparar aldrig.
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates).toHaveLength(0);

  // En ogiltig adress visas vid fältet och sparas inte.
  await page.getByRole("button", { name: "Ändra webbplats" }).click();
  await website.fill("inte en adress");
  await save.click();
  await expect(
    dialog.getByText("Ange en giltig webbadress, till exempel restaurangen.se."),
  ).toBeVisible();
  await expect(website).toBeFocused();
  await expect(website).toHaveAttribute("aria-invalid", "true");
  expect(mocked.updates).toHaveLength(0);
  await page.screenshot({ path: "visual-review/issue-563-website-error.png" });

  await website.fill("https://egen.example");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website"],
    _website_override: "https://egen.example/",
    _share_fields: ["website"],
  });
  expect(mocked.updates[0]._opening_hours_override ?? null).toBeNull();
});

test("öppettider visar veckan först och håller aktiv dag och Spara synliga (#563)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await installSimulatedKeyboard(page);
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: "https://privat.example/",
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: "Ändra öppettider" }).click();
  const dialog = page.getByRole("dialog", { name: "Ändra öppettider" });
  const save = dialog.getByRole("button", { name: "Spara", exact: true });
  // Inget dagsfält tar fokus direkt, så tangentbordet döljer inte veckan vid öppning.
  await expect(dialog).toBeFocused();
  await expect(dialog.getByLabel("Webbplats")).toHaveCount(0);
  await expect(dialog.getByText("Till exempel 11–22, 11–14, 17–22 eller Stängt.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-hours.png" });

  const saturday = dialog.getByLabel("Lördag");
  await saturday.click();
  await setSimulatedKeyboard(page, 330);
  await expectAboveSimulatedKeyboard(page, saturday, 330);
  await expectAboveSimulatedKeyboard(page, save, 330);
  await saturday.fill("12–01");
  // Enter går vidare till nästa dag.
  await saturday.press("Enter");
  const sunday = dialog.getByLabel("Söndag");
  await expect(sunday).toBeFocused();
  await sunday.fill("12");
  await expect(dialog.getByText(/Skriv till exempel 11–22, 11:30–14 eller Stängt\./)).toHaveCount(
    0,
  );
  await sunday.press("Enter");
  await expect(sunday).not.toBeFocused();
  await expect(dialog.getByText(/Skriv till exempel 11–22, 11:30–14 eller Stängt\./)).toBeVisible();
  await save.click();
  await expect(sunday).toBeFocused();
  await expect(sunday).toHaveAttribute("aria-invalid", "true");
  await expectAboveSimulatedKeyboard(page, sunday, 330);
  expect(mocked.updates).toHaveLength(0);
  await page.screenshot({ path: "visual-review/issue-563-hours-error-keyboard-simulated.png" });

  await sunday.fill("Stängt");
  // Enbart tider och ingen länk än: valet säger vad som krävs för att dela.
  await expect(
    dialog.getByText(
      "Lägg till en länk för att dela öppettiderna. Annars sparas de bara för gruppen.",
    ),
  ).toBeVisible();
  await page.screenshot({ path: "visual-review/issue-563-hours-share-no-link.png" });
  const source = dialog.getByLabel("Var står tiderna?");
  await source.focus();
  await expectAboveSimulatedKeyboard(page, source, 330);
  await expectAboveSimulatedKeyboard(page, save, 330);
  await source.fill("https://privat.example/oppettider-med-en-ganska-lang-sokvag-for-hela-veckan");
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-hours-source-keyboard-simulated.png" });
  await setSimulatedKeyboard(page, 0);
  await page.screenshot({ path: "visual-review/issue-563-hours-share.png" });

  await save.click();
  await expect(dialog).toBeHidden();
  // Bara öppettiderna och deras källa skickas; webbplatsen lämnas orörd.
  expect(mocked.updates).toHaveLength(1);
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["opening_hours", "source"],
    _share_fields: ["opening_hours"],
    _share_source_url:
      "https://privat.example/oppettider-med-en-ganska-lang-sokvag-for-hela-veckan",
  });
  expect(mocked.practical.websiteOverride).toBe("https://privat.example/");
});

test("webbplatsen kan läggas till i en öppettidsändring utan att tiderna skickas (#563)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    sourceUrl: null,
    sourceNote: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: "Ändra öppettider" }).click();
  const dialog = page.getByRole("dialog", { name: COMBINED_OR_HOURS_TITLE });
  await dialog.getByRole("button", { name: "Ändra webbplatsen också" }).click();
  const website = dialog.getByLabel("Webbplats");
  await expect(website).toBeFocused();
  await website.fill("https://gruppen.example");
  await dialog.getByRole("radio", { name: /Bara för gruppen/ }).click();
  await expect(dialog.getByText(new RegExp(`Syns bara för ${GROUP_NAME}`))).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-hours-with-website.png" });
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website"],
    _website_override: "https://gruppen.example/",
    _share_fields: [],
  });
});
