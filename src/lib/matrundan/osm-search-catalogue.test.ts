import { describe, expect, test } from "bun:test";
import { MAIN_SEARCH_CONCEPTS } from "./search-catalogue";
import { osmSearchCriteria } from "./osm-search-catalogue";

describe("OSM search catalogue contract (#512 H3)", () => {
  test("all 38 main choices have a non-empty source predicate", () => {
    expect(MAIN_SEARCH_CONCEPTS).toHaveLength(38);
    for (const concept of MAIN_SEARCH_CONCEPTS) {
      const criteria = osmSearchCriteria(concept.id, "direct");
      expect(criteria).toHaveLength(1);
      expect(criteria[0].conceptId).toBe(concept.id);
      expect(
        criteria[0].cuisineTokens.length +
          criteria[0].amenities.length +
          criteria[0].shops.length +
          Number(Boolean(criteria[0].dietOnly)),
      ).toBeGreaterThan(0);
    }
  });

  test("types use the actual indexed amenity/shop tags, not guessed cuisines", () => {
    expect(osmSearchCriteria("category:restaurang", "direct")[0].amenities).toEqual([
      "restaurant",
    ]);
    expect(osmSearchCriteria("category:café", "direct")[0].amenities).toEqual(["cafe"]);
    expect(osmSearchCriteria("category:bageri", "direct")[0].shops).toEqual(["bakery"]);
    expect(osmSearchCriteria("category:snabbmat", "direct")[0].amenities).toEqual(["fast_food"]);
    expect(osmSearchCriteria("category:pub", "direct")[0].amenities).toEqual([
      "pub",
      "bar",
      "biergarten",
    ]);
    const fika = osmSearchCriteria("specialty:fika", "direct")[0];
    expect(fika.amenities).toEqual(["cafe"]);
    expect(fika.shops).toEqual(["bakery"]);
  });

  test("diet-only predicates require explicit profile tags, not cuisine guesses", () => {
    for (const profile of ["vegetarian", "vegan"] as const) {
      expect(osmSearchCriteria("search:" + profile + "-only", "direct")).toEqual([
        {
          conceptId: "search:" + profile + "-only",
          cuisineTokens: [],
          amenities: [],
          shops: [],
          dietOnly: profile,
        },
      ]);
    }
  });

  test("strong relations stay directional and keep actual related concept IDs", () => {
    expect(osmSearchCriteria("specialty:pasta", "related").map((item) => item.conceptId)).toEqual([
      "cuisine:italian",
    ]);
    expect(osmSearchCriteria("specialty:falafel", "related").map((item) => item.conceptId)).toEqual([
      "search:libanesiskt",
    ]);
    expect(osmSearchCriteria("cuisine:japanese", "related").map((item) => item.conceptId)).toEqual([
      "specialty:sushi",
      "specialty:ramen",
    ]);
    expect(osmSearchCriteria("specialty:ramen", "related")).toEqual([]);
    expect(osmSearchCriteria("unknown", "direct")).toEqual([]);
    expect(osmSearchCriteria("unknown", "related")).toEqual([]);
  });

  test("preserves non-ASCII tokens from the shared catalogue", () => {
    expect(osmSearchCriteria("search:smorgasar", "direct")[0].cuisineTokens).toContain("smörgåsar");
  });
});
