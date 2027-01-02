import { findFoodTags } from "./food-tags";
import type { PlaceCategory } from "./types";

/**
 * Matställets symbol (Issue #629). Maten visar vad stället serverar, underlaget
 * vilken typ av ställe det är och dekoren vilket ställe det är (`place-decor.ts`).
 * Varje motiv är en bild i `src/assets/place-motifs/`.
 */
export type PlaceMotif =
  | "asiatiskt"
  | "bageri"
  | "bulle"
  | "burgare"
  | "cafe"
  | "falafel"
  | "fisk"
  | "glass"
  | "grekiskt"
  | "gront"
  | "gryta"
  | "husman"
  | "indiskt"
  | "japanskt"
  | "kebab"
  | "kinesiskt"
  | "koreanskt"
  | "korv"
  | "kott"
  | "mellanostern"
  | "pasta"
  | "persiskt"
  | "pizza"
  | "pub"
  | "ramen"
  | "sallad"
  | "spanskt"
  | "sushi"
  | "taco"
  | "tapas"
  | "thai"
  | "vietnamesiskt";

export type PlaceSymbol = {
  /** Null visar bestick: vi vet inte vad som serveras, eller så har gruppen valt det. */
  motif: PlaceMotif | null;
  /** Visas bara där symbolen är stor. */
  side: PlaceMotif | null;
  /** Vad symbolen bygger på. */
  basis: "choice" | "food" | "type" | "name" | "none";
};

export type PlaceSymbolSource = {
  category: PlaceCategory;
  cuisines?: readonly string[] | null;
  name?: string | null;
  photo?: string | null;
  symbolOverride?: string | null;
};

/**
 * Vad varje tagg i `food-tags.ts` betyder för symbolen. Alla taggar ska finnas
 * med, så att en ny tagg får ett medvetet beslut.
 *
 * - dish: en rätt som ger stället dess namn i vardagen, som pizzerian.
 * - cuisine: ett kök. Utan motiv räknas det i konflikter men ritas inte.
 * - menu: ord från menyn, som väger lättare än både rätt och kök.
 * - diet: visas bara när inget annat är känt.
 * - broad: för brett för en enda rätt.
 *
 * Ordningen mellan raderna avgör vad som går först när flera av samma slag finns.
 */
type TagRole =
  | { kind: "dish" | "menu" | "diet"; motif: PlaceMotif }
  | { kind: "cuisine"; motif: PlaceMotif | null; eastAsian?: boolean }
  | { kind: "broad" };

const TAG_ROLES: Record<string, TagRole> = {
  "specialty:pizza": { kind: "dish", motif: "pizza" },
  "specialty:sushi": { kind: "dish", motif: "sushi" },
  "specialty:burger": { kind: "dish", motif: "burgare" },
  "specialty:ramen": { kind: "dish", motif: "ramen" },
  "specialty:tapas": { kind: "dish", motif: "tapas" },
  "specialty:falafel": { kind: "dish", motif: "falafel" },

  "cuisine:italian": { kind: "cuisine", motif: "pasta" },
  "cuisine:japanese": { kind: "cuisine", motif: "japanskt", eastAsian: true },
  "cuisine:korean": { kind: "cuisine", motif: "koreanskt", eastAsian: true },
  "cuisine:chinese": { kind: "cuisine", motif: "kinesiskt", eastAsian: true },
  "cuisine:thai": { kind: "cuisine", motif: "thai", eastAsian: true },
  "cuisine:vietnamese": { kind: "cuisine", motif: "vietnamesiskt", eastAsian: true },
  "cuisine:indian": { kind: "cuisine", motif: "indiskt" },
  "cuisine:middle-eastern": { kind: "cuisine", motif: "mellanostern" },
  "cuisine:persian": { kind: "cuisine", motif: "persiskt" },
  "cuisine:mexican-latin": { kind: "cuisine", motif: "taco" },
  "cuisine:greek": { kind: "cuisine", motif: "grekiskt" },
  "cuisine:spanish": { kind: "cuisine", motif: "spanskt" },
  "cuisine:american": { kind: "cuisine", motif: "burgare" },
  "cuisine:swedish": { kind: "cuisine", motif: "husman" },
  "cuisine:french": { kind: "cuisine", motif: null },

  "specialty:seafood": { kind: "menu", motif: "fisk" },
  "specialty:home-style": { kind: "menu", motif: "husman" },
  "specialty:pasta": { kind: "menu", motif: "pasta" },
  "specialty:grill": { kind: "menu", motif: "kott" },
  "specialty:bowl": { kind: "menu", motif: "sallad" },
  "specialty:small-plates": { kind: "menu", motif: "tapas" },
  "specialty:pastries": { kind: "menu", motif: "bulle" },
  "specialty:danish-pastry": { kind: "menu", motif: "bulle" },
  "specialty:sourdough": { kind: "menu", motif: "bageri" },
  "specialty:coffee": { kind: "menu", motif: "cafe" },
  "specialty:fika": { kind: "menu", motif: "cafe" },

  "cuisine:vegetarian-vegan": { kind: "diet", motif: "gront" },

  "cuisine:mediterranean": { kind: "broad" },
  "cuisine:international": { kind: "broad" },
  "specialty:street-food": { kind: "broad" },
  "specialty:pub-food": { kind: "broad" },
};

