import type { VisibleReview, Visit } from "./types";

type CommentCandidate = Pick<VisibleReview, "userId" | "comment" | "commentVisible">;

export interface VisitCommentSelection {
  text: string;
  authorId: string;
}

/**
 * Besökets representativa kommentar: den första synliga, icke-tomma
 * kommentaren från en faktisk deltagare, i den ordning omdömena levereras.
 *
 * Text och författare härleds alltid från samma omdöme så att en kommentar
 * aldrig kopplas till fel person. Registreraren används aldrig som gissning.
 * Servern returnerar redan bara omdömen som är synliga i den aktiva gruppen;
 * deltagarkontrollen är samma regel som för besökets betygsunderlag.
 */
export function selectVisitComment(
  reviews: readonly CommentCandidate[] | undefined,
  participantIds: readonly string[],
): VisitCommentSelection | null {
  const review = (reviews ?? []).find(
    (candidate) =>
      participantIds.includes(candidate.userId) &&
      candidate.commentVisible &&
      Boolean(candidate.comment?.trim()),
  );
  return review?.comment ? { text: review.comment, authorId: review.userId } : null;
}

/**
 * Namnet på kommentarens författare, endast när det redan är synligt i
 * gruppen som deltagare eller medlem. Saknas namnet visas kommentaren utan
 * namn hellre än med en gissning.
 */
export function visitCommentAuthorName(
  visit: Pick<Visit, "participants" | "participantIds" | "commentAuthorId">,
  memberName: (memberId: string) => string | null | undefined,
): string | null {
  const authorId = visit.commentAuthorId;
  if (!authorId || !visit.participantIds.includes(authorId)) return null;
  const participant = visit.participants?.find(
    (item) => item.id === authorId && item.status !== "guest",
  );
  return participant?.name?.trim() || memberName(authorId)?.trim() || null;
}
