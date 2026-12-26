import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import type { PracticalInfoFocus } from "./PlacePracticalInfoDialog";
import { Button } from "@/components/ui/button";
import { groupedOpeningHoursDeviations } from "@/lib/matrundan/opening-hours-diff";
import type { OpeningHoursSchedule } from "@/lib/matrundan/opening-hours";
import { websiteLabel } from "@/lib/matrundan/place-links";
import { placeLocationLabel } from "@/lib/matrundan/place-location-sync";

/** Vilken fråga som får visas. Högst en i taget, och aldrig fler än raden rymmer. */
export type VisiblePlaceQuestion = "status" | "website" | "location" | "openingHours" | null;

export function useVisiblePlaceQuestion(websiteOpened: boolean): VisiblePlaceQuestion {
  const { questions, locationQuestion, closed } = usePlacePracticalInfo();
  if (questions.status) return "status";
  // På ett stängt ställe är inget annat värt att fråga om.
  if (closed) return null;
  // Webbplatsen som redan visas går bara att bedöma när man har sett den.
  if (questions.website && (questions.website.kind === "changed" || websiteOpened)) {
    return "website";
  }
  if (locationQuestion) return "location";
  if (questions.openingHours) return "openingHours";
  return null;
}

function QuestionRow({
  children,
  question,
  thanks,
  onAnswer,
}: {
  children?: React.ReactNode;
  question: string;
  /** Kvittens efter ja. Ett nej tackar inte för något som inte har ändrats. */
  thanks: string;
  onAnswer: (answer: boolean) => Promise<void>;
}) {
  const [pending, setPending] = React.useState<boolean | null>(null);
  const questionId = React.useId();

  async function answer(value: boolean) {
    if (pending !== null) return;
    setPending(value);
    try {
      await onAnswer(value);
      if (value) toast.success(thanks);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Svaret kunde inte sparas. Försök igen.",
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      data-testid="place-question"
      className="flex items-center gap-2 px-3 py-2"
    >
      <div className="min-w-0 flex-1 text-sm leading-snug [overflow-wrap:anywhere]">
        {children}
        <p id={questionId}>{question}</p>
      </div>
      <div className="flex shrink-0 gap-1.5">
        {[true, false].map((value) => (
          <Button
            key={String(value)}
            type="button"
            variant="outline"
            className="h-11 min-w-12 rounded-full bg-background px-3.5"
            disabled={pending !== null}
            onClick={() => void answer(value)}
          >
            {pending === value ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : null}
            {value ? "Ja" : "Nej"}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Frågan under Karta och Webbplats: stängt, öppet igen, webbplats eller adress. */
export function PlaceQuestionRow({
  visible,
  onEdit,
}: {
  visible: VisiblePlaceQuestion;
  /** Ett nej om webbplatsen öppnar pennans ruta på rätt ställe. */
  onEdit: (focus: PracticalInfoFocus) => void;
}) {
  const { questions, locationQuestion, answerQuestion, answerLocation } = usePlacePracticalInfo();

  if (visible === "status" && questions.status) {
    const closing = questions.status.value === "closed";
    return (
      <QuestionRow
        key={questions.status.id}
        question={closing ? "Har stället stängt för gott?" : "Har stället öppnat igen?"}
        thanks={
          closing ? "Tack! Nu syns det att stället har stängt." : "Tack! Nu är stället öppet igen."
        }
        onAnswer={async (answer) => void (await answerQuestion("status", answer))}
      />
    );
  }
  if (visible === "website" && questions.website?.value) {
    const { kind, value, id } = questions.website;
    return (
      <QuestionRow
        key={id}
        question={kind === "changed" ? "Ny webbplats. Stämmer den?" : "Var det rätt webbplats?"}
        thanks={kind === "changed" ? "Tack! Nu är det ändrat." : "Tack!"}
        onAnswer={async (answer) => {
          const saved = await answerQuestion("website", answer);
          if (saved && !answer) onEdit("website");
        }}
      >
        {kind === "changed" ? (
          <a
            href={value}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[color:color-mix(in_srgb,var(--primary)_85%,black)] underline underline-offset-4 dark:text-primary"
          >
            {websiteLabel(value) ?? value}
          </a>
        ) : null}
      </QuestionRow>
    );
  }
  if (visible === "location" && locationQuestion) {
    return (
      <QuestionRow
        question="Ny adress på kartan. Stämmer den?"
        thanks="Tack! Nu är det ändrat."
        onAnswer={answerLocation}
      >
        <p className="font-medium">{placeLocationLabel(locationQuestion)}</p>
      </QuestionRow>
    );
  }
  return null;
}

/** Dagarna som skiljer sig, till exempel "Måndag: stängt". */
function changedDays(
  current: OpeningHoursSchedule | null,
  next: OpeningHoursSchedule,
): { key: string; text: string }[] {
  if (!current) return [];
  return groupedOpeningHoursDeviations(current, next).map((day) => ({
    key: day.key,
    text: `${day.label}: ${day.right.toLocaleLowerCase("sv-SE")}`,
  }));
}

/** Frågan om öppettider. Den syns först när man har fällt ut veckan. */
export function OpeningHoursQuestion({ onEdit }: { onEdit: (focus: PracticalInfoFocus) => void }) {
  const { questions, openingHours, answerQuestion } = usePlacePracticalInfo();
  const question = questions.openingHours;
  if (!question) return null;
  const days = question.kind === "changed" ? changedDays(openingHours, question.value) : [];

  return (
    <div className="rounded-xl border border-mustard/60 bg-mustard/15">
      <QuestionRow
        key={question.id ?? "still-valid"}
        question={
          question.kind === "changed"
            ? "Ny uppgift. Stämmer det?"
            : question.kind === "stillValid"
              ? "Stämmer tiderna fortfarande?"
              : "Stämmer tiderna?"
        }
        thanks={question.kind === "changed" ? "Tack! Nu är det ändrat." : "Tack!"}
        onAnswer={async (answer) => {
          const saved = await answerQuestion("openingHours", answer);
          if (saved && !answer) onEdit("opening_hours");
        }}
      >
        {days.map((day) => (
          <p key={day.key} className="font-medium">
            {day.text}
          </p>
        ))}
      </QuestionRow>
    </div>
  );
}
