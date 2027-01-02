import { describe, expect, test } from "bun:test";
import { FOOD_TAGS } from "./food-tags";
import {
  cuisinesBySymbol,
  hasPlaceSymbolDecision,
  motifForSavedSymbol,
  resolveAutomaticPlaceSymbol,
  resolvePlaceSymbol,
  type PlaceSymbolSource,
} from "./place-symbol";
import { PLACE_MOTIF_URL } from "@/components/matrundan/place-motif-images";
import { placeSymbolLabel, PLACE_SYMBOL_OPTIONS } from "./place-symbol-options";
import { CATEGORY_LABEL, type PlaceCategory } from "./types";

const at = (category: PlaceSymbolSource["category"], ...cuisines: string[]) =>
  resolvePlaceSymbol({ category, cuisines });
const restaurant = (...cuisines: string[]) => at("restaurang", ...cuisines);
const named = (name: string, ...cuisines: string[]) =>
  resolvePlaceSymbol({ category: "restaurang", cuisines, name });

/** Värdena som databasen godtar som gruppens val, samma lista som i `practical-info.test.sql`. */
const SAVED_SYMBOLS = [
  ..."🍕🍣🍜🍛🍝🍔🌮🥙🧆🥟🥗🥘🍲🍤🐟🥩🌭🥐🍞☕🍰🍦🌿🔥🫒",
  "🍽️",
  "thai",
  "vietnamesiskt",
  "koreanskt",
  "japanskt",
  "asiatiskt",
  "mellanostern",
  "persiskt",
  "grekiskt",
  "spanskt",
  "husman",
  "pub",
];

describe("vad maten ger för symbol", () => {
  test("varje tagg för kök och inriktning har ett beslut", () => {
    const missing = FOOD_TAGS.filter((tag) => !hasPlaceSymbolDecision(tag.id));
    expect(missing.map((tag) => tag.label)).toEqual([]);
  });

  test("en känd rätt går före köket", () => {
    expect(restaurant("Japanskt", "Sushi").motif).toBe("sushi");
    expect(restaurant("Italienskt", "Pizza").motif).toBe("pizza");
    expect(restaurant("Mellanöstern", "Falafel").motif).toBe("falafel");
  });

  test("flera rätter visar den som brukar ge stället dess namn, med nästa bredvid", () => {
    expect(restaurant("Burgare", "Pizza")).toMatchObject({ motif: "pizza", side: "burgare" });
    expect(restaurant("Ramen", "Sushi")).toMatchObject({ motif: "sushi", side: "ramen" });
  });

  test("italienskt med både pizza och pasta visas som pasta", () => {
    expect(restaurant("Pizza", "Pasta", "Italienskt")).toMatchObject({
      motif: "pasta",
      side: "pizza",
    });
  });

  test("ett ensamt kök visar sitt eget motiv", () => {
    expect(restaurant("Thailändskt").motif).toBe("thai");
    expect(restaurant("Koreanskt").motif).toBe("koreanskt");
    expect(restaurant("Svenskt/nordiskt").motif).toBe("husman");
    expect(restaurant("Persiskt", "Grillat").motif).toBe("persiskt");
  });

  test("fisk säger mer än att köket är svenskt", () => {
    expect(restaurant("Svenskt/nordiskt", "Fisk och skaldjur").motif).toBe("fisk");
  });

  test("flera östasiatiska kök blir asiatiskt, andra blandningar bestick", () => {
    expect(restaurant("Kinesiskt", "Thailändskt").motif).toBe("asiatiskt");
    expect(restaurant("Italienskt", "Indiskt")).toEqual({
      motif: null,
      side: null,
      basis: "none",
    });
  });

  test("breda och okända uppgifter gissas inte", () => {
    for (const value of ["Internationellt", "Medelhavsmat", "Street food", "Franskt", "Fusion"]) {
      expect(restaurant(value).motif).toBeNull();
    }
  });

  test("vegetariskt visas bara när inget annat är känt", () => {
    expect(restaurant("Vegetariskt/veganskt").motif).toBe("gront");
    expect(restaurant("Vegetariskt/veganskt", "Indiskt").motif).toBe("indiskt");
  });

  test("kafé, bageri och pub visar sin typ oavsett mat", () => {
    for (const tag of FOOD_TAGS) {
      expect(at("café", tag.label).motif).toBe("cafe");
      expect(at("bageri", tag.label).motif).toBe("bageri");
      expect(at("pub", tag.label).motif).toBe("pub");
    }
    expect(at("café", "Bakverk").side).toBe("bulle");
  });

  test("ordningen på uppgifterna ändrar aldrig symbolen", () => {
    const labels = FOOD_TAGS.map((tag) => tag.label);
    for (const category of Object.keys(CATEGORY_LABEL) as PlaceCategory[]) {
      for (const first of labels) {
        for (const second of labels) {
          expect(at(category, first, second)).toEqual(at(category, second, first));
        }
      }
    }
    expect(restaurant("Pasta", "Italienskt", "Pizza")).toEqual(
      restaurant("Italienskt", "Pizza", "Pasta"),
    );
  });

  test("förstår källornas egna ord", () => {
    expect(restaurant("pizzeria").motif).toBe("pizza");
  });
});

