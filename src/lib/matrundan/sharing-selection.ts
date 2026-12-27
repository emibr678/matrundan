import { visitMealLabel } from "./visit-context";
import { joinSwedishList } from "./visit-registration-flow";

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
  /** Besöket finns redan i gruppen; bara eget innehåll kan läggas till. */
  alreadyLinked?: boolean;
}

/** Så många grupper visas innan resten fälls ut med Visa alla (Issue #597). */
export const COLLAPSED_SHARE_TARGET_COUNT = 3;

/**
 * Grupper som kan få besöket först och grupper som redan har det sist. Inom
 * dem kommer grupper där stället finns först, sedan namnet i svensk ordning.
 */
export function orderShareTargets<T extends ShareTargetLike>(targets: readonly T[]): T[] {
  return [...targets].sort(
    (a, b) =>
      Number(a.alreadyLinked === true) - Number(b.alreadyLinked === true) ||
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

export interface ShareVisibilityLike {
  alreadyLinked: boolean;
  visibleParticipants: ReadonlyArray<{ id: string; name: string }>;
  externalParticipantCount: number;
  relevantReviewCount: number;
  ownHasComment?: boolean;
  ownCommentShared?: boolean;
  ownHasPhoto?: boolean;
  ownPhotoShared?: boolean;
  ownPhotos?: ReadonlyArray<{ shared: boolean }>;
}

/**
 * Vad av ditt eget innehåll som redan syns i en grupp som har besöket. Det
 * förklarar varför reglaget för kommentaren eller bilden inte finns med.
 */
function alreadySharedLine(target: ShareVisibilityLike): string | null {
  const photos = target.ownPhotos ?? [];
  const photosShared =
    photos.length > 0
      ? photos.every((photo) => photo.shared)
      : target.ownHasPhoto === true && target.ownPhotoShared === true;
  const commentShared = target.ownHasComment === true && target.ownCommentShared === true;
  if (commentShared && !photosShared) return "Din kommentar finns redan där.";
  if (photosShared && !commentShared) {
    return photos.length > 1 ? "Dina bilder finns redan där." : "Din bild finns redan där.";
  }
  return null;
}

/**
 * En kort rad om vad en vald grupp får se av besöket (Issue #597). Raden
 * visas bara när den säger något utöver att du själv syns: vilka andra
 * deltagare som syns med namn och hur många som visas anonymt. När gruppen
 * redan har besöket säger den i stället vad av ditt innehåll som redan finns där.
 */
export function shareVisibilityLine(
  target: ShareVisibilityLike,
  currentUserId: string,
): string | null {
  if (target.alreadyLinked) return alreadySharedLine(target);
  const others = target.visibleParticipants
    .filter((participant) => participant.id !== currentUserId)
    .map((participant) => participant.name);
  const includesMe = target.visibleParticipants.some(
    (participant) => participant.id === currentUserId,
  );
  const parts: string[] = [];
  if (others.length > 0) {
    const who = joinSwedishList(includesMe ? [...others, "du"] : others);
    parts.push(`${who} syns${target.relevantReviewCount > 0 ? " med betyg" : ""}.`);
  }
  const anonymous = target.externalParticipantCount;
  if (anonymous > 0) {
    parts.push(
      `${anonymous} ${anonymous === 1 ? "annan deltagare" : "andra deltagare"} visas anonymt.`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : null;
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
