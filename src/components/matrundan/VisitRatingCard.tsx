import * as React from "react";
import {
  ChevronDown,
  Coins,
  HandPlatter,
  Sparkles,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

import { effectiveReviewModel, reviewModelIncludesAtmosphere } from "@/lib/matrundan/review-model";
import type { Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import type { VisitPerson } from "@/lib/matrundan/visit-people";
import { cn } from "@/lib/utils";

import { MemberAvatar } from "./MemberAvatar";

export const VISIT_CARD = "rounded-3xl border border-border/70 bg-card p-4 shadow-sm";
export const VISIT_CARD_TITLE = "font-display text-lg leading-tight font-semibold";

type DetailKey = "taste" | "service" | "value" | "atmosphere";

const DETAILS: Array<{ key: DetailKey; label: string; icon: LucideIcon }> = [
  { key: "taste", label: "Smak", icon: UtensilsCrossed },
  { key: "service", label: "Service", icon: HandPlatter },
  { key: "value", label: "Prisvärt", icon: Coins },
  { key: "atmosphere", label: "Atmosfär", icon: Sparkles },
];

function RatingStar({ className }: { className?: string }) {
  return (
    <Star
      aria-hidden="true"
      className={cn("shrink-0 fill-mustard stroke-mustard-foreground/50", className)}
    />
  );
}

/** Besökets betyg: helheten, delbetygen och en rad per person när man vill jämföra. */
export function VisitRatingCard({
  visit,
  people,
  reviewCount,
  solo,
  focusedId,
}: {
  visit: Visit;
  people: VisitPerson[];
  reviewCount: number;
  solo: boolean;
  focusedId: string | null;
}) {
  const [showAll, setShowAll] = React.useState(false);
  const headingId = React.useId();
  const tableId = React.useId();
  const details = DETAILS.filter(
    ({ key }) => visit[key] != null || (key !== "atmosphere" && visit.taste != null),
  );
  const rated = people.filter((person) => person.overall != null);
  const canCompare = !solo && rated.length > 1 && details.length > 0;
  const columns = {
    gridTemplateColumns: `minmax(0,1.55fr) repeat(${details.length}, minmax(0,1fr))`,
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn(VISIT_CARD, canCompare && "pb-0")}
      data-group-summary
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={headingId} className={VISIT_CARD_TITLE}>
          {solo ? "Ditt betyg" : "Gruppens betyg"}
        </h3>
        {solo ? null : (
          <span className="shrink-0 text-sm text-muted-foreground">
            {reviewCount === 1 ? "1 omdöme" : `${reviewCount} omdömen`}
          </span>
        )}
      </div>

      <div className="mt-3 grid items-center" style={columns}>
        <div
          className={cn(
            "min-w-0",
            details.length > 0 ? "border-r border-border/70 pr-2 text-center" : "text-left",
          )}
          data-group-rating
        >
          <span className={cn("flex items-center gap-1", details.length > 0 && "justify-center")}>
            <RatingStar className="h-5 w-5" />
            <span className="font-display text-[28px] leading-none font-semibold">
              <span aria-hidden="true">{formatRating(visit.overall)}</span>
              <span className="sr-only">
                {solo ? "Ditt helhetsbetyg" : "Gruppens helhetsbetyg"} {formatRating(visit.overall)}{" "}
                av 5
              </span>
            </span>
          </span>
          <span className="mt-1.5 block text-xs text-muted-foreground" aria-hidden="true">
            Helhet
          </span>
        </div>
        {details.map(({ key, label, icon: Icon }) => (
          <div
            key={key}
            className="flex min-w-0 flex-col items-center text-center"
            data-summary-detail={label}
          >
            <span
              aria-hidden="true"
              className="grid h-8 w-8 place-items-center rounded-full bg-mustard/35 text-mustard-foreground dark:text-foreground"
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="mt-1 text-[15px] font-semibold">
              {visit[key] != null ? formatRating(visit[key]) : "–"}
            </span>
            <span className="max-w-full text-xs text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>

      {canCompare ? (
        <>
          {showAll ? (
            <ul
              id={tableId}
              aria-label="Allas betyg"
              className="-mx-2 mt-3 divide-y divide-border/70 border-t border-border/70"
            >
              {rated.map((person) => {
                const review = person.review;
                const model = effectiveReviewModel(review?.reviewModel, visit.isTakeaway === true);
                return (
                  <li
                    key={person.id}
                    data-rating-row={person.id}
                    data-highlighted={person.id === focusedId ? "true" : undefined}
                    className={cn(
                      "grid min-h-11 items-center px-2 py-1.5 transition-colors",
                      person.id === focusedId && "bg-primary/10",
                    )}
                    style={columns}
                  >
                    <span className="flex min-w-0 items-center gap-2 pr-1">
                      <MemberAvatar
                        member={{ ...person, avatar: person.avatar ?? "🙂" }}
                        size={26}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] leading-tight">
                          {person.own ? "Du" : person.name}
                        </span>
                        <span className="flex items-center gap-0.5 text-[13px] leading-tight font-semibold">
                          <RatingStar className="h-3 w-3" />
                          {formatRating(person.overall as number)}
                        </span>
                      </span>
                    </span>
                    {details.map(({ key, label }) => {
                      const value =
                        key === "atmosphere" && !reviewModelIncludesAtmosphere(model)
                          ? null
                          : review?.[key];
                      return (
                        <span key={key} className="text-center text-[15px]">
                          <span className="sr-only">{label} </span>
                          {value != null ? value : "–"}
                        </span>
                      );
                    })}
                  </li>
                );
              })}
            </ul>
          ) : null}
          <button
            type="button"
            aria-expanded={showAll}
            aria-controls={showAll ? tableId : undefined}
            onClick={() => setShowAll((current) => !current)}
            className={cn(
              "flex min-h-12 w-full items-center justify-center gap-1.5 border-t border-border/70 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              !showAll && "mt-3",
            )}
          >
            {showAll ? "Dölj allas betyg" : "Visa allas betyg"}
            <ChevronDown
              aria-hidden="true"
              className={cn("h-4 w-4 transition-transform", showAll && "rotate-180")}
            />
          </button>
        </>
      ) : null}
    </section>
  );
}