const TAG_ORDER = Object.keys(TAG_ROLES);

export function hasPlaceSymbolDecision(tagId: string): boolean {
  return Object.hasOwn(TAG_ROLES, tagId);
}

/** Kafé, bageri och pub föreslår man som just det, oavsett kök. */
const TYPE_MOTIF: Partial<Record<PlaceCategory, PlaceMotif>> = {
  café: "cafe",
  bageri: "bageri",
  pub: "pub",
};

/** Bakverk och bröd som får stå bredvid kaféets kopp eller bageriets limpa. */
const BAKED = ["specialty:pastries", "specialty:danish-pastry", "specialty:sourdough"];

/** Dricka och fika säger inget om maten när en rätt redan är känd. */
const COFFEE = ["specialty:coffee", "specialty:fika"];

/**
 * Ord i namnet som räcker när uppgift om maten saknas. Prövade mot platsdata:
 * de ska träffa Thai House men inte Mathai, och burgers men inte Hamburg.
 */
const NAME_TAGS: [pattern: RegExp, tagId: string][] = [
  [/pizz/i, "specialty:pizza"],
  [/sushi/i, "specialty:sushi"],
  [/(^|[^a-zåäö])thai/i, "cuisine:thai"],
  [/burgar|hamburger|(^|[^a-zåäö])burgers?($|[^a-zåäö])/i, "specialty:burger"],
  [/(^|[^a-zåäö])(indisk|indian|tandoori)/i, "cuisine:indian"],
];

/**
 * Gruppens sparade val. De äldre är emoji, de nyare motivets namn. Databasen
 * godtar bara värdena här, se `group_places_symbol_override_check`.
 */
const SAVED_SYMBOL_MOTIF = new Map<string, PlaceMotif | null>([
  ["🍽️", null],
  ["🍕", "pizza"],
  ["🍣", "sushi"],
  ["🍜", "ramen"],
  ["🍛", "indiskt"],
  ["🍝", "pasta"],
  ["🍔", "burgare"],
  ["🌮", "taco"],
  ["🥙", "kebab"],
  ["🧆", "falafel"],
  ["🥟", "kinesiskt"],
  ["🥗", "sallad"],
  ["🥘", "gryta"],
  ["🍲", "gryta"],
  ["🍤", "fisk"],
  ["🐟", "fisk"],
  ["🥩", "kott"],
  ["🌭", "korv"],
  ["🥐", "bulle"],
  ["🍞", "bageri"],
  ["☕", "cafe"],
  ["🍰", "bulle"],
  ["🍦", "glass"],
  ["🌿", "gront"],
  ["🔥", "kott"],
  ["🫒", "tapas"],
  ...(
    [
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
    ] as const
  ).map((motif) => [motif, motif] as const),
]);

const CATEGORY_EMOJI: Record<PlaceCategory, string> = {
  restaurang: "🍽️",
  café: "☕",
  bageri: "🥐",
  snabbmat: "🍔",
  pub: "🍺",
  matvagn: "🌭",
};

const GENERATED_EMOJI = new Set(Object.values(CATEGORY_EMOJI));

/** Värdet som sparas i `photo` när ett ställe läggs till. Det visas inte. */
export function emojiForCategory(category: PlaceCategory): string {
  return CATEGORY_EMOJI[category];
}

/** Motivet för ett sparat val. Undefined betyder att värdet inte är ett känt val. */
export function motifForSavedSymbol(
  value: string | null | undefined,
): PlaceMotif | null | undefined {
  const trimmed = value?.trim();
  return trimmed ? SAVED_SYMBOL_MOTIF.get(trimmed) : undefined;
}

type FoodResolution = {
  motif: PlaceMotif | null;
  side: PlaceMotif | null;
  /** Taggarna bakom symbolen, i den ordning texten bredvid bör visa dem. */
  tagIds: string[];
  basis: "food" | "type" | "none";
};

function motifOf(tagId: string | undefined): PlaceMotif | null {
  const role = tagId ? TAG_ROLES[tagId] : undefined;
  return role && role.kind !== "broad" ? role.motif : null;
}

