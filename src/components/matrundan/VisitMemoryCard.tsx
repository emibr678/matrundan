import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Star, Users2 } from "lucide-react";

import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { VisitPhoto } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { possessiveName, type VisitPerson } from "@/lib/matrundan/visit-people";
import { photoKey } from "@/lib/matrundan/visit-photo";
import { smoothUnlessReduced } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { MemberAvatar } from "./MemberAvatar";
import { MissingVisitPhoto } from "./MissingVisitPhoto";

export interface VisitCarouselHandle {
  show: (index: number) => void;
}

/** Så länge får en påbörjad rörelse på sig innan svepet räknas som användarens. */
const PROGRAMMATIC_SCROLL_MS = 900;
const MANY_PEOPLE = 6;

/**
 * Besökets bilder i en karusell. `onSwipe` anropas bara när personen själv
 * bläddrar, aldrig när karusellen flyttas av ett tryck på ett ansikte.
 */
const VisitPhotoCarousel = React.forwardRef<
  VisitCarouselHandle,
  {
    photos: VisitPhoto[];
    people: VisitPerson[];
    showOwner: boolean;
    onSwipe: (index: number) => void;
    onOpen: (index: number) => void;
  }
>(function VisitPhotoCarousel({ photos, people, showOwner, onSwipe, onOpen }, ref) {
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const indexRef = React.useRef(0);
  const targetRef = React.useRef<number | null>(null);
  const timerRef = React.useRef<number | undefined>(undefined);

  const releaseTarget = React.useCallback(() => {
    window.clearTimeout(timerRef.current);
    targetRef.current = null;
  }, []);

  React.useEffect(() => releaseTarget, [releaseTarget]);

  React.useImperativeHandle(ref, () => ({
    show(index) {
      const scroller = scrollerRef.current;
      if (!scroller || index < 0 || index === indexRef.current) return;
      targetRef.current = index;
      indexRef.current = index;
      window.clearTimeout(timerRef.current);
      // Webbläsaren kan avbryta en mjuk rörelse, till exempel om sidan ritas om på vägen.
      // Då hoppar karusellen sista biten, så att bilden alltid hör till den markerade.
      timerRef.current = window.setTimeout(() => {
        scroller.scrollTo({ left: index * scroller.clientWidth, behavior: "auto" });
        releaseTarget();
      }, PROGRAMMATIC_SCROLL_MS);
      scroller.scrollTo({ left: index * scroller.clientWidth, behavior: smoothUnlessReduced() });
    },
  }));

  function syncIndex() {
    const scroller = scrollerRef.current;
    if (!scroller?.clientWidth) return;
    if (targetRef.current != null) {
      // Klart först när bilden är helt framme. En rörelse som avbryts på vägen
      // fullföljs av tidsgränsen i `show`.
      const left = targetRef.current * scroller.clientWidth;
      if (Math.abs(scroller.scrollLeft - left) < 2) releaseTarget();
      return;
    }
    const index = Math.max(
      0,
      Math.min(photos.length - 1, Math.round(scroller.scrollLeft / scroller.clientWidth)),
    );
    if (index === indexRef.current) return;
    indexRef.current = index;
    onSwipe(index);
  }

  return (
    <section
      ref={scrollerRef}
      aria-label="Bilder från besöket"
      onScroll={syncIndex}
      onPointerDown={releaseTarget}
      onWheel={releaseTarget}
      className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden"
    >
      {photos.map((photo, index) => {
        const owner = people.find((person) => person.id === photo.uploadedBy);
        const label = owner
          ? owner.own
            ? "Din bild"
            : `${possessiveName(owner.name)} bild`
          : "Bild från besöket";
        const tag =
          "pointer-events-none absolute top-2.5 rounded-full bg-card px-2.5 py-1 text-[13px] leading-tight font-semibold text-card-foreground shadow-sm";
        return (
          <div
            key={photoKey(photo)}
            role="group"
            aria-label={label}
            className="relative w-full shrink-0 snap-start"
          >
            <button
              type="button"
              onClick={() => onOpen(index)}
              aria-label={`Öppna bild ${index + 1} av ${photos.length}: ${label.toLocaleLowerCase("sv-SE")}`}
              className="block aspect-[2/1] w-full bg-muted focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
            >
              {photo.url ? (
                <img src={photo.url} alt="" className="h-full w-full object-cover" />
              ) : (
                <MissingVisitPhoto />
              )}
            </button>
            {showOwner && owner ? (
              <span aria-hidden="true" className={cn(tag, "left-2.5 max-w-[60%] truncate")}>
                {label}
              </span>
            ) : null}
            {photos.length > 1 ? (
              <span aria-hidden="true" className={cn(tag, "right-2.5 tabular-nums")}>
                {index + 1} av {photos.length}
              </span>
            ) : null}
          </div>
        );
      })}
    </section>
  );
});

const SEAT =
  "pointer-events-auto flex max-w-21 min-w-0 flex-col items-center gap-0.5 rounded-xl text-center outline-none";

