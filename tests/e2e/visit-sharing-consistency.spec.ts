import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import {
  chooseVisitMeal,
  continueToReview,
  expectVisitReceipt,
  finishVisitReceipt,
  saveVisitButton,
  visitComment,
} from "./helpers/visit-registration";

const SUPABASE_AUTH_STORAGE_KEY = "sb-127-auth-token";
const ACTIVE_GROUP_KEY = "matrundan.activeGroup.v1";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const REGISTRAR_ID = "99999999-9999-4999-8999-999999999999";
const SOURCE_GROUP_ID = "33333333-3333-4333-8333-333333333333";
const TARGET_GROUP_ID = "44444444-4444-4444-8444-444444444444";
const SECOND_TARGET_GROUP_ID = "77777777-7777-4777-8777-777777777777";
const PLACE_ID = "55555555-5555-4555-8555-555555555555";
const VISIT_ID = "66666666-6666-4666-8666-666666666666";
const PHOTO_REVISION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PHOTO_TOKEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAD0lEQVR4nGP4z8DAwMAAAAYAAeIhvDMAAAAASUVORK5CYII=",
  "base64",
);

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

async function expectNoHorizontalOverflow(page: Page) {
  const widths = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
}

async function seedSession(page: Page) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  await page.addInitScript(
    ({ storageKey, activeGroupKey, sourceGroupId, session }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
      window.localStorage.setItem(activeGroupKey, sourceGroupId);
    },
    {
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
      activeGroupKey: ACTIVE_GROUP_KEY,
      sourceGroupId: SOURCE_GROUP_ID,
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

function sourceState() {
  return {
    currentUserId: USER_ID,
    group: {
      id: SOURCE_GROUP_ID,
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
    members: [
      { id: USER_ID, name: "Kalle", avatar: "🙂", avatarImage: null, role: "ägare" },
      { id: REGISTRAR_ID, name: "Emil", avatar: "🦔", avatarImage: null, role: "medlem" },
    ],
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
        occasions: ["avslappnat"],
        address: "Testgatan 1",
        area: "Södermalm",
        city: "Stockholm",
        lat: 59.31,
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
    visits: [
      {
        id: VISIT_ID,
        placeId: PLACE_ID,
        date: "2026-09-20",
        meal: "middag",
        isTakeaway: false,
        createdBy: REGISTRAR_ID,
        linkType: "original",
        linkedBy: REGISTRAR_ID,
        linkedAt: "2026-09-20T20:00:00Z",
        externalParticipantCount: 0,
        countsForProgression: true,
        participantIds: [USER_ID, REGISTRAR_ID],
        currentUserParticipationStatus: "participant",
        participants: [
          {
            id: USER_ID,
            name: "Kalle",
            avatar: "🙂",
            avatarImage: null,
            status: "active",
          },
          {
            id: REGISTRAR_ID,
            name: "Emil",
            avatar: "🦔",
            avatarImage: null,
            status: "active",
          },
        ],
        reviews: [],
        photos: [],
        photo: null,
      },
    ],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
  };
}

/** Kryssrutan för en grupp på kvittot och i Lägg i grupp (#597). */
function shareGroup(form: Locator, name: string) {
  return form.getByRole("checkbox", { name: `Lägg till besöket i ${name}` });
}

async function mockLive(
  page: Page,
  ownHasPhoto: boolean,
  fromNextStop = false,
  unclassified: string[] = [],
) {
  await page.route("**/rest/v1/rpc/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.split("/").pop() ?? "";

    if (rpc === "list_user_groups_v4b") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: SOURCE_GROUP_ID,
            name: "Kompisgänget",
            emoji: "🍜",
            role: "owner",
            lifecycleStatus: "active",
          },
          {
            id: TARGET_GROUP_ID,
            name: "Jobbgänget med ett lite längre namn",
            emoji: "🥘",
            role: "member",
            lifecycleStatus: "active",
          },
          {
            id: SECOND_TARGET_GROUP_ID,
            name: "Stockholms skärgård",
            emoji: "🍣",
            role: "member",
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
        body: JSON.stringify({
          ...sourceState(),
          ...(fromNextStop
            ? {
                nextStop: {
                  revision: 1,
                  selectedPlaceId: null,
                  plannedDate: null,
                  plannedTime: null,
                  proposals: [
                    {
                      id: "88888888-8888-4888-8888-888888888888",
                      placeId: PLACE_ID,
                      proposedBy: USER_ID,
                      createdAt: "2026-09-26T12:00:00Z",
                      supports: [],
                    },
                  ],
                },
              }
            : {}),
        }),
      });
      return;
    }

    if (rpc === "list_place_share_targets_v4b") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            groupId: TARGET_GROUP_ID,
            name: "Jobbgänget med ett lite längre namn",
            emoji: "🥘",
            placeExistsInGroup: true,
            hasExperienceClassification: !unclassified.includes(TARGET_GROUP_ID),
            sharedVisitsCountForProgression: true,
          },
          {
            groupId: SECOND_TARGET_GROUP_ID,
            name: "Stockholms skärgård",
            emoji: "🍣",
            placeExistsInGroup: false,
            hasExperienceClassification: !unclassified.includes(SECOND_TARGET_GROUP_ID),
            sharedVisitsCountForProgression: false,
          },
        ]),
      });
      return;
    }

    if (rpc === "list_visit_share_targets_v6") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            groupId: SECOND_TARGET_GROUP_ID,
            name: "Familjen",
            emoji: "🍕",
            alreadyLinked: false,
            placeExistsInGroup: true,
            hasExperienceClassification: !unclassified.includes(SECOND_TARGET_GROUP_ID),
            externalParticipantCount: 1,
            visibleParticipants: [
              { id: USER_ID, name: "Kalle", avatar: "🙂", avatarImage: null, status: "active" },
            ],
            relevantReviewCount: 1,
            ownHasComment: true,
            ownCommentShared: false,
            ownHasPhoto,
            ownPhotos: ownHasPhoto
              ? [{ revision: PHOTO_REVISION, deliveryToken: PHOTO_TOKEN, shared: false }]
              : [],
            ownPhotoShared: false,
            sharedVisitsCountForProgression: true,
          },
          {
            groupId: TARGET_GROUP_ID,
            name: "Jobbgänget med ett lite längre namn",
            emoji: "🥘",
            alreadyLinked: false,
            placeExistsInGroup: false,
            hasExperienceClassification: !unclassified.includes(TARGET_GROUP_ID),
            externalParticipantCount: 2,
            visibleParticipants: [
              {
                id: USER_ID,
                name: "Emil",
                avatar: "🙂",
                avatarImage: null,
                status: "active",
              },
            ],
            relevantReviewCount: 1,
            ownHasComment: true,
            ownCommentShared: false,
            ownHasPhoto,
            ownPhotos: ownHasPhoto
              ? [{ revision: PHOTO_REVISION, deliveryToken: PHOTO_TOKEN, shared: false }]
              : [],
            ownPhotoShared: false,
            sharedVisitsCountForProgression: false,
          },
        ]),
      });
      return;
    }

    if (rpc === "find_share_visit_duplicate_v2") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      return;
    }
    if (rpc === "get_visit_content_impact_v1") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ commentSharedElsewhere: true, photoSharedElsewhere: true }),
      });
      return;
    }
    if (rpc === "get_visit_review_reactions_v1") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }

    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function openShareDialog(page: Page, ownHasPhoto: boolean, unclassified: string[] = []) {
  await seedSession(page);
  await mockLive(page, ownHasPhoto, false, unclassified);
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });

  const visitDialog = page.getByRole("dialog").first();
  await expect(visitDialog.getByRole("heading", { name: "Bistro Test" })).toBeVisible();
  // Utan eget omdöme ligger valet i menyn.
  await visitDialog.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Lägg till i fler grupper" }).click();

  const shareDialog = page.getByRole("dialog", {
    name: "Lägg till besöket i fler grupper",
  });
  await expect(shareDialog).toBeVisible();
  await shareGroup(shareDialog, "Jobbgänget med ett lite längre namn").click();
  return shareDialog;
}

