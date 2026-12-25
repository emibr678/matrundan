import { expect, test, type Page } from "@playwright/test";

import {
  chooseVisitMeal,
  continueToReview,
  finishVisitReceipt,
  saveVisitButton,
  visitComment,
} from "./helpers/visit-registration";

test.use({ viewport: { width: 360, height: 740 } });

async function openVisit(page: Page, url: string) {
  await page.goto("/exempel");
  await expect(page.getByText("Exempelgrupp · Stockholm", { exact: true })).toBeVisible();
  await page.goto(url);
  const sheet = page.getByRole("dialog").first();
  await expect(sheet.locator("[data-visit-scroller]")).toBeVisible();
  // Ett klick medan sidan glider in missar knappen, och då rullar Playwright själv
  // fram den. Testerna mäter att sidan ligger still, så vänta ut rörelsen först.
  await sheet.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  return sheet;
}

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const scroller = document.querySelector("[data-visit-scroller]");
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sheet: scroller ? scroller.scrollWidth - scroller.clientWidth : 0,
    };
  });
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.sheet).toBeLessThanOrEqual(0);
}

const scrollTop = (page: Page) =>
  page.locator("[data-visit-scroller]").evaluate((element) => element.scrollTop);

test("ett ansikte leder till personens bild och omdöme utan att sidan scrollar", async ({
  page,
}) => {
  const sheet = await openVisit(page, "/besok?visit=v1");
  const you = sheet.getByRole("button", { name: /^Du, betyg/ });
  const robin = sheet.getByRole("button", { name: /^Robin, betyg/ });
  const robinPhoto = sheet.getByRole("group", { name: "Robins bild" });
  const robinReview = sheet.locator('[data-review-id="review-v1-robin"]');
  const signpost = sheet.getByRole("button", { name: "Robins omdöme", exact: true });

  // Inget är markerat när sidan öppnas.
  await expect(you).toHaveAttribute("aria-pressed", "false");
  await expect(robin).toHaveAttribute("aria-pressed", "false");
  await expect(robinPhoto).not.toBeInViewport();
  await expectNoOverflow(page);

  await robin.click();
  await expect(robin).toHaveAttribute("aria-pressed", "true");
  await expect(robinPhoto).toBeInViewport({ ratio: 0.99 });
  await expect(robinReview).toHaveAttribute("data-review-highlighted", "true");
  await expect(signpost).toBeVisible();
  expect(await scrollTop(page)).toBe(0);

  await signpost.click();
  await expect(robinReview).toBeInViewport({ ratio: 0.95 });
  await expect(robinReview).toBeFocused();
  await expect(signpost).toHaveCount(0);

  // Samma ansikte igen släcker markeringen.
  await robin.click();
  await expect(robin).toHaveAttribute("aria-pressed", "false");
  await expect(robinReview).not.toHaveAttribute("data-review-highlighted", "true");
});

test("svep i karusellen flyttar markeringen till den vars bild syns", async ({ page }) => {
  const sheet = await openVisit(page, "/matstallen/p3?visit=v2");
  const gallery = sheet.getByRole("region", { name: "Bilder från besöket" });
  const sam = sheet.getByRole("button", { name: /^Sam, betyg/ });
  const kim = sheet.getByRole("button", { name: /^Kim, betyg/ });
  const swipeTo = (index: number) =>
    gallery.evaluate(
      (element, target) =>
        element.scrollTo({ left: element.clientWidth * target, behavior: "smooth" }),
      index,
    );

  await expect(gallery.getByRole("group")).toHaveCount(3);
  await swipeTo(1);
  await expect(sam).toHaveAttribute("aria-pressed", "true");
  await swipeTo(2);
  await expect(kim).toHaveAttribute("aria-pressed", "true");
  await expect(sam).toHaveAttribute("aria-pressed", "false");
  await expect(gallery.getByText("3 av 3", { exact: true })).toBeInViewport();
  expect(await scrollTop(page)).toBe(0);

  // Noor har ingen bild: Noor markeras, men karusellen står kvar.
  await sheet.getByRole("button", { name: /^Noor, betyg/ }).click();
  await expect(sheet.locator('[data-review-id="review-v2-noor"]')).toHaveAttribute(
    "data-review-highlighted",
    "true",
  );
  await expect(gallery.getByText("3 av 3", { exact: true })).toBeInViewport();

  // Tillbaka till Sam: första bilden av två, inte bilden närmast i karusellen.
  await sam.click();
  await expect(gallery.getByText("1 av 3", { exact: true })).toBeInViewport();
  await expect(sam).toHaveAttribute("aria-pressed", "true");

  await sheet.getByRole("button", { name: "Visa allas betyg" }).click();
  await expect(sheet.locator('[data-rating-row][data-highlighted="true"]')).toContainText("Sam");
  await expectNoOverflow(page);
});

