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