test("lägg till en tredje bild och frigör en plats med krysset", async ({ page }) => {
  await seedSession(page);
  await mockLive(page, false);
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Lägg till ditt omdöme" }).click();
  const dialog = page.getByRole("dialog", { name: "Ditt omdöme" });
  const button = (name: string) => dialog.getByRole("button", { name, exact: true });
  const pick = async (label: string, names: string[]) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(label).click()]);
    await chooser.setFiles(names.map((name) => ({ name, mimeType: "image/png", buffer: PNG_1PX })));
  };
  const more = "Lägg till fler bilder";
  await pick("Lägg till bilder", ["a.png", "b.png"]);
  await expect(button("Ta bort vald bild 2")).toBeVisible();
  await pick(more, ["c.png"]);
  await expect(button("Ta bort vald bild 3")).toBeVisible();
  await expect(button(more)).toHaveCount(0);
  await button("Ta bort vald bild 2").click();
  await expect(button(more)).toBeVisible();
  await expect(dialog.getByAltText("Vald bild", { exact: true })).toHaveCount(2);
});

test("fånga kontextuell deltagarkorrigering och besöksdelning", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSession(page);
  await mockLive(page, true);
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });

  const visitDialog = page.getByRole("dialog").first();
  const placeLink = visitDialog.getByRole("link", { name: "Till Bistro Test" });
  await expect(placeLink).toBeVisible();
  await expect(placeLink).toHaveAttribute("href", `/matstallen/${PLACE_ID}`);
  await expect(placeLink.getByRole("heading", { name: "Bistro Test" })).toBeVisible();
  const placeLinkBox = await placeLink.boundingBox();
  expect(placeLinkBox).not.toBeNull();
  expect(placeLinkBox?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expect(visitDialog.getByText("registrerade besöket", { exact: false })).toHaveCount(0);
  await expect(visitDialog.getByRole("button", { name: "Till stället" })).toHaveCount(0);
  await expect(visitDialog.getByText("Ditt deltagande", { exact: true })).toHaveCount(0);
  await expect(visitDialog.getByText("Du var med", { exact: true })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-kontextuella-besokshandlingar");

  await visitDialog.getByRole("button", { name: "Besöksalternativ" }).click();
  await expect(page.getByRole("menuitem", { name: "Lägg till i fler grupper" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Jag var inte med" }).click();
  const participationDialog = page.getByRole("alertdialog", {
    name: "Var du inte med på besöket?",
  });
  await expect(participationDialog).toBeVisible();
  await expect(
    participationDialog.getByRole("button", { name: "Ja, jag var inte med" }),
  ).toBeVisible();

  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-deltagande-bekraftelse");
});

test("Lägg i grupp ligger bredvid Ändra vid det egna omdömet (#587, #597)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSession(page);
  await mockLive(page, true);
  const appState = sourceState();
  Object.assign(appState.visits[0], {
    reviews: [
      {
        id: "77777777-7777-4777-8777-777777777777",
        userId: USER_ID,
        overall: 4,
        taste: 4,
        value: 4,
        service: 4,
        atmosphere: 4,
        reviewModel: "food_v1_atmosphere",
        comment: "Kvällens favorit.",
        ratingVisible: true,
        commentVisible: true,
      },
    ],
  });
  await page.route("**/rest/v1/rpc/get_group_app_state_v5*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(appState),
    }),
  );
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });
  const visitDialog = page.getByRole("dialog").first();
  const participants = visitDialog.getByRole("group", { name: "Deltagare" });
  const reviewsHeading = visitDialog.getByRole("heading", { name: "Omdömen", exact: true });
  const ownReview = visitDialog.locator("[data-review-id]").first();
  const shareButton = ownReview.getByRole("button", { name: "Lägg i grupp" });
  const editButton = ownReview.getByRole("button", { name: "Ändra ditt omdöme" });
  await expect(editButton).toBeVisible();
  const [participantBox, reviewsBox, shareBox, editBox] = await Promise.all([
    participants.boundingBox(),
    reviewsHeading.boundingBox(),
    shareButton.boundingBox(),
    editButton.boundingBox(),
  ]);
  expect(reviewsBox!.y).toBeGreaterThan(participantBox!.y);
  expect(shareBox!.y).toBeGreaterThan(reviewsBox!.y);
  expect(shareBox!.y).toBe(editBox!.y);
  expect(shareBox!.height).toBeGreaterThanOrEqual(44);

  // Samma val visas bara på ett ställe.
  await visitDialog.getByRole("button", { name: "Besöksalternativ" }).click();
  await expect(page.getByRole("menuitem", { name: "Lägg till i fler grupper" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  await shareButton.click();
  await expect(
    page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" }),
  ).toBeVisible();
});

test("fånga uttrycklig bilddelning när egen bild finns", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const shareDialog = await openShareDialog(page, true);

  const photoSwitch = shareDialog.getByRole("switch", { name: "Dela min bild" });
  const commentSwitch = shareDialog.getByRole("switch", { name: "Dela min kommentar" });
  await expect(photoSwitch).toBeVisible();
  await expect(photoSwitch).toBeChecked();
  // Med en enda bild räcker reglaget; ingen miniatyr att välja (#597).
  await expect(shareDialog.getByRole("button", { name: /^Dela bild/ })).toHaveCount(0);
  await expect(commentSwitch).toBeChecked();
  await expect(shareDialog.getByText("Stället läggs till", { exact: true })).toBeVisible();
  // Bara det som inte är självklart sägs: deltagare utanför gruppen visas anonymt.
  await expect(shareDialog.getByText("2 andra deltagare visas anonymt.")).toBeVisible();
  await expect(shareDialog.getByText(/nivåer|syns som deltagare|Välj alla/)).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-dela-besok-med-egen-bild");
});

