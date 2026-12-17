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