test("en gäst visas utan att gå att trycka på, och din tur leder till omdömet", async ({
  page,
}) => {
  const sheet = await openVisit(page, "/matstallen/p3?visit=v2");
  const participants = sheet.getByRole("group", { name: "Deltagare" });
  await expect(participants.getByText("Aya", { exact: true })).toBeVisible();
  await expect(participants.getByText("Gäst", { exact: true })).toBeVisible();
  await expect(participants.getByRole("button", { name: /Aya/ })).toHaveCount(0);

  await participants.getByRole("button", { name: "Din tur att lämna omdöme" }).click();
  await expect(page.getByRole("dialog", { name: "Ditt omdöme" })).toBeVisible();
});

test("utan bilder syns alla sex ansikten direkt i besökskortet", async ({ page }) => {
  const sheet = await openVisit(page, "/besok?visit=v3");
  await expect(sheet.getByRole("region", { name: "Bilder från besöket" })).toHaveCount(0);
  const participants = sheet.getByRole("group", { name: "Deltagare" });
  for (const name of ["Noor", "Sam", "Robin", "Kim", "Lina"]) {
    await expect(participants.getByText(name, { exact: true })).toBeInViewport({ ratio: 0.99 });
  }
  await expect(participants.getByText("Tidigare medlem", { exact: true })).toBeVisible();
  await expectNoOverflow(page);
});

test("reaktionsknappen sitter kvar när en reaktion läggs till och tas bort", async ({ page }) => {
  const sheet = await openVisit(page, "/besok?visit=v2&review=review-v2-kim");
  const kim = sheet.locator('[data-review-id="review-v2-kim"]');
  const react = kim.getByRole("button", { name: "Lägg till reaktion på Kims omdöme" });
  await expect(kim).toBeInViewport({ ratio: 0.95 });
  // Vänta tills sidan har glidit in och scrollat dit länken leder.
  let previous = "";
  await expect
    .poll(async () => {
      const current = JSON.stringify(await react.boundingBox());
      const settled = current === previous;
      previous = current;
      return settled;
    })
    .toBe(true);
  const before = await react.boundingBox();
  // Utan reaktioner tar kommentaren ingen extra rad.
  await expect(kim.locator("[data-review-reactions]")).toHaveCount(0);
  const commentBefore = await kim.getByText(/^Bra kväll/).boundingBox();

  await react.click();
  await page
    .getByRole("group", { name: "Välj reaktion" })
    .getByRole("button", { name: "Hjärta" })
    .click();
  const chip = kim.getByRole("button", { name: /Hjärta: 1 reaktion/ });
  await expect(chip).toContainText("Du");
  expect(await react.boundingBox()).toEqual(before);
  expect(await kim.getByText(/^Bra kväll/).boundingBox()).toEqual(commentBefore);

  await chip.click();
  await page.getByRole("button", { name: "Ta bort din hjärta-reaktion" }).click();
  await expect(chip).toHaveCount(0);
  expect(await react.boundingBox()).toEqual(before);
  expect(await kim.getByText(/^Bra kväll/).boundingBox()).toEqual(commentBefore);
});