test("bildvalet visas bara med flera bilder och påslaget reglage (#597)", async ({ page }) => {
  await seedSession(page);
  await mockLive(page, true);
  const second = {
    revision: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    deliveryToken: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    shared: false,
  };
  const target = {
    groupId: TARGET_GROUP_ID,
    name: "Jobbgänget med ett lite längre namn",
    emoji: "🥘",
    alreadyLinked: false,
    placeExistsInGroup: false,
    hasExperienceClassification: true,
    externalParticipantCount: 0,
    visibleParticipants: [
      { id: USER_ID, name: "Emil", avatar: "🙂", avatarImage: null, status: "active" },
    ],
    relevantReviewCount: 1,
    ownHasComment: true,
    ownCommentShared: false,
    ownHasPhoto: true,
    ownPhotos: [{ revision: PHOTO_REVISION, deliveryToken: PHOTO_TOKEN, shared: false }, second],
    ownPhotoShared: false,
    sharedVisitsCountForProgression: true,
  };
  await page.route("**/rest/v1/rpc/list_visit_share_targets_v6", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([target]) }),
  );
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("dialog").first().getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Lägg till i fler grupper" }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
  await shareGroup(dialog, target.name).click();
  const choices = dialog.getByRole("button", { name: /^Dela bild/ });
  await expect(choices).toHaveCount(2);
  await dialog.getByRole("switch", { name: "Dela mina bilder" }).click();
  // Avstängt reglage visar inga valda miniatyrer som motsäger det.
  await expect(choices).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("dölj bildvalet när användaren saknar egen bild", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const shareDialog = await openShareDialog(page, false);

  await expect(shareDialog.getByRole("switch", { name: "Dela min bild" })).toHaveCount(0);
  await expect(shareDialog.getByTestId("share-experience")).toHaveCount(0);
  const commentSwitch = shareDialog.getByRole("switch", { name: "Dela min kommentar" });
  await expect(commentSwitch).toBeVisible();
  await expect(commentSwitch).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-dela-besok-utan-egen-bild");
});

