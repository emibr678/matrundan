import { type Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "../helpers/test";

function detailPanel(page: Page) {
  return page.getByRole("region", { name: "Ställe att kontrollera" });
}

async function openPlace(page: Page, name: string) {
  await closeMobileDetail(page);
  await page
    .getByRole("region", { name: "Att göra" })
    .getByRole("button", { name: new RegExp(name) })
    .first()
    .click();
  await expect(detailPanel(page).getByRole("heading", { name })).toBeVisible();
}

async function closeMobileDetail(page: Page) {
  const back = page.getByRole("button", { name: "Till listan" });
  if (await back.isVisible()) await back.click();
  await expect(back).toBeHidden();
}

test("arbetslistan visar ett ställe per rad och detaljen är nåbar utan horisontell overflow", async ({
  page,
}) => {
  await page.goto("/platsunderhall?demo=1");

  const todoTab = page.getByRole("tab", { name: /^Att göra/ });
  const historyTab = page.getByRole("tab", { name: "Historik" });
  const detail = detailPanel(page);

  await expect(page.getByRole("heading", { name: "Platsunderhåll" })).toBeVisible();
  await expect(page.getByText("Fiktiv demodata för utveckling")).toBeVisible();
  await expect(
    page.getByText(/Här visas aldrig grupper, medlemmar eller privata kommentarer/),
  ).toBeVisible();
  await expect(todoTab).toHaveAttribute("aria-selected", "true");
  await expect(historyTab).toBeVisible();

  const todo = page.getByRole("region", { name: "Att göra" });
  await expect(todo.getByRole("button", { name: /Kajkanten/ })).toHaveCount(1);
  await expect(todo.getByText("2 rapporter: webbplatsen stämmer inte.")).toBeVisible();
  await expectNoHorizontalOverflow(page, "Platsunderhåll – lista");

  await openPlace(page, "Kajkanten");
  // Rapportörens fritext stannar i gruppen och visas aldrig här.
  await expect(detail.getByText("Länken går till en gammal sida.", { exact: false })).toHaveCount(
    0,
  );
  await expect(detail.getByRole("link", { name: "Öppna i OpenStreetMap" })).toBeVisible();
  // Den aktuella offentliga webbadressen går att se och öppna direkt i ärendet.
  await expect(detail.getByText("Webbplats nu")).toBeVisible();
  await expect(detail.getByRole("link", { name: "https://example.com/gammal" })).toHaveAttribute(
    "href",
    "https://example.com/gammal",
  );
  // Avvikande dagar visas först; de båda hela veckorna ligger bakom en knapp.
  await expect(detail.getByText("Skiljer sig", { exact: true })).toBeVisible();
  const fullWeek = detail.getByText("Visa hela veckan");
  await expect(fullWeek).toBeVisible();
  await expect(detail.getByText("OpenStreetMap", { exact: true })).toBeHidden();
  await fullWeek.click();
  await expect(detail.getByText("OpenStreetMap", { exact: true })).toBeVisible();
  const decide = detail.getByRole("button", { name: "Matrundans uppgift stämmer" });
  await decide.scrollIntoViewIfNeeded();
  await expect(decide).toBeVisible();
  const mobileNav = page.getByRole("navigation", { name: "Huvudmeny" }).last();
  const decideBox = await decide.boundingBox();
  const navBox = await mobileNav.boundingBox();
  expect(decideBox, "Beslutsknappen ska ha en mätbar position").not.toBeNull();
  expect(navBox, "Mobilnavigationen ska ha en mätbar position").not.toBeNull();
  const covered = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest("nav[aria-label='Huvudmeny']") != null,
    [decideBox!.x + decideBox!.width / 2, decideBox!.y + decideBox!.height / 2],
  );
  expect(covered, "Detaljarket ska ligga över mobilnavigationen").toBe(false);
  await expectNoHorizontalOverflow(page, "Platsunderhåll – detalj");
  await decide.click();
  await expect(page.getByText("Matrundans uppgift gäller nu för stället.")).toBeVisible();
  await expect(detail.getByRole("button", { name: "Matrundans uppgift stämmer" })).toHaveCount(0);

  await openPlace(page, "Bistro Malma Kvarn");
  await detail.getByRole("button", { name: "Sök kartträff att koppla" }).click();
  await expect(detail.getByText("Bistro Malma Kvarn & Krog")).toBeVisible();
  await detail.getByRole("button", { name: "Koppla", exact: true }).click();
  const linkDialog = page.getByRole("alertdialog");
  await expect(linkDialog).toContainText("Koppla kartträffen?");
  await expect(linkDialog).toContainText("Besök och gruppdata påverkas inte");
  await linkDialog.getByRole("button", { name: "Avbryt" }).click();
  await expect(linkDialog).toBeHidden();
  await expectNoHorizontalOverflow(page, "Platsunderhåll – kartträff");

  await openPlace(page, "Skärgårdsköket");
  await detail.getByRole("button", { name: "Avstå" }).click();
  await expect(detail.getByText("Varför avstår du?")).toBeVisible();
  await expectNoHorizontalOverflow(page, "Platsunderhåll – avstå");
  await closeMobileDetail(page);

  await historyTab.click();
  await expect(historyTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Hamnkrogen")).toBeVisible();
  await expect(page.getByText(/^Avstått /).first()).toBeVisible();
  await expectNoHorizontalOverflow(page, "Platsunderhåll – historik");
});

test("kopplingen av en kartträff ligger kvar i frågan tills den är klar (#578)", async ({
  page,
}) => {
  await page.goto("/platsunderhall?demo=1");
  const detail = detailPanel(page);
  await openPlace(page, "Bistro Malma Kvarn");
  await detail.getByRole("button", { name: "Sök kartträff att koppla" }).click();
  await detail.getByRole("button", { name: "Koppla", exact: true }).click();

  const linkDialog = page.getByRole("alertdialog", { name: "Koppla kartträffen?" });
  await expect(linkDialog.getByRole("button", { name: "Avbryt" })).toBeFocused();
  await linkDialog.getByRole("button", { name: "Koppla", exact: true }).click();
  await expect(page.getByText("Kartträffen är kopplad till stället.")).toBeVisible();
  await expect(linkDialog).toBeHidden();
  await expect(
    page
      .getByRole("region", { name: "Att göra" })
      .getByRole("button", { name: /Bistro Malma Kvarn/ }),
  ).toHaveCount(0);
});
