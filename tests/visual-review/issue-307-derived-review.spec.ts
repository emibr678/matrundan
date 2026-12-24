import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const AUTH_STORAGE_KEY = "sb-127-auth-token";
const ACTIVE_GROUP_KEY = "matrundan.activeGroup.v1";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const PLACE_ID = "33333333-3333-4333-8333-333333333333";

async function stabilize(page: Page) {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-delay: 0s !important;
        animation-duration: 0s !important;
        caret-color: transparent !important;
        scroll-behavior: auto !important;
        transition-delay: 0s !important;
        transition-duration: 0s !important;
      }
    `,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const outputDirectory = path.join("visual-review", testInfo.project.name);
  await mkdir(outputDirectory, { recursive: true });
  await page.screenshot({ path: path.join(outputDirectory, `${name}.png`), fullPage: true });
}

async function expectNoHorizontalOverflow(page: Page, dialog: Locator) {
  const documentWidths = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(documentWidths.document).toBeLessThanOrEqual(documentWidths.viewport);

  const dialogWidths = await dialog.evaluate((element) => ({
    client: element.clientWidth,
    scroll: element.scrollWidth,
  }));
  expect(dialogWidths.scroll).toBeLessThanOrEqual(dialogWidths.client);
}

async function seedSession(page: Page) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  await page.addInitScript(
    ({ authKey, groupKey, session }) => {
      window.localStorage.setItem(authKey, JSON.stringify(session));
      window.localStorage.setItem(groupKey, GROUP_ID);
    },
    {
      authKey: AUTH_STORAGE_KEY,
      groupKey: ACTIVE_GROUP_KEY,
      session: {
        access_token: `test.${btoa(
          JSON.stringify({
            sub: USER_ID,
            aud: "authenticated",
            role: "authenticated",
            email: "emil@example.com",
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
          email: "emil@example.com",
          email_confirmed_at: now,
          confirmed_at: now,
          last_sign_in_at: now,
          app_metadata: { provider: "google", providers: ["google"] },
          user_metadata: { full_name: "Emil" },
          identities: [],
          created_at: now,
          updated_at: now,
          is_anonymous: false,
        },
      },
    },
  );
}

