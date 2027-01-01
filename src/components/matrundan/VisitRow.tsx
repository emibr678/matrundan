import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Star } from "lucide-react";
import { MemberAvatar } from "./MemberAvatar";
import { PlaceIdentityMark } from "./PlaceIdentityMark";
import { previewComment, summarizeVisitPeople } from "@/lib/matrundan/recent-visits";
import { useStore } from "@/lib/matrundan/store";
import type { Place, Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { visitHasScore } from "@/lib/matrundan/visit-context";
import { getVisitPhotos } from "@/lib/matrundan/visit-photo";

/**
 * En besöksrad med samma uttryck på Hem och i platsdetaljen: bild eller
 * platssymbol, rubrik, när, betyg och deltagare samt vid behov ett citat.
 * Rubriken bär radens länk; dess `after`-yta gör hela raden klickbar.
 */
export function VisitRow({
  visit,
  place,
  title,
  meta,
  status,
  featured = false,
  showQuote = false,
  quoteLinksToReview = false,
  fallbackSymbol,
}: {
  visit: Visit;
  place: Place;
  /** Rubrikens innehåll, normalt en länk till besöket. */
  title: React.ReactNode;
  meta: React.ReactNode;
  /** Valfri rad under metaraden, till exempel en omdömespåminnelse. */
  status?: React.ReactNode;
  featured?: boolean;
  showQuote?: boolean;
  /** På Hem leder citatet till omdömet; i platsdetaljen ingår det i raden. */
  quoteLinksToReview?: boolean;
  /**
   * Symbol när bild saknas. Hem visar ställets symbol eftersom raderna gäller
   * olika ställen; i platsdetaljen säger tillfället mer än samma symbol igen.
   */
  fallbackSymbol?: string;
}) {
  return (
    <article className="relative px-4 py-3 hover:bg-accent/35">
      <div className="grid grid-cols-[4rem_minmax(0,1fr)_1rem] items-center gap-x-3 sm:grid-cols-[5rem_minmax(0,1fr)_1rem]">
        <div className={featured ? "flex justify-center self-start" : "flex justify-center"}>
          <VisitThumbnail visit={visit} place={place} symbol={fallbackSymbol} featured={featured} />
        </div>
        <div className="min-w-0">
          <h3 className="font-display font-semibold leading-tight [overflow-wrap:anywhere] [&_a]:after:absolute [&_a]:after:inset-0 [&_a]:after:rounded-2xl [&_a:focus-visible]:outline-none [&_a:focus-visible]:after:ring-2 [&_a:focus-visible]:after:ring-inset [&_a:focus-visible]:after:ring-ring">
            {title}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">{meta}</p>
          {status}
          <div className="mt-1 flex min-w-0 items-center gap-x-3 text-xs empty:hidden">
            {visitHasScore(visit) && visit.overall > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1">
                <Star aria-hidden="true" className="size-3.5 fill-mustard" />
                <span aria-hidden="true">{formatRating(visit.overall)}</span>
                <span className="sr-only">Betyg {formatRating(visit.overall)} av 5</span>
              </span>
            )}
            <VisitPeople visit={visit} />
          </div>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="col-start-3 row-start-1 size-4 shrink-0 text-muted-foreground"
        />
      </div>
      {showQuote && <VisitQuote visit={visit} place={place} linkToReview={quoteLinksToReview} />}
    </article>
  );
}

function VisitThumbnail({
  visit,
  place,
  symbol,
  featured,
}: {
  visit: Visit;
  place: Place;
  symbol?: string;
  featured: boolean;
}) {
  const photos = getVisitPhotos(visit);
  const url = photos[0]?.url;
  const [failedUrl, setFailedUrl] = React.useState<string>();
  if (!url || failedUrl === url) {
    if (!symbol) return <PlaceIdentityMark place={place} />;
    return (
      <span
        aria-hidden="true"
        className="grid size-14 shrink-0 place-items-center rounded-xl bg-secondary text-2xl"
      >
        {symbol}
      </span>
    );
  }
  return (
    <span
      className={featured ? "relative size-16 shrink-0 sm:size-20" : "relative size-14 shrink-0"}
    >
      <img
        alt=""
        src={url}
        onError={() => setFailedUrl(url)}
        className="size-full rounded-xl object-cover"
      />
      {photos.length > 1 && (
        <span className="absolute bottom-1 right-1 rounded-full bg-background/95 px-1.5 text-xs font-medium">
          +{photos.length - 1}
        </span>
      )}
    </span>
  );
}

function VisitPeople({ visit }: { visit: Visit }) {
  const { state, memberById } = useStore();
  const people = visit.participants?.length
    ? visit.participants
    : visit.participantIds.flatMap((id) => {
        const member = memberById(id);
        return member ? [member] : [];
      });
  const { shown, more, accessible } = summarizeVisitPeople(
    people,
    visit.externalParticipantCount ?? 0,
    state.members,
  );
  if (!shown.length && !more) return null;
  return (
    <span className="flex min-w-0 items-center gap-x-2">
      <span className="sr-only">Deltagare: {accessible}</span>
      {shown.map(({ person, label }) => (
        <span
          key={person.id}
          aria-hidden="true"
          className="inline-flex min-w-0 items-center gap-1 first:shrink-0 [&:not(:first-child)]:shrink"
        >
          <MemberAvatar member={person} size={16} />
          <span className="max-w-[9ch] truncate sm:max-w-[16ch]">{label}</span>
        </span>
      ))}
      {more > 0 && (
        <span aria-hidden="true" className="shrink-0">
          +{more}
        </span>
      )}
    </span>
  );
}

function VisitQuote({
  visit,
  place,
  linkToReview,
}: {
  visit: Visit;
  place: Place;
  linkToReview: boolean;
}) {
  const { state, memberById } = useStore();
  const quote = previewComment(visit, state.currentUserId);
  const author = quote?.author
    ? (visit.participants?.find((person) => person.id === quote.author) ?? memberById(quote.author))
    : undefined;
  if (!quote) return null;
  if (linkToReview && quote.id && author) {
    return (
      <Link
        to="/besok"
        search={{ visit: visit.id, review: quote.id }}
        aria-label={`Öppna omdömet från ${author.name} om ${place.name}`}
        className="relative mt-2 block border-l-2 border-primary/40 pl-3 text-sm [overflow-wrap:anywhere] hover:border-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="line-clamp-2">
          <strong className="font-medium">{author.name}</strong> · <span>{quote.text}</span>
        </span>
      </Link>
    );
  }
  return (
    <p className="mt-2 border-l-2 border-primary/40 pl-3 text-sm [overflow-wrap:anywhere]">
      <span className="line-clamp-2">
        {author ? (
          <>
            <strong className="font-medium">{author.name}</strong> · <span>{quote.text}</span>
          </>
        ) : (
          <>”{quote.text}”</>
        )}
      </span>
    </p>
  );
}