test("kvittot erbjuder fler grupper efter sparandet och lägger till med vald kommentar (#597)", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 800 });
  await seedSession(page);
  await mockLive(page, false);
  const shares: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/create_visit_with_review_v5", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(VISIT_ID) }),
  );
  await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
    const body = route.request().postDataJSON();
    shares.push(body);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body._target_group_id),
    });
  });

  await page.goto(`/matstallen/${PLACE_ID}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Registrera besök" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await chooseVisitMeal(dialog, "Ett glas");
  await continueToReview(dialog);
  await visitComment(dialog).fill("Kvällens favorit.");
  // Steg 2 frågar inte längre om grupper; det görs på kvittot.
  await expect(dialog.getByText(/fler grupper/)).toHaveCount(0);
  await saveVisitButton(dialog).click();
  await expectVisitReceipt(dialog);
  expect(shares).toEqual([]);

  const card = dialog.getByRole("region", { name: "Lägg till i fler grupper?" });
  await expect(card).toBeVisible();
  await expect(card.getByText("Besöket hamnar också i deras historik.")).toBeVisible();
  await expect(card.getByText("Stället finns i gruppen", { exact: true })).toBeVisible();
  await expect(card.getByText("Stället läggs till", { exact: true })).toBeVisible();
  const existingGroup = shareGroup(dialog, "Jobbgänget med ett lite längre namn");
  await expect(existingGroup).not.toBeChecked();
  await expect(shareGroup(dialog, "Stockholms skärgård")).not.toBeChecked();
  await expect(card.getByText("Visa alla", { exact: false })).toHaveCount(0);
  const commentSwitch = dialog.getByRole("switch", { name: "Dela min kommentar" });
  await expect(commentSwitch).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Klar", exact: true })).toBeVisible();

  await existingGroup.click();
  await expect(commentSwitch).toBeChecked();
  const add = dialog.getByRole("button", {
    name: "Lägg till i Jobbgänget med ett lite längre namn",
  });
  await expect(add).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Klar", exact: true })).toHaveCount(0);
  expect(shares).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-597-kvitto-fler-grupper");

  await add.click();
  await expect.poll(() => shares.length).toBe(1);
  expect(shares[0]._target_group_id).toBe(TARGET_GROUP_ID);
  expect(shares[0]._share_own_comment).toBe(true);
  // Lägg till avslutar flödet; Klar behövs inte en gång till.
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText("Besöket finns nu också i Jobbgänget med ett lite längre namn."),
  ).toBeVisible();
});

{
  test("flera målgrupper behåller lyckade resultat och återförsöker bara felande mål", async ({
    page,
  }, testInfo) => {
    const dialog = await openShareDialog(page, true, [TARGET_GROUP_ID]);
    await shareGroup(dialog, "Familjen").click();
    const writes: string[] = [];
    let fail = true;
    await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
      const body = route.request().postDataJSON();
      expect(body._visit_id).toBe(VISIT_ID);
      expect(body._confirmed_occasions).toEqual(
        body._target_group_id === TARGET_GROUP_ID ? ["avslappnat"] : null,
      );
      expect(body._share_own_comment).toBe(true);
      expect(new URL(route.request().url()).pathname).toContain("/share_visit_to_group_v7");
      expect(body._revisions).toEqual([PHOTO_REVISION]);
      expect(body._share_own_photo).toBeUndefined();
      writes.push(body._target_group_id);
      await route.fulfill({
        status: body._target_group_id === TARGET_GROUP_ID && fail ? 400 : 200,
        contentType: "application/json",
        body:
          body._target_group_id === TARGET_GROUP_ID && fail
            ? JSON.stringify({ message: "Medlemskapet ändrades" })
            : JSON.stringify(body._target_group_id),
      });
    });
    await dialog.getByRole("button", { name: "Lägg till i 2 grupper" }).click();
    await expect(dialog.getByText("De här grupperna återstår")).toBeVisible();
    // Familjen har nu besöket och innehållet, och sammanfattas i stället för att vara valbar.
    await expect(shareGroup(dialog, "Familjen")).toHaveCount(0);
    await expect(dialog.getByText("Finns redan i Familjen.")).toBeVisible();
    await expect(shareGroup(dialog, "Jobbgänget med ett lite längre namn")).toBeChecked();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, "issue-398-partiell-framgang");
    fail = false;
    await dialog.getByRole("button", { name: "Försök igen" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([SECOND_TARGET_GROUP_ID, TARGET_GROUP_ID, TARGET_GROUP_ID]);
  });
}

{
  test("registreringsretry behåller avstängt kommentarval och väljer bara kvarvarande grupp", async ({
    page,
  }, testInfo) => {
    await seedSession(page);
    await mockLive(page, false, false, [TARGET_GROUP_ID, SECOND_TARGET_GROUP_ID]);

    let creates = 0;
    const writes: Array<{ groupId: string; shareComment: boolean; experience?: string[] }> = [];
    let retry = false;

    await page.route("**/rest/v1/rpc/create_visit_with_review_v5", async (route) => {
      creates++;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(VISIT_ID),
      });
    });
    await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    });
    await page.route(/\/rest\/v1\/rpc\/share_visit_to_group_v[56]$/, async (route) => {
      const body = route.request().postDataJSON();
      writes.push({
        groupId: body._target_group_id,
        shareComment: body._share_own_comment,
        experience: body._confirmed_occasions,
      });
      const failsBeforeRetry = body._target_group_id === TARGET_GROUP_ID && !retry;
      await route.fulfill({
        status: failsBeforeRetry ? 400 : 200,
        contentType: "application/json",
        body: failsBeforeRetry
          ? JSON.stringify({ message: "Medlemskapet ändrades" })
          : JSON.stringify(body._target_group_id),
      });
    });

    await page.goto(`/matstallen/${PLACE_ID}`);
    await page.getByRole("button", { name: "Registrera besök" }).click();
    const form = page.getByRole("dialog", { name: "Registrera besök" });
    await chooseVisitMeal(form, "Ett glas");
    await continueToReview(form);
    await visitComment(form).fill("Ska inte delas.");
    await saveVisitButton(form).click();
    await expect.poll(() => creates).toBe(1);
    await expectVisitReceipt(form);
    expect(writes).toHaveLength(0);
    await shareGroup(form, "Jobbgänget med ett lite längre namn").click();

    const commentSwitch = form.getByRole("switch", { name: "Dela min kommentar" });
    await expect(commentSwitch).toBeChecked();
    await commentSwitch.click();
    await expect(commentSwitch).not.toBeChecked();

    await shareGroup(form, "Stockholms skärgård").click();
    await form.getByRole("button", { name: "Lägg till i 2 grupper", exact: true }).click();

    // Kvittot visar bara gruppen som lyckades; varningen erbjuder nytt försök.
    await expect(
      form.getByText("Kompisgänget, Stockholms skärgård", { exact: true }),
    ).toBeVisible();
    const failure = form.getByRole("alert");
    await expect(failure).toContainText("Besöket kunde inte läggas till i alla grupper");
    // Vid fel stannar kvittot och visar det som lyckades.
    await expect(
      form.getByRole("status").filter({ hasText: "Besöket finns nu också i Stockholms skärgård." }),
    ).toBeVisible();
    await expect(form.getByRole("region", { name: "Lägg till i fler grupper?" })).toHaveCount(0);
    await expect(failure).toContainText("Jobbgänget med ett lite längre namn");

    retry = true;
    await failure.getByRole("button", { name: "Försök igen" }).click();

    const retryDialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
    await expect(retryDialog).toBeVisible();
    await page.goBack();
    await expect(retryDialog).toHaveCount(0);
    await failure.getByRole("button", { name: "Försök igen" }).click();
    await expect(retryDialog).toBeVisible();
    await expect(shareGroup(retryDialog, "Jobbgänget med ett lite längre namn")).toBeChecked();
    await expect(shareGroup(retryDialog, "Familjen")).not.toBeChecked();
    await expect(retryDialog.getByRole("switch", { name: "Dela min kommentar" })).not.toBeChecked();
    await expect(retryDialog.getByText("Typ av upplevelse", { exact: true })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await stabilize(page);
    await capture(page, testInfo, "issue-396-460-registreringsretry");

    await retryDialog
      .getByRole("button", { name: "Lägg till i Jobbgänget med ett lite längre namn" })
      .click();
    await expect(retryDialog).toHaveCount(0);
    // Kvittot slutar visa felet och flödet stängs med Klar.
    await expect(form.getByRole("alert")).toHaveCount(0);
    await finishVisitReceipt(form);

    expect(writes).toEqual([
      {
        groupId: TARGET_GROUP_ID,
        shareComment: false,
        experience: ["avslappnat"],
      },
      {
        groupId: SECOND_TARGET_GROUP_ID,
        shareComment: false,
        experience: ["avslappnat"],
      },
      {
        groupId: TARGET_GROUP_ID,
        shareComment: false,
        experience: ["avslappnat"],
      },
    ]);
  });
}

test("registrering sparar bara i aktuell grupp och kvittot skriver inget utan Lägg till (#509, #597)", async ({
  page,
}, testInfo) => {
  await seedSession(page);
  await mockLive(page, false);
  const creates: Record<string, unknown>[] = [];
  const shares: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/create_visit_with_review_v5", async (route) => {
    creates.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(VISIT_ID),
    });
  });
  await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
    shares.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TARGET_GROUP_ID),
    });
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  const open = page.getByRole("button", { name: "Registrera besök" });
  await open.click();
  const form = page.getByRole("dialog", { name: "Registrera besök" });
  await chooseVisitMeal(form, "Ett glas");
  await continueToReview(form);
  await visitComment(form).fill("Endast vår grupp.");
  await expect(form.getByRole("checkbox")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-509-registrera-aktuell-grupp");
  await saveVisitButton(form).click();
  await expect.poll(() => creates.length).toBe(1);
  await expectVisitReceipt(form);
  const existing = shareGroup(form, "Jobbgänget med ett lite längre namn");
  await expect(existing).not.toBeChecked();
  await expect(shareGroup(form, "Stockholms skärgård")).not.toBeChecked();
  // Ett ikryssat val som stängs med krysset skriver ingenting.
  await existing.click();
  await form.getByRole("button", { name: "Stäng", exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(creates[0]._group_id).toBe(SOURCE_GROUP_ID);
  expect(shares).toEqual([]);
});

test("kvittot behåller felet för grupper som fortfarande saknar besöket efter nytt försök (#577)", async ({
  page,
}) => {
  await seedSession(page);
  await mockLive(page, false);
  let secondTargetWorks = false;
  await page.route("**/rest/v1/rpc/create_visit_with_review_v5", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(VISIT_ID) }),
  );
  await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
    const target = route.request().postDataJSON()._target_group_id;
    const works = secondTargetWorks && target === SECOND_TARGET_GROUP_ID;
    await route.fulfill({
      status: works ? 200 : 400,
      contentType: "application/json",
      body: JSON.stringify(works ? target : { message: "Medlemskapet ändrades" }),
    });
  });

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: "Registrera besök" }).click();
  const form = page.getByRole("dialog", { name: "Registrera besök" });
  await chooseVisitMeal(form, "Ett glas");
  await continueToReview(form);
  await saveVisitButton(form).click();
  await expectVisitReceipt(form);
  await shareGroup(form, "Jobbgänget med ett lite längre namn").click();
  await shareGroup(form, "Stockholms skärgård").click();
  await form.getByRole("button", { name: "Lägg till i 2 grupper", exact: true }).click();
  const failure = form.getByRole("alert");
  await expect(failure).toContainText("Jobbgänget med ett lite längre namn");

  secondTargetWorks = true;
  await failure.getByRole("button", { name: "Försök igen" }).click();
  const retryDialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
  await retryDialog.getByRole("button", { name: "Lägg till i 2 grupper" }).click();
  await expect(retryDialog.getByText("De här grupperna återstår")).toBeVisible();
  await retryDialog.getByRole("button", { name: "Avbryt", exact: true }).click();
  await expect(retryDialog).toHaveCount(0);

  await expect(form.getByText(/^Kompisgänget, /)).toBeVisible();
  await expect(failure).toContainText("Jobbgänget med ett lite längre namn");
  await expect(failure.getByRole("button", { name: "Försök igen" })).toBeVisible();
  await finishVisitReceipt(form);
});

for (const targetCount of [0, 6] as const) {
  test(`kvittot anpassar frågan efter antal andra grupper (${targetCount}) (#597)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await seedSession(page);
    await mockLive(page, false);
    const names = ["Bokcirkeln", "Grannarna", "Jobbet", "Kusinerna", "Padelgänget", "Ölklubben"];
    await page.route("**/rest/v1/rpc/list_place_share_targets_v4b", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          names.slice(0, targetCount).map((name, index) => ({
            groupId: `00000000-0000-4000-8000-00000000000${index}`,
            name,
            emoji: "🍽️",
            placeExistsInGroup: name === "Kusinerna",
            hasExperienceClassification: true,
            sharedVisitsCountForProgression: true,
          })),
        ),
      }),
    );
    await page.route("**/rest/v1/rpc/create_visit_with_review_v5", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(VISIT_ID),
      }),
    );
    await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
    );

    await page.goto(`/matstallen/${PLACE_ID}`);
    await page.getByRole("button", { name: "Registrera besök" }).click();
    const form = page.getByRole("dialog", { name: "Registrera besök" });
    await chooseVisitMeal(form, "Ett glas");
    await continueToReview(form);
    await saveVisitButton(form).click();
    await expectVisitReceipt(form);
    const card = form.getByRole("region", { name: "Lägg till i fler grupper?" });

    if (targetCount === 0) {
      // Den som inte har andra grupper ser samma kvitto som tidigare.
      await expect(card).toHaveCount(0);
      await expect(form.getByText("Sparat i", { exact: true })).toHaveCount(0);
      await finishVisitReceipt(form);
      return;
    }

    // Stället finns i Kusinerna, som därför kommer först; resten i bokstavsordning.
    await expect(card.getByRole("checkbox")).toHaveCount(3);
    await expect(card.getByRole("checkbox").first()).toHaveAccessibleName(
      "Lägg till besöket i Kusinerna",
    );
    await shareGroup(form, "Grannarna").click();
    const showAll = card.getByRole("button", { name: "Visa alla 6 grupper" });
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, "issue-597-kvitto-manga-grupper");
    await showAll.click();
    await expect(showAll).toHaveCount(0);
    await expect(card.getByRole("checkbox")).toHaveCount(6);
    await expect(card.getByRole("checkbox").last()).toHaveAccessibleName(
      "Lägg till besöket i Ölklubben",
    );
    await expect(shareGroup(form, "Grannarna")).toBeChecked();
    await expect(form.getByRole("button", { name: "Lägg till i Grannarna" })).toBeVisible();
  });
}

