import { describe, expect, test } from "bun:test";

import { DEMO_TODO_ITEMS } from "./place-maintenance-demo";
import { groupMaintenanceItems, nextGroupKey, osmEditUrl } from "./place-maintenance-groups";

describe("Platsunderhållets arbetslista", () => {
  const groups = groupMaintenanceItems(DEMO_TODO_ITEMS);

  test("ett ställe per rad, och rapporter om samma fält slås ihop", () => {
    const kajkanten = groups.find((group) => group.name === "Kajkanten")!;
    expect(groups.filter((group) => group.name === "Kajkanten")).toHaveLength(1);
    const reports = kajkanten.issues.find((issue) => issue.issueCategory === "wrong_website")!;
    expect(reports.items).toHaveLength(2);
    expect(reports.reportCount).toBe(2);
    expect(reports.sentence).toBe("2 rapporter: webbplatsen stämmer inte.");
    // Rapportörens fritext stannar i gruppen och visas aldrig i Platsunderhåll.
    expect(reports.descriptions).toHaveLength(0);
    // Ett systemärende om ett annat fält blir ett eget ärende på samma rad.
    expect(kajkanten.issues.map((issue) => issue.issueCategory)).toContain("source_conflict");
  });

  test("varje ärende har en enda huvudhandling som passar typen", () => {
    const actions = Object.fromEntries(
      groups
        .flatMap((group) => group.issues)
        .map((issue) => [issue.issueCategory, issue.primaryAction]),
    );
    expect(actions).toMatchObject({
      source_conflict: "decide_source_conflict",
      missing_in_source: "open_osm",
      source_value_removed: "open_osm",
      unmatched_verified_manual: "link_source",
    });
  });

  test("det som väntar på OpenStreetMap hamnar sist", () => {
    expect(groups.at(-1)?.waitingForOsm).toBe(true);
    expect(groups[0].waitingForOsm).toBe(false);
  });

  test("efter en handling visas nästa ställe på samma plats i listan", () => {
    const remaining = groups.slice(1);
    expect(nextGroupKey(groups, remaining, groups[0].key)).toBe(remaining[0].key);
    expect(nextGroupKey(groups, groups, groups[1].key)).toBe(groups[1].key);
    expect(nextGroupKey(groups, [], groups[0].key)).toBeNull();
  });

  test("OpenStreetMap-länken pekar på exakt objekt när källan är känd", () => {
    const kajkanten = groups.find((group) => group.name === "Kajkanten")!;
    expect(osmEditUrl(kajkanten.lead)).toBe("https://www.openstreetmap.org/node/123456");
  });

  test("arbetslistan innehåller aldrig grupp- eller medlemsidentitet", () => {
    const serialized = JSON.stringify(groups);
    expect(serialized).not.toMatch(/groupId|group_id|reporter|createdBy|memberId/);
  });
});