function groupState(occasions: string[]) {
  return {
    currentUserId: USER_ID,
    group: {
      id: GROUP_ID,
      name: "Kompisgänget",
      emoji: "🍜",
      city: "Stockholm",
      createdAt: "2026-01-01T12:00:00Z",
      ownerId: USER_ID,
      lifecycleStatus: "active",
      archivedAt: null,
      archivedBy: null,
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: 1,
      searchAreas: [],
      homeLocation: null,
    },
    members: [{ id: USER_ID, name: "Emil", avatar: "🙂", avatarImage: null, role: "ägare" }],
    places: [
      {
        id: PLACE_ID,
        name: "Bistro Test",
        category: "restaurang",
        canonicalCategory: "restaurang",
        categoryOverride: null,
        cuisines: ["Svenskt"],
        canonicalCuisines: ["Svenskt"],
        cuisinesOverride: null,
        occasions,
        address: "Testgatan 1",
        area: "Södermalm",
        city: "Stockholm",
        lat: 59.31,
        lng: 18.07,
        website: null,
        canonicalWebsite: null,
        websiteOverride: null,
        sources: [],
        photo: null,
        notes: null,
        addedBy: USER_ID,
        addedAt: "2026-09-01T12:00:00Z",
        origin: "manual",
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
}

async function mockBackend(
  page: Page,
  initialOccasions: string[],
  { reviewContextSeen = true }: { reviewContextSeen?: boolean } = {},
) {
  let occasions = [...initialOccasions];

  await page.route("**/rest/v1/user_guidance_state**", async (route) => {
    const method = route.request().method();
    await route.fulfill({
      status: method === "GET" ? 200 : 201,
      contentType: "application/json",
      body:
        method === "GET" && reviewContextSeen
          ? JSON.stringify([
              {
                guidance_key: "review-context",
                guidance_version: 2,
              },
            ])
          : "[]",
    });
  });

  await page.route("**/rest/v1/rpc/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    if (rpc === "list_user_groups_v4b") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: GROUP_ID,
            name: "Kompisgänget",
            emoji: "🍜",
            role: "owner",
            lifecycleStatus: "active",
          },
        ]),
      });
      return;
    }
    if (rpc.startsWith("get_group_app_state_v5")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(groupState(occasions)),
      });
      return;
    }
    if (rpc === "set_group_place_occasions_if_missing_v1") {
      const body = route.request().postDataJSON() as { _occasions?: string[] };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body._occasions ?? []),
      });
      return;
    }
    if (rpc === "update_group_place_metadata") {
      const payload = route.request().postDataJSON() as { _occasions?: string[] };
      if (Array.isArray(payload._occasions)) occasions = [...payload._occasions];
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      return;
    }
    if (rpc === "list_place_share_targets_v4b") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function startVisitRegistration(
  page: Page,
  occasions: string[],
  options?: { reviewContextSeen?: boolean },
) {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSession(page);
  await mockBackend(page, occasions, options);
  await page.goto(`/matstallen/${PLACE_ID}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Registrera besök" }).click();
}

async function openVisitDialog(page: Page, occasions: string[]) {
  await startVisitRegistration(page, occasions);
  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Steg 1 → steg 2 (Hur var det?) i Registrera besök (#577). */
async function continueToReview(dialog: Locator) {
  await dialog.getByRole("button", { name: "Fortsätt", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeVisible();
}

test("#363 första poängsatta omdömet visar guiden även när Typ av upplevelse redan finns", async ({
  page,
}, testInfo) => {
  await startVisitRegistration(page, ["avslappnat"], {
    reviewContextSeen: false,
  });

  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fortsätt", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Innan du sätter betyg" })).toBeVisible();
  await expect(dialog.getByText("Visas bara första gången", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Kul att du ska lämna ditt första omdöme!/)).toBeVisible();
  await expect(dialog.getByRole("img", { name: "fem av fem stjärnor" })).toHaveCount(2);
  await expect(dialog.getByRole("radio", { name: "Smak: 5 av 5" })).toHaveCount(0);

  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-363-forsta-omdome-befintlig-typ");

  await dialog.getByRole("button", { name: "Jag förstår" }).click();

  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Smak: 5 av 5" })).toBeVisible();
  await expect(dialog.getByText("Betygsätt som", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Avslappnat", { exact: true })).toBeVisible();

  // Förklaringen visas inte igen i samma registrering.
  await dialog.getByRole("button", { name: "Tillbaka" }).click();
  await continueToReview(dialog);
});

test("#307 På plats visar Atmosfär och härlett helhetsbetyg", async ({ page }, testInfo) => {
  const dialog = await openVisitDialog(page, ["avslappnat"]);

  await expect(dialog.getByRole("heading", { name: "Vilka var med?" })).toBeVisible();
  const registrar = dialog.getByRole("button", { name: "Emil, du, deltagare" });
  await expect(registrar).toBeDisabled();
  await expect(registrar.getByText("Du", { exact: true })).toBeVisible();
  await continueToReview(dialog);

  await expect(
    dialog.getByRole("img", { name: "Helheten räknas ut när alla betyg är satta" }),
  ).toBeVisible();
  await expect(dialog.getByText("Helheten räknas ut från dina betyg.")).toBeVisible();
  await expect(dialog.getByText("Avslappnat", { exact: true })).toBeVisible();
  const info = dialog.getByRole("button", { name: "Vad betyder Avslappnat?" });
  await info.click();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByText(/När ni vill slå er ner och umgås en stund/)).toBeVisible();
  await expect(dialog.getByText(/Ett enkelt gatukök och en finkrog/)).toBeVisible();

  await dialog.getByRole("radio", { name: "Smak: 5 av 5" }).click();
  await expect(dialog.getByText("3 kvar, sedan räknas helheten ut.")).toBeVisible();
  await dialog.getByRole("radio", { name: "Service: 4 av 5" }).click();
  await dialog.getByRole("radio", { name: "Prisvärdhet: 4 av 5" }).click();
  await dialog.getByRole("radio", { name: "Atmosfär: 2 av 5" }).click();

  await expect(dialog.getByRole("img", { name: "Helhet 3,8 av 5" })).toBeVisible();
  await expect(dialog.getByText("Helheten är snittet av dina betyg.")).toBeVisible();
  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-307-pa-plats-atmosfar");
});

test("#307 Snabbt & enkelt betygsätts utan Atmosfär", async ({ page }, testInfo) => {
  const dialog = await openVisitDialog(page, ["snabbt"]);
  await continueToReview(dialog);

  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Vad betyder Snabbt & enkelt?" }).click();
  await expect(dialog.getByText(/När ni vill äta enkelt och smidigt/)).toBeVisible();

  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-307-snabbt-utan-atmosfar");
});

test("#307 gästflödet är progressivt och går att stänga", async ({ page }, testInfo) => {
  const dialog = await openVisitDialog(page, ["avslappnat"]);

  await expect(dialog.getByLabel("Gästens namn")).toHaveCount(0);
  const addGuest = dialog.getByRole("button", { name: "Lägg till gäst" });
  await addGuest.click();
  await expect(addGuest).toHaveAttribute("aria-expanded", "true");

  const guestInput = dialog.getByLabel("Gästens namn");
  await expect(guestInput).toBeVisible();
  await expect(
    dialog.getByText("Gäster hör bara till besöket och visas anonymt vid delning."),
  ).toBeVisible();
  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-307-gast-inline");

  // Esc i gästfältet stänger bara fältet, inte flödet.
  await guestInput.press("Escape");
  await expect(guestInput).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await addGuest.click();
  await dialog.getByLabel("Gästens namn").fill("Maja");
  await dialog.getByRole("button", { name: "Lägg till", exact: true }).click();
  await expect(dialog.getByLabel("Gästens namn")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Ta bort gästen Maja" })).toBeVisible();
});

test("#307 Hämtmat utelämnar Atmosfär och härleder tre dimensioner", async ({
  page,
}, testInfo) => {
  const dialog = await openVisitDialog(page, ["avslappnat"]);
  await dialog.getByRole("switch", { name: "Markera besöket som Hämtmat" }).click();
  await continueToReview(dialog);

  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await expect(dialog.getByText("Hämtmat", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Vad betyder hämtmat?" }).click();
  await expect(dialog.getByText("Betygsätts på smak, service och prisvärdhet.")).toBeVisible();

  await dialog.getByRole("radio", { name: "Smak: 5 av 5" }).click();
  await dialog.getByRole("radio", { name: "Service: 4 av 5" }).click();
  await dialog.getByRole("radio", { name: "Prisvärdhet: 4 av 5" }).click();

  await expect(dialog.getByRole("img", { name: "Helhet 4,3 av 5" })).toBeVisible();
  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-307-hamtmat-tre-betyg");
});

test("#577 ny användare: förklaring, klassificering och sist betyget", async ({
  page,
}, testInfo) => {
  await startVisitRegistration(page, [], { reviewContextSeen: false });

  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fortsätt", exact: true }).click();

  // 1. Förklaringen, aldrig samtidigt med klassificeringen (#363).
  await expect(dialog.getByText(/Kul att du ska lämna ditt första omdöme!/)).toBeVisible();
  await expect(dialog.getByText("Tre typer av matupplevelser", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("Ett matställe kan beskrivas med en eller två av dem.", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Typ av upplevelse" })).toHaveCount(0);
  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-577-forsta-omdomesintro");
  await dialog.getByRole("button", { name: "Jag förstår", exact: true }).click();

  // 2. Klassificeringen är ett hårt stopp.
  await expect(dialog.getByText("Typ av upplevelse", { exact: true })).toBeVisible();
  const choices = dialog.getByRole("group", { name: "Typ av upplevelse" });
  await expect(choices).toBeVisible();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  const save = dialog.getByRole("button", { name: "Spara och fortsätt" });
  await expect(save).toBeDisabled();
  await choices.getByRole("button", { name: "Avslappnat" }).click();
  await choices.getByRole("button", { name: "Något extra" }).click();
  await expect(choices.getByRole("button", { name: "Snabbt & enkelt" })).toBeDisabled();
  await stabilize(page);
  await expectNoHorizontalOverflow(page, dialog);
  await capture(page, testInfo, "issue-577-klassificering");

  const saved = page.waitForRequest("**/rest/v1/rpc/set_group_place_occasions_if_missing_v1");
  await save.click();
  expect((await saved).postDataJSON()._occasions).toEqual(["avslappnat", "middag"]);

  // 3. Betyget med den sparade typen.
  await expect(dialog.getByRole("heading", { name: "Hur var det?" })).toBeVisible();
  await expect(dialog.getByText("Avslappnat", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Något extra", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toBeVisible();
  await expectNoHorizontalOverflow(page, dialog);
});
