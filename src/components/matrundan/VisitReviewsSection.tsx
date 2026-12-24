import * as React from "react";
import { MessageCircle, Star, UsersRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/matrundan/store";
import type { Visit, VisitPhoto, VisibleReview } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { visitHasScore } from "@/lib/matrundan/visit-context";
import {
  possessiveName,
  visitReviewElementId,
  type VisitPeople,
  type VisitPerson,
} from "@/lib/matrundan/visit-people";
import { cn } from "@/lib/utils";

import { EditReviewDialog } from "./EditReviewDialog";
import { MemberAvatar } from "./MemberAvatar";
import { ReviewReactionBar, VisitReviewReactionsProvider } from "./ReviewReactions";
import { PILL_ACTION } from "./VisitFlowCards";
import { VISIT_CARD, VISIT_CARD_TITLE } from "./VisitRatingCard";

/** Så många omdömen visas direkt. Resten fälls ut på begäran eller när någon markeras. */
const INITIAL_VISIBLE_REVIEWS = 6;

/** Omdömena på besökssidan, ett per person med det egna först. */
export function VisitReviewsSection({
  visit,
  visitPeople,
  placeName,
  groupArchived,
  demoReadOnly,
  focusedId,
  openedReviewId = null,
  onOpenPhoto,
  onShare,
  addOwn,
  onChanged,
}: {
  visit: Visit;
  visitPeople: VisitPeople;
  placeName: string;
  groupArchived: boolean;
  demoReadOnly: boolean;
  /** Personen som är markerad via ansiktet, karusellen eller en länk. */
  focusedId: string | null;
  /** Omdömet som sidan öppnades vid; visas i sin helhet. */
  openedReviewId?: string | null;
  onOpenPhoto: (index: number) => void;
  /** Saknas när besöket inte kan läggas till i fler grupper. */
  onShare?: () => void;
  /** Ingången till det egna bidraget när den hör hemma i listan (Ett glas). */
  addOwn?: React.ReactNode;
  onChanged: () => void | Promise<void>;
}) {
  const { memberById } = useStore();
  const { people, photos, summary, solo } = visitPeople;
  const [showAll, setShowAll] = React.useState(false);
  const headingId = `visit-reviews-${visit.id}`;
  const scored = visitHasScore(visit);
  const focusedIndex = summary.reviews.findIndex((review) => review.userId === focusedId);
  const expanded = showAll || focusedIndex >= INITIAL_VISIBLE_REVIEWS;
  const visibleReviews = expanded
    ? summary.reviews
    : summary.reviews.slice(0, INITIAL_VISIBLE_REVIEWS);

  React.useEffect(() => {
    // Det som fällts ut för en markerad person fälls inte ihop igen av nästa tryck.
    if (focusedIndex >= INITIAL_VISIBLE_REVIEWS) setShowAll(true);
  }, [focusedIndex]);

  const title = scored
    ? solo
      ? "Ditt omdöme"
      : "Omdömen"
    : solo
      ? "Din kommentar"
      : "Kommentarer";
  const noun = scored ? "omdömen" : "kommentarer";

  return (
    <VisitReviewReactionsProvider
      visit={visit}
      groupArchived={groupArchived}
      demoReadOnly={demoReadOnly}
    >
      <section aria-labelledby={headingId} className={cn(VISIT_CARD, "pb-1.5")}>
        <h3 id={headingId} className={VISIT_CARD_TITLE}>
          {title}
        </h3>
        {summary.reviews.length === 0 ? (
          <p className="pt-1.5 pb-2.5 text-[15px] text-muted-foreground">
            {scored ? "Inget omdöme ännu." : "Ingen kommentar ännu."}
          </p>
        ) : (
          <div className="divide-y divide-border/70">
            {visibleReviews.map((review) => {
              const person = people.find((item) => item.id === review.userId);
              const member = memberById(review.userId);
              return (
                <ReviewRow
                  key={review.id}
                  visit={visit}
                  review={review}
                  person={
                    person ?? {
                      id: review.userId,
                      name: member?.name ?? "Deltagare",
                      avatar: member?.avatar,
                      avatarImage: member?.avatarImage,
                      status: "active",
                      own: false,
                      review,
                      overall: null,
                      photoCount: 0,
                      firstPhotoIndex: -1,
                    }
                  }
                  photo={person ? photos[person.firstPhotoIndex] : undefined}
                  solo={solo}
                  focused={review.userId === focusedId}
                  opened={review.id === openedReviewId}
                  placeName={placeName}
                  editable={!groupArchived && !demoReadOnly}
                  scoreless={!scored}
                  onOpenPhoto={onOpenPhoto}
                  onShare={onShare}
                  onChanged={onChanged}
                />
              );
            })}
          </div>
        )}
        {summary.reviews.length > INITIAL_VISIBLE_REVIEWS && !expanded ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 w-full text-sm text-primary"
            onClick={() => setShowAll(true)}
          >
            Visa alla {summary.reviews.length} {noun}
          </Button>
        ) : null}
        {summary.legacyComment ? (
          <div className="flex items-start gap-2 border-t border-border/70 py-3 text-sm leading-relaxed text-muted-foreground">
            <MessageCircle className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium text-foreground">Minnesnotering från besöket: </span>
              {summary.legacyComment}
            </p>
          </div>
        ) : null}
        {addOwn ? <div className="pt-1 pb-2.5">{addOwn}</div> : null}
      </section>
    </VisitReviewReactionsProvider>
  );
}

