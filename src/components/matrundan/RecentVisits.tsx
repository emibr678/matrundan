import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Star } from "lucide-react";
import { MemberAvatar } from "./MemberAvatar";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import { previewComment, recentVisits } from "@/lib/matrundan/recent-visits";
import { formatDate, useStore } from "@/lib/matrundan/store";
import type { Place, Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { formatVisitContext, visitHasScore } from "@/lib/matrundan/visit-context";
import { getVisitPhotos } from "@/lib/matrundan/visit-photo";

function VisitThumbnail({ visit, place, featured }: { visit: Visit; place: Place; featured: boolean }) {
  const photos = getVisitPhotos(visit);
  const url = photos[0]?.url;
  const [failedUrl, setFailedUrl] = React.useState<string>();
  if (!url || failedUrl === url) {
    return (
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary text-2xl">
        {resolvePlaceSymbol(place)}
      </span>
    );
  }
  return (
    <span className={featured ? "relative size-20 shrink-0 sm:size-24" : "relative size-12 shrink-0"}>
      <img alt="" src={url} onError={() => setFailedUrl(url)} className="size-full rounded-xl object-cover" />
      {photos.length > 1 && (
        <span className="absolute bottom-1 right-1 rounded-full bg-background/95 px-1.5 text-xs font-medium">
          +{photos.length - 1}
        </span>
      )}
    </span>
  );
}

function VisitMemory({ visit, place }: { visit: Visit; place: Place }) {
  const { state, memberById } = useStore();
  const people = visit.participants?.length ? visit.participants :
    visit.participantIds.flatMap((id) => {
      const member = memberById(id);
      return member ? [member] : [];
    });
  const external = visit.externalParticipantCount ?? 0;
  const quote = previewComment(visit, state.currentUserId);
  const author = people.find((person) => person.id === quote?.author);
  return (
    <>
      {people.length || external ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          {people.slice(0, 3).map((person) => (
            <span key={person.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary py-0.5 pl-0.5 pr-2">
              <MemberAvatar member={person} size={20} />
              <span className="truncate">{person.name}</span>
            </span>
          ))}
          {people.length > 3 && <span>+{people.length - 3} till</span>}
          {external > 0 && <span>+{external} utanför gruppen</span>}
        </div>
      ) : null}
      {quote?.id && author ? (
        <Link
          to="/besok"
          search={{ visit: visit.id, review: quote.id }}
          aria-label={`Öppna omdömet från ${author.name} om ${place.name}`}
          className="relative mt-2 block rounded-lg bg-secondary/40 px-3 py-2 text-sm [overflow-wrap:anywhere] hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="block text-xs font-medium">{author.name}</span>
          <span className="line-clamp-2">”{quote.text}”</span>
        </Link>
      ) : quote ? (
        <p className="mt-2 line-clamp-2 text-sm [overflow-wrap:anywhere]">”{quote.text}”</p>
      ) : null}
    </>
  );
}

export function RecentVisits() {
  const { state, getPlace } = useStore();
  const visits = React.useMemo(
    () => recentVisits(state.visits.filter((visit) => getPlace(visit.placeId))),
    [state.visits, getPlace],
  );
  if (!visits.length) return null;
  return (
    <section aria-labelledby="recent-visits">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-2">
        <h2 id="recent-visits" className="font-display text-lg font-semibold">{visits.length === 1 ? "Senaste besöket" : "Senaste besöken"}</h2>
        <Link to="/besok" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
          Alla besök <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card shadow-sm">
        {visits.map((visit, index) => {
          const place = getPlace(visit.placeId);
          if (!place) return null;
          const featured = index === 0;
          return (
            <article key={visit.id} className="relative rounded-2xl px-4 py-3 hover:bg-accent/35">
              <div className="flex items-center gap-3">
                <VisitThumbnail visit={visit} place={place} featured={featured} />
                <div className="min-w-0 flex-1">
                  <h3 className={featured ? "font-display text-xl font-semibold leading-tight [overflow-wrap:anywhere]" : "line-clamp-2 font-medium [overflow-wrap:anywhere]"}>
                    <Link to="/besok" search={{ visit: visit.id }}
                      aria-label={`Öppna besöket på ${place.name} ${formatDate(visit.date)}`}
                      className="after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring">
                      {place.name}
                    </Link>
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(visit.date)} · {formatVisitContext(visit)}
                  </p>
                  {featured && visitHasScore(visit) && visit.overall > 0 && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs">
                      <Star aria-hidden="true" className="size-3.5 fill-mustard" />
                      {formatRating(visit.overall)} av 5
                    </span>
                  )}
                </div>
                {!featured && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
              </div>
              {featured && <VisitMemory visit={visit} place={place} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}
