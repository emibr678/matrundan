import { expect, test, type Locator, type Page } from "@playwright/test";

// Issue #577 PR 1: det gemensamma klassificeringssteget i Lägg till ditt omdöme,
// den nya serverfunktionen och stjärnorna som radiogrupper. Live-läget mockas så
// att även fallet där någon annan hann välja först kan prövas.

const AUTH_STORAGE_KEY = "sb-127-auth-token";
const ACTIVE_GROUP_KEY = "matrundan.activeGroup.v1";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const PLACE_ID = "33333333-3333-4333-8333-333333333333";
const VISIT_ID = "44444444-4444-4444-8444-444444444444";

test.use({ viewport: { width: 360, height: 800 } });

async function seedSession(page: Page) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  await page.addInitScript(
    ({ authKey, groupKey, groupId, session }) => {
      window.localStorage.setItem(authKey, JSON.stringify(session));
      window.localStorage.setItem(groupKey, groupId);
    },
    {
      authKey: AUTH_STORAGE_KEY,
      groupKey: ACTIVE_GROUP_KEY,
      groupId: GROUP_ID,
      session: {
        access_token: `test.${Buffer.from(
          JSON.stringify({
            sub: USER_ID,
            aud: "authenticated",
            role: "authenticated",
            email: "emil@example.com",
            exp: expiresAt,
          }),
        ).toString("base64")}.signature`,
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

function groupState(occasions: string[], isTakeaway: boolean) {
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
        notes: "Gruppens anteckning",
        addedBy: USER_ID,
        addedAt: "2026-09-01T12:00:00Z",
        origin: "manual",
        collectionStatus: "active",
        archivedAt: null,
        archivedBy: null,
      },
    ],
    visits: [
      {
        id: VISIT_ID,
        placeId: PLACE_ID,
        date: "2026-12-20",
        meal: "middag",
        isTakeaway,
        createdBy: USER_ID,
        linkType: "original",
        linkedBy: USER_ID,
        linkedAt: "2026-12-20T20:00:00Z",
        externalParticipantCount: 0,
        countsForProgression: true,
        participantIds: [USER_ID],
        currentUserParticipationStatus: "participant",
        participants: [
          { id: USER_ID, name: "Emil", avatar: "🙂", avatarImage: null, status: "active" },
        ],
        reviews: [],
        visibleReviews: [],
        photo: null,
      },
    ],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  };
}

interface Backend {
  /** Typen som servern har för stället just nu. */
  occasions: string[];
  /** Typen som "någon annan" hinner spara innan anropet når servern. */
  concurrentOccasions?: string[];
  calls: { rpc: string; payload: Record<string, unknown> }[];
}

