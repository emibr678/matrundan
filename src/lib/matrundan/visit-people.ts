import { effectiveReviewOverall } from "./review-model";
import type { Visit, VisitParticipant, VisitPhoto, VisibleReview } from "./types";
import { visitHasScore } from "./visit-context";
import { getVisitPhotos } from "./visit-photo";
import { getVisitReviewSummary, type VisitReviewSummary } from "./visit-reviews";

export interface VisitPerson {
  id: string;
  name: string;
  avatar?: string | null;
  avatarImage?: string | null;
  status: VisitParticipant["status"];
  own: boolean;
  review?: VisibleReview;
  /** Helhetsbetyget när det är synligt i gruppen. */
  overall: number | null;
  photoCount: number;
  /** Platsen för personens första bild i karusellen, eller -1. */
  firstPhotoIndex: number;
}

export interface VisitPeople {
  people: VisitPerson[];
  /** Bilderna grupperade per person, i samma ordning som `people`. */
  photos: VisitPhoto[];
  summary: VisitReviewSummary;
  /** Du är den enda som var med, även räknat utanför gruppen. */
  solo: boolean;
}

/**
 * Samma ordning för ansikten, bilder och omdömen på besökssidan: du själv
 * först, sedan de som skrivit något och sist övriga deltagare och gäster.
 */
export function getVisitPeople(
  visit: Visit,
  participants: VisitParticipant[],
  currentUserId: string,
): VisitPeople {
  const summary = getVisitReviewSummary(visit, currentUserId);
  const reviewOrder = new Map(summary.reviews.map((review, index) => [review.userId, index]));
  const rank = (participant: VisitParticipant) => {
    if (participant.id === currentUserId) return -1;
    if (participant.status === "guest") return summary.reviews.length + 1;
    return reviewOrder.get(participant.id) ?? summary.reviews.length;
  };
  const ordered = [...participants].sort((left, right) => rank(left) - rank(right));

  const byCreation = getVisitPhotos(visit);
  const personOrder = new Map(ordered.map((participant, index) => [participant.id, index]));
  const photos = [...byCreation].sort(
    (left, right) =>
      (personOrder.get(left.uploadedBy) ?? ordered.length) -
      (personOrder.get(right.uploadedBy) ?? ordered.length),
  );

  const scored = visitHasScore(visit);
  const people = ordered.map((participant): VisitPerson => {
    const review = summary.reviews.find((item) => item.userId === participant.id);
    return {
      ...participant,
      own: participant.id === currentUserId,
      review,
      overall:
        scored && review?.ratingVisible
          ? effectiveReviewOverall(review, visit.isTakeaway === true)
          : null,
      photoCount: photos.filter((photo) => photo.uploadedBy === participant.id).length,
      firstPhotoIndex: photos.findIndex((photo) => photo.uploadedBy === participant.id),
    };
  });

  return {
    people,
    photos,
    summary,
    solo: people.length === 1 && people[0].own && !(visit.externalParticipantCount ?? 0),
  };
}

/** Elementet som karusellen, ansiktena och länkar hittar ett omdöme med. */
export function visitReviewElementId(reviewId: string): string {
  return `visit-review-${reviewId}`;
}

/** "Noors", men "Andreas": namn på s, x och z får inget extra s. */
export function possessiveName(name: string): string {
  return /[sxz]$/i.test(name.trim()) ? name.trim() : `${name.trim()}s`;
}

/** Vems bilden är: "Din bild", "Sams bild" eller "Bild från besöket". */
export function visitPhotoLabel(owner: Pick<VisitPerson, "name" | "own"> | undefined): string {
  if (!owner) return "Bild från besöket";
  return owner.own ? "Din bild" : `${possessiveName(owner.name)} bild`;
}

/** "Fredag 18 december", med årtal när besöket inte gjordes i år. */
export function visitDateHeading(iso: string, now = new Date()): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(0, 10)}T12:00:00` : iso);
  const text = date.toLocaleDateString("sv-SE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return text.charAt(0).toLocaleUpperCase("sv-SE") + text.slice(1);
}

/** Ungefär sex rader på mobilen, avkortat vid ett ordslut. */
export function shortenComment(comment: string): string {
  const lines = comment.split("\n");
  const text = lines.length > 7 ? lines.slice(0, 6).join("\n") : comment;
  if (text.length <= 220) return text === comment ? comment : `${text.trimEnd()} …`;
  const cut = text.slice(0, 200);
  const wordEnd = cut.search(/\s\S*$/);
  return `${(wordEnd > 120 ? cut.slice(0, wordEnd) : cut).trimEnd()} …`;
}
