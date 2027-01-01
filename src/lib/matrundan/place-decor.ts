/**
 * Ställets egen tallrik: sex färger och sex mönster som räknas fram ur ställets
 * id. Byter stället namn eller kök är tallriken densamma.
 */
export const PLACE_DECOR_PATTERNS = ["band", "rings", "dots", "rays", "leaves", "waves"] as const;

export const PLACE_DECOR_COLORS = [
  { strong: "#bf5b3a", soft: "#f6e1d3" },
  { strong: "#d9a43a", soft: "#faeccb" },
  { strong: "#6c9377", soft: "#e4ecdf" },
  { strong: "#4f7f97", soft: "#dfe9ec" },
  { strong: "#8b4a62", soft: "#f0dee3" },
  { strong: "#4a3a35", soft: "#eae1d8" },
] as const;

export type PlaceDecor = {
  color: number;
  pattern: (typeof PLACE_DECOR_PATTERNS)[number];
};

function hash(value: string): number {
  let result = 2166136261;
  for (const character of value) {
    result ^= character.codePointAt(0)!;
    result = Math.imul(result, 16777619);
  }
  result ^= result >>> 15;
  result = Math.imul(result, 2246822507);
  return (result ^ (result >>> 13)) >>> 0;
}

export function decorForPlace(placeId: string): PlaceDecor {
  const value = hash(placeId);
  const colors = PLACE_DECOR_COLORS.length;
  return {
    color: value % colors,
    pattern: PLACE_DECOR_PATTERNS[Math.floor(value / colors) % PLACE_DECOR_PATTERNS.length],
  };
}
