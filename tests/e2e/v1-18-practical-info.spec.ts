import { expect, test, type Locator, type Page } from "@playwright/test";
import { fromJSON } from "seroval";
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
const QUESTION_ID = "55555555-5555-4555-8555-555555555555";
const SECOND_QUESTION_ID = "66666666-6666-4666-8666-666666666666";

type MockQuestion = { id: string | null; kind: string; value: unknown } | null;
interface MockQuestions {
  status: MockQuestion;
  website: MockQuestion;
  openingHours: MockQuestion;
}

interface PracticalInfoState {
  websiteOverride: string | null;
  openingHoursOverride: unknown | null;
  closed?: boolean;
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

async function mockLiveGroup(
  page: Page,
  practical: PracticalInfoState,
  asked: Partial<MockQuestions> = {},
) {
  const now = new Date().toISOString();
  let reportCount = 0;
  const questions: MockQuestions = { status: null, website: null, openingHours: null, ...asked };
  const answers: Record<string, unknown>[] = [];
  const closings: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const website = { status: "ok", checked: [] as string[] };

  // Länkkontrollen går via servern och får aldrig nå riktiga adresser i testerna.
  await page.route("**/_serverFn/*", async (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1)!;
    if (!Buffer.from(id, "base64url").toString().includes("checkPlaceWebsite")) {
      await route.continue();
      return;
    }
    const body = fromJSON(route.request().postDataJSON()) as { data: { website: string } };
    website.checked.push(body.data.website);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: website.status, context: {} }),
    });
  });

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

  await page.route("**/rest/v1/rpc/get_group_place_practical_info_v3", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sharedFacts: { website: null, openingHours: null },
        questions,
        ...practical,
      }),
    });
  });

  await page.route("**/rest/v1/rpc/update_group_place_practical_info_v5", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    updates.push(body);
    const fields = (body._fields as string[] | null) ?? [];
    const outcome = (field: string, next: unknown) =>
      !fields.includes(field) ? "unchanged" : next == null ? "cleared" : "shared";
    const now = new Date().toISOString();
    const result = {
      website: outcome("website", body._website),
      openingHours: outcome("opening_hours", body._opening_hours),
      updatedAt: now,
    };
    if (fields.includes("website")) {
      practical.websiteOverride = (body._website as string | null) ?? null;
    }
    if (fields.includes("opening_hours")) {
      practical.openingHoursOverride = body._opening_hours ?? null;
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

  await page.route("**/rest/v1/rpc/answer_place_fact_question_v1", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    answers.push(body);
    for (const field of ["status", "website", "openingHours"] as const) {
      const question = questions[field];
      if (!question || question.id !== body._question_id) continue;
      if (body._answer && field === "website") {
        practical.websiteOverride = question.value as string;
      }
      if (body._answer && field === "openingHours") {
        practical.openingHoursOverride = question.value;
      }
      if (body._answer && field === "status") practical.closed = question.value === "closed";
      questions[field] = null;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: '"saved"' });
  });
  await page.route("**/rest/v1/rpc/answer_place_hours_still_valid_v1", async (route) => {
    answers.push(route.request().postDataJSON() as Record<string, unknown>);
    questions.openingHours = null;
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/rpc/set_group_place_closed_v1", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    closings.push(body);
    practical.closed = Boolean(body._closed);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(practical.closed),
    });
  });
  await page.route("**/rest/v1/rpc/list_group_closed_places_v1", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(practical.closed ? [PLACE_ID] : []),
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

  return { practical, updates, answers, closings, website, reportCount: () => reportCount };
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

// Pennan öppnar samma ruta för båda uppgifterna, oavsett ingång (#590).
const DIALOG_TITLE = "Webbplats och öppettider";
const PEN = "Ändra webbplats och öppettider";

async function openPracticalInfo(page: Page) {
  const openingHours = page.getByRole("button", { name: /^Öppettider:/ });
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
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByRole("button", { name: `Profil och grupp: ${GROUP_NAME}` })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Öppettider:/ })).toBeVisible();
  await expect(page.getByText("Praktiskt", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Öppna Testköket i Google Maps" })).toBeVisible();
  await expect(page.getByText("Google Maps", { exact: true })).toHaveCount(0);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: PEN }).click();

  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  // Tiderna var utfällda på sidan, så dagarna är framme direkt.
  await expect(dialog.getByLabel("Måndag")).toBeVisible();
  await dialog.getByLabel("Webbplats").fill("https://gruppen.example");
  for (const day of ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"]) {
    await dialog.getByLabel(day).fill("12–23");
  }
  // Inget val om delning och ingen fråga om källa (#590).
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog.getByLabel("Var står tiderna?")).toHaveCount(0);
  await expect(
    dialog.getByText("Ändringen hjälper alla som har stället, utan att visa vem den kom från."),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Tack! Nu är det ändrat.", { exact: true })).toBeVisible();

  expect(mocked.updates).toHaveLength(1);
  expect(mocked.updates[0]).toMatchObject({
    _group_id: GROUP_ID,
    _place_id: PLACE_ID,
    _fields: ["website", "opening_hours"],
    _website: "https://gruppen.example/",
    _expected_updated_at: null,
  });
  expect(mocked.reportCount()).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("bara den ändrade uppgiften skickas", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const updatedAt = new Date(Date.now() - 60_000).toISOString();
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  // Bara den ändrade uppgiften skickas.
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  // Veckans dagar är hopfällda tills man behöver dem.
  await expect(dialog.getByLabel("Måndag")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /^Öppettider: Alla dagar 11–22/ })).toBeVisible();
  await dialog.getByLabel("Webbplats").fill("https://egen.example");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website"],
    _website: "https://egen.example/",
    _opening_hours: null,
    _expected_updated_at: updatedAt,
  });
  await expectNoHorizontalOverflow(page);
});