/** Ansiktena som sitter längs bildens nederkant, med namn och betyg. */
function VisitSeats({
  people,
  externalCount,
  focusedId,
  ownTurn,
  overlapping,
  onPick,
  onAddOwn,
}: {
  people: VisitPerson[];
  externalCount: number;
  focusedId: string | null;
  ownTurn: boolean;
  overlapping: boolean;
  onPick: (person: VisitPerson) => void;
  onAddOwn: () => void;
}) {
  const count = people.length + (externalCount > 0 ? 1 : 0);
  const scrolls = count > MANY_PEOPLE;
  const face = count >= MANY_PEOPLE ? 42 : 46;
  const seatWidth = scrolls ? "w-15 shrink-0" : "flex-1";

  return (
    <div
      role="group"
      aria-label="Deltagare"
      className={cn(
        "pointer-events-none relative flex px-2.5 pb-3.5",
        overlapping ? "-mt-6.5" : "mt-0.5",
        scrolls
          ? "[scrollbar-width:none] gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden"
          : count < 4
            ? "justify-center gap-7"
            : "justify-between gap-0.5",
      )}
    >
      {people.map((person) => {
        const name = person.own ? "Du" : person.name;
        const turn = person.own && ownTurn;
        const focused = person.id === focusedId;
        const status =
          person.status === "guest"
            ? "Gäst"
            : person.status === "left" && person.overall == null
              ? "Tidigare medlem"
              : null;
        const content = (
          <>
            <span
              className={cn(
                "rounded-full border-[3px] transition-colors",
                turn
                  ? "border-dashed border-primary bg-background"
                  : focused
                    ? "border-primary bg-background"
                    : "border-background bg-background",
              )}
            >
              <MemberAvatar member={{ ...person, avatar: person.avatar ?? "🙂" }} size={face} />
            </span>
            {turn ? (
              <span className="text-[13px] leading-tight font-semibold whitespace-nowrap text-foreground underline decoration-primary decoration-2 underline-offset-2">
                Din tur
              </span>
            ) : (
              <span className="max-w-full truncate text-[13px] leading-tight">{name}</span>
            )}
            {!turn && person.overall != null ? (
              <span className="flex items-center gap-0.5 text-sm leading-tight font-semibold">
                <Star
                  aria-hidden="true"
                  className="h-3.5 w-3.5 fill-mustard stroke-mustard-foreground/50"
                />
                {formatRating(person.overall)}
              </span>
            ) : status ? (
              <span className="text-xs leading-tight text-foreground/75">{status}</span>
            ) : null}
          </>
        );
        const canFocus = Boolean(person.review) || person.photoCount > 0;
        if (!turn && !canFocus) {
          return (
            <div key={person.id} className={cn(SEAT, seatWidth)}>
              {content}
            </div>
          );
        }
        const rating = person.overall != null ? `, betyg ${formatRating(person.overall)} av 5` : "";
        return (
          <button
            key={person.id}
            type="button"
            aria-pressed={turn ? undefined : focused}
            aria-label={
              turn
                ? "Din tur att lämna omdöme"
                : `${name}${rating}. Visa ${person.photoCount > 0 ? "bilder och omdöme" : "omdöme"}`
            }
            onClick={() => (turn ? onAddOwn() : onPick(person))}
            className={cn(
              SEAT,
              seatWidth,
              "cursor-pointer focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            {content}
          </button>
        );
      })}
      {externalCount > 0 ? (
        <div
          className={cn(SEAT, seatWidth)}
          title="Personer utanför den här gruppen visas anonymt."
        >
          <span
            aria-hidden="true"
            className="rounded-full border-[3px] border-background bg-background"
          >
            <span
              className="grid place-items-center rounded-full bg-secondary text-muted-foreground"
              style={{ width: face, height: face }}
            >
              <Users2 className="h-5 w-5" />
            </span>
          </span>
          <span className="text-[13px] leading-tight">+{externalCount}</span>
          <span className="text-xs leading-tight text-foreground/75">utanför gruppen</span>
        </div>
      ) : null}
    </div>
  );
}

/** Besökskortet överst på besökssidan: stället, bilderna och de som var med. */
export const VisitMemoryCard = React.forwardRef<
  VisitCarouselHandle,
  {
    placeId: string;
    placeName: string;
    line: string;
    badges?: React.ReactNode;
    photos: VisitPhoto[];
    people: VisitPerson[];
    externalCount: number;
    solo: boolean;
    focusedId: string | null;
    ownTurn: boolean;
    onPick: (person: VisitPerson) => void;
    onAddOwn: () => void;
    onSwipe: (index: number) => void;
    onOpenPhoto: (index: number) => void;
  }
>(function VisitMemoryCard(
  {
    placeId,
    placeName,
    line,
    badges,
    photos,
    people,
    externalCount,
    solo,
    focusedId,
    ownTurn,
    onPick,
    onAddOwn,
    onSwipe,
    onOpenPhoto,
  },
  carouselRef,
) {
  return (
    <section className="overflow-hidden rounded-3xl bg-sage/45">
      <Link
        to="/matstallen/$placeId"
        params={{ placeId }}
        aria-label={`Till ${placeName}`}
        className="flex min-h-14 items-center gap-3 py-3.5 pr-3.5 pl-4 transition-colors hover:bg-sage/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1">
          <SheetTitle className="font-display text-[22px] leading-tight font-semibold [overflow-wrap:anywhere]">
            {placeName}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-sm text-foreground/75">{line}</SheetDescription>
          {badges}
        </span>
        <ChevronRight className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      </Link>
      {photos.length > 0 ? (
        <VisitPhotoCarousel
          ref={carouselRef}
          photos={photos}
          people={people}
          showOwner={!solo}
          onSwipe={onSwipe}
          onOpen={onOpenPhoto}
        />
      ) : null}
      {solo ? null : (
        <VisitSeats
          people={people}
          externalCount={externalCount}
          focusedId={focusedId}
          ownTurn={ownTurn}
          overlapping={photos.length > 0}
          onPick={onPick}
          onAddOwn={onAddOwn}
        />
      )}
    </section>
  );
});
