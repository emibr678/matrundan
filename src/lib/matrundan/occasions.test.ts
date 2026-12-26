import { describe, expect, test } from "bun:test";
import {
  classificationConflictNotice,
  inheritedShareExperience,
  normalizeOccasionClassification,
  occasionClassificationHeading,
  occasionClassificationIntro,
  rankPlacesForOccasion,
  rankPlacesForOccasions,
  rankPlacesOverall,
  toggleOccasionSelection,
} from "@/lib/matrundan/occasions";
import { OCCASION_DESCRIPTION, OCCASION_LABEL, OCCASION_VALUES } from "@/lib/matrundan/types";
import type { Place } from "@/lib/matrundan/types";

describe("sammanhangskategorier", () => {
  test("har tre tydliga och unika benämningar", () => {
    expect(OCCASION_VALUES).toEqual(["snabbt", "avslappnat", "middag"]);
    expect(OCCASION_VALUES.map((occasion) => OCCASION_LABEL[occasion])).toEqual([
      "Snabbt & enkelt",
      "Avslappnat",
      "Något extra",
    ]);
  });

  test("förklarar varje kategori som ett sammanhang", () => {
    for (const occasion of OCCASION_VALUES) {
      expect(OCCASION_DESCRIPTION[occasion].length).toBeGreaterThan(30);
    }
    // Issue #577: alla tre börjar med "När ni vill" så att de läses som parallella val.
    expect(OCCASION_DESCRIPTION).toEqual({
      snabbt: "När ni vill äta enkelt och smidigt, utan att besöket behöver stå i centrum.",
      avslappnat:
        "När ni vill slå er ner och umgås en stund, utan att det behöver vara något speciellt.",
      middag:
        "När ni vill att det ska kännas lite mer speciellt – genom maten, miljön, servicen eller stämningen.",
    });
    expect(OCCASION_DESCRIPTION.snabbt).not.toContain("ta med maten");
    expect(OCCASION_DESCRIPTION.middag).not.toContain("finkrog");
  });

  test("normaliserar till högst två likvärdiga val i stabil ordning", () => {
    expect(normalizeOccasionClassification(["middag", "avslappnat", "snabbt", "middag"])).toEqual([
      "snabbt",
      "avslappnat",
    ]);
    expect(normalizeOccasionClassification(["middag", "avslappnat"])).toEqual([
      "avslappnat",
      "middag",
    ]);
  });

  test("direkt flerval lägger till, tar bort och stoppar ett tredje val", () => {
    expect(toggleOccasionSelection([], "avslappnat")).toEqual(["avslappnat"]);
    expect(toggleOccasionSelection(["avslappnat"], "middag")).toEqual(["avslappnat", "middag"]);
    expect(toggleOccasionSelection(["avslappnat", "middag"], "snabbt")).toEqual([
      "avslappnat",
      "middag",
    ]);
    expect(toggleOccasionSelection(["avslappnat", "middag"], "avslappnat")).toEqual(["middag"]);
  });

  test("topplistan för alla inkluderar betygsatta ställen utan Passar för", () => {
    const places = [
      place("Utan val", [], "p0"),
      place("Bara avslappnat", ["avslappnat"], "p1"),
      place("Arkiverat", [], "p4", "archived"),
    ];
    const ratings: Record<string, { overall: number; count: number }> = {
      p0: { overall: 5, count: 1 },
      p1: { overall: 4.5, count: 2 },
      p4: { overall: 5, count: 9 },
    };

    expect(
      rankPlacesOverall(places, (id) => ratings[id]).map(({ place: item }) => item.id),
    ).toEqual(["p0", "p1"]);
  });

  test("topplistan inkluderar stället för vart och ett av dess val", () => {
    const places = [
      place("Bara avslappnat", ["avslappnat"], "p1"),
      place("Snabbt och avslappnat", ["snabbt", "avslappnat"], "p2"),
      place("Delad etta", ["avslappnat"], "p3"),
    ];
    const ratings: Record<string, { overall: number; count: number }> = {
      p1: { overall: 4.5, count: 2 },
      p2: { overall: 5, count: 4 },
      p3: { overall: 4.5, count: 1 },
    };

    const relaxed = rankPlacesForOccasion(places, "avslappnat", (id) => ratings[id]);
    const quick = rankPlacesForOccasion(places, "snabbt", (id) => ratings[id]);

    expect(relaxed.map(({ place: item, rank }) => [item.id, rank])).toEqual([
      ["p2", 1],
      ["p1", 2],
      ["p3", 2],
    ]);
    expect(quick.map(({ place: item, rank }) => [item.id, rank])).toEqual([["p2", 1]]);
  });

  test("flera Passar för-val är OR medan inget val betyder alla", () => {
    const places = [
      place("Bara snabbt", ["snabbt"], "p1"),
      place("Bara avslappnat", ["avslappnat"], "p2"),
      place("Något extra", ["middag"], "p3"),
    ];
    const ratings: Record<string, { overall: number; count: number }> = {
      p1: { overall: 4.2, count: 1 },
      p2: { overall: 4.8, count: 1 },
      p3: { overall: 5, count: 1 },
    };

    expect(
      rankPlacesForOccasions(places, ["snabbt", "avslappnat"], (id) => ratings[id]).map(
        ({ place: item }) => item.id,
      ),
    ).toEqual(["p2", "p1"]);

    expect(
      rankPlacesForOccasions(places, [], (id) => ratings[id]).map(({ place: item }) => item.id),
    ).toEqual(["p3", "p2", "p1"]);
  });
});

