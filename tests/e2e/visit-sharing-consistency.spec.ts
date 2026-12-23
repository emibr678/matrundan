import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import {
  chooseVisitMeal,
  continueToReview,
  expectVisitReceipt,
  finishVisitReceipt,
  openMoreGroups,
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
  const experience = page.getByTestId("share-experience");
  if (name.startsWith("issue-396") && (await experience.count()) === 1) {
    await experience.getByRole("checkbox").scrollIntoViewIfNeeded();
  }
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
  const shareButton = visitDialog.getByRole("button", {
    name: "Lägg till besöket i en annan grupp",
  });
  await expect(shareButton).toBeVisible();
  await shareButton.click();

  const shareDialog = page.getByRole("dialog", {
    name: "Lägg till besöket i fler grupper",
  });
  await expect(shareDialog).toBeVisible();
  await shareDialog.getByRole("button", { name: /Jobbgänget med ett lite längre namn/ }).click();
  return shareDialog;
}

test("lägg till en tredje bild och frigör en plats med krysset", async ({ page }) => {
  await seedSession(page);
  await mockLive(page, false);
  await page.goto(`/besok?visit=${VISIT_ID}`, { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog").first();
  const button = (name: string) => dialog.getByRole("button", { name, exact: true });
  const pick = async (label: string, names: string[]) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(label).click()]);
    await chooser.setFiles(names.map((name) => ({ name, mimeType: "image/png", buffer: PNG_1PX })));
  };
  const more = "Lägg till fler bilder";
  await pick("Lägg till bild", ["a.png", "b.png"]);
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
  const declineButton = visitDialog.getByRole("button", { name: "Jag var inte med" });
  const shareButton = visitDialog.getByRole("button", {
    name: "Lägg till besöket i en annan grupp",
  });
  await expect(declineButton).toBeVisible();
  await expect(shareButton).toBeVisible();
  await expect(
    visitDialog.getByRole("button", { name: "Lägg till bild", exact: true }),
  ).toBeVisible();

  const participantHeading = visitDialog.getByRole("heading", { name: "Deltagare" });
  const reviewsHeading = visitDialog.getByRole("heading", { name: "Gruppens omdömen" });
  const [participantBox, declineBox, reviewsBox, shareBox] = await Promise.all([
    participantHeading.boundingBox(),
    declineButton.boundingBox(),
    reviewsHeading.boundingBox(),
    shareButton.boundingBox(),
  ]);
  expect(participantBox).not.toBeNull();
  expect(declineBox).not.toBeNull();
  expect(reviewsBox).not.toBeNull();
  expect(shareBox).not.toBeNull();
  expect(Math.abs((participantBox?.y ?? 0) - (declineBox?.y ?? 0))).toBeLessThan(24);
  expect(shareBox?.y ?? 0).toBeGreaterThan(reviewsBox?.y ?? 0);

  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-kontextuella-besokshandlingar");

  await declineButton.click();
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

test("fånga uttrycklig bilddelning när egen bild finns", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const shareDialog = await openShareDialog(page, true);

  const photoSwitch = shareDialog.getByRole("switch", { name: "Dela min bild" });
  const commentSwitch = shareDialog.getByRole("switch", { name: "Dela min kommentar" });
  await expect(photoSwitch).toBeVisible();
  await expect(photoSwitch).toBeChecked();
  const photoChoice = shareDialog.getByRole("button", { name: "Dela bild 1", exact: true });
  await expect(photoChoice).toHaveAttribute("aria-pressed", "true");
  await photoChoice.click();
  await expect(photoChoice).toHaveAttribute("aria-pressed", "false");
  await photoChoice.click();
  await expect(photoChoice).toHaveAttribute("aria-pressed", "true");
  await expect(commentSwitch).toBeChecked();
  await expect(shareDialog.getByText("Stället läggs till", { exact: true })).toBeVisible();
  await expect(
    shareDialog.getByText("Besöket räknas inte för nivåer eller utmärkelser."),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-dela-besok-med-egen-bild");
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

test("fånga förenklad flergruppsdelning vid registrering", async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await seedSession(page);
  await mockLive(page, true);
  await page.goto(`/matstallen/${PLACE_ID}`, { waitUntil: "domcontentloaded" });

  await page.getByRole("button", { name: "Registrera besök" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrera besök" });
  await expect(dialog).toBeVisible();
  await continueToReview(dialog);

  await visitComment(dialog).fill("Kvällens favorit.");
  await dialog.getByLabel("Välj bild från besöket").setInputFiles({
    name: "middag.png",
    mimeType: "image/png",
    buffer: PNG_1PX,
  });

  const moreGroups = dialog.getByRole("button", { name: /^Lägg till i fler grupper/ });
  await expect(moreGroups).toHaveAttribute("aria-expanded", "false");
  await expect(moreGroups).toContainText("Valfritt");
  await openMoreGroups(dialog);
  await expect(
    dialog.getByText("Samma besök visas där, utan att Kompisgänget syns."),
  ).toBeVisible();
  await expect(dialog.getByText("Stället finns i gruppen", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Stället läggs till", { exact: true })).toBeVisible();

  await moreGroups.scrollIntoViewIfNeeded();
  const existingGroup = dialog.getByRole("checkbox", {
    name: "Dela besöket med Jobbgänget med ett lite längre namn",
  });
  const newGroup = dialog.getByRole("checkbox", {
    name: "Dela besöket med Stockholms skärgård",
  });
  await expect(existingGroup).not.toBeChecked();
  await expect(newGroup).not.toBeChecked();
  const photoSwitch = dialog.getByRole("switch", { name: "Dela min bild" });
  const commentSwitch = dialog.getByRole("switch", { name: "Dela min kommentar" });
  await expect(photoSwitch).toHaveCount(0);
  await expect(commentSwitch).toHaveCount(0);
  await existingGroup.click();
  await expect(moreGroups).toContainText("Jobbgänget med ett lite längre namn");
  await expect(newGroup).not.toBeChecked();
  await expect(photoSwitch).toBeVisible();
  await expect(commentSwitch).toBeVisible();
  await expect(photoSwitch).toBeChecked();
  await expect(commentSwitch).toBeChecked();

  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-179-registrera-flergruppsdelning");
});

for (const saveExperience of [false, true]) {
  test(`flera målgrupper behåller lyckade resultat och återförsöker bara felande mål (${saveExperience})`, async ({
    page,
  }, testInfo) => {
    const dialog = await openShareDialog(page, true, [TARGET_GROUP_ID]);
    await dialog.getByRole("button", { name: /Familjen/ }).click();
    await expect(dialog.getByTestId("share-experience").getByRole("checkbox")).toBeChecked();
    if (!saveExperience)
      await dialog.getByTestId("share-experience").getByRole("checkbox").uncheck();
    const writes: string[] = [];
    let fail = true;
    await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
      const body = route.request().postDataJSON();
      expect(body._visit_id).toBe(VISIT_ID);
      expect(body._confirmed_occasions).toEqual(
        body._target_group_id === TARGET_GROUP_ID && saveExperience ? ["avslappnat"] : null,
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
    await dialog.getByRole("button", { name: "Lägg till besöket i 2 grupper" }).click();
    await expect(dialog.getByText("De här grupperna återstår")).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Familjen/ })).not.toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(dialog.getByRole("button", { name: /Jobbgänget/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expectNoHorizontalOverflow(page);
    await expect(dialog.getByTestId("share-experience").getByRole("checkbox")).toBeChecked({
      checked: saveExperience,
    });
    await capture(page, testInfo, `issue-398-partiell-framgang-${saveExperience}`);
    fail = false;
    await dialog.getByRole("button", { name: "Försök igen" }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([SECOND_TARGET_GROUP_ID, TARGET_GROUP_ID, TARGET_GROUP_ID]);
  });
}

for (const confirmedExperience of [false, true]) {
  test(`registreringsretry behåller avstängt kommentarval och väljer bara kvarvarande grupp (${confirmedExperience ? "med bekräftad typ" : "utan bekräftad typ"})`, async ({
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
    await openMoreGroups(form);
    await form
      .getByRole("checkbox", { name: "Dela besöket med Jobbgänget med ett lite längre namn" })
      .click();

    const commentSwitch = form.getByRole("switch", { name: "Dela min kommentar" });
    await expect(commentSwitch).toBeChecked();
    await commentSwitch.click();
    await expect(commentSwitch).not.toBeChecked();

    await form.getByRole("checkbox", { name: "Dela besöket med Stockholms skärgård" }).click();
    await saveVisitButton(form).click();
    const confirmation = page.getByRole("alertdialog", { name: "Spara besöket i 3 grupper?" });
    await expect(
      confirmation.getByRole("checkbox", {
        name: "Spara de här typerna i Jobbgänget med ett lite längre namn och Stockholms skärgård",
        exact: true,
      }),
    ).toBeChecked();
    expect(writes).toHaveLength(0);
    if (confirmedExperience) {
      await confirmation
        .getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true })
        .click();
    } else {
      await confirmation.getByRole("checkbox", { name: /Spara de här typerna i/ }).uncheck();
    }
    await confirmation.getByRole("button", { name: "Spara besöket i 3 grupper" }).click();

    await expect.poll(() => creates).toBe(1);
    // Kvittot visar bara gruppen som lyckades; varningen erbjuder nytt försök.
    await expectVisitReceipt(form);
    await expect(form.getByText("Stockholms skärgård", { exact: true })).toBeVisible();
    const failure = form.getByRole("alert");
    await expect(failure).toContainText("Besöket kunde inte läggas till i alla grupper");
    await expect(failure).toContainText("Jobbgänget med ett lite längre namn");

    retry = true;
    await failure.getByRole("button", { name: "Försök igen" }).click();

    const retryDialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
    await expect(retryDialog).toBeVisible();
    await expect(retryDialog.getByRole("button", { name: /Jobbgänget/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(retryDialog.getByRole("button", { name: /Familjen/ })).not.toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(retryDialog.getByRole("switch", { name: "Dela min kommentar" })).not.toBeChecked();
    await expect(retryDialog.getByRole("checkbox", { name: /Spara de här typerna i/ })).toBeChecked(
      { checked: confirmedExperience },
    );
    if (confirmedExperience) {
      await expect(
        retryDialog.getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        retryDialog.getByRole("checkbox", { name: /Spara de här typerna i Jobbgänget/ }),
      ).toBeChecked();
    }
    await expectNoHorizontalOverflow(page);
    await stabilize(page);
    await capture(page, testInfo, `issue-396-460-registreringsretry-${confirmedExperience}`);

    await retryDialog.getByRole("button", { name: "Lägg till besöket", exact: true }).click();
    await expect(retryDialog).toHaveCount(0);
    // Kvittot slutar visa felet och flödet stängs med Klar.
    await expect(form.getByRole("alert")).toHaveCount(0);
    await finishVisitReceipt(form);

    expect(writes).toEqual([
      {
        groupId: TARGET_GROUP_ID,
        shareComment: false,
        experience: confirmedExperience ? ["avslappnat", "middag"] : undefined,
      },
      {
        groupId: SECOND_TARGET_GROUP_ID,
        shareComment: false,
        experience: confirmedExperience ? ["avslappnat", "middag"] : undefined,
      },
      {
        groupId: TARGET_GROUP_ID,
        shareComment: false,
        experience: confirmedExperience ? ["avslappnat", "middag"] : undefined,
      },
    ]);
  });
}

test("registrering sparar bara i aktuell grupp utan aktivt gruppval (#509)", async ({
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
  await continueToReview(form);
  await openMoreGroups(form);
  const existing = form.getByRole("checkbox", {
    name: "Dela besöket med Jobbgänget med ett lite längre namn",
  });
  const other = form.getByRole("checkbox", {
    name: "Dela besöket med Stockholms skärgård",
  });
  await expect(existing).toBeVisible();
  await expect(existing).not.toBeChecked();
  await expect(other).not.toBeChecked();
  await form.getByRole("button", { name: "Välj alla", exact: true }).click();
  await expect(existing).toBeChecked();
  await expect(other).toBeChecked();
  await form.getByRole("button", { name: "Rensa val", exact: true }).click();
  await expect(existing).not.toBeChecked();
  await expect(other).not.toBeChecked();
  await existing.click();
  // Ett ändrat utkast stängs först efter frågan Släng utkastet? (#577).
  await form.getByRole("button", { name: "Stäng", exact: true }).click();
  const discard = page.getByRole("alertdialog", { name: "Släng utkastet?" });
  await discard.getByRole("button", { name: "Släng", exact: true }).click();
  await expect(form).toHaveCount(0);
  await open.click();
  await chooseVisitMeal(form, "Ett glas");
  await continueToReview(form);
  await openMoreGroups(form);
  await expect(existing).toBeVisible();
  await expect(existing).not.toBeChecked();
  await expect(other).not.toBeChecked();
  await visitComment(form).fill("Endast vår grupp.");
  await expect(form.getByRole("switch", { name: "Dela min kommentar" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await stabilize(page);
  await capture(page, testInfo, "issue-509-registrera-aktuell-grupp");
  await saveVisitButton(form).click();
  await expect.poll(() => creates.length).toBe(1);
  await finishVisitReceipt(form);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(creates[0]._group_id).toBe(SOURCE_GROUP_ID);
  expect(shares).toEqual([]);
});

for (const fromNextStop of [false, true]) {
  test(`registrering bekräftar aktivt valda grupper före skrivning och behåller utkastet vid tillbaka (${fromNextStop ? "Hem" : "ställets sida"})`, async ({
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
    await page.route("**/rest/v1/rpc/share_visit_to_group_v5", async (route) => {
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
    await openMoreGroups(form);
    await form
      .getByRole("checkbox", { name: "Dela besöket med Jobbgänget med ett lite längre namn" })
      .click();
    await expect(form.getByRole("switch", { name: "Dela min kommentar" })).toBeChecked();
    await saveVisitButton(form).click();
    const confirmation = page.getByRole("alertdialog", { name: "Spara besöket i 2 grupper?" });
    await expect(confirmation).toBeVisible();
    await expect(
      confirmation.getByText("Jobbgänget med ett lite längre namn", { exact: true }),
    ).toBeVisible();
    await expect(
      confirmation.getByText("Din kommentar delas också.", { exact: true }),
    ).toBeVisible();
    expect(creates).toBe(0);
    await expectNoHorizontalOverflow(page);
    await stabilize(page);
    await capture(page, testInfo, "issue-398-bekrafta-grupper");
    await confirmation.getByRole("button", { name: "Tillbaka", exact: true }).click();
    await expect(confirmation).toHaveCount(0);
    expect(creates).toBe(0);
    await expect(visitComment(form)).toHaveValue("En fin kväll.");
    await expect(
      form.getByRole("checkbox", { name: "Dela besöket med Jobbgänget med ett lite längre namn" }),
    ).toBeChecked();
    await expect(
      form.getByRole("checkbox", { name: "Dela besöket med Stockholms skärgård" }),
    ).not.toBeChecked();
    await saveVisitButton(form).click();
    await confirmation.getByRole("button", { name: "Spara besöket i 2 grupper" }).click();
    await expect.poll(() => creates).toBe(1);
    await expectVisitReceipt(form);
    await expect(
      form.getByText("Jobbgänget med ett lite längre namn", { exact: true }),
    ).toBeVisible();
    await finishVisitReceipt(form);
  });
}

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
  await expect(edit.getByText(/ändringarna gäller alla grupper/)).toBeVisible();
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

for (const choice of ["default", "changed", "opt-out"] as const) {
  test(`Typ av upplevelse följer dialogens synliga val (${choice})`, async ({ page }, testInfo) => {
    const dialog = await openShareDialog(page, false, [TARGET_GROUP_ID]);
    await dialog.getByRole("button", { name: /Familjen/ }).click();
    const field = dialog.getByTestId("share-experience");
    await expect(
      field.getByRole("checkbox", {
        name: "Spara de här typerna i Jobbgänget med ett lite längre namn",
        exact: true,
      }),
    ).toBeVisible();
    await expect(field.getByText("Ändra förslaget om du vill.")).toHaveCount(0);
    await expect(
      field.getByRole("button", { name: "Typ av upplevelse: Avslappnat", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(field.getByRole("checkbox")).toBeChecked();
    if (choice === "changed") {
      await field
        .getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true })
        .click();
    } else if (choice === "opt-out") {
      await field
        .getByText("Spara de här typerna i Jobbgänget med ett lite längre namn", { exact: true })
        .click();
      await field
        .getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true })
        .click();
      await dialog.getByRole("switch", { name: "Dela min kommentar" }).click();
      await dialog.getByRole("button", { name: /Familjen/ }).click();
      await dialog.getByRole("button", { name: /Familjen/ }).click();
      await expect(field.getByRole("checkbox")).not.toBeChecked();
    }
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `issue-396-confirm-${choice}`);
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
    await dialog.getByRole("button", { name: "Lägg till besöket i 2 grupper" }).click();
    await expect(dialog).toHaveCount(0);
    const missing = writes.find((x) => x.body._target_group_id === TARGET_GROUP_ID)!;
    const existing = writes.find((x) => x.body._target_group_id === SECOND_TARGET_GROUP_ID)!;
    expect(existing.rpc).toBe("share_visit_to_group_v5");
    expect(existing.body._confirmed_occasions).toBeUndefined();
    expect(missing.rpc).toBe(
      choice !== "opt-out" ? "share_visit_to_group_v6" : "share_visit_to_group_v5",
    );
    expect(missing.body._confirmed_occasions).toEqual(
      choice === "opt-out"
        ? undefined
        : choice === "changed"
          ? ["avslappnat", "middag"]
          : ["avslappnat"],
    );
  });
}

for (const manual of [false, true]) {
  test(`vidare delning tillåter tomt förslag och direkt typval (${manual})`, async ({
    page,
  }, testInfo) => {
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
    await page.getByRole("button", { name: "Lägg till besöket i en annan grupp" }).click();
    const dialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
    await dialog.getByRole("button", { name: /Jobbgänget/ }).click();
    const field = dialog.getByTestId("share-experience");
    await expect(field.getByRole("button", { pressed: true })).toHaveCount(0);
    await expect(field.getByRole("checkbox")).toBeDisabled();
    await expect(field.getByText("Välj en eller två typer, eller fortsätt utan.")).toBeVisible();
    await expect(field.getByText("Avmarkera om du vill välja senare.")).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "Lägg till besöket", exact: true }),
    ).toBeEnabled();
    await expectNoHorizontalOverflow(page);
    const writes: Record<string, unknown>[] = [];
    await page.route("**/rest/v1/rpc/share_visit_to_group_*", async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TARGET_GROUP_ID),
      });
    });
    if (manual) {
      await field
        .getByRole("button", { name: "Typ av upplevelse: Avslappnat", exact: true })
        .click();
      await expect(field.getByRole("checkbox")).toBeChecked();
      await field
        .getByRole("button", { name: "Typ av upplevelse: Avslappnat", exact: true })
        .click();
      await expect(field.getByRole("checkbox")).not.toBeChecked();
      await expect(field.getByRole("checkbox")).toBeDisabled();
      await field
        .getByRole("button", { name: "Typ av upplevelse: Något extra", exact: true })
        .click();
      await expect(field.getByRole("checkbox")).toBeChecked();
    }
    expect(writes).toHaveLength(0);
    await capture(page, testInfo, `issue-396-no-suggestion-${manual}`);
    await dialog.getByRole("button", { name: "Lägg till besöket", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes[0]._confirmed_occasions).toEqual(manual ? ["middag"] : undefined);
  });
}

for (const suggestion of ["default", "two"] as const) {
  test(`registrering bekräftar synligt typval före delning (${suggestion})`, async ({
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
    await openMoreGroups(form);
    await form
      .getByRole("checkbox", { name: "Dela besöket med Jobbgänget med ett lite längre namn" })
      .click();
    await saveVisitButton(form).click();
    const confirmation = page.getByRole("alertdialog");
    const field = confirmation.getByTestId("share-experience");
    await expect(field.getByRole("checkbox")).toBeChecked();
    await page.setViewportSize({ width: 360, height: 480 });
    await expect(confirmation).toHaveCSS("border-top-left-radius", "16px");
    const confirmationBounds = await confirmation.boundingBox();
    expect(confirmationBounds).not.toBeNull();
    expect(confirmationBounds!.x).toBeGreaterThanOrEqual(7);
    const saveAction = confirmation.getByRole("button", { name: "Spara besöket i 2 grupper" });
    await expect(saveAction).toBeInViewport();
    const help = field.getByRole("button", { name: "Så fungerar Typ av upplevelse" });
    await help.click();
    await expect(
      field.getByRole("region", { name: "Så fungerar Typ av upplevelse" }),
    ).toContainText("Olika grupper kan välja olika typer för samma ställe.");
    await expect(saveAction).toBeInViewport();
    await help.click();
    await expect(help).toHaveAttribute("aria-expanded", "false");
    await field.getByRole("checkbox").scrollIntoViewIfNeeded();
    await expect(saveAction).toBeInViewport();
    expect(writes).toHaveLength(0);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `issue-396-registration-${suggestion}`);
    await confirmation.getByRole("button", { name: "Spara besöket i 2 grupper" }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]._confirmed_occasions).toEqual(
      suggestion === "two" ? ["avslappnat", "middag"] : ["avslappnat"],
    );
  });
}

test("Typ av upplevelse räknar upp tre målgrupper på naturlig svenska", async ({
  page,
}, testInfo) => {
  await seedSession(page);
  await mockLive(page, false);
  const names = ["Familjen", "Jobbgänget med ett lite längre namn", "Vännerna"];
  await page.route("**/rest/v1/rpc/list_visit_share_targets_v6", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        names.map((name, i) => ({
          groupId: [
            SECOND_TARGET_GROUP_ID,
            TARGET_GROUP_ID,
            "99999999-9999-4999-8999-999999999999",
          ][i],
          name,
          emoji: "🍽️",
          alreadyLinked: false,
          placeExistsInGroup: true,
          hasExperienceClassification: false,
          externalParticipantCount: 0,
          visibleParticipants: [],
          relevantReviewCount: 1,
          ownHasComment: true,
          ownCommentShared: false,
          ownHasPhoto: false,
          ownPhotoShared: false,
          sharedVisitsCountForProgression: true,
        })),
      ),
    }),
  );
  await page.goto(`/besok?visit=${VISIT_ID}`);
  await page.getByRole("button", { name: "Lägg till besöket i en annan grupp" }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till besöket i fler grupper" });
  for (const name of names) await dialog.getByRole("button", { name: new RegExp(name) }).click();
  await expect(
    dialog.getByRole("checkbox", {
      name: "Spara de här typerna i Familjen, Jobbgänget med ett lite längre namn och Vännerna",
      exact: true,
    }),
  ).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "issue-396-three-groups");
});

test("huvudhandlingen förblir synlig i en kort mobil delningsdialog", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  const dialog = await openShareDialog(page, false, [TARGET_GROUP_ID]);
  const primaryAction = dialog.getByRole("button", { name: /^Lägg till besöket/ });
  await expect(primaryAction).toBeInViewport();
  await expect(dialog).toHaveCSS("border-top-left-radius", "16px");
  const dialogBounds = await dialog.boundingBox();
  expect(dialogBounds).not.toBeNull();
  expect(dialogBounds!.x).toBeGreaterThanOrEqual(7);
  await dialog.getByRole("button", { name: /Familjen/ }).click();
  await dialog.getByTestId("share-experience").getByRole("checkbox").scrollIntoViewIfNeeded();
  await expect(primaryAction).toBeInViewport();
  await expectNoHorizontalOverflow(page);
});

test("hjälp om Typ av upplevelse öppnas inline utan extra dialog", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 480 });
  const dialog = await openShareDialog(page, false, [TARGET_GROUP_ID]);
  await dialog.getByRole("button", { name: /Familjen/ }).click();
  const field = dialog.getByTestId("share-experience");
  const help = field.getByRole("button", { name: "Så fungerar Typ av upplevelse" });
  const region = field.getByRole("region", { name: "Så fungerar Typ av upplevelse" });
  const primaryAction = dialog.getByRole("button", { name: /^Lägg till besöket/ });

  await expect(help).toHaveAttribute("aria-expanded", "false");
  await expect(region).toHaveCount(0);
  await expect(field.getByText("Ändra förslaget om du vill.")).toHaveCount(0);
  await help.click();
  await expect(help).toHaveAttribute("aria-expanded", "true");
  await expect(region).toBeVisible();
  await expect(region).toContainText(
    "Typ av upplevelse beskriver vilken sorts matupplevelse gruppen förknippar med ett ställe.",
  );
  await expect(region).toContainText("Olika grupper kan välja olika typer för samma ställe.");
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(primaryAction).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await capture(page, testInfo, "issue-396-inline-help-mobile");
  await help.click();
  await expect(region).toHaveCount(0);
  await expect(help).toHaveAttribute("aria-expanded", "false");
  await expect(primaryAction).toBeInViewport();
});