const NO_ANSWERS_YET = {
  websiteOverride: "https://gruppen.example/",
  openingHoursOverride: weeklySchedule("12–23"),
  updatedBy: USER_ID,
  updatedByName: "Testanvändare",
  updatedAt: new Date(Date.now() - 60_000).toISOString(),
};

test("en ändrad webbplats är en fråga, och ett ja ändrar den direkt", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(
    page,
    { ...NO_ANSWERS_YET },
    {
      website: { id: QUESTION_ID, kind: "changed", value: "https://nya-adressen.example/" },
      openingHours: { id: SECOND_QUESTION_ID, kind: "changed", value: weeklySchedule("11–22") },
    },
  );

  await page.goto(`/matstallen/${PLACE_ID}`);
  const question = page.getByRole("group", { name: "Ny webbplats. Stämmer den?" });
  await expect(question.getByRole("link", { name: "nya-adressen.example" })).toBeVisible();
  // Högst en fråga i taget: tiderna får vänta.
  await expect(page.getByTestId("place-question")).toHaveCount(1);
  await expect(page.getByTestId("opening-hours-news")).toHaveCount(0);
  await expect(page.getByText(/grupp(er)? har/)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await question.getByRole("button", { name: "Ja" }).click();
  await expect(page.getByText("Tack! Nu är det ändrat.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toHaveAttribute(
    "href",
    "https://nya-adressen.example/",
  );
  expect(mocked.answers).toEqual([
    { _group_id: GROUP_ID, _place_id: PLACE_ID, _question_id: QUESTION_ID, _answer: true },
  ]);

  // Nu är det tidernas tur: en prick, också i text, och frågan i veckan.
  await expect(page.getByTestId("opening-hours-news")).toBeVisible();
  const hours = page.getByRole("button", { name: /^Öppettider: .*Ny uppgift att svara på$/ });
  await hours.click();
  const hoursQuestion = page.getByRole("group", { name: "Ny uppgift. Stämmer det?" });
  await expect(hoursQuestion.getByText("Måndag–Söndag: 11–22", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // Ett nej öppnar pennans ruta vid tiderna, med gruppens egna tider kvar.
  await hoursQuestion.getByRole("button", { name: "Nej" }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  await expect(dialog.getByLabel("Måndag")).toHaveValue("12–23");
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("place-question")).toHaveCount(0);
  expect(mocked.answers.at(-1)).toMatchObject({ _question_id: SECOND_QUESTION_ID, _answer: false });
  expect(mocked.updates).toHaveLength(0);
});

test("frågan om en webbplats som redan visas kommer först när länken har öppnats", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await context.route("https://gruppen.example/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>Meny</title>" }),
  );
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(
    page,
    { ...NO_ANSWERS_YET },
    {
      website: { id: QUESTION_ID, kind: "check", value: "https://gruppen.example/" },
    },
  );

  await page.goto(`/matstallen/${PLACE_ID}`);
  const link = page.getByRole("link", { name: "Öppna webbplatsen för Testköket" });
  await expect(link).toBeVisible();
  await expect(page.getByTestId("place-question")).toHaveCount(0);
  const [menu] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  await menu.close();
  const question = page.getByRole("group", { name: "Var det rätt webbplats?" });
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Nej" }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  await expect(dialog.getByLabel("Webbplats")).toBeFocused();
  await dialog.getByLabel("Webbplats").fill("https://ratt.example");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(link).toHaveAttribute("href", "https://ratt.example/");
  expect(mocked.answers[0]).toMatchObject({ _answer: false });
});

