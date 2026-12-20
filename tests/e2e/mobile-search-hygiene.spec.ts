import { expect, test, type Locator, type Page } from "@playwright/test";

const PLACE_NAME = "Päronträdets Trattoria";

test.setTimeout(60_000);

async function expectInsideViewport(page: Page, locator: Locator, context: string) {
  await expect(locator, `${context}: vyn ska vara synlig`).toBeVisible();
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();

  expect(box, `${context}: vyn ska ha mätbar geometri`).not.toBeNull();
  expect(viewport, `${context}: viewport ska vara känd`).not.toBeNull();
  if (!box || !viewport) return;

  expect(box.x, `${context}: vänsterkant`).toBeGreaterThanOrEqual(-1);
  expect(box.y, `${context}: överkant`).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, `${context}: högerkant`).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height, `${context}: nederkant`).toBeLessThanOrEqual(viewport.height + 1);
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const metrics = await page.evaluate(() => ({
    documentClientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyClientWidth: document.body.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(metrics.documentScrollWidth, `${context}: dokument`).toBeLessThanOrEqual(
    metrics.documentClientWidth,
  );
  expect(metrics.bodyScrollWidth, `${context}: body`).toBeLessThanOrEqual(metrics.bodyClientWidth);
}

function placeSuggestionButton(scope: Locator | Page) {
  return scope.getByRole("button", { name: `Visa information om ${PLACE_NAME}`, exact: true });
}

async function resetPlaceData(page: Page) {
  await page.evaluate(() => {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (
        key?.startsWith("matrundan.place-data-reports.") ||
        key?.startsWith("matrundan.hidden-place-suggestions.")
      ) {
        window.localStorage.removeItem(key);
      }
    }
    for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = window.sessionStorage.key(index);
      if (key?.startsWith("matrundan.hidden-place-suggestions.")) {
        window.sessionStorage.removeItem(key);
      }
    }
  });
}

async function openPlaceSearch(page: Page) {
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const searchDialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  await expect(searchDialog).toBeVisible();
  const searchInput = searchDialog.getByRole("combobox", {
    name: "Sök matställen",
    exact: true,
  });
  await expect(searchInput).toBeVisible();
  await searchInput.fill(PLACE_NAME);
  if ((page.viewportSize()?.width ?? 360) < 1024) {
    await searchDialog.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  } else {
    await searchInput.evaluate((element) => (element as HTMLInputElement).blur());
  }
  await expect(placeSuggestionButton(searchDialog)).toBeVisible();
  return searchDialog;
}

