import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Star, Users2 } from "lucide-react";

import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { VisitPhoto } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { visitPhotoLabel, type VisitPerson } from "@/lib/matrundan/visit-people";
import { photoKey } from "@/lib/matrundan/visit-photo";
import { cn } from "@/lib/utils";

import { MemberAvatar } from "./MemberAvatar";
import { PhotoCarousel, type PhotoCarouselHandle } from "./PhotoCarousel";

const MANY_PEOPLE = 6;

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
  PhotoCarouselHandle,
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
        <PhotoCarousel
          ref={carouselRef}
          label="Bilder från besöket"
          items={photos.map((photo) => {
            const owner = people.find((person) => person.id === photo.uploadedBy);
            const label = visitPhotoLabel(owner);
            return {
              key: photoKey(photo),
              url: photo.url,
              label,
              tag: !solo && owner ? label : undefined,
            };
          })}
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