test("gamla tider får en lugn fråga som ett ja avslutar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(
    page,
    { ...NO_ANSWERS_YET },
    {
      openingHours: { id: null, kind: "stillValid", value: null },
    },
  );

  await page.goto(`/matstallen/${PLACE_ID}`);
  await expect(page.getByTestId("opening-hours-news")).toBeVisible();
  await page.getByRole("button", { name: /^Öppettider:/ }).click();
  const question = page.getByRole("group", { name: "Stämmer tiderna fortfarande?" });
  await question.getByRole("button", { name: "Ja" }).click();
  await expect(question).toHaveCount(0);
  expect(mocked.answers).toEqual([{ _group_id: GROUP_ID, _place_id: PLACE_ID, _answer: true }]);
});

test("stängt för gott syns direkt och går att ångra", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, { ...NO_ANSWERS_YET });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: "Rapportera fel" }).click();
  const report = page.getByRole("dialog", { name: "Rapportera fel" });
  await report.getByRole("radio", { name: "Stället har stängt för gott" }).check();
  await expect(
    report.getByText("Stället märks som stängt. Era besök och betyg finns kvar."),
  ).toBeVisible();
  await report.getByRole("button", { name: "Spara" }).click();
  await expect(report).toBeHidden();

  await expect(page.getByTestId("place-closed-badge")).toHaveText("Stängt för gott");
  await expect(page.getByRole("button", { name: /^Öppettider:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: PEN })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Föreslå som nästa stopp" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Öppna Testköket i Google Maps" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Öppna webbplatsen för Testköket" })).toBeVisible();
  // Ingen rapport skickas: stängt syns direkt i gruppen.
  expect(mocked.reportCount()).toBe(0);
  await expectNoHorizontalOverflow(page);

  await page.getByRole("button", { name: "Öppet igen" }).click();
  await expect(page.getByTestId("place-closed-badge")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Öppettider:/ })).toBeVisible();
  expect(mocked.closings.map((call) => call._closed)).toEqual([true, false]);
});

test("ett läsfel döljer inte redigeringen utan går att försöka igen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });
  let fail = true;
  await page.route("**/rest/v1/rpc/get_group_place_practical_info_v3", async (route) => {
    if (fail) {
      await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fallback();
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await expect(page.getByRole("button", { name: PEN })).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Försök igen" });
  await expect(retry).toBeVisible();
  await expectNoHorizontalOverflow(page);
  fail = false;
  await retry.click();
  await expect(page.getByRole("button", { name: PEN })).toBeVisible();
});

test("ett formulär som blivit inaktuellt kan inte spara över en nyare ändring", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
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
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByTestId("practical-info-dialog");
  await expect(dialog.getByRole("heading", { name: DIALOG_TITLE })).toBeVisible();
  const website = dialog.getByLabel("Webbplats");
  const save = dialog.getByRole("button", { name: "Spara", exact: true });
  // Hela rutan syns först; tangentbordet kommer när man väljer ett fält.
  await expect(dialog).toBeFocused();
  await expect(dialog.getByText("Testköket", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Öppna och kolla länken" })).toHaveAttribute(
    "href",
    "https://kartdata.example/",
  );
  await expect(dialog.getByLabel("Måndag")).toHaveCount(0);
  await dialog.getByRole("button", { name: /^Öppettider: Alla dagar 11–22/ }).click();
  await expect(dialog.getByLabel("Måndag")).toBeVisible();
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: PEN }).click();
  // Rundade hörn även på mobil, som övriga dialoger.
  const radius = await dialog.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).borderTopLeftRadius),
  );
  expect(radius).toBeGreaterThanOrEqual(16);

  await website.focus();
  await setSimulatedKeyboard(page, 330);
  const longUrl =
    "https://en-mycket-lang-adress-till-stallets-egen-sida.example.se/meny-och-oppettider-for-hela-veckan";
  await website.fill(longUrl);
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
  await page.screenshot({ path: "visual-review/issue-563-website-filled.png" });

  // Avbryt sparar aldrig.
  await dialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates).toHaveLength(0);

  // En ogiltig adress visas vid fältet och sparas inte.
  await page.getByRole("button", { name: PEN }).click();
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
    _website: "https://egen.example/",
  });
  expect(mocked.updates[0]._opening_hours ?? null).toBeNull();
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
    updatedBy: USER_ID,
    updatedByName: "Testanvändare",
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  const save = dialog.getByRole("button", { name: "Spara", exact: true });
  // Inget dagsfält tar fokus direkt, så tangentbordet döljer inte veckan vid öppning.
  await expect(dialog).toBeFocused();
  await expect(
    dialog.getByText("Skriv till exempel 11–22, 11–14, 17–22 eller Stängt."),
  ).toBeVisible();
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
  await setSimulatedKeyboard(page, 0);
  await page.screenshot({ path: "visual-review/issue-563-hours-filled.png" });

  await save.click();
  await expect(dialog).toBeHidden();
  // Bara öppettiderna skickas; webbplatsen lämnas orörd.
  expect(mocked.updates).toHaveLength(1);
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["opening_hours"],
    _website: null,
  });
  expect(mocked.practical.websiteOverride).toBe("https://privat.example/");
});

