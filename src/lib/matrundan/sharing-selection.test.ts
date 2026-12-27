import { describe, expect, test } from "bun:test";
import {
  availableOwnVisits,
  formatMealType,
  formatOwnVisitDate,
  orderShareTargets,
  toggleAllSelection,
  visibleShareTargets,
} from "./sharing-selection";

describe("delningsurval", () => {
  test("väljer alla och rensar när alla redan är valda", () => {
    expect(toggleAllSelection(["a", "b", "b"], [])).toEqual(["a", "b"]);
    expect(toggleAllSelection(["a", "b"], ["b", "a"])).toEqual([]);
    expect(toggleAllSelection([], [])).toEqual([]);
  });

  test("tidigare besök som redan är delade är inte valbara", () => {
    expect(
      availableOwnVisits([
        {
          visitId: "available",
          visitedOn: "2026-07-14",
          mealType: "middag",
          alreadySharedToTarget: false,
        },
        {
          visitId: "shared",
          visitedOn: "2026-07-15",
          mealType: "lunch",
          alreadySharedToTarget: true,
        },
      ]).map((visit) => visit.visitId),
    ).toEqual(["available"]);
  });

  test("formaterar datum och måltid med naturlig svensk copy", () => {
    expect(formatOwnVisitDate("2026-07-14")).toBe("14 juli 2026");
    expect(formatOwnVisitDate("okänt datum")).toBe("okänt datum");
    expect(formatMealType("middag")).toBe("Middag");
    expect(formatMealType("brunch")).toBe("brunch");
  });
});

describe("kvittots grupper (Issue #597)", () => {
  const group = (name: string, placeExistsInGroup = false) => ({
    groupId: name.toLowerCase(),
    name,
    placeExistsInGroup,
  });

  test("grupper där stället finns kommer först, sedan svensk bokstavsordning", () => {
    const ordered = orderShareTargets([
      group("Östermalm"),
      group("Ankorna"),
      group("Kusinerna", true),
      group("Älvsjö"),
      group("Familjen", true),
    ]);
    expect(ordered.map((target) => target.name)).toEqual([
      "Familjen",
      "Kusinerna",
      "Ankorna",
      "Älvsjö",
      "Östermalm",
    ]);
  });

  test("visar alla när högst fyra grupper kan väljas", () => {
    const four = ["A", "B", "C", "D"].map((name) => group(name));
    expect(visibleShareTargets(four, [], false)).toEqual({ visible: four, collapsed: false });
  });

  test("visar tre grupper och alltid de valda när fler kan väljas", () => {
    const seven = ["A", "B", "C", "D", "E", "F", "G"].map((name) => group(name));
    const result = visibleShareTargets(seven, ["f"], false);
    expect(result.collapsed).toBe(true);
    expect(result.visible.map((target) => target.name)).toEqual(["A", "B", "C", "F"]);
    expect(visibleShareTargets(seven, [], true)).toEqual({ visible: seven, collapsed: false });
  });
});
