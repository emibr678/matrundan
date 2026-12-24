import { Star } from "lucide-react";
import { OCCASION_CONTRAST_EXAMPLE } from "@/lib/matrundan/types";
import { OccasionGuideContent } from "./OccasionPicker";

function FiveStars({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
      {label}
      <span role="img" aria-label="fem av fem stjärnor" className="inline-flex gap-px">
        {Array.from({ length: 5 }, (_, index) => (
          <Star
            key={index}
            aria-hidden="true"
            className="h-3.5 w-3.5 fill-mustard stroke-mustard-foreground/50"
          />
        ))}
      </span>
    </span>
  );
}

/**
 * Förklaringen inför första omdömet som eget mellansteg i Registrera besök och
 * Lägg till ditt omdöme (Issue #577). Kvitteras med flödets knapp Jag förstår.
 */
export function FirstReviewIntro() {
  return (
    <section className="space-y-3.5 rounded-3xl border border-border/70 bg-card p-4">
      <h3 className="font-display text-xl leading-tight font-semibold">
        Kul att du ska lämna ditt första omdöme!
      </h3>
      <p className="text-[15px] leading-relaxed">
        I Matrundan skiljer vi på olika typer av{" "}
        <strong className="font-semibold">matupplevelser</strong>.
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <FiveStars label="Gatukök" />
        <FiveStars label="Finkrog" />
      </div>
      <p className="text-[15px] leading-relaxed">{OCCASION_CONTRAST_EXAMPLE}</p>
      <div className="rounded-2xl bg-secondary/50 p-3.5">
        <div className="text-[15px] font-semibold">Tre typer av matupplevelser</div>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
          Ett matställe kan beskrivas med en eller två av dem.
        </p>
        <div className="mt-3">
          <OccasionGuideContent showHeading={false} showIntro={false} showConclusion={false} />
        </div>
      </div>
    </section>
  );
}