test("webbplatsen kan ändras medan tiderna är framme utan att tiderna skickas (#563)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  await dialog.getByLabel("Webbplats").fill("https://gruppen.example");
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-563-hours-with-website.png" });
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({
    _fields: ["website"],
    _website: "https://gruppen.example/",
    _opening_hours: null,
  });
});

test("en länk som inte fungerar ger ett besked men går att spara ändå (#590)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });
  mocked.website.status = "broken";

  await page.goto(`/matstallen/${PLACE_ID}`);
  await openPracticalInfo(page);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  const field = dialog.getByLabel("Webbplats");
  const warning = dialog.getByRole("alert");
  await field.fill("https://felstavad.example");
  // Även när man står längst ner bland tiderna ska beskedet synas.
  await dialog.getByLabel("Söndag").scrollIntoViewIfNeeded();
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(warning).toHaveText(
    "Länken verkar inte fungera. Kolla stavningen. Sparar du ändå visas den bara för gruppen.",
  );
  await expect(warning).toBeInViewport({ ratio: 1 });
  await expect(field).toHaveAccessibleDescription(/Kolla stavningen/);
  await expect(dialog.getByRole("link", { name: "Öppna och kolla länken" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Spara ändå" })).toBeEnabled();
  expect(mocked.updates).toHaveLength(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "visual-review/issue-590-broken-link.png" });

  // En rättad länk är en ny länk: beskedet försvinner och den provas igen.
  await field.fill("https://fortfarande-fel.example");
  await expect(warning).toHaveCount(0);
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(warning).toBeVisible();
  await dialog.getByRole("button", { name: "Spara ändå" }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.website.checked).toEqual([
    "https://felstavad.example/",
    "https://fortfarande-fel.example/",
  ]);
  expect(mocked.updates).toHaveLength(1);
  expect(mocked.updates[0]).toMatchObject({
    _website: "https://fortfarande-fel.example/",
    _website_unreachable: true,
  });
});

test("en länk som inte går att kontrollera sparas som vanligt (#590)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedAuthenticatedSession(page);
  const mocked = await mockLiveGroup(page, {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
  });
  mocked.website.status = "unknown";

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: PEN }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_TITLE });
  await dialog.getByLabel("Webbplats").fill("https://nekar.example");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.updates[0]).toMatchObject({ _website_unreachable: false });

  // Bara tider ändras: då provas ingen länk.
  mocked.website.checked.length = 0;
  await openPracticalInfo(page);
  await page.getByRole("button", { name: PEN }).click();
  await dialog.getByLabel("Måndag").fill("Stängt");
  await dialog.getByRole("button", { name: "Spara", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(mocked.website.checked).toHaveLength(0);
  expect(mocked.updates).toHaveLength(2);
});
