import { formatRecentDate } from "./recent-visits";
import { OCCASION_LABEL, OCCASION_VALUES, type Occasion, type Place, type Visit } from "./types";

/**
 * Slumpar ett privat förslag till Nästa stopp (Issue #602). Inget här skriver
 * till gruppen: det sker först när någon väljer förslaget.
 *
 * Alla ställen i urvalet har lika stor chans, och alla visas en gång innan
 * något kommer igen.
 */

export type DrawMode = "new" | "revisit" | "both";

export type DrawFilter = {
  /** Tomt betyder alla typer. */
  occasions: Occasion[];
  /** Null är standardläget: nytt för gruppen så länge något sådant finns. */
  mode: DrawMode | null;
};

export type DrawEntry = { placeId: string; filter: DrawFilter };

export type DrawSession = {
  filter: DrawFilter;
  current: DrawEntry | null;
  history: DrawEntry[];
};

export const DRAW_MODES = ["new", "revisit", "both"] as const satisfies readonly DrawMode[];

export const DRAW_MODE_LABEL: Record<DrawMode, string> = {
  new: "Nytt för gruppen",
  revisit: "Återbesök",
  both: "Båda",
};

export const EMPTY_DRAW_FILTER: DrawFilter = { occasions: [], mode: null };
export const EMPTY_DRAW_SESSION: DrawSession = {
  filter: EMPTY_DRAW_FILTER,
  current: null,
  history: [],
};

const HISTORY_LIMIT = 20;
const EXAMPLE_GROUP_ID = "example-stockholm";

export type DrawCandidate = { place: Place; visited: boolean };

/** Stängda ställen och sådana som redan är föreslagna slumpas aldrig fram. */
export function drawCandidates(
  places: readonly Place[],
  visits: readonly Pick<Visit, "placeId">[],
  proposedPlaceIds: ReadonlySet<string> = new Set(),
): DrawCandidate[] {
  const visited = new Set(visits.map((visit) => visit.placeId));
  return places
    .filter(
      (place) =>
        place.collectionStatus !== "archived" &&
        !place.permanentlyClosed &&
        !proposedPlaceIds.has(place.id),
    )
    .map((place) => ({ place, visited: visited.has(place.id) }));
}

export function defaultDrawMode(candidates: readonly DrawCandidate[]): DrawMode {
  return candidates.length === 0 || candidates.some((item) => !item.visited) ? "new" : "revisit";
}

export function effectiveDrawMode(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
): DrawMode {
  return filter.mode ?? defaultDrawMode(candidates);
}

/** Alla typer valda betyder samma sak som inget val. */
export function hasOccasionFilter(filter: DrawFilter): boolean {
  return filter.occasions.length > 0 && filter.occasions.length < OCCASION_VALUES.length;
}

function matchesMode(item: DrawCandidate, mode: DrawMode): boolean {
  return mode === "both" || item.visited === (mode === "revisit");
}

function matchesOccasion(item: DrawCandidate, filter: DrawFilter): boolean {
  return (
    !hasOccasionFilter(filter) ||
    item.place.occasions.some((occasion) => filter.occasions.includes(occasion))
  );
}

export function drawPool(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
): DrawCandidate[] {
  const mode = effectiveDrawMode(candidates, filter);
  return candidates.filter((item) => matchesMode(item, mode) && matchesOccasion(item, filter));
}

/** Antalet träffar varje typ skulle ge med det valda läget. */
export function occasionCount(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
  occasion: Occasion,
): number {
  const mode = effectiveDrawMode(candidates, filter);
  return candidates.filter(
    (item) => matchesMode(item, mode) && item.place.occasions.includes(occasion),
  ).length;
}

export function modeCount(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
  mode: DrawMode,
): number {
  return candidates.filter((item) => matchesMode(item, mode) && matchesOccasion(item, filter))
    .length;
}

/** Ställen som faller bort bara för att de saknar Typ av upplevelse. */
export function missingOccasionCount(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
): number {
  if (!hasOccasionFilter(filter)) return 0;
  const mode = effectiveDrawMode(candidates, filter);
  return candidates.filter((item) => matchesMode(item, mode) && item.place.occasions.length === 0)
    .length;
}

export function activeDrawFilterCount(
  candidates: readonly DrawCandidate[],
  filter: DrawFilter,
): number {
  return (
    (hasOccasionFilter(filter) ? filter.occasions.length : 0) +
    (effectiveDrawMode(candidates, filter) === defaultDrawMode(candidates) ? 0 : 1)
  );
}

export function toggleDrawOccasion(filter: DrawFilter, occasion: Occasion): DrawFilter {
  return {
    ...filter,
    occasions: OCCASION_VALUES.filter(
      (item) => filter.occasions.includes(item) !== (item === occasion),
    ),
  };
}

export type DrawResult = { placeId: string; seen: string[]; restarted: boolean };

/**
 * Drar ett ställe som inte har visats än. När alla i urvalet har visats börjar
 * det om för just dem. Det som visas nu kommer aldrig två gånger i rad.
 */
