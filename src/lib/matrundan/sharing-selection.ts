import { visitMealLabel } from "./visit-context";

export interface OwnVisitForPlaceLike {
  visitId: string;
  visitedOn: string;
  mealType: string;
  alreadySharedToTarget: boolean;
}

const MONTH_NAMES = [
  "januari",
  "februari",
  "mars",
  "april",
  "maj",
  "juni",
  "juli",
  "augusti",
  "september",
  "oktober",
  "november",
  "december",
] as const;

export function toggleAllSelection(allIds: string[], selectedIds: string[]): string[] {
  const uniqueIds = [...new Set(allIds)];
  const allSelected = uniqueIds.length > 0 && uniqueIds.every((id) => selectedIds.includes(id));
  return allSelected ? [] : uniqueIds;
}

export interface ShareTargetLike {
  groupId: string;
  name: string;
  placeExistsInGroup: boolean;
}

/** Så många grupper visas innan resten fälls ut med Visa alla (Issue #597). */
export const COLLAPSED_SHARE_TARGET_COUNT = 3;

/** Grupper där stället redan finns först, sedan gruppens namn i svensk ordning. */
export function orderShareTargets<T extends ShareTargetLike>(targets: readonly T[]): T[] {
  return [...targets].sort(
    (a, b) =>
      Number(b.placeExistsInGroup) - Number(a.placeExistsInGroup) ||
      a.name.localeCompare(b.name, "sv"),
  );
}

/**
 * Med fler än fyra grupper visas de tre första tills listan fälls ut. Det är
 * meningslöst att gömma en enda grupp. En vald grupp syns alltid.
 */
export function visibleShareTargets<T extends ShareTargetLike>(
  ordered: readonly T[],
  selectedIds: readonly string[],
  expanded: boolean,
): { visible: T[]; collapsed: boolean } {
  const collapsed = !expanded && ordered.length > COLLAPSED_SHARE_TARGET_COUNT + 1;
  return {
    visible: collapsed
      ? ordered.filter(
          (target, index) =>
            index < COLLAPSED_SHARE_TARGET_COUNT || selectedIds.includes(target.groupId),
        )
      : [...ordered],
    collapsed,
  };
}

export function availableOwnVisits<T extends OwnVisitForPlaceLike>(visits: T[]): T[] {
  return visits.filter((visit) => !visit.alreadySharedToTarget);
}

export function formatOwnVisitDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const monthName = MONTH_NAMES[month - 1];

  if (!monthName || day < 1 || day > 31) return value;
  return `${day} ${monthName} ${year}`;
}

export function formatMealType(value: string): string {
  return visitMealLabel(value);
}
