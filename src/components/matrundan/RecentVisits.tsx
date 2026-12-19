import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Star } from "lucide-react";
import { MemberAvatar } from "./MemberAvatar";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import {
  formatRecentDate,
  previewComment,
  recentVisits,
  summarizeVisitPeople,
} from "@/lib/matrundan/recent-visits";
import { useStore } from "@/lib/matrundan/store";
import type { Place, Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { formatVisitContext, visitHasScore } from "@/lib/matrundan/visit-context";
import { getVisitPhotos } from "@/lib/matrundan/visit-photo";

function VisitThumbnail({
  visit,
  place,
  featured,
}: {
  visit: Visit;
  place: Place;
  featured: boolean;
}) {
  const photos = getVisitPhotos(visit);
  const url = photos[0]?.url;
  const [failedUrl, setFailedUrl] = React.useState<string>();
  if (!url || failedUrl === url) {
    return (
      <span
        aria-hidden="true"
        className="grid size-14 shrink-0 place-items-center rounded-xl bg-secondary text-2xl"
      >
        {resolvePlaceSymbol(place)}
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

function VisitQuote({ visit, place }: { visit: Visit; place: Place }) {
  const { state, memberById } = useStore();
  const quote = previewComment(visit, state.currentUserId);
  const author = quote?.author
    ? (visit.participants?.find((person) => person.id === quote.author) ?? memberById(quote.author))
    : undefined;
  return quote?.id && author ? (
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
  ) : quote ? (
    <p className="mt-2 line-clamp-2 text-sm [overflow-wrap:anywhere]">”{quote.text}”</p>
  ) : null;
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
        <h2 id="recent-visits" className="font-display text-lg font-semibold">
          {visits.length === 1 ? "Senaste besöket" : "Senaste besöken"}
        </h2>
        <Link
          to="/besok"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary hover:underline"
        >
          Alla besök <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
        {visits.map((visit, index) => {
          const place = getPlace(visit.placeId);
          if (!place) return null;
          const featured = index === 0;
          const date = formatRecentDate(visit.date);
          return (
            <article key={visit.id} className="relative px-4 py-3 hover:bg-accent/35">
              <div className="grid grid-cols-[4rem_minmax(0,1fr)_1rem] items-center gap-x-3 sm:grid-cols-[5rem_minmax(0,1fr)_1rem]">
                <div
                  className={featured ? "flex justify-center self-start" : "flex justify-center"}
                >
                  <VisitThumbnail visit={visit} place={place} featured={featured} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-semibold leading-tight [overflow-wrap:anywhere]">
                    <Link
                      to="/besok"
                      search={{ visit: visit.id }}
                      aria-label={`Öppna besöket på ${place.name} · ${date}`}
                      className="after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      {place.name}
                    </Link>
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {date} <span className="inline-block">· {formatVisitContext(visit)}</span>
                  </p>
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
              {featured && <VisitQuote visit={visit} place={place} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}
