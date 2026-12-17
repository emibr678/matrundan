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
    return { text: visit.comment.trim(), author: undefined, id: undefined };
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
