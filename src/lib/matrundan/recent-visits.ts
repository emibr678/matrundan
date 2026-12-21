import type { Visit } from "./types";

export function recentVisits(visits: Visit[]) {
  return [...visits].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
}

export function previewComment(visit: Visit, viewerId: string) {
  const comments = visit.visibleReviews?.filter(
    (review) =>
      visit.participantIds.includes(review.userId) &&
      review.commentVisible &&
      review.comment?.trim(),
  );
  const selected = comments?.find((review) => review.userId !== viewerId) ?? comments?.[0];
  if (selected) return { text: selected.comment?.trim(), author: selected.userId, id: selected.id };
  if (!visit.visibleReviews && visit.linkType !== "shared" && visit.comment?.trim()) {
    // Den aggregerade kommentaren bär sitt upphov när det är en faktisk deltagare.
    const author =
      visit.commentAuthorId && visit.participantIds.includes(visit.commentAuthorId)
        ? visit.commentAuthorId
        : undefined;
    return { text: visit.comment.trim(), author, id: undefined };
  }
}

export function formatRecentDate(iso: string, now = new Date()) {
  // Besöksdatum är kalenderdagar. Klockslag och sommartid ska inte flytta gränsen.
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(iso.slice(0, 10) + "T00:00:00Z");
  const days = (today - day.getTime()) / 86_400_000;
  if (days === 0) return "Idag";
  if (days === 1) return "Igår";
  if (days > 1 && days < 7) return `För ${days} dagar sedan`;
  if (days >= 7 && days < 14) return "För en vecka sedan";
  if (days >= 14 && days < 30) return `För ${Math.floor(days / 7)} veckor sedan`;
  return day.toLocaleDateString("sv-SE", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

type NamedPerson = { id: string; name: string };

/**
 * Kompakt visningsnamn för Hems smala rader: första ordet, men hela namnet om
 * någon annan i gruppen börjar med samma ord (skiftlägesokänsligt). Det är en
 * ren presentation – fullständigt namn finns kvar i besöksdetaljen.
 */
export function compactPersonName(person: NamedPerson, everyone: readonly NamedPerson[]) {
  const full = person.name.trim().replace(/\s+/g, " ");
  const first = full.split(" ")[0] ?? "";
  if (!first || first === full) return full;
  const key = first.toLocaleLowerCase("sv-SE");
  const clash = everyone.some(
    (other) =>
      other.id !== person.id &&
      other.name.trim().split(/\s+/)[0]?.toLocaleLowerCase("sv-SE") === key,
  );
  return clash ? full : first;
}

/** Sammanfattning av faktiska deltagare: högst två namn, resten som "+N". */
export function summarizeVisitPeople(
  people: readonly NamedPerson[],
  externalCount: number,
  groupMembers: readonly NamedPerson[],
  maxNames = 2,
) {
  const everyone = [...groupMembers, ...people];
  const shown = people.slice(0, maxNames).map((person) => ({
    person,
    label: compactPersonName(person, everyone),
  }));
  const more = people.length - shown.length + Math.max(0, externalCount);
  const names = people.map((person) => person.name.trim());
  const accessible = [
    ...names,
    ...(externalCount > 0 ? [`${externalCount} utanför gruppen`] : []),
  ].join(", ");
  return { shown, more, accessible };
}