export function drawNext(
  poolIds: readonly string[],
  seen: readonly string[],
  currentId: string | null,
  random: () => number = Math.random,
): DrawResult | null {
  if (poolIds.length === 0) return null;
  const others = poolIds.filter((id) => id !== currentId);
  if (others.length === 0) {
    const only = poolIds[0];
    return { placeId: only, seen: [...new Set([...seen, only])], restarted: false };
  }
  let remembered = [...seen];
  let available = others.filter((id) => !remembered.includes(id));
  const restarted = available.length === 0;
  if (restarted) {
    remembered = remembered.filter((id) => !poolIds.includes(id));
    available = others;
  }
  const index = Math.min(available.length - 1, Math.floor(random() * available.length));
  const placeId = available[index];
  return { placeId, seen: [...remembered, placeId], restarted };
}

export function rememberInHistory(
  history: readonly DrawEntry[],
  entry: DrawEntry | null,
): DrawEntry[] {
  return entry ? [...history, entry].slice(-HISTORY_LIMIT) : [...history];
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Raden under frågan: vad det slumpas bland just nu. */
export function drawPoolSummary(candidates: readonly DrawCandidate[], filter: DrawFilter): string {
  if (candidates.length === 0) return "Det finns inget ställe att slumpa just nu.";
  const count = drawPool(candidates, filter).length;
  if (count === 0) return "Inget ställe passar era val.";
  const mode = effectiveDrawMode(candidates, filter);
  const types = hasOccasionFilter(filter)
    ? `${OCCASION_VALUES.filter((item) => filter.occasions.includes(item))
        .map((item) => OCCASION_LABEL[item])
        .join(" eller ")} · `
    : "";
  if (mode === "both") {
    return `${types}${plural(count, "ställe", "ställen")}, nya och återbesök`;
  }
  if (mode === "revisit") {
    const allVisited = filter.mode === null && !types;
    return allVisited
      ? "Ni har provat allt. Dags för ett återbesök?"
      : `${types}${plural(count, "återbesök", "återbesök")}`;
  }
  return types
    ? `${types}${plural(count, "nytt ställe", "nya ställen")}`
    : `${plural(count, "ställe", "ställen")} ni inte har provat`;
}

function lowerFirst(value: string): string {
  return value.charAt(0).toLocaleLowerCase("sv-SE") + value.slice(1);
}

/** "för 3 dagar sedan" den första månaden, sedan "i maj" eller "i maj 2025". */
export function relativeMoment(iso: string, now = new Date()): string {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if ((today - day.getTime()) / 86_400_000 < 30) return lowerFirst(formatRecentDate(iso, now));
  const month = day.toLocaleDateString("sv-SE", { timeZone: "UTC", month: "long" });
  const year = day.getUTCFullYear();
  return year === now.getFullYear() ? `i ${month}` : `i ${month} ${year}`;
}

/* ---------- Lagring på telefonen: bara interna id:n och valen ---------- */

const SESSION_PREFIX = "matrundan.nextStopDraw.v1";
const SEEN_PREFIX = "matrundan.nextStopDraw.seen.v1";

function scopedKey(prefix: string, userId: string, groupId: string): string {
  return `${prefix}:${userId}:${groupId}`;
}

function seenStorage(groupId: string): Storage {
  return groupId === EXAMPLE_GROUP_ID ? window.sessionStorage : window.localStorage;
}

function parseFilter(value: unknown): DrawFilter {
  const raw = (value ?? {}) as { occasions?: unknown; mode?: unknown };
  return {
    occasions: Array.isArray(raw.occasions)
      ? OCCASION_VALUES.filter((item) => (raw.occasions as unknown[]).includes(item))
      : [],
    mode: DRAW_MODES.find((mode) => mode === raw.mode) ?? null,
  };
}

function parseEntry(value: unknown): DrawEntry | null {
  const raw = value as { placeId?: unknown; filter?: unknown } | null;
  return raw && typeof raw.placeId === "string"
    ? { placeId: raw.placeId, filter: parseFilter(raw.filter) }
    : null;
}

export function parseDrawSession(raw: string | null): DrawSession {
  if (!raw) return EMPTY_DRAW_SESSION;
  try {
    const value = JSON.parse(raw) as { filter?: unknown; current?: unknown; history?: unknown };
    return {
      filter: parseFilter(value?.filter),
      current: parseEntry(value?.current),
      history: Array.isArray(value?.history)
        ? value.history.map(parseEntry).filter((entry): entry is DrawEntry => entry !== null)
        : [],
    };
  } catch {
    return EMPTY_DRAW_SESSION;
  }
}

export function parseSeenPlaces(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function readDrawSession(userId: string, groupId: string): DrawSession {
  try {
    return parseDrawSession(
      window.sessionStorage.getItem(scopedKey(SESSION_PREFIX, userId, groupId)),
    );
  } catch {
    return EMPTY_DRAW_SESSION;
  }
}

export function writeDrawSession(userId: string, groupId: string, session: DrawSession): void {
  try {
    window.sessionStorage.setItem(
      scopedKey(SESSION_PREFIX, userId, groupId),
      JSON.stringify(session),
    );
  } catch {
    /* Lagringen är en bekvämlighet och får aldrig stoppa slumpningen. */
  }
}

export function readSeenPlaces(userId: string, groupId: string): string[] {
  try {
    return parseSeenPlaces(seenStorage(groupId).getItem(scopedKey(SEEN_PREFIX, userId, groupId)));
  } catch {
    return [];
  }
}

export function writeSeenPlaces(userId: string, groupId: string, seen: readonly string[]): void {
  try {
    seenStorage(groupId).setItem(scopedKey(SEEN_PREFIX, userId, groupId), JSON.stringify(seen));
  } catch {
    /* Se ovan. */
  }
}