test("sökning och detalj har samma mobila överkant och tillbakapilen bevarar sökningen", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 620 });
  const search = await openPlaceSearch(page);
  const query = search.getByRole("combobox", { name: "Sök matställen", exact: true });
  const area = search.getByRole("button", { name: "Ändra sökområden" });
  const areaText = await area.textContent();
  const searchTop = (await search.boundingBox())!.y;
  await search.evaluate((element) => (element.scrollTop = 120));
  const scrollTop = await search.evaluate((element) => element.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);

  await placeSuggestionButton(search).click();
  const detail = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(detail).toBeVisible();
  expect(Math.abs((await detail.boundingBox())!.y - searchTop)).toBeLessThan(2);
  await expect(detail.getByRole("button", { name: "Tillbaka till sökresultaten" })).toBeVisible();
  await detail.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(search).toBeVisible();
  await expect(query).toHaveValue(PLACE_NAME);
  await expect(area).toHaveText(areaText ?? "");
  await expect
    .poll(() => search.evaluate((element) => element.scrollTop))
    .toBeCloseTo(scrollTop, 0);

  await search.getByRole("button", { name: "Karta", exact: true }).click();
  await expect(search.getByRole("button", { name: "Karta", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await search.getByRole("button", { name: "Lista", exact: true }).click();
  await placeSuggestionButton(search).click();
  await detail.getByLabel("Anteckning till gruppen (valfritt)").fill("Inte sparat");
  await detail.getByRole("button", { name: "Stäng", exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(search).toBeHidden();
  await expect(page.getByRole("heading", { name: "Matställen", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Lägg till matställe" })).toBeVisible();
  await expect(query).toHaveValue("");
});

test("Escape och utanförklick återgår till sökningen medan kryss stänger flödet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 620 });
  const search = await openPlaceSearch(page);
  const detail = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await placeSuggestionButton(search).click();
  await detail.press("Escape");
  await expect(search).toBeVisible();
  await expect(search.getByRole("combobox", { name: "Sök matställen" })).toHaveValue(PLACE_NAME);

  await placeSuggestionButton(search).click();
  await page.mouse.click(1, 300);
  await expect(search).toBeVisible();
  await placeSuggestionButton(search).click();
  await detail.getByRole("button", { name: "Stäng", exact: true }).click();
  await expect(search).toBeHidden();
});

test("sökdialogens överkant och gemensamma fält står stilla mellan fokus och resultat", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const area = dialog.getByRole("button", { name: "Ändra sökområden" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  const results = dialog.getByTestId("place-discovery-results");
  await expect(input).toBeVisible();
  await expect(input).toHaveAccessibleName("Sök matställen");

  const positions = async () => {
    const [shell, searchArea, searchInput] = await Promise.all([
      dialog.boundingBox(),
      area.boundingBox(),
      input.boundingBox(),
    ]);
    expect(shell).not.toBeNull();
    expect(searchArea).not.toBeNull();
    expect(searchInput).not.toBeNull();
    return { shell: shell!, searchArea: searchArea!, searchInput: searchInput! };
  };
  const initial = await positions();
  const expectStable = async (state: string) => {
    const current = await positions();
    expect(
      Math.abs(current.shell.y - initial.shell.y),
      `${state}: dialogens överkant`,
    ).toBeLessThan(2);
    expect(
      Math.abs(current.searchArea.y - initial.searchArea.y),
      `${state}: sökområdet`,
    ).toBeLessThan(2);
    expect(
      Math.abs(current.searchInput.y - initial.searchInput.y),
      `${state}: sökfältet`,
    ).toBeLessThan(2);
    for (const key of ["searchArea", "searchInput"] as const) {
      for (const dimension of ["x", "width", "height"] as const) {
        expect(
          Math.abs(current[key][dimension] - initial[key][dimension]),
          `${state}: ${key} ${dimension}`,
        ).toBeLessThan(2);
      }
    }
  };

  await input.focus();
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");
  await expectStable("fokuserad sökning");
  await input.fill("Pizz");
  await dialog
    .getByRole("group", { name: "Kök och typer" })
    .getByRole("button", { name: /Pizza/ })
    .first()
    .click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expectStable("ny sökning/laddning");
  expect((await results.boundingBox())!.height, "resultatytan under ny sökning").toBeGreaterThan(
    120,
  );
  await expect(dialog.getByRole("heading", { name: "Ställen att lägga till" })).toBeVisible();
  await expectStable("färdiga resultat");
  await expectNoHorizontalOverflow(page, "Sökdialog vid 360 px");

  await input.focus();
  await input.fill("Ra");
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");
  await expect(dialog.getByRole("listbox").getByText("Ramen", { exact: true })).toBeVisible();
  await expectStable("före tangentbord");
  const title = dialog.getByText("Sök matställe", { exact: true });
  const titleBefore = (await title.boundingBox())!;
  const titleFont = await title.evaluate((element) => getComputedStyle(element).fontSize);

  for (const height of [420, 690, 420]) {
    await page.setViewportSize({ width: 360, height });
    await expect(dialog).toHaveAttribute("data-compact-search", String(height <= 480));
    await expectStable(`tangentbordshöjd ${height}`);
    const currentTitle = (await title.boundingBox())!;
    for (const dimension of ["x", "y", "width", "height"] as const) {
      expect(Math.abs(currentTitle[dimension] - titleBefore[dimension])).toBeLessThan(2);
    }
    await expect(title).toHaveCSS("font-size", titleFont);
    await expect(input).toHaveValue("Ra");
    await expectInsideViewport(page, input, "Sökfält vid ändrad tangentbordshöjd");
    await expectInsideViewport(page, dialog, "Dialog vid ändrad tangentbordshöjd");
    await expectInsideViewport(
      page,
      dialog.getByRole("button", { name: /Visa sökresultat/ }),
      "Sökknapp vid ändrad tangentbordshöjd",
    );
    await expectNoHorizontalOverflow(page, "Stabil sökdialog");
  }

  await dialog.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(input).not.toBeFocused();
});

test("huvudknappen för att lägga till ställe är synlig medan innehållet scrollas", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 620 });
  const searchDialog = await openPlaceSearch(page);
  await placeSuggestionButton(searchDialog).click();

  const dialog = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  const back = dialog.getByRole("button", { name: "Tillbaka till sökresultaten" });
  const actions = dialog.getByTestId("pending-place-actions");
  const scrollArea = dialog.getByTestId("pending-place-scroll");
  const addButton = actions.getByRole("button", { name: "Lägg till i gruppen", exact: true });
  await expectInsideViewport(page, addButton, "Spara stället utan att scrolla");
  await expectInsideViewport(page, back, "Tillbakapil i detaljdialogen");
  await expect(actions.getByRole("button")).toHaveCount(1);
  await expectInsideViewport(page, actions, "Fast nederdel");
  await expectNoHorizontalOverflow(page, "Bekräfta matställe");

  const beforeScroll = await actions.boundingBox();
  await scrollArea.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect.poll(() => scrollArea.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  const afterScroll = await actions.boundingBox();
  expect(afterScroll?.y).toBeCloseTo(beforeScroll!.y, 0);
  await expectInsideViewport(page, addButton, "Spara efter scroll");

  const notes = dialog.getByLabel("Anteckning till gruppen (valfritt)");
  await notes.fill("Vi vill testa det här stället tillsammans.");
  await page.setViewportSize({ width: 360, height: 420 });
  await expect(actions).toBeInViewport({ ratio: 1 });
  await expectInsideViewport(page, actions, "Fast nederdel vid kort mobilhöjd");
  await expectInsideViewport(page, addButton, "Spara med tangentbordsstor viewport");
  await expectNoHorizontalOverflow(page, "Bekräfta matställe vid kort mobilhöjd");

  await addButton.click();
  await expect(dialog).toBeHidden();
  await expect(searchDialog).toBeVisible();
});

test("bekräftelsedialogens handlingar förblir synliga även på desktop med långt innehåll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const searchDialog = await openPlaceSearch(page);
  await placeSuggestionButton(searchDialog).click();

  const dialog = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  const actions = dialog.getByTestId("pending-place-actions");
  const scrollArea = dialog.getByTestId("pending-place-scroll");
  const addButton = actions.getByRole("button", { name: "Lägg till i gruppen", exact: true });

  await expectInsideViewport(page, dialog, "Desktopdialog");
  await expectInsideViewport(page, addButton, "Desktopknapp utan scroll");
  await expectNoHorizontalOverflow(page, "Bekräfta ställe desktop");
  await dialog
    .getByLabel("Anteckning till gruppen (valfritt)")
    .fill("Ett längre gruppminne. ".repeat(60));

  // Keep the desktop layout (>1024 px) but reduce height to force inner scrolling.
  await page.setViewportSize({ width: 1280, height: 500 });
  await scrollArea.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  // Efter en viewportändring kan dialogens centrerings-/öppningsanimation
  // fortfarande vara i rörelse. Vänta på full synlighet utan att lätta på gränsen.
  await expect(actions).toBeInViewport({ ratio: 1 });
  await expectInsideViewport(page, actions, "Fast desktopnederdel vid kort höjd");
  await expectInsideViewport(page, addButton, "Desktopknapp efter scroll");
  await expectNoHorizontalOverflow(page, "Bekräfta ställe kort desktop");
  await dialog.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(dialog).toBeHidden();
  await expect(searchDialog).toBeVisible();
});

test("mobilväljare och Typ av upplevelse-hjälp stannar inom en kort 360 px-vy", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 520 });
  const searchDialog = await openPlaceSearch(page);
  const candidate = placeSuggestionButton(searchDialog);

  await expect(candidate.locator('[data-slot="place-identity-mark"]')).toHaveCount(0);
  await expect(
    searchDialog.getByRole("link", { name: `Öppna webbplatsen för ${PLACE_NAME}` }),
  ).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Kompakt sökresultat");

  await candidate.focus();
  await page.keyboard.press("Enter");
  const detailsDialog = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(detailsDialog).toBeVisible();
  await expect(
    detailsDialog
      .getByTestId("pending-place-identity-grid")
      .locator('[data-slot="place-identity-mark"]'),
  ).toHaveAttribute("data-size", "detail");
  await expect(detailsDialog.getByTestId("pending-place-practical-info")).toBeVisible();
  await expect(detailsDialog.getByText("Webbplats ej angiven", { exact: true })).toBeVisible();
  await expect(detailsDialog.getByText("Ej angivna", { exact: true })).toBeVisible();
  await expect(
    detailsDialog.getByRole("link", { name: `Öppna ${PLACE_NAME} i Google Maps` }),
  ).toBeVisible();
  await expect(
    detailsDialog.getByRole("button", { name: "Föreslå som nästa stopp", exact: true }),
  ).toHaveCount(0);
  await expect(
    detailsDialog.getByRole("button", { name: "Registrera besök", exact: true }),
  ).toHaveCount(0);
  await expect(
    detailsDialog.getByRole("button", { name: /Har stället stängt eller är något fel\?/ }),
  ).toBeVisible();
  await expect(
    detailsDialog.getByText("Valfritt – kan fyllas i efter ett besök.", { exact: true }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page, "Sökträffens detaljdialog");

  const foodTagTrigger = detailsDialog.getByRole("combobox", {
    name: "Kök och inriktning (valfritt)",
  });
  await expect(foodTagTrigger).toContainText("2 valda");
  await foodTagTrigger.click();

  const foodTagDialog = page.getByTestId("food-tag-mobile-dialog");
  await expectInsideViewport(page, foodTagDialog, "Kök och inriktning vid normal mobilhöjd");

  const searchInput = foodTagDialog.getByPlaceholder("Sök kök eller inriktning…");
  await searchInput.focus();
  await page.setViewportSize({ width: 360, height: 420 });
  await expectInsideViewport(page, foodTagDialog, "Kök och inriktning efter minskad viewport");

  await searchInput.fill("japanskt");
  await searchInput.evaluate((element) => (element as HTMLInputElement).blur());
  await expect(foodTagDialog).toBeVisible();
  await foodTagDialog.getByRole("option", { name: "Japanskt" }).click();
  await foodTagDialog.getByRole("button", { name: "Klar", exact: true }).click();

  await page.setViewportSize({ width: 360, height: 520 });
  await expect(detailsDialog).toBeVisible();
  await expect(foodTagTrigger).toContainText("3 valda");

  await detailsDialog.getByRole("button", { name: "Så fungerar Typ av upplevelse" }).click();
  const guideDialog = page.getByRole("dialog", { name: "Typ av upplevelse" });
  await expectInsideViewport(page, guideDialog, "Typ av upplevelse-hjälpen");
  await expectNoHorizontalOverflow(page, "Typ av upplevelse-hjälpen");
  await guideDialog.getByRole("button", { name: "Stäng", exact: true }).first().click();
  await expect(guideDialog).toBeHidden();
});

test("mobil sökförslag flyttar inte listan och gamla träffar visas inte för ny text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  const dialog = await openPlaceSearch(page);
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  const heading = dialog.getByRole("heading", { name: "Ställen att lägga till" }).first();
  await input.focus();
  // An explicit search mode must survive keyboard dismissal and viewport resizing.
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  const listbox = dialog.getByRole("listbox");
  await expect(listbox).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ändra sökområden" })).toBeVisible();
  await expect(heading).toBeHidden();
  await expect(listbox.getByText(PLACE_NAME, { exact: true })).toBeVisible();
  await expect(listbox.getByRole("group", { name: "Matställen" })).toBeVisible();
  expect(await listbox.getByRole("option").count()).toBeLessThanOrEqual(5);
  await expectNoHorizontalOverflow(page, "Fokuserad sökyta");

  await page.setViewportSize({ width: 360, height: 420 });
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  await expectInsideViewport(page, dialog, "Hel sökyta vid simulerat mobilt tangentbord");
  await expectInsideViewport(page, input, "Sökfält ovanför tangentbord");
  await expectInsideViewport(page, listbox, "Scrollbara förslag ovanför tangentbord");
  await input.evaluate((element) => (element as HTMLInputElement).blur());
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  await expect(listbox).toBeVisible();
  await page.setViewportSize({ width: 360, height: 690 });
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  await dialog.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  await expect(dialog).toHaveAttribute("data-search-mode", "normal");
  await expect(listbox).toHaveCount(0);
  await expect(heading).toBeVisible();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expectInsideViewport(page, dialog, "Återgång till Matrundans vanliga dialog");

  await input.fill("Totalt osannolikt påhittat namn");
  await expect(listbox.getByText(PLACE_NAME, { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  await expect(dialog).toHaveAttribute("data-search-mode", "normal");
  await expectNoHorizontalOverflow(page, "Sökförslag och nedfällt tangentbord");
});

test("fokuserade mobila förslag är korta med väg till hela resultatlistan", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill("restaurang");
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");

  const listbox = dialog.getByRole("listbox", { name: "Förslag på kök, typer och matställen" });
  await expect(listbox).toBeVisible();
  await expect.poll(() => listbox.getByRole("option").count()).toBeGreaterThan(1);
  expect(await listbox.getByRole("option").count()).toBeLessThanOrEqual(3);
  await expect(dialog.getByRole("button", { name: /Visa sökresultat/ })).toBeVisible();
  await expectInsideViewport(page, listbox, "Korta mobila förslag");

  await page.setViewportSize({ width: 360, height: 420 });
  await expectInsideViewport(page, input, "Sökfält vid litet synligt viewport");
  await expectInsideViewport(page, listbox, "Förslagslista vid litet synligt viewport");
  await expect(dialog).toHaveAttribute("data-compact-search", "true");
  await expect(listbox.getByRole("option").nth(1)).toBeInViewport({ ratio: 1 });
  await expect(
    dialog.getByRole("button", { name: "Lägg till ett ställe som saknas", exact: true }),
  ).toHaveCount(0);
  await expectInsideViewport(
    page,
    dialog.getByRole("button", { name: /Visa sökresultat/ }),
    "Sökresultat vid kategorisökning",
  );
  await page.screenshot({ path: "visual-review/issue-510-category-compact.png" });
  await dialog.getByRole("button", { name: /Visa sökresultat/ }).click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(input).toHaveValue("restaurang");
  await expect(dialog.getByRole("heading", { name: "Ställen att lägga till" })).toBeVisible();
});

test("efter detaljdialog och rensad sökning kan användaren återgå till området och kartan (#491)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill(PLACE_NAME);
  await dialog
    .getByRole("listbox")
    .getByRole("option")
    .filter({ hasText: PLACE_NAME })
    .first()
    .click();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details).toBeVisible();
  await details.getByRole("button", { name: "Tillbaka till sökresultaten" }).click();
  await expect(dialog).toBeVisible();

  await input.fill("");
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");
  await expect(dialog.getByRole("button", { name: "Visa ställen i området" })).toBeVisible();
  await dialog.getByRole("button", { name: "Visa ställen i området" }).click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(dialog.getByText("Söker…", { exact: true })).toBeHidden({ timeout: 15_000 });
  await expect(dialog.getByRole("button", { name: "Lista", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Karta", exact: true }).click();
  await expect(dialog.getByText(/Visar .* ställen på kartan/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "Rensad sökning och karta efter dialog");
});

test("samma ställe behåller detaljidentiteten före och efter tillägg på desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  const searchDialog = await openPlaceSearch(page);

  await placeSuggestionButton(searchDialog).click();
  const pendingDialog = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  const pendingMark = pendingDialog
    .getByTestId("pending-place-identity-grid")
    .locator('[data-slot="place-identity-mark"]');
  await expect(pendingMark).toHaveAttribute("data-size", "detail");
  const pendingSymbol = await pendingMark.textContent();
  await expect(pendingDialog.getByTestId("pending-place-practical-info")).toBeVisible();

  await pendingDialog.getByRole("button", { name: "Lägg till i gruppen", exact: true }).click();
  await expect(pendingDialog).toBeHidden();
  await searchDialog.getByRole("button", { name: "Klar", exact: true }).click();

  const placeLink = page.getByRole("link", { name: new RegExp(PLACE_NAME) }).first();
  await expect(placeLink).toBeVisible();
  await placeLink.click();

  await expect(page.getByRole("heading", { name: PLACE_NAME, level: 1 })).toBeVisible();
  const savedMark = page
    .getByTestId("place-identity-grid")
    .locator('[data-slot="place-identity-mark"]');
  await expect(savedMark).toHaveAttribute("data-size", "detail");
  expect(await savedMark.textContent()).toBe(pendingSymbol);
  await expect(page.getByTestId("place-practical-info")).toBeVisible();
  await expect(page.getByRole("button", { name: "Föreslå som nästa stopp" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Tillagd platsdetalj på desktop");
});

test("en felaktig demoträff kan rapporteras, döljas och granskas utan overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 620 });
  await page.goto("/matstallen?demo=1");
  await resetPlaceData(page);
  const searchDialog = await openPlaceSearch(page);

  await placeSuggestionButton(searchDialog).click();
  const detailsDialog = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await detailsDialog
    .getByRole("button", { name: /Har stället stängt eller är något fel\?/ })
    .click();

  const issueDialog = page.getByRole("dialog", {
    name: "Har stället stängt eller är något fel?",
  });
  await issueDialog.getByRole("button", { name: /Rapportera felaktiga uppgifter/ }).click();

  const reportDialog = page.getByRole("dialog", { name: "Rapportera felaktiga uppgifter" });
  await expect(
    reportDialog.getByText(/Matrundans platsunderhåll får veta vilket ställe/),
  ).toBeVisible();
  await expect(reportDialog.getByText(/Din beskrivning stannar i gruppen/)).toBeVisible();
  await expect(reportDialog.getByLabel("Dölj även träffen för gruppen")).toBeChecked();
  await reportDialog
    .getByLabel("Vad har du sett?")
    .fill("Skylten visar att restaurangen har stängt permanent och lokalen står tom.");
  await expectNoHorizontalOverflow(page, "Rapport om sökträff");
  await reportDialog.getByRole("button", { name: "Skicka rapport" }).click();

  await expect(detailsDialog).toBeHidden();
  await expect(placeSuggestionButton(searchDialog)).toHaveCount(0);
  await searchDialog.getByRole("button", { name: "Klar", exact: true }).click();

  await page.goto("/gruppen?demo=1");
  await page.getByRole("button", { name: "Gruppinställningar" }).click();
  const settings = page.getByRole("dialog", { name: "Gruppinställningar" });
  await settings.getByRole("button", { name: /Matställen/, exact: false }).click();
  const maintenance = page.getByRole("dialog", { name: "Matställen" });
  const hiddenHeading = maintenance.getByRole("heading", { name: "Dolda sökträffar" });
  const hiddenSection = hiddenHeading.locator("..");
  await expect(hiddenSection.getByText(PLACE_NAME)).toBeVisible();
  await hiddenSection
    .getByRole("button", { name: `Öppna den dolda sökträffen ${PLACE_NAME}` })
    .click();

  const hiddenDialog = page.getByRole("dialog", { name: PLACE_NAME });
  await expect(hiddenDialog.getByText(/Dold för den här gruppen/)).toBeVisible();
  await expect(
    hiddenDialog.getByRole("link", { name: `Öppna ${PLACE_NAME} i Google Maps` }),
  ).toBeVisible();
  await expect(
    hiddenDialog.getByRole("button", { name: "Rapportera felaktig uppgift" }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page, "Dold sökträff");
  await hiddenDialog.getByRole("button", { name: "Stäng", exact: true }).first().click();

  await expect(maintenance.getByRole("region", { name: "Rapporterade fel" })).toHaveCount(0);

  await hiddenSection.getByRole("button", { name: "Återställ", exact: true }).click();
  await expect(hiddenSection.getByText(PLACE_NAME)).toHaveCount(0);

  await page.goto("/rapporterade-fel?demo=1");
  await expect(
    page.getByText("Den tidigare gruppspecifika arbetskön används inte längre."),
  ).toBeVisible();
  await expect(page.getByText(/handläggningen sker centralt i Platsunderhåll/)).toBeVisible();

  await openPlaceSearch(page);
  await expect(placeSuggestionButton(page)).toBeVisible();
});

test("mobil sökträff väljs med touch utan oavsiktlig Google Maps-navigering", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 620 });
  const dialog = await openPlaceSearch(page);
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.focus();
  const listbox = dialog.getByRole("listbox", { name: "Förslag på kök, typer och matställen" });
  await expect(listbox).toBeVisible();
  await expect(dialog.getByPlaceholder("Lägg till område eller adress")).toBeHidden();
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  await expectNoHorizontalOverflow(page, "Sökning med öppet tangentbord");
  const unexpectedPopups: Page[] = [];
  page.on("popup", (popup) => unexpectedPopups.push(popup));
  await listbox.getByRole("button", { name: /Päronträdets Trattoria Restaurang/ }).tap();
  const details = page.getByRole("dialog", { name: "Lägg till i gruppen" });
  await expect(details).toBeVisible();
  await expect(
    details.getByRole("link", { name: `Öppna ${PLACE_NAME} i Google Maps` }),
  ).toBeVisible();
  await page.waitForTimeout(200);
  expect(unexpectedPopups, "Touch på förslag får inte aktivera Google Maps-länken").toHaveLength(0);
  await expect(page).toHaveURL(/\/matstallen/);
});

test("manuell genväg är nåbar med touch ovanför simulerat tangentbord (#510)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const search = await openPlaceSearch(page);
  const input = search.getByRole("combobox", { name: "Sök matställen" });
  const area = search.getByRole("button", { name: "Ändra sökområden" });
  const areaText = await area.textContent();
  await search.getByRole("button", { name: "Karta", exact: true }).click();
  await input.focus();
  await page.setViewportSize({ width: 360, height: 420 });
  const shortcut = search.getByRole("button", { name: "Lägg till ett ställe som saknas" });
  await expect(search.getByRole("listbox").getByText(PLACE_NAME, { exact: true })).toBeVisible();
  await expect(
    search
      .getByRole("listbox")
      .getByRole("option")
      .filter({ has: page.getByText(PLACE_NAME, { exact: true }) }),
  ).toBeInViewport({ ratio: 1 });
  await expect(shortcut).toHaveCount(1);
  await expectInsideViewport(page, shortcut, "Manuell genväg med sökförslag");
  await expectInsideViewport(
    page,
    search.getByRole("button", { name: /Visa sökresultat/ }),
    "Sökresultat med sökförslag",
  );
  await expectNoHorizontalOverflow(page, "Sökförslag och manuell genväg");
  await page.screenshot({ path: "visual-review/issue-510-focused-mobile.png" });
  await shortcut.tap();

  const manual = page.getByRole("dialog", { name: "Lägg till manuellt" });
  const back = manual.getByRole("button", { name: "Tillbaka till sök" });
  await expect(back).toBeFocused();
  await expect(manual.getByLabel("Namn", { exact: true })).toHaveValue(PLACE_NAME);
  await manual.getByLabel("Namn", { exact: true }).fill("Ett eget utkast");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({ path: "visual-review/issue-510-manual-mobile.png" });
  await back.click();
  await expect(input).toHaveValue(PLACE_NAME);
  await expect(input).toBeFocused();
  await expect(area).toHaveText(areaText ?? "");
  await expect(shortcut).toHaveCount(1);
  await search.getByRole("button", { name: /Visa sökresultat/ }).click();
  await expect(search.getByRole("button", { name: "Karta", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await shortcut.click();
  await expect(manual.getByLabel("Namn", { exact: true })).toHaveValue("Ett eget utkast");
});

test("manuell genväg visar snabbförslagens tomläge och fungerar med tangentbord på desktop (#510)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const search = await openPlaceSearch(page);
  const input = search.getByRole("combobox", { name: "Sök matställen" });
  const list = search.getByRole("listbox", { name: "Förslag på kök, typer och matställen" });
  const shortcut = search.getByRole("button", { name: "Lägg till ett ställe som saknas" });

  await input.fill("Q");
  await expect(list).toHaveCount(0);
  await input.fill("Qx");
  await expect(list).toBeVisible();
  await expect(shortcut).toHaveCount(1);
  await input.fill("Qxqqxyz");
  await expect(list.getByText("Inga förslag medan du skriver")).toBeVisible();
  await expect(shortcut).toHaveCount(1);
  await page.screenshot({ path: "visual-review/issue-510-focused-desktop.png" });
  await input.press("Tab"); // Rensa sökning.
  await page.keyboard.press("Tab");
  await expect(shortcut).toBeFocused();
  await page.keyboard.press("Enter");
  const manual = page.getByRole("dialog", { name: "Lägg till manuellt" });
  await expect(manual.getByLabel("Namn", { exact: true })).toHaveValue("Qxqqxyz");
  await expectNoHorizontalOverflow(page, "Manuell registrering på desktop");
  await page.screenshot({ path: "visual-review/issue-510-manual-desktop.png" });
  await manual.getByRole("button", { name: "Tillbaka till sök" }).press("Enter");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Qxqqxyz");
});

test("mobil inriktningsval leder till full resultatlista med synligt filter", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await input.fill("Italien");
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  const listbox = dialog.getByRole("listbox");
  const cuisine = listbox.getByRole("button", { name: /Italienskt/ });
  await expect(cuisine).toBeVisible();
  await cuisine.click();
  await expect(input).toHaveValue("");
  await expect(dialog).toHaveAttribute("data-search-mode", "normal");
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Kök:");
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Italienskt");
  await expect(dialog.getByRole("button", { name: "Tillbaka till resultaten" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Valt kök i resultatlistan");
  // Wait for a user-visible stable state instead of a private diagnostic attribute.
  await expect(dialog.getByText("Söker…", { exact: true })).toBeHidden({ timeout: 20_000 });
  const fs = await import("node:fs/promises");
  await fs.mkdir("visual-review", { recursive: true });
  await page.screenshot({
    path: `visual-review/issue-465-selected-cuisine-${test.info().project.name}.png`,
  });
  await expectInsideViewport(page, dialog, "Resultatdialog efter inriktningsval");
  await expectNoHorizontalOverflow(page, "Normal dialog med lång resultatlista");
});

test("sökområden är ett direktverkande filter med synlig återgång på 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 690 });
  const dialog = await openPlaceSearch(page);
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await input.fill("Pelikan");
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");

  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(dialog.locator("[data-search-area-editing]")).toHaveAttribute(
    "data-search-area-editing",
    "true",
  );
  await expect(input).toBeHidden();
  // Dolda kontroller försvinner korrekt ur tillgänglighetsträdet men värdet bevaras.
  await expect(dialog.locator("#place-query")).toHaveValue("Pelikan");
  await expect(dialog.getByRole("heading", { name: "Ställen att lägga till" })).toBeHidden();
  await expect(dialog.getByRole("listbox")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Lägg till sökområde" })).toBeVisible();
  await expect(dialog.getByPlaceholder("Sök ort, område eller adress")).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Klar", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("region", { name: "Valda områden" })).toBeVisible();
  await expect(dialog.getByText("Sökradie", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/^Runt /)).toBeVisible();

  await dialog.getByRole("combobox", { name: "Avstånd runt adresser och platser" }).click();
  await page.getByRole("option", { name: "2 km" }).click();
  await expect(dialog.getByText(/Ort utan verifierad gräns/)).toHaveCount(0);
  const areaEditor = dialog.locator("#mobile-search-area-editor");
  await expect(areaEditor).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Dölj sökområden" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  // Avståndet verkställs direkt. Visa resultat navigerar tillbaka utan att spara på nytt.
  await expect(dialog.getByRole("button", { name: "Visa resultat", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Visa resultat", exact: true }).click();
  await expect(dialog.locator("[data-search-area-editing]")).toHaveAttribute(
    "data-search-area-editing",
    "false",
  );
  await expect(dialog.getByRole("combobox", { name: "Ändra sökradie, 2 km" })).toContainText(
    "2 km",
  );
  await expect(input).toHaveValue("Pelikan");

  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  const addAreaButton = dialog.getByRole("button", { name: "Lägg till sökområde" });
  // One real touch must activate the action, not just move focus to the button.
  await addAreaButton.tap();
  const areaInput = dialog.getByRole("combobox", { name: "Lägg till område eller adress" });
  await expect(areaInput).toBeFocused();
  await expect(addAreaButton).toHaveCount(0);
  await areaInput.fill("Enskede");
  await page.setViewportSize({ width: 360, height: 420 });
  await expectInsideViewport(page, areaInput, "Områdessökfält med tangentbord");
  await expect(dialog.getByRole("heading", { name: "Ställen att lägga till" })).toBeHidden();
  // Redigeringsläget har en enda tydlig utgång även med simulerat mobilt tangentbord.
  await expect(input).toBeHidden();
  await dialog.getByRole("button", { name: "Visa resultat", exact: true }).click();
  await expect(dialog.locator("[data-search-area-editing]")).toHaveAttribute(
    "data-search-area-editing",
    "false",
  );
  await expect(areaEditor).toBeHidden();
  await expect(input).toBeVisible();
  await expect(input).toHaveValue("Pelikan");
  await input.focus();
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");
  await expectInsideViewport(page, input, "Sökfält efter utfällt sökområde");
  await expectInsideViewport(page, dialog.getByRole("listbox"), "Förslag efter områdesbyte");
  await expectNoHorizontalOverflow(page, "Sökning efter direktverkande sökområdesfilter");
});

test("Pizza och valt kartläge behålls när område och radie justeras (#491)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 690 });
  const dialog = await openPlaceSearch(page);
  const search = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await search.fill("Pizz");
  await dialog
    .getByRole("listbox")
    .getByRole("group", { name: "Kök och typer" })
    .getByRole("option")
    .filter({ hasText: "Pizza" })
    .click();
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Pizza");
  await dialog.getByRole("button", { name: "Karta", exact: true }).click();
  await expect(dialog.getByText(/Visar .* ställen på kartan/)).toBeVisible();

  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  await expect(dialog.locator("[data-search-area-editing]")).toHaveAttribute(
    "data-search-area-editing",
    "true",
  );
  await expect(dialog.getByText("Inriktning:", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Pizza", { exact: true })).toBeVisible();
  await expect(search).toBeHidden();
  await dialog.getByRole("combobox", { name: "Avstånd runt adresser och platser" }).click();
  await page.getByRole("option", { name: "2 km" }).click();
  await dialog.getByRole("button", { name: "Visa resultat", exact: true }).click();

  await expect(dialog.locator("[data-search-area-editing]")).toHaveAttribute(
    "data-search-area-editing",
    "false",
  );
  await expect(dialog.getByRole("combobox", { name: "Ändra sökradie, 2 km" })).toContainText(
    "2 km",
  );
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Pizza");
  await expect(dialog.getByText(/Visar .* ställen på kartan/)).toBeVisible();
  await expectNoHorizontalOverflow(page, "Pizza och karta efter ändrat sökområde");
  await dialog.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Pizza");
  await expectNoHorizontalOverflow(page, "Pizza och lista efter ändrat sökområde");
});

test("utan valda områden kan man välja nytt men inte visa tomma resultat (#491)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  const dialog = await openPlaceSearch(page);
  await dialog.getByRole("button", { name: "Ändra sökområden" }).click();
  const remove = dialog.getByRole("button", { name: /Ta bort .* från sökningen/ });
  while (await remove.count()) {
    await remove.first().click();
  }
  await expect(dialog.getByText("Välj minst ett område eller en plats.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Visa resultat", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Lägg till sökområde" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "Områdesval utan valda områden");
});

test("oförändrad sökning bevarar scroll medan ny radie återgår till start (#491)", async ({
  page,
}) => {
  // The compact result cards may fit at 690px. Exercise real scrollable content
  // on a short viewport instead of assuming that a short result list overflows.
  await page.setViewportSize({ width: 360, height: 420 });
  const dialog = await openPlaceSearch(page);
  const area = dialog.getByRole("button", { name: "Ändra sökområden" });
  const show = dialog.getByRole("button", { name: "Visa resultat", exact: true });
  await expect
    .poll(() => dialog.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(0);
  await dialog.evaluate((element) => {
    element.scrollTop = 200;
  });
  const topBefore = await dialog.evaluate((element) => element.scrollTop);
  expect(topBefore).toBeGreaterThan(0);

  // Klick direkt på kontrollen utan Playwrights automatiska scrollning till viewport.
  await area.evaluate((element: HTMLButtonElement) => element.click());
  await expect(show).toBeVisible();
  await show.evaluate((element: HTMLButtonElement) => element.click());
  await expect
    .poll(async () => Math.abs((await dialog.evaluate((element) => element.scrollTop)) - topBefore))
    .toBeLessThan(2);

  await dialog.evaluate((element) => {
    element.scrollTop = 200;
  });
  await area.evaluate((element: HTMLButtonElement) => element.click());
  await dialog.getByRole("combobox", { name: "Avstånd runt adresser och platser" }).click();
  await page.getByRole("option", { name: "2 km" }).click();
  await show.click();
  await expect.poll(() => dialog.evaluate((element) => element.scrollTop)).toBe(0);
  await expectNoHorizontalOverflow(page, "Återgång till början efter ändrad radie");
});

test("ursprunglig dialog på mobil är kompakt och fokuserad sökning öppnas först vid tryck", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(dialog.getByRole("heading", { name: "Lägg till matställe" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ändra sökområden" })).toBeVisible();
  await expectInsideViewport(page, dialog, "Vanlig dialog före sökning");
  const browseCorner = await dialog.evaluate(
    (element) => getComputedStyle(element).borderTopLeftRadius,
  );
  expect(browseCorner).not.toBe("0px");
  await expectNoHorizontalOverflow(page, "Vanlig dialog");

  await input.focus();
  await expect(dialog).toHaveAttribute("data-search-shell", "focused");
  expect(await dialog.evaluate((element) => getComputedStyle(element).borderTopLeftRadius)).toBe(
    browseCorner,
  );
  await expect(dialog.getByRole("button", { name: "Tillbaka till resultaten" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Visa ställen i området" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Ställen att lägga till" })).toBeHidden();
  await expectInsideViewport(page, input, "Fokuserat sökfält");

  await page.setViewportSize({ width: 360, height: 420 });
  await expectInsideViewport(page, dialog, "Sökning ovanför tangentbord");
  await dialog.getByRole("button", { name: "Tillbaka till resultaten" }).click();
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expectNoHorizontalOverflow(page, "Återgång från sökning");
});

test("valt kök är ett riktigt filter med återgång till full lista, inte autofyll (#465)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 690 });
  await page.goto("/matstallen?demo=1");
  await page.getByRole("button", { name: "Lägg till ställe", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till matställe" });
  const input = dialog.getByRole("combobox", { name: "Sök matställen", exact: true });

  await input.fill("Pizz");
  const kitchen = dialog.getByRole("listbox").getByRole("group", { name: "Kök och typer" });
  const pizza = kitchen.getByRole("option").filter({ hasText: "Pizza" });
  await expect(pizza).toBeVisible();
  await pizza.click();

  await expect(dialog).toHaveAttribute("data-search-mode", "normal");
  await expect(dialog).toHaveAttribute("data-search-shell", "browse");
  await expect(input).toHaveValue("");
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Inriktning:");
  await expect(dialog.getByTestId("active-place-search-filter")).toContainText("Pizza");
  await expect(dialog.getByRole("listbox")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "Filterval till full lista");

  await dialog.getByRole("button", { name: "Ta bort filtret Pizza" }).click();
  await expect(dialog.getByTestId("active-place-search-filter")).toHaveCount(0);
  await expect(input).toHaveValue("");

  // The identical full word remains a typed name, not an implicit filter.
  await input.fill("Pizza");
  await expect(dialog).toHaveAttribute("data-search-mode", "expanded");
  await expect(dialog.getByTestId("active-place-search-filter")).toHaveCount(0);
  await expect(
    dialog
      .getByRole("listbox")
      .getByRole("group", { name: "Kök och typer" })
      .getByRole("option")
      .filter({ hasText: "Pizza" }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page, "Exakt namn utan automatiskt inriktningsfilter");
});
