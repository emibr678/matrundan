import { expect, test, type Locator, type Page } from "@playwright/test";

async function expectNoHorizontalOverflow(page: Page, locator: Locator, context: string) {
  const pageOverflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(pageOverflow.scrollWidth, `${context}: sidan ska inte overflowa`).toBeLessThanOrEqual(
    pageOverflow.clientWidth + 1,
  );

  const localOverflow = await locator.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(
    localOverflow.scrollWidth,
    `${context}: komponenten ska inte overflowa`,
  ).toBeLessThanOrEqual(localOverflow.clientWidth + 1);
}

test.use({ viewport: { width: 360, height: 800 } });

test("Reaktionsväljaren är förankrad, fokusstyrd och flyttar inte nästa omdöme", async ({
  page,
}) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p3?visit=v2");

  const dialog = page.getByRole("dialog").first();
  const samReview = dialog.locator('[data-review-id="review-v2-sam"]');
  const reactionBar = samReview.locator('[data-review-reactions="review-v2-sam"]');
  const samComment = samReview.getByText("Bra tempo och generösa portioner.");
  await expect(samReview).toBeVisible();
  await expect(samComment).toBeVisible();

  const heartChip = samReview.getByRole("button", {
    name: /Hjärta: 1 reaktion/,
  });
  await expect(heartChip).toBeVisible();
  await expect(heartChip).toContainText("Robin");

  const ownReactionChip = samReview.getByRole("button", {
    name: /Ser gott ut: 1 reaktion/,
  });
  await expect(ownReactionChip).toBeVisible();
  await expect(ownReactionChip).toContainText("Du");
  await ownReactionChip.click();
  await expect(page.getByText("Alex (Du)", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ta bort din ser gott ut-reaktion" }).click();
  await expect(samReview.getByRole("button", { name: /Ser gott ut:/ })).toHaveCount(0);

  await expect(samReview.getByRole("button", { name: /Roligt:/ })).toHaveCount(0);
  await expect(samReview.getByRole("button", { name: /Visa detaljer/ })).toHaveCount(0);

  const groupRating = dialog.locator("[data-group-rating]");
  const groupSummary = dialog.locator("[data-group-summary]");
  await expect(dialog.getByText("Gruppens betyg", { exact: true })).toBeVisible();
  await expect(groupRating.getByText("4,1", { exact: true })).toBeVisible();
  const summaryDetails = groupSummary.locator("[data-summary-detail]");
  await expect(summaryDetails).toHaveCount(3);
  await expect(summaryDetails.locator("svg")).toHaveCount(3);
  for (const label of ["Smak", "Service", "Prisvärt"]) {
    await expect(groupSummary.getByText(label, { exact: true })).toBeVisible();
  }

  const compactRating = samReview.locator("[data-review-rating]");
  await expect(compactRating.locator("svg")).toHaveCount(1);
  await expect(compactRating).not.toContainText("/ 5");

  // Delbetygen per person fälls ut på en rad var, i samma kolumner som gruppens snitt.
  await groupSummary.getByRole("button", { name: "Visa allas betyg" }).click();
  await expect(groupSummary.locator("[data-rating-row]")).toHaveCount(3);
  await groupSummary.getByRole("button", { name: "Dölj allas betyg" }).click();
  await expect(groupSummary.locator("[data-rating-row]")).toHaveCount(0);

  const reactButton = samReview.getByRole("button", {
    name: "Lägg till reaktion på Sams omdöme",
  });
  await expect(reactButton).toHaveAttribute("aria-expanded", "false");
  const triggerBox = await reactButton.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
  expect(triggerBox!.height).toBeGreaterThanOrEqual(44);
  const commentBox = await samComment.boundingBox();
  expect(commentBox).not.toBeNull();
  // Knappen ligger på namnraden, och reaktionerna under kommentaren.
  expect(triggerBox!.y).toBeLessThan(commentBox!.y);
  const heartChipBox = (await heartChip.boundingBox())!;
  expect(heartChipBox.y + heartChipBox.height / 2).toBeGreaterThan(
    commentBox!.y + commentBox!.height,
  );

  const nextReview = dialog.locator('[data-review-id="review-v2-kim"]');
  const nextReviewYBefore = (await nextReview.boundingBox())?.y;
  await reactButton.click();

  let picker = page.getByRole("group", { name: "Välj reaktion" });
  await expect(picker).toBeVisible();
  await expect(picker).toHaveAttribute("data-reaction-picker", "popover");
  await expect(reactButton).toHaveAttribute("aria-expanded", "true");

  const pickerBox = await picker.boundingBox();
  expect(pickerBox).not.toBeNull();
  expect(pickerBox!.x).toBeGreaterThanOrEqual(0);
  expect(pickerBox!.x + pickerBox!.width).toBeLessThanOrEqual(360);

  const nextReviewYOpen = (await nextReview.boundingBox())?.y;
  expect(nextReviewYOpen).toBe(nextReviewYBefore);

  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(reactButton).toBeFocused();

  await reactButton.click();
  picker = page.getByRole("group", { name: "Välj reaktion" });
  await expect(picker).toBeVisible();
  await dialog.getByText("Gruppens betyg", { exact: true }).click();
  await expect(picker).toBeHidden();

  await reactButton.click();
  picker = page.getByRole("group", { name: "Välj reaktion" });
  await picker.getByRole("button", { name: "Hjärta" }).click();

  let updatedSamReview = page
    .getByRole("dialog")
    .first()
    .locator('[data-review-id="review-v2-sam"]');
  const selectedHeartChip = updatedSamReview.getByRole("button", {
    name: /Hjärta: 2 reaktioner/,
  });
  await expect(selectedHeartChip).toBeVisible();
  await expect(selectedHeartChip).toContainText("Robin");
  await expect(selectedHeartChip).toContainText("+1");
  await selectedHeartChip.click();
  await expect(page.getByText("Alex (Du)", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ta bort din hjärta-reaktion" }).click();

  updatedSamReview = page.getByRole("dialog").first().locator('[data-review-id="review-v2-sam"]');
  const remainingHeartChip = updatedSamReview.getByRole("button", {
    name: /Hjärta: 1 reaktion/,
  });
  await expect(remainingHeartChip).toContainText("Robin");

  await updatedSamReview.getByRole("button", { name: "Lägg till reaktion på Sams omdöme" }).click();
  picker = page.getByRole("group", { name: "Välj reaktion" });
  await picker.getByRole("button", { name: "Roligt" }).click();
  updatedSamReview = page.getByRole("dialog").first().locator('[data-review-id="review-v2-sam"]');
  await expect(updatedSamReview.getByRole("button", { name: /Roligt: 1 reaktion/ })).toBeVisible();

  await updatedSamReview.getByRole("button", { name: "Lägg till reaktion på Sams omdöme" }).click();
  await page
    .getByRole("group", { name: "Välj reaktion" })
    .getByRole("button", { name: /^Roligt, vald/ })
    .click();
  await expect(updatedSamReview.getByRole("button", { name: /Roligt:/ })).toHaveCount(0);

  await remainingHeartChip.click();
  await expect(
    page.locator("[data-radix-popper-content-wrapper]").getByText("Robin", { exact: true }),
  ).toBeVisible();

  await expectNoHorizontalOverflow(page, reactionBar, "reaktionsflöde på 360 px");
  await expectNoHorizontalOverflow(page, dialog, "omdömeskort på 360 px");
});

test("Hem öppnar besöket vid senaste omdömet med personen markerad", async ({ page }) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();

  const latestReviewLink = page.getByRole("link", {
    name: "Öppna omdömet från Robin om Kardemummaköket",
  });
  await expect(latestReviewLink).toBeVisible();
  await expect(latestReviewLink.getByText("Robin", { exact: true })).toBeVisible();
  await expect(
    latestReviewLink.getByText(
      "Kardemummabullen var värd omvägen – fortfarande varm när vi fick den.",
      { exact: true },
    ),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page, latestReviewLink, "senaste omdömet på Hem");

  await latestReviewLink.click();

  const dialog = page.getByRole("dialog").first();
  const focusedReview = dialog.locator('[data-review-id="review-v1-robin"]');
  await expect(focusedReview).toBeVisible();
  await expect(focusedReview).toHaveAttribute("data-review-highlighted", "true");
  const focusedReactButton = focusedReview.getByRole("button", {
    name: "Lägg till reaktion på Robins omdöme",
  });
  await expect(focusedReactButton).toBeVisible();
  await expect(focusedReactButton).not.toHaveAttribute("data-emphasized", "true");

  const ownReview = dialog.locator('[data-review-id="review-v1-alex"]');
  await expect(ownReview.getByText("Du", { exact: true })).toBeVisible();
  await expect(ownReview.getByRole("button", { name: /Lägg till reaktion/ })).toHaveCount(0);
  const ownEditButton = ownReview.getByRole("button", { name: "Ändra ditt omdöme" });
  await expect(ownEditButton).toHaveText("Ändra");
  // Namn, kommentar och knappar följer samma vänsterkant.
  // Mäts i samma bildruta, eftersom sidan glider in från sidan.
  const [nameLeft, commentLeft, editBox] = await ownReview.evaluate((element) => {
    const rect = (text: string) =>
      [...element.querySelectorAll("p, button")]
        .find((candidate) => candidate.textContent?.trim().startsWith(text))!
        .getBoundingClientRect();
    const edit = rect("Ändra");
    return [
      rect("Du").left,
      rect("En lugn fredagsfika").left,
      { left: edit.left, width: edit.width, height: edit.height },
    ] as const;
  });
  expect(editBox.width).toBeGreaterThanOrEqual(44);
  expect(editBox.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(nameLeft - commentLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(editBox.left - commentLeft)).toBeLessThanOrEqual(1);

  await expectNoHorizontalOverflow(page, ownReview, "eget omdöme på 360 px");

  // Länken leder till omdömet: hela raden syns, och personen är markerad.
  await expect(focusedReview).toBeInViewport({ ratio: 0.95 });
  await expect(dialog.getByRole("button", { name: /^Robin, betyg/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.waitForTimeout(2_500);
  await expect(focusedReview).toHaveAttribute("data-review-highlighted", "true");

  const scroller = dialog.locator("[data-visit-scroller]");
  const scrollTopBeforeReaction = await scroller.evaluate((element) => element.scrollTop);
  await focusedReactButton.click();
  await page
    .getByRole("group", { name: "Välj reaktion" })
    .getByRole("button", { name: "Hjärta" })
    .click();
  await expect(focusedReview.getByRole("button", { name: /Hjärta: 1 reaktion/ })).toBeVisible();
  await expect
    .poll(async () => {
      const scrollTopAfterReaction = await scroller.evaluate((element) => element.scrollTop);
      return Math.abs(scrollTopAfterReaction - scrollTopBeforeReaction);
    })
    .toBeLessThanOrEqual(2);
});

test("deep-linkat omdöme öppnas synligt i samma besöksdetalj", async ({ page }) => {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/besok?visit=v2&review=review-v2-sam");

  const dialog = page.getByRole("dialog").first();
  const focusedReview = dialog.locator('[data-review-id="review-v2-sam"]');
  await expect(focusedReview).toBeVisible();
  await expect(focusedReview).toHaveAttribute("data-review-highlighted", "true");
  const reactButton = focusedReview.getByRole("button", {
    name: "Lägg till reaktion på Sams omdöme",
  });
  await expect(reactButton).toBeVisible();
  await expect(reactButton).not.toHaveAttribute("data-emphasized", "true");
  await expect(focusedReview.getByRole("button", { name: /Visa detaljer/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, dialog, "deep-linkat omdöme på 360 px");

  // Markeringen är samma som när man trycker på ansiktet, och släcks på samma sätt.
  await dialog.getByRole("button", { name: /^Sam, betyg/ }).click();
  await expect(focusedReview).not.toHaveAttribute("data-review-highlighted", "true");
});

test("reaktionsraden och betygshierarkin förblir kompakta på desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto("/matstallen/p3?visit=v2");

  const dialog = page.getByRole("dialog").first();
  const samReview = dialog.locator('[data-review-id="review-v2-sam"]');
  const heartChip = samReview.getByRole("button", {
    name: /Hjärta: 1 reaktion/,
  });
  await expect(heartChip).toBeVisible();
  await expect(heartChip).toContainText("Robin");
  await expect(
    samReview.getByRole("button", {
      name: "Lägg till reaktion på Sams omdöme",
    }),
  ).toBeVisible();
  await expect(samReview.getByRole("button", { name: /Fler reaktioner/ })).toHaveCount(0);
  await expect(samReview.getByRole("button", { name: /Visa detaljer/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, dialog, "reaktionsflöde på desktop");
});
