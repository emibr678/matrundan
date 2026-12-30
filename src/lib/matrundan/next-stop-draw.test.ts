import { describe, expect, test } from "bun:test";
import { DEMO_STATE } from "./demo-data";
import {
  activeDrawFilterCount,
  drawCandidates,
  drawNext,
  drawPool,
  drawPoolSummary,
  missingOccasionCount,
  parseDrawSession,
  parseSeenPlaces,
  relativeMoment,
  toggleDrawOccasion,
  type DrawFilter,
  type DrawResult,
} from "./next-stop-draw";
import type { Occasion, Place } from "./types";

function place(id: string, occasions: Occasion[] = [], extra: Partial<Place> = {}): Place {
  return { ...DEMO_STATE.places[0], id, name: id, occasions, ...extra };
}

const all: DrawFilter = { occasions: [], mode: null };
const ids = (items: { place: Place }[]) => items.map((item) => item.place.id);

describe("urvalet", () => {
  test("stängda, borttagna och redan föreslagna ställen är aldrig med", () => {
    const candidates = drawCandidates(
      [
        place("kvar"),
        place("stängt", [], { permanentlyClosed: true }),
        place("borttaget", [], { collectionStatus: "archived" }),
        place("föreslaget"),
      ],
      [],
      new Set(["föreslaget"]),
    );
    expect(ids(candidates)).toEqual(["kvar"]);
  });

  test("visar det nya först och går över till återbesök när allt är provat", () => {
    const places = [place("a"), place("b")];
    const some = drawCandidates(places, [{ placeId: "a" }]);
    expect(ids(drawPool(some, all))).toEqual(["b"]);
    expect(drawPoolSummary(some, all)).toBe("1 ställe ni inte har provat");

    const none = drawCandidates(places, [{ placeId: "a" }, { placeId: "b" }]);
    expect(ids(drawPool(none, all))).toEqual(["a", "b"]);
    expect(drawPoolSummary(none, all)).toBe("Ni har provat allt. Dags för ett återbesök?");
    expect(activeDrawFilterCount(none, all)).toBe(0);
  });

  test("flera typer räcker det att matcha en av, och saknad typ redovisas", () => {
    const candidates = drawCandidates(
      [
        place("snabb", ["snabbt"]),
        place("lugn", ["avslappnat"]),
        place("fin", ["middag"]),
        place("okänd"),
      ],
      [],
    );
    const filter: DrawFilter = { occasions: ["snabbt", "avslappnat"], mode: null };
    expect(ids(drawPool(candidates, filter))).toEqual(["snabb", "lugn"]);
    expect(missingOccasionCount(candidates, filter)).toBe(1);
    expect(activeDrawFilterCount(candidates, filter)).toBe(2);
    expect(drawPoolSummary(candidates, filter)).toBe(
      "Snabbt & enkelt eller Avslappnat · 2 nya ställen",
    );
  });

  test("alla typer valda är samma sak som inget val", () => {
    const candidates = drawCandidates([place("snabb", ["snabbt"]), place("okänd")], []);
    const filter = (["snabbt", "avslappnat", "middag"] as const).reduce(toggleDrawOccasion, all);
    expect(ids(drawPool(candidates, filter))).toEqual(["snabb", "okänd"]);
    expect(activeDrawFilterCount(candidates, filter)).toBe(0);
  });
});

describe("slumpen", () => {
  test("visar alla en gång innan något kommer igen", () => {
    const pool = ["a", "b", "c", "d"];
    let seen: string[] = [];
    let current: string | null = null;
    const shown: string[] = [];
    for (let i = 0; i < pool.length; i += 1) {
      const result: DrawResult = drawNext(pool, seen, current, () => 0.6)!;
      expect(result.restarted).toBe(false);
      ({ seen, placeId: current } = result);
      shown.push(result.placeId);
    }
    expect([...shown].sort()).toEqual(pool);

    const again = drawNext(pool, seen, current, () => 0)!;
    expect(again.restarted).toBe(true);
    expect(again.placeId).not.toBe(current);
    expect(again.seen).toEqual([again.placeId]);
  });

  test("att börja om i ett urval glömmer inte vad som visats utanför det", () => {
    const result = drawNext(["a", "b"], ["x", "a", "b"], "a", () => 0)!;
    expect(result).toEqual({ placeId: "b", seen: ["x", "b"], restarted: true });
  });

  test("ett enda ställe visas, och ett tomt urval ger inget", () => {
    expect(drawNext(["a"], ["a"], "a")?.placeId).toBe("a");
    expect(drawNext([], [], null)).toBeNull();
  });
});

describe("det som sparas på telefonen", () => {
  test("trasig eller okänd data ger tomt läge i stället för fel", () => {
    expect(parseDrawSession("{")).toEqual(parseDrawSession(null));
    expect(parseSeenPlaces('{"a":1}')).toEqual([]);
    expect(parseSeenPlaces('["a",1]')).toEqual(["a"]);
    expect(
      parseDrawSession(
        '{"filter":{"occasions":["snabbt","?"],"mode":"?"},"current":{},"history":[1]}',
      ),
    ).toEqual({ filter: { occasions: ["snabbt"], mode: null }, current: null, history: [] });
  });
});

test("tidpunkten blir en månad när det var längre sedan", () => {
  const now = new Date(2026, 11, 30, 12);
  expect(relativeMoment("2026-12-28", now)).toBe("för 2 dagar sedan");
  expect(relativeMoment("2026-05-03", now)).toBe("i maj");
  expect(relativeMoment("2025-05-03", now)).toBe("i maj 2025");
});
