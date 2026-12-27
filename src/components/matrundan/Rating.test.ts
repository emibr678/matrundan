import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RatingStars } from "./Rating";

// Härledda betyg har decimaler. Stjärnorna fylls efter det exakta värdet och
// avrundas inte till hela stjärnor.
function fills(value: number): string[] {
  const markup = renderToStaticMarkup(createElement(RatingStars, { value }));
  const stars = markup.split('<span class="relative block shrink-0"').slice(1);
  return stars.map((star) => star.match(/overflow-hidden" style="width:([^"]+)"/)?.[1] ?? "0%");
}

describe("stjärnbetyg", () => {
  test("ett decimalbetyg fyller den sista stjärnan delvis", () => {
    expect(fills(3.25)).toEqual(["100%", "100%", "100%", "25%", "0%"]);
    expect(fills(4.5)).toEqual(["100%", "100%", "100%", "100%", "50%"]);
  });

  test("ett helt betyg fyller hela stjärnor", () => {
    expect(fills(4)).toEqual(["100%", "100%", "100%", "100%", "0%"]);
  });

  test("utan betyg visas inga stjärnor", () => {
    expect(renderToStaticMarkup(createElement(RatingStars, { value: 0 }))).toBe("");
  });
});
