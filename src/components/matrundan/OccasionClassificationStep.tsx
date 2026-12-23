import * as React from "react";
import { Check, CircleHelp, Sofa, Sparkles, Zap, type LucideIcon } from "lucide-react";

import {
  normalizeOccasionClassification,
  occasionClassificationHeading,
  occasionClassificationIntro,
  toggleOccasionSelection,
} from "@/lib/matrundan/occasions";
import {
  OCCASION_DESCRIPTION,
  OCCASION_LABEL,
  OCCASION_VALUES,
  type Occasion,
} from "@/lib/matrundan/types";

import { OccasionGuideContent } from "./OccasionPicker";

const OCCASION_ICON: Record<Occasion, LucideIcon> = {
  snabbt: Zap,
  avslappnat: Sofa,
  middag: Sparkles,
};

type TextComponent = React.ElementType<{ className?: string; children?: React.ReactNode }>;

/**
 * Det gemensamma steget där gruppens Typ av upplevelse väljs innan någon
 * betygsätter ett besök på plats. Används av Lägg till ditt omdöme och, med
 * flödesskalet, av Registrera besök (Issue #577). Det finns ingen väg förbi.
 */
export function OccasionClassificationStep({
  placeName,
  groupName,
  value,
  onChange,
  disabled = false,
  titleAs: Title = "h2",
  descriptionAs: Description = "p",
  idPrefix = "occasion-classification",
  showEyebrow = true,
}: {
  placeName: string;
  groupName?: string;
  value: Occasion[];
  onChange: (value: Occasion[]) => void;
  disabled?: boolean;
  /** Dialogens egna rubrik- och beskrivningskomponenter, så att de namnger lagret. */
  titleAs?: TextComponent;
  descriptionAs?: TextComponent;
  idPrefix?: string;
  /** Döljs när flödets rubrikrad redan säger "Typ av upplevelse". */
  showEyebrow?: boolean;
}) {
  const [showGuide, setShowGuide] = React.useState(false);
  const selected = normalizeOccasionClassification(value);
  const atLimit = selected.length >= 2;
  const guideId = `${idPrefix}-guide`;

  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-1.5 text-left">
        {showEyebrow ? (
          <p className="text-xs font-medium text-muted-foreground">Typ av upplevelse</p>
        ) : null}
        <Title className="text-lg font-semibold leading-snug">
          {occasionClassificationHeading(placeName)}
        </Title>
        <Description className="text-sm leading-relaxed text-muted-foreground">
          {occasionClassificationIntro(groupName)}
        </Description>
      </div>

      <div role="group" aria-label="Typ av upplevelse" className="flex flex-col gap-2">
        {OCCASION_VALUES.map((occasion) => {
          const active = selected.includes(occasion);
          const Icon = OCCASION_ICON[occasion];
          const labelId = `${idPrefix}-${occasion}-label`;
          const descriptionId = `${idPrefix}-${occasion}-description`;
          return (
            <button
              key={occasion}
              type="button"
              aria-pressed={active}
              aria-labelledby={labelId}
              aria-describedby={descriptionId}
              disabled={disabled || (atLimit && !active)}
              onClick={() => onChange(toggleOccasionSelection(selected, occasion))}
              className={`flex min-h-[4.5rem] w-full min-w-0 items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                active
                  ? "border-2 border-primary bg-primary/5"
                  : "border-border/70 bg-background hover:bg-secondary/40"
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary/70 text-primary"
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span id={labelId} className="block text-sm font-semibold">
                  {OCCASION_LABEL[occasion]}
                </span>
                <span
                  id={descriptionId}
                  className="mt-0.5 block text-xs leading-snug text-muted-foreground"
                >
                  {OCCASION_DESCRIPTION[occasion]}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "border-[1.5px] border-muted-foreground/40"
                }`}
              >
                {active ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div>
        <button
          type="button"
          className="-ml-2 flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={showGuide}
          aria-controls={guideId}
          onClick={() => setShowGuide((current) => !current)}
        >
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
          Så fungerar det
        </button>
        {showGuide ? (
          <div id={guideId} className="mt-1 rounded-2xl bg-secondary/40 p-3">
            <OccasionGuideContent showHeading={false} showTypes={false} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