async function mockBackend(
  page: Page,
  backend: Backend,
  { isTakeaway = false }: { isTakeaway?: boolean } = {},
) {
  await page.route("**/rest/v1/user_guidance_state**", async (route) => {
    const method = route.request().method();
    await route.fulfill({
      status: method === "GET" ? 200 : 201,
      contentType: "application/json",
      body:
        method === "GET"
          ? JSON.stringify([{ guidance_key: "review-context", guidance_version: 2 }])
          : "[]",
    });
  });

  await page.route("**/rest/v1/rpc/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    const payload = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    backend.calls.push({ rpc, payload });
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
        body: JSON.stringify(groupState(backend.occasions, isTakeaway)),
      });
      return;
    }
    if (rpc === "set_group_place_occasions_if_missing_v1") {
      if (backend.concurrentOccasions) backend.occasions = [...backend.concurrentOccasions];
      if (backend.occasions.length === 0) {
        backend.occasions = [...(payload._occasions as string[])];
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(backend.occasions),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function openAddReview(page: Page, backend: Backend, options?: { isTakeaway?: boolean }) {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSession(page);
  await mockBackend(page, backend, options);
  await page.goto(`/matstallen/${PLACE_ID}?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });
  const visitDialog = page.getByRole("dialog").first();
  await visitDialog.getByRole("button", { name: "Lägg till ditt omdöme" }).click();
  return page.getByRole("dialog").last();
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

test("ställe utan typ: välj typ, spara direkt och betygsätt med tangentbordet", async ({
  page,
}) => {
  const backend: Backend = { occasions: [], calls: [] };
  const dialog = await openAddReview(page, backend);

  await expect(
    dialog.getByRole("heading", { name: "Vilken sorts matupplevelse är Bistro Test för er?" }),
  ).toBeVisible();
  await expect(
    dialog.getByText(
      "Ingen i gruppen har valt ännu. Välj en typ – eller två om båda passar. Valet sparas för Kompisgänget och går att ändra senare.",
    ),
  ).toBeVisible();
  // Inget betyg förrän typen är vald: det finns ingen väg förbi.
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Hoppa över|Spara omdöme/ })).toHaveCount(0);

  const save = dialog.getByRole("button", { name: "Spara och fortsätt" });
  await expect(save).toBeDisabled();

  const quick = dialog.getByRole("button", { name: "Snabbt & enkelt", exact: true });
  const relaxed = dialog.getByRole("button", { name: "Avslappnat", exact: true });
  const extra = dialog.getByRole("button", { name: "Något extra", exact: true });
  await expect(quick).toHaveAccessibleDescription(
    "När ni vill äta enkelt och smidigt, utan att besöket behöver stå i centrum.",
  );
  for (const choice of [quick, relaxed, extra]) {
    const box = await choice.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  await relaxed.click();
  await extra.click();
  await expect(relaxed).toHaveAttribute("aria-pressed", "true");
  await expect(extra).toHaveAttribute("aria-pressed", "true");
  await expect(quick).toBeDisabled();
  await expect(save).toBeEnabled();

  await dialog.getByRole("button", { name: "Så fungerar det" }).click();
  await expect(dialog.getByText(/Ett enkelt gatukök och en finkrog/)).toBeVisible();
  await expectNoHorizontalOverflow(page, dialog);

  await save.click();

  const smak = dialog.getByRole("radiogroup", { name: "Smak" });
  await expect(smak).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toBeVisible();
  await expect(dialog.getByRole("status").filter({ hasText: "Någon i gruppen" })).toHaveCount(0);

  const call = backend.calls.find((item) => item.rpc === "set_group_place_occasions_if_missing_v1");
  expect(call?.payload).toEqual({
    _group_id: GROUP_ID,
    _place_id: PLACE_ID,
    _occasions: ["avslappnat", "middag"],
  });
  expect(backend.calls.some((item) => item.rpc.startsWith("update_group_place_metadata"))).toBe(
    false,
  );

  // En tabbstopp per del: Tab från Smak går direkt till Service.
  const firstSmak = smak.getByRole("radio", { name: "Smak: 1 av 5" });
  await firstSmak.focus();
  await page.keyboard.press("ArrowRight");
  await expect(smak.getByRole("radio", { name: "Smak: 1 av 5" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const smak3 = smak.getByRole("radio", { name: "Smak: 3 av 5" });
  await expect(smak3).toHaveAttribute("aria-checked", "true");
  await expect(smak3).toBeFocused();
  await page.keyboard.press("End");
  await expect(smak.getByRole("radio", { name: "Smak: 5 av 5" })).toBeFocused();
  await expect(smak.getByRole("radio", { name: "Smak: 5 av 5" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // Mellanslag på valt betyg behåller det i stället för att rensa.
  await page.keyboard.press("Space");
  await expect(smak.getByRole("radio", { name: "Smak: 5 av 5" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.keyboard.press("Tab");
  await expect(
    dialog
      .getByRole("radiogroup", { name: "Service" })
      .getByRole("radio", { name: "Service: 1 av 5" }),
  ).toBeFocused();
  await expect(smak.locator('[tabindex="0"]')).toHaveCount(1);
});

test("någon annan hann välja: svaret gäller och styr betygsdelarna", async ({ page }) => {
  const backend: Backend = { occasions: [], concurrentOccasions: ["snabbt"], calls: [] };
  const dialog = await openAddReview(page, backend);

  await dialog.getByRole("button", { name: "Något extra", exact: true }).click();
  await dialog.getByRole("button", { name: "Spara och fortsätt" }).click();

  await expect(dialog.getByText("Någon i gruppen valde nyss Snabbt & enkelt.")).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Smak" })).toBeVisible();
  // Snabbt & enkelt räknar inte Atmosfär, trots att Något extra valdes här.
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, dialog);
});

test("Hämtmat utan typ går direkt till betyget", async ({ page }) => {
  const backend: Backend = { occasions: [], calls: [] };
  const dialog = await openAddReview(page, backend, { isTakeaway: true });

  await expect(dialog.getByRole("radiogroup", { name: "Smak" })).toBeVisible();
  await expect(dialog.getByRole("radiogroup", { name: "Atmosfär" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Spara och fortsätt" })).toHaveCount(0);
  expect(backend.calls.some((item) => item.rpc === "set_group_place_occasions_if_missing_v1")).toBe(
    false,
  );
});