for (const fromNextStop of [false, true]) {
  test(`kvittot lägger till aktivt valda grupper efter sparandet (${fromNextStop ? "Hem" : "ställets sida"}) (#597)`, async ({
    page,
  }, testInfo) => {
    await seedSession(page);
    await mockLive(page, true, fromNextStop);
    let creates = 0;
    await page.route(
      `**/rest/v1/rpc/create_visit_with_review_${fromNextStop ? "v6" : "v5"}`,
      async (route) => {
        creates++;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(VISIT_ID),
        });
      },
    );
    await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    });
    const shares: Record<string, unknown>[] = [];
    await page.route("**/rest/v1/rpc/share_visit_to_group_v5", async (route) => {
      shares.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TARGET_GROUP_ID),
      });
    });
    await page.goto(fromNextStop ? "/" : `/matstallen/${PLACE_ID}`);
    await page.getByRole("button", { name: "Registrera besök" }).click();
    const form = page.getByRole("dialog", { name: "Registrera besök" });
    await chooseVisitMeal(form, "Ett glas");
    await continueToReview(form);
    await visitComment(form).fill("En fin kväll.");
    await saveVisitButton(form).click();
    await expect.poll(() => creates).toBe(1);
    await expectVisitReceipt(form);
    expect(shares).toEqual([]);
    await shareGroup(form, "Jobbgänget med ett lite längre namn").click();
    await expect(form.getByRole("switch", { name: "Dela min kommentar" })).toBeChecked();
    await expectNoHorizontalOverflow(page);
    await stabilize(page);
    await capture(page, testInfo, "issue-597-kvitto-valt");
    await form
      .getByRole("button", { name: "Lägg till i Jobbgänget med ett lite längre namn" })
      .click();
    await expect.poll(() => shares.length).toBe(1);
    expect(shares[0]._visit_id).toBe(VISIT_ID);
    expect(shares[0]._target_group_id).toBe(TARGET_GROUP_ID);
    expect(shares[0]._share_own_comment).toBe(true);
    expect(creates).toBe(1);
    await expect(form).toBeHidden();
    await expect(
      page.getByText("Besöket finns nu också i Jobbgänget med ett lite längre namn."),
    ).toBeVisible();
  });
}