function ReviewRow({
  visit,
  review,
  person,
  photo,
  solo,
  focused,
  opened,
  placeName,
  editable,
  scoreless,
  onOpenPhoto,
  onShare,
  onChanged,
}: {
  visit: Visit;
  review: VisibleReview;
  person: VisitPerson;
  photo?: VisitPhoto;
  solo: boolean;
  focused: boolean;
  opened: boolean;
  placeName: string;
  editable: boolean;
  scoreless: boolean;
  onOpenPhoto: (index: number) => void;
  onShare?: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const [commentExpanded, setCommentExpanded] = React.useState(opened);
  const { own, name } = person;
  const comment = review.comment?.trim();
  const showComment = Boolean(comment && (own || review.commentVisible));
  const longComment = showComment && (comment?.length ?? 0) > 220;
  const canEdit =
    own &&
    editable &&
    (scoreless || review.overall != null || review.reviewModel != null || Boolean(comment));

  return (
    <div
      id={visitReviewElementId(review.id)}
      data-review-id={review.id}
      data-review-highlighted={focused ? "true" : undefined}
      tabIndex={-1}
      className={cn(
        "-mx-2 scroll-mt-3 px-2 py-3 transition-colors duration-300 outline-none first:rounded-t-xl last:rounded-b-xl",
        focused && "bg-primary/10",
      )}
    >
      {solo ? null : (
        <div className="flex min-h-11 min-w-0 items-center gap-3">
          <MemberAvatar member={{ ...person, avatar: person.avatar ?? "🙂" }} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="min-w-0 truncate text-[15px] font-semibold">{own ? "Du" : name}</p>
              {person.overall != null ? (
                <span
                  className="flex shrink-0 items-center gap-1 text-[15px] font-semibold"
                  data-review-rating
                >
                  <Star
                    className="h-[15px] w-[15px] fill-mustard stroke-mustard-foreground/50"
                    aria-hidden="true"
                  />
                  <span aria-hidden="true">{formatRating(person.overall)}</span>
                  <span className="sr-only">Betyg {formatRating(person.overall)} av 5</span>
                </span>
              ) : null}
            </div>
            {person.status === "left" ? (
              <p className="text-xs text-muted-foreground">Tidigare medlem</p>
            ) : null}
          </div>
          {photo ? (
            <button
              type="button"
              onClick={() => onOpenPhoto(person.firstPhotoIndex)}
              aria-label={`Visa ${own ? "dina" : possessiveName(name)} bilder stort`}
              className="relative h-11 w-11 shrink-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {photo.url ? (
                <img src={photo.url} alt="" className="h-11 w-11 rounded-xl object-cover" />
              ) : (
                <span className="block h-11 w-11 rounded-xl bg-muted" />
              )}
              {person.photoCount > 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-foreground px-1 text-xs leading-none font-semibold text-background"
                >
                  {person.photoCount}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      )}

      <div className={cn("min-w-0 space-y-2.5", solo ? "" : "pt-0.5 pl-13")}>
        {showComment ? (
          <div className="min-w-0">
            <p
              className={cn(
                "text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]",
                longComment && !commentExpanded && "line-clamp-6",
              )}
            >
              {comment}
            </p>
            {longComment ? (
              <button
                type="button"
                className="min-h-11 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-expanded={commentExpanded}
                onClick={() => setCommentExpanded((current) => !current)}
              >
                {commentExpanded ? "Visa mindre" : "Visa mer"}
              </button>
            ) : null}
            {own && !review.commentVisible ? (
              <p className="mt-1 text-[13px] text-muted-foreground">
                Kommentaren är dold i gruppen.
              </p>
            ) : null}
          </div>
        ) : null}
        {comment && review.commentVisible ? (
          <ReviewReactionBar reviewId={review.id} authorName={name} canReact={!own} />
        ) : null}
        {own && (canEdit || onShare) ? (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {canEdit ? (
              <EditReviewDialog
                review={review}
                placeName={placeName}
                scoreless={scoreless || (review.overall == null && !review.reviewModel)}
                isTakeaway={visit.isTakeaway === true}
                onChanged={onChanged}
              />
            ) : null}
            {onShare ? (
              <Button
                type="button"
                variant="outline"
                className={PILL_ACTION}
                aria-label="Lägg till besöket i fler grupper"
                onClick={onShare}
              >
                <UsersRound className="h-4 w-4 text-primary" aria-hidden="true" />
                Fler grupper
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