function resolveFromTags(category: PlaceCategory, tagIds: ReadonlySet<string>): FoodResolution {
  const known = TAG_ORDER.filter((id) => tagIds.has(id));
  const ofKind = (kind: TagRole["kind"]) => known.filter((id) => TAG_ROLES[id].kind === kind);
  const isEastAsian = (id: string) => {
    const role = TAG_ROLES[id];
    return role.kind === "cuisine" && role.eastAsian === true;
  };
  const answer = (main: string | null, side: string | undefined, sources: string[]) => {
    const motif = main ? motifOf(main) : null;
    const sideMotif = motifOf(side);
    return {
      motif,
      side: sideMotif === motif ? null : sideMotif,
      tagIds: sources,
      basis: motif ? ("food" as const) : ("none" as const),
    };
  };

  const dishes = ofKind("dish");
  const cuisines = ofKind("cuisine");
  const menu = ofKind("menu");

  const typeMotif = TYPE_MOTIF[category];
  if (typeMotif) {
    const extra = BAKED.find((id) => tagIds.has(id) && motifOf(id) !== typeMotif) ?? dishes[0];
    return {
      motif: typeMotif,
      side: motifOf(extra),
      tagIds: extra ? [extra] : [],
      basis: "type",
    };
  }

  // Ett italienskt kök med både pizza och pasta är mer än en pizzeria.
  if (
    cuisines.length === 1 &&
    dishes.length === 1 &&
    tagIds.has("cuisine:italian") &&
    tagIds.has("specialty:pizza") &&
    tagIds.has("specialty:pasta")
  ) {
    return answer("cuisine:italian", "specialty:pizza", [
      "cuisine:italian",
      "specialty:pasta",
      "specialty:pizza",
    ]);
  }

  if (dishes.length > 0) {
    const side =
      dishes[1] ??
      menu.find(
        (id) =>
          !COFFEE.includes(id) && !(id === "specialty:pasta" && tagIds.has("cuisine:italian")),
      );
    return answer(dishes[0], side, [dishes[0], ...(side ? [side] : []), ...cuisines]);
  }

  // Fisk och husmanskost säger mer än att köket är svenskt.
  const onlySwedish = cuisines.length === 1 && cuisines[0] === "cuisine:swedish";
  if (cuisines.length === 1 && motifOf(cuisines[0]) && !(onlySwedish && menu.length > 0)) {
    return answer(cuisines[0], undefined, [cuisines[0], ...menu]);
  }
  if (cuisines.length > 1) {
    return cuisines.every(isEastAsian)
      ? { motif: "asiatiskt", side: null, tagIds: cuisines, basis: "food" }
      : answer(null, undefined, cuisines);
  }
  if (menu.length > 0) return answer(menu[0], menu[1], [...menu.slice(0, 2), ...cuisines]);

  const diet = ofKind("diet");
  return answer(diet[0] ?? null, undefined, diet.length > 0 ? diet : cuisines);
}

function tagIdsIn(values: readonly string[]): Set<string> {
  return new Set(values.flatMap((value) => findFoodTags(value).map((tag) => tag.id)));
}

export function resolveAutomaticPlaceSymbol(source: PlaceSymbolSource): PlaceSymbol {
  // Äldre ställen kan ha en egen symbol i `photo`. Typens symbol sattes automatiskt och räknas inte.
  const photo = source.photo?.trim();
  const savedMotif = photo && !GENERATED_EMOJI.has(photo) ? motifForSavedSymbol(photo) : undefined;
  if (savedMotif) return { motif: savedMotif, side: null, basis: "choice" };

  const cuisines = (source.cuisines ?? []).filter((value) => value.trim());
  if (cuisines.length === 0 && !TYPE_MOTIF[source.category]) {
    const fromName = NAME_TAGS.filter(([pattern]) => pattern.test(source.name ?? ""));
    if (fromName.length > 0) {
      const { motif, side } = resolveFromTags(
        source.category,
        new Set(fromName.map(([, tagId]) => tagId)),
      );
      return { motif, side, basis: "name" };
    }
  }

  const { motif, side, basis } = resolveFromTags(source.category, tagIdsIn(cuisines));
  return { motif, side, basis };
}

export function resolvePlaceSymbol(source: PlaceSymbolSource): PlaceSymbol {
  const chosen = motifForSavedSymbol(source.symbolOverride);
  if (chosen !== undefined) return { motif: chosen, side: null, basis: "choice" };
  return resolveAutomaticPlaceSymbol(source);
}

/** Kök och inriktning med det som förklarar symbolen först, eftersom listor bara visar ett par. */
export function cuisinesBySymbol(
  source: Pick<PlaceSymbolSource, "category" | "cuisines">,
): string[] {
  const cuisines = [...(source.cuisines ?? [])];
  const { tagIds } = resolveFromTags(source.category, tagIdsIn(cuisines));
  const rank = (value: string) => {
    const ranks = findFoodTags(value)
      .map((tag) => tagIds.indexOf(tag.id))
      .filter((index) => index >= 0);
    return ranks.length > 0 ? Math.min(...ranks) : tagIds.length;
  };
  return cuisines.sort((left, right) => rank(left) - rank(right));
}