test("gästkopplingen tar över när besöket lagts till från kvittot (#597)", async ({ page }) => {
  await seedSession(page);
  await mockLive(page, false);
  await page.route("**/rest/v1/rpc/create_visit_with_review_v5", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(VISIT_ID) }),
  );
  await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TARGET_GROUP_ID),
    }),
  );

  await page.goto(`/matstallen/${PLACE_ID}`);
  await page.getByRole("button", { name: "Registrera besök" }).click();
  const form = page.getByRole("dialog", { name: "Registrera besök" });
  await chooseVisitMeal(form, "Ett glas");
  await form.getByRole("button", { name: "Lägg till gäst" }).click();
  await form.getByLabel("Gästens namn").fill("Bo");
  await continueToReview(form);
  await saveVisitButton(form).click();
  await expectVisitReceipt(form);
  await shareGroup(form, "Jobbgänget med ett lite längre namn").click();
  await expect(form.getByText(/Sedan kan du koppla en gäst/)).toBeVisible();
  await form
    .getByRole("button", { name: "Lägg till i Jobbgänget med ett lite längre namn" })
    .click();
  // Flödet stängs direkt och gästkopplingen tar över.
  await expect(form).toBeHidden();
  await expect(page.getByRole("dialog", { name: /^Koppla .+ till gruppmedlem$/ })).toBeVisible();
});