test("på egen hand visas dina egna betyg och ingen personlista", async ({ page }) => {
  await openVisit(page, "/besok?visit=v1");
  await page.goto("/matstallen/p1");
  await page.getByRole("button", { name: "Registrera besök" }).click();
  const form = page.getByRole("dialog", { name: "Registrera besök" });
  await continueToReview(form);
  for (const dimension of ["Smak", "Service", "Prisvärdhet", "Atmosfär"]) {
    await form.getByRole("radio", { name: `${dimension}: 4 av 5` }).click();
  }
  await visitComment(form).fill("En stund för mig själv.");
  await saveVisitButton(form).click();
  await finishVisitReceipt(form);
  await page
    .getByRole("link", { name: /Öppna besöket/ })
    .first()
    .click();

  const sheet = page.getByRole("dialog").first();
  await expect(sheet.getByRole("heading", { name: "Ditt betyg" })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Ditt omdöme" })).toBeVisible();
  await expect(sheet.getByText("En stund för mig själv.")).toBeVisible();
  await expect(sheet.getByRole("group", { name: "Deltagare" })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Visa allas betyg" })).toHaveCount(0);
  await expectNoOverflow(page);
});

test("Ett glas har kommentarer men inga betyg", async ({ page }) => {
  await openVisit(page, "/besok?visit=v1");
  await page.goto("/matstallen/p1");
  await page.getByRole("button", { name: "Registrera besök" }).click();
  const form = page.getByRole("dialog", { name: "Registrera besök" });
  await chooseVisitMeal(form, "Ett glas");
  await form.getByRole("button", { name: /Lägg till Robin/ }).click();
  await continueToReview(form);
  await saveVisitButton(form).click();
  await finishVisitReceipt(form);
  await page
    .getByRole("link", { name: /Öppna besöket/ })
    .first()
    .click();

  const sheet = page.getByRole("dialog").first();
  await expect(sheet.getByRole("heading", { name: "Kommentarer" })).toBeVisible();
  await expect(sheet.locator("[data-group-summary]")).toHaveCount(0);
  await expect(sheet.getByText("Din tur", { exact: true })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Lägg till en kommentar" }).click();
  const comment = page.getByRole("dialog").last();
  await visitComment(comment).fill("Fin utsikt.");
  await comment.getByRole("button", { name: "Spara kommentar" }).click();
  await expect(sheet.getByText("Fin utsikt.")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Ändra din kommentar" })).toBeVisible();
  await expectNoOverflow(page);
});

test("telefonens bakåtknapp stänger bilden och frågor, men lämnar besöket öppet", async ({
  page,
}) => {
  await openVisit(page, "/besok?visit=v1");
  const visit = page.getByRole("dialog", { name: "Kardemummaköket" });
  await visit.getByRole("button", { name: /^Öppna bild 1/ }).click();
  const viewer = page.getByRole("dialog", { name: "Bilder från besöket" });
  await viewer.getByRole("button", { name: "Fler alternativ för din bild" }).click();
  await page.getByRole("menuitem", { name: "Ta bort din bild" }).click();
  const deletePhoto = page.getByRole("alertdialog", { name: "Ta bort din bild?" });
  await expect(deletePhoto).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(visit).toBeVisible();

  // En fråga om att radera får aldrig bli kvar och dyka upp på ett annat besök.
  await page.getByRole("button", { name: "Besöksalternativ" }).click();
  await page.getByRole("menuitem", { name: "Radera besöket" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page).toHaveURL(/visit=v1/);
  await expect(visit).toBeVisible();
});

test("en länk till ett raderat besök förklarar varför sidan är tom", async ({ page }) => {
  await page.goto("/exempel");
  await expect(page.getByText(/Exempelgrupp/).first()).toBeVisible();
  await page.goto("/besok?visit=finns-inte");
  await expect(page.getByText(/^Besöket finns inte här\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/besok$/);
});

test("karusellen kommer hela vägen fram även när rörelsen avbryts", async ({ page }) => {
  const sheet = await openVisit(page, "/besok?visit=v1");
  // En mjuk rörelse som stannar på tre fjärdedelar, som när sidan ritas om på vägen.
  await sheet.getByRole("region", { name: "Bilder från besöket" }).evaluate((element) => {
    const scrollTo = element.scrollTo.bind(element) as (options: ScrollToOptions) => void;
    element.style.scrollSnapType = "none";
    element.scrollTo = ((options: ScrollToOptions) =>
      scrollTo(
        options.behavior === "smooth"
          ? { left: (options.left ?? 0) * 0.75, behavior: "auto" }
          : options,
      )) as typeof element.scrollTo;
  });
  await sheet.getByRole("button", { name: /^Robin, betyg/ }).click();
  await expect(sheet.getByRole("group", { name: "Robins bild" })).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.getByRole("button", { name: /^Robin, betyg/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