describe("namnet när uppgift om maten saknas", () => {
  test.each([
    ["Pizzeria Roma", "pizza"],
    ["Lilla Sushibaren", "sushi"],
    ["Ban Thai Kök", "thai"],
    ["Bastard Burgers", "burgare"],
    ["Hamburgerbaren", "burgare"],
    ["Indian Garden", "indiskt"],
  ] as const)("%s", (name, motif) => {
    expect(named(name)).toMatchObject({ motif, basis: "name" });
  });

  test.each(["Hamburg", "Café Luxemburger Hof", "Mathai", "Burgs Krog", "Indigo"])(
    "%s säger inget om maten",
    (name) => expect(named(name).motif).toBeNull(),
  );

  test("en riktig uppgift går alltid före, även när den är bred", () => {
    expect(named("Pizzeria Roma", "Sushi")).toMatchObject({ motif: "sushi", basis: "food" });
    expect(named("Pizzeria Roma", "Internationellt").motif).toBeNull();
  });

  test("ett kafé är ett kafé även om det heter något med pizza", () => {
    expect(resolvePlaceSymbol({ category: "café", name: "Pizzahörnan" }).motif).toBe("cafe");
  });
});

describe("gruppens eget val", () => {
  test("alla sparade val visas, även bestick, och går före maten", () => {
    for (const symbol of SAVED_SYMBOLS) {
      const motif = motifForSavedSymbol(symbol);
      expect(motif).not.toBeUndefined();
      expect(
        resolvePlaceSymbol({ category: "pub", cuisines: ["Sushi"], symbolOverride: symbol }),
      ).toEqual({ motif: motif!, side: null, basis: "choice" });
    }
    expect(motifForSavedSymbol("🍽️")).toBeNull();
    expect(motifForSavedSymbol("🍲")).toBe("gryta");
  });

  test("automatiken gäller igen när valet tas bort", () => {
    const source = { category: "restaurang" as const, cuisines: ["Pizza"] };
    expect(resolvePlaceSymbol({ ...source, symbolOverride: "🍜" }).motif).toBe("ramen");
    expect(resolvePlaceSymbol({ ...source, symbolOverride: null }).motif).toBe("pizza");
    expect(resolveAutomaticPlaceSymbol({ ...source, symbolOverride: "🍜" }).motif).toBe("pizza");
  });

  test("väljaren visar varje motiv i appen en gång, och bara värden som går att spara", () => {
    const offered = PLACE_SYMBOL_OPTIONS.map((option) => motifForSavedSymbol(option.symbol));
    expect(new Set(offered).size).toBe(offered.length);
    expect(new Set(offered)).toEqual(new Set([null, ...Object.keys(PLACE_MOTIF_URL)] as never));
    const unsavable = PLACE_SYMBOL_OPTIONS.filter(
      (option) => !SAVED_SYMBOLS.includes(option.symbol),
    );
    expect(unsavable).toEqual([]);
  });

  test("ett sparat val har ett namn, även när det delar motiv med ett annat", () => {
    expect(placeSymbolLabel("thai")).toBe("Thailändskt");
    expect(placeSymbolLabel("🍲")).toBe("Gryta och soppa");
    expect(SAVED_SYMBOLS.filter((symbol) => placeSymbolLabel(symbol) === symbol)).toEqual([]);
  });

  test("äldre symboler i photo översätts, men typens automatiska symbol räknas inte", () => {
    const source = { category: "restaurang" as const, cuisines: ["Pizza"] };
    expect(resolvePlaceSymbol({ ...source, photo: "🌿" }).motif).toBe("gront");
    expect(resolvePlaceSymbol({ ...source, photo: "☕" }).motif).toBe("pizza");
    expect(resolvePlaceSymbol({ ...source, photo: "🦄" }).motif).toBe("pizza");
  });
});

test("det som förklarar symbolen står först i texten bredvid", () => {
  const order = (...cuisines: string[]) => cuisinesBySymbol({ category: "restaurang", cuisines });
  expect(order("Internationellt", "Italienskt", "Pizza")).toEqual([
    "Pizza",
    "Italienskt",
    "Internationellt",
  ]);
  expect(order("nudlar", "asiatiskt")).toEqual(["nudlar", "asiatiskt"]);
});