test("registreraren redigerar ett delat besök utan att få tillgång till privata gäster", async ({
  page,
}, testInfo) => {
  await seedSession(page);
  await mockLive(page, false);
  const appState = sourceState();
  appState.visits[0].createdBy = USER_ID;
  appState.visits[0].linkType = "shared";
  let updatePayload: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/rpc/get_group_app_state_v5*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(appState),
    }),
  );
  await page.route("**/rest/v1/rpc/update_visit_v1", async (route) => {
    updatePayload = route.request().postDataJSON();
    appState.visits[0].date = String(updatePayload?._visited_on);
    await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });
  await page.goto(`/besok?visit=${VISIT_ID}`);
  const sheet = page.getByRole("dialog").first();
  await sheet.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Redigera besök" }).click();
  const edit = page.getByRole("dialog", { name: "Redigera besök" });
  await expect(edit.getByText("Gäller alla grupper där besöket finns.")).toBeVisible();
  await expect(edit.getByRole("button", { name: "Lägg till gäst" })).toHaveCount(0);
  await edit.getByLabel("Datum", { exact: true }).fill("2026-09-21");
  await capture(page, testInfo, "issue-398-redigera-delat-besok");
  await edit.getByRole("button", { name: "Spara ändringar" }).click();
  await expect(edit).not.toBeVisible();
  expect(updatePayload?._group_id).toBe(SOURCE_GROUP_ID);
  expect(updatePayload?._visit_id).toBe(VISIT_ID);
  expect(updatePayload?._visited_on).toBe("2026-09-21");
  expect(updatePayload?._guests).toEqual([]);
  expect(updatePayload?._removed_guest_ids).toEqual([]);
});

