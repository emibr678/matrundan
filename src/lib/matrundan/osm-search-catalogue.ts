import { relatedSearchConcepts, searchConceptById, type SearchConcept } from "./search-catalogue";
import type { PlaceCategory } from "./types";

/** Search predicates are public OSM evidence, never canonical Matrundan metadata.
 * Within a criterion, populated source fields are alternatives (OR).
 * A missing/unsupported criterion must not be interpreted as an unfiltered scan.
 */
export interface OsmSearchCriterion {
  conceptId: string;
  cuisineTokens: string[];
  amenities: string[];
  shops: string[];
  dietOnly?: "vegetarian" | "vegan";
}

const CATEGORY_TAGS: Partial<Record<PlaceCategory, { amenities: string[]; shops: string[] }>> = {
  restaurang: { amenities: ["restaurant"], shops: [] },
  café: { amenities: ["cafe"], shops: [] },
  bageri: { amenities: [], shops: ["bakery"] },
  snabbmat: { amenities: ["fast_food"], shops: [] },
  pub: { amenities: ["pub", "bar", "biergarten"], shops: [] },
};

/** Match the importer: lowercase, trim, and replace literal spaces with underscores.
 * Preserve non-ASCII tokens; the old v1 RPC has a narrower token contract.
 */
export function normalizeOsmCuisineToken(value: string): string {
  return value.trim().toLowerCase().replace(/ /g, "_");
}

function criterion(concept: SearchConcept): OsmSearchCriterion | undefined {
  const tags =
    concept.id === "specialty:fika"
      ? { amenities: ["cafe"], shops: ["bakery"] }
      : concept.category
        ? CATEGORY_TAGS[concept.category]
        : undefined;
  const cuisineTokens = [...new Set(concept.tokens.map(normalizeOsmCuisineToken))].filter(Boolean);
  const result: OsmSearchCriterion = {
    conceptId: concept.id,
    cuisineTokens,
    amenities: tags?.amenities ?? [],
    shops: tags?.shops ?? [],
    ...(concept.profile ? { dietOnly: concept.profile } : {}),
  };
  if (
    !result.cuisineTokens.length &&
    !result.amenities.length &&
    !result.shops.length &&
    !result.dietOnly
  )
    return undefined;
  return result;
}

/** The shared catalogue owns the direction of strong related concepts.
 * Keeping concept IDs separate lets the future search RPC return evidence
 * for the actual matching concept rather than guessing a relation.
 */
export function osmSearchCriteria(id: string, phase: "direct" | "related"): OsmSearchCriterion[] {
  if (id === "map:all")
    return phase === "related"
      ? []
      : [
          {
            conceptId: id,
            cuisineTokens: [],
            amenities: [
              "restaurant",
              "cafe",
              "pub",
              "bar",
              "fast_food",
              "biergarten",
              "food_court",
              "ice_cream",
            ],
            shops: ["bakery"],
          },
        ];
  const direct = searchConceptById(id);
  if (!direct) return [];
  const concepts = phase === "direct" ? [direct] : relatedSearchConcepts(id);
  return concepts.flatMap((concept) => {
    const item = criterion(concept);
    return item ? [item] : [];
  });
}
