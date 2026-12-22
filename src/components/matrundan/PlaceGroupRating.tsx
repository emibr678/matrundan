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
 * besöksarkets betyg för ett enskilt besök. Helhetsbetyget står som första,
 * avskild kolumn eftersom namnet ofta har scrollat ur bild här, och underlaget
 * avser helhetsbetyget. Atmosfär visas bara när något omdöme har den.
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
      className="rounded-3xl border border-border/70 bg-card px-4 pb-3 pt-3 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:justify-start">
        <h2 id="place-group-rating-heading" className="font-display text-base">
          Gruppens betyg
        </h2>
        <p className="text-xs text-muted-foreground">
          {rating.count === 1 ? "1 omdöme" : `${rating.count} omdömen`} från {rating.visits} besök
        </p>
      </div>
      <dl aria-label="Betygsdetaljer" className="mt-2 flex items-center sm:gap-6">
        {/* Helheten först, avskild, i samma typsnitt som delarna. Fyra delar fyller
            raden kant i kant och linjerar med rubrikraden. Tre delar räcker inte
            till det utan att glesna, så de får jämn luft runt alla. */}
        <div className="flex flex-col items-center self-stretch justify-center border-r border-border/70 pr-3 text-center sm:pr-6">
          <dt className="order-last mt-1 text-[11px] leading-tight text-muted-foreground">
            Helhet
          </dt>
          <dd className="inline-flex items-center gap-1 text-xl font-semibold leading-none">
            <Star aria-hidden="true" className="size-4 fill-mustard text-mustard-foreground" />
            {formatRating(rating.overall)}
          </dd>
        </div>
        {items.map(({ label, value, icon: Icon }, index) => (
          <div
            key={label}
            className={`flex min-w-0 flex-col items-center text-center sm:w-20 ${
              // Fyra delar fyller raden kant i kant; tre får jämn luft runt alla.
              items.length === 4
                ? index === 0
                  ? "ml-3 sm:ml-0"
                  : "ml-auto sm:ml-0"
                : index === items.length - 1
                  ? "mx-auto sm:mx-0"
                  : "ml-auto sm:ml-0"
            }`}
          >
            <span
              aria-hidden="true"
              className="grid size-7 place-items-center rounded-full bg-mustard/25"
            >
              <Icon className="size-3.5 text-mustard-foreground" />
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