function place(
  name: string,
  occasions: Place["occasions"],
  id: string,
  collectionStatus: Place["collectionStatus"] = "active",
): Place {
  return {
    id,
    name,
    category: "restaurang",
    cuisines: [],
    occasions,
    address: "",
    city: "Stockholm",
    addedBy: "m1",
    addedAt: "2026-01-01T00:00:00.000Z",
    collectionStatus,
  };
}

describe("Issue #577 — klassificeringssteget", () => {
  test("rubrik och text nämner stället och gruppen", () => {
    expect(occasionClassificationHeading("Gröna Terrassen")).toBe(
      "Vilken sorts matupplevelse är Gröna Terrassen för er?",
    );
    expect(occasionClassificationIntro("Fredagsgänget")).toBe(
      "Ingen i gruppen har valt ännu. Välj en typ – eller två om båda passar. Valet sparas för Fredagsgänget och går att ändra senare.",
    );
    expect(occasionClassificationIntro("  ")).toContain("Valet sparas för gruppen och");
  });

  test("ingen rad när det egna valet gäller, oavsett ordning", () => {
    expect(classificationConflictNotice(["middag"], ["middag"])).toBeNull();
    expect(classificationConflictNotice(["middag", "snabbt"], ["snabbt", "middag"])).toBeNull();
    expect(classificationConflictNotice(["middag"], [])).toBeNull();
  });

  test("berättar vilken typ någon annan hann välja", () => {
    expect(classificationConflictNotice(["snabbt"], ["avslappnat"])).toBe(
      "Någon i gruppen valde nyss Avslappnat.",
    );
    expect(classificationConflictNotice(["snabbt"], ["middag", "avslappnat"])).toBe(
      "Någon i gruppen valde nyss Avslappnat och Något extra.",
    );
    expect(classificationConflictNotice(["snabbt", "middag"], ["snabbt"])).toBe(
      "Någon i gruppen valde nyss Snabbt & enkelt.",
    );
  });
});

describe("inheritedShareExperience", () => {
  test("ger gruppens giltiga typer i fast ordning till mål som saknar typ", () => {
    expect(inheritedShareExperience(["middag", "snabbt"])).toEqual(["snabbt", "middag"]);
    expect(inheritedShareExperience(["avslappnat"])).toEqual(["avslappnat"]);
  });

  test("skickar ingenting när gruppen själv saknar typ", () => {
    expect(inheritedShareExperience([])).toBeUndefined();
    expect(inheritedShareExperience(undefined)).toBeUndefined();
    expect(inheritedShareExperience(["okänd"])).toBeUndefined();
  });
});