test("Typ av upplevelse följer med automatiskt till mål utan typ (#577)", async ({
  page,
}, testInfo) => {
  const dialog = await openShareDialog(page, false, [TARGET_GROUP_ID]);
  await shareGroup(dialog, "Familjen").click();
  // Ingen fråga om typ: gruppens typ följer med där målet saknar typ.
  await expect(dialog.getByText("Typ av upplevelse", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: /Spara de här typerna/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "issue-577-dela-utan-typfraga");
  const writes: Array<{ rpc: string; body: Record<string, unknown> }> = [];
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
    const body = route.request().postDataJSON();
    const rpc = new URL(route.request().url()).pathname.split("/").pop()!;
    writes.push({ rpc, body });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body._target_group_id),
    });
  });
  await dialog.getByRole("button", { name: "Lägg till i 2 grupper" }).click();
  await expect(dialog).toHaveCount(0);
  const missing = writes.find((x) => x.body._target_group_id === TARGET_GROUP_ID)!;
  const existing = writes.find((x) => x.body._target_group_id === SECOND_TARGET_GROUP_ID)!;
  expect(missing.rpc).toBe("share_visit_to_group_v6");
  expect(missing.body._confirmed_occasions).toEqual(["avslappnat"]);
  // En befintlig typ i målgruppen lämnas orörd.
  expect(existing.rpc).toBe("share_visit_to_group_v5");
  expect(existing.body._confirmed_occasions).toBeUndefined();
});

test("utan typ i gruppen det delas från skickas ingen typ (#577)", async ({ page }) => {
  await seedSession(page);
  await mockLive(page, false, false, [TARGET_GROUP_ID]);
  const appState = sourceState();
  appState.visits[0].linkType = "shared";
  appState.places[0].occasions = [];
  await page.route("**/rest/v1/rpc/get_group_app_state_v5*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(appState),
    }),
  );
  await page.goto(`/besok?visit=${VISIT_ID}`);
  await page.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Lägg till i fler grupper" }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
  await shareGroup(dialog, "Jobbgänget med ett lite längre namn").click();
  await expect(dialog.getByText("Typ av upplevelse", { exact: true })).toHaveCount(0);
  const writes: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(TARGET_GROUP_ID),
    });
  });
  await dialog
    .getByRole("button", { name: "Lägg till i Jobbgänget med ett lite längre namn" })
    .click();
  await expect(dialog).toHaveCount(0);
  expect(writes[0]._confirmed_occasions).toBeUndefined();
});

for (const suggestion of ["default", "two"] as const) {
  test(`registrering skickar gruppens typ till mål utan typ (${suggestion})`, async ({
    page,
  }, testInfo) => {
    await seedSession(page);
    await mockLive(page, false, false, [TARGET_GROUP_ID]);
    if (suggestion === "two") {
      const appState = sourceState();
      appState.places[0].occasions = ["avslappnat", "middag"];
      await page.route("**/rest/v1/rpc/get_group_app_state_v5*", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(appState),
        }),
      );
    }
    const writes: Record<string, unknown>[] = [];
    await page.route("**/rest/v1/rpc/create_visit_with_review_v5", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(VISIT_ID),
      }),
    );
    await page.route("**/rest/v1/rpc/find_registration_visit_duplicate_v2", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
    );
    await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TARGET_GROUP_ID),
      });
    });
    await page.goto(`/matstallen/${PLACE_ID}`);
    await page.getByRole("button", { name: "Registrera besök" }).click();
    const form = page.getByRole("dialog", { name: "Registrera besök" });
    await chooseVisitMeal(form, "Ett glas");
    await continueToReview(form);
    await saveVisitButton(form).click();
    await expectVisitReceipt(form);
    await shareGroup(form, "Jobbgänget med ett lite längre namn").click();
    await expect(form.getByText("Typ av upplevelse", { exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 480 });
    const saveAction = form.getByRole("button", {
      name: "Lägg till i Jobbgänget med ett lite längre namn",
    });
    await expect(saveAction).toBeInViewport();
    expect(writes).toHaveLength(0);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `issue-577-registrering-delning-${suggestion}`);
    await saveAction.click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]._confirmed_occasions).toEqual(
      suggestion === "two" ? ["avslappnat", "middag"] : ["avslappnat"],
    );
  });
}

test("huvudhandlingen förblir synlig i en kort mobil delningsdialog", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  const dialog = await openShareDialog(page, false, [TARGET_GROUP_ID]);
  const primaryAction = dialog.getByRole("button", { name: /^Lägg till i / });
  await expect(primaryAction).toBeInViewport();
  await expect(dialog).toHaveCSS("border-top-left-radius", "16px");
  const dialogBounds = await dialog.boundingBox();
  expect(dialogBounds).not.toBeNull();
  expect(dialogBounds!.x).toBeGreaterThanOrEqual(7);
  await shareGroup(dialog, "Familjen").click();
  await expect(primaryAction).toBeInViewport();
  await expectNoHorizontalOverflow(page);
});
