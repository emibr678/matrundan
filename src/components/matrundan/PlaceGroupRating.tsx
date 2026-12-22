import { Coins, HandPlatter, Sparkles, Star, UtensilsCrossed, type LucideIcon } from "lucide-react";
import {
  hasPlaceRatingAspects,
  placeOverallRating,
  placeRatingAspects,
} from "@/lib/matrundan/place-rating-aspects";
import type { Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";

/**
 * Gruppens betyg för hela stället: samma rubrik, delar och ikoner som
 * besöksarkets betyg för ett enskilt besök. Helhetsbetyget upprepas uppe till
 * höger eftersom namnet ofta har scrollat ur bild här, och underlaget avser
 * helhetsbetyget. Atmosfär visas bara när något omdöme har den.
 */
export function PlaceGroupRating({ visits }: { visits: Visit[] }) {
  const aspects = placeRatingAspects(visits);
  if (!hasPlaceRatingAspects(aspects)) return null;
  const rating = placeOverallRating(visits);
  const items: { label: string; value: number; icon: LucideIcon }[] = [
    { label: "Smak", value: aspects.taste, icon: UtensilsCrossed },
    { label: "Service", value: aspects.service, icon: HandPlatter },
    { label: "Prisvärt", value: aspects.value, icon: Coins },
    ...(aspects.atmosphere > 0
      ? [{ label: "Atmosfär", value: aspects.atmosphere, icon: Sparkles }]
      : []),
  ];

  return (
    <section
      aria-labelledby="place-group-rating-heading"
      className="rounded-3xl border border-border/70 bg-card px-4 pb-3.5 pt-3 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="place-group-rating-heading" className="font-display text-base">
            Gruppens betyg
          </h2>
          <p className="text-xs text-muted-foreground">
            {rating.count === 1 ? "1 omdöme" : `${rating.count} omdömen`} från {rating.visits} besök
          </p>
        </div>
        {rating.count > 0 ? (
          <p className="inline-flex shrink-0 items-center gap-1 font-display text-xl font-semibold">
            <Star aria-hidden="true" className="size-[18px] fill-mustard text-mustard-foreground" />
            <span className="sr-only">Helhetsbetyg </span>
            {formatRating(rating.overall)}
            <span className="sr-only"> av 5</span>
          </p>
        ) : null}
      </div>
      <dl
        aria-label="Betygsdetaljer"
        className={`mt-2.5 grid gap-1 sm:flex sm:gap-6 ${items.length === 4 ? "grid-cols-4" : "grid-cols-3"}`}
      >
        {items.map(({ label, value, icon: Icon }) => (
          <div key={label} className="flex min-w-0 flex-col items-center text-center sm:w-20">
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-full bg-mustard/25"
            >
              <Icon className="size-4 text-mustard-foreground" />
            </span>
            <dt className="order-last truncate text-[11px] leading-tight text-muted-foreground">
              {label}
            </dt>
            <dd className="mt-1 inline-flex items-center gap-0.5 text-[15px] font-semibold leading-tight">
              <Star aria-hidden="true" className="size-3 fill-mustard text-mustard-foreground" />
              {formatRating(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
