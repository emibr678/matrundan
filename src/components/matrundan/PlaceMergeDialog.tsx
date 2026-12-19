import * as React from "react";
import { ArrowDown, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { MergeDecisions, MergeReview, MergeResult } from "@/lib/matrundan/place-merge.schemas";

const labels = {
  notes: "Anteckningar",
  category: "Kategori",
  cuisines: "Kök",
  symbol: "Symbol",
  occasions: "Typ av upplevelse",
  website: "Webbplats",
  openingHours: "Öppettider",
  collectionStatus: "I gruppens lista",
  nextStop: "Nästa stopp",
};
function label(value: unknown): string {
  if (typeof value === "string")
    return value === "active" ? "I listan" : value === "archived" ? "Arkiverat" : value;
  if (Array.isArray(value)) return value.join(", ") || "Inget valt";
  if (value && typeof value === "object" && "days" in value && Array.isArray(value.days)) {
    return value.days
      .map((day) =>
        [
          day.label ?? day.code,
          day.closed ? "stängt" : day.known ? day.intervals.join(", ") : "okänt",
        ].join(" "),
      )
      .join("\n");
  }
  return "";
}

function Identity({
  place,
  title,
  example,
}: {
  place: MergeReview["manual"];
  title: string;
  example: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <p className="font-semibold">{place.name}</p>
      <p className="text-sm">
        {place.address}, {place.city}
      </p>
      {example ? (
        <p className="text-xs text-muted-foreground">Exempelplats</p>
      ) : (
        <a
          className="inline-flex items-center gap-1 py-1 text-sm text-primary underline underline-offset-2"
          href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=18/${place.lat}/${place.lng}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MapPin className="size-3.5" />
          Visa på karta
        </a>
      )}
    </div>
  );
}

interface Props {
  review: MergeReview;
  example: boolean;
  onClose: () => void;
  onReload: () => void;
  onConfirm: (decisions: MergeDecisions) => Promise<MergeResult>;
}
export function PlaceMergeDialog({ review, example, onClose, onReload, onConfirm }: Props) {
  const [step, setStep] = React.useState<"compare" | "choices" | "confirm">("compare");
  const [picked, setPicked] = React.useState<MergeDecisions>({});
  const [pending, setPending] = React.useState(false);
  const [outcome, setOutcome] = React.useState<MergeResult["status"] | null>(null);
  const [error, setError] = React.useState(false);
  const submitting = React.useRef(false);
  const suggest = review.action === "suggest";
  const conflicts = review.conflicts;
  const canContinue = conflicts.every((k) => {
    const v = picked[k];
    return !!v && (typeof v === "string" || !!v.combined.trim());
  });
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(false);
    try {
      const response = await onConfirm(picked);
      setOutcome(response.status);
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  const statusText =
    outcome === "stale"
      ? "Uppgifterna har ändrats. Granska ställena igen."
      : outcome === "identity_conflict"
        ? "Ställena kunde inte matchas säkert. De ligger kvar var för sig."
        : outcome === "review_required"
          ? suggest
            ? "Förslaget har skickats till gruppens administratörer."
            : "Förslaget behöver granskas innan det kan slutföras. Båda ställena finns kvar."
          : example
            ? "Så här fungerar sammanföringen. Inget har ändrats i exemplet."
            : "Ställena har slagits ihop. Besök och omdömen finns kvar.";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        closeButtonDisabled={pending}
        className="min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl [overflow-wrap:anywhere]"
      >
        <div className="min-w-0 pr-8">
          {example && <p className="mb-1 text-xs font-semibold text-primary">Exempel</p>}
          <DialogTitle>
            {outcome
              ? "Förslag om samma ställe"
              : step === "choices"
                ? "Vad vill ni behålla?"
                : step === "confirm"
                  ? "Slå ihop ställena?"
                  : "Är det här samma ställe?"}
          </DialogTitle>
          <DialogDescription className="mt-2">
            {outcome
              ? statusText
              : step === "choices"
                ? "Välj vilka uppgifter som ska visas för er grupp."
                : step === "confirm"
                  ? "Besök och omdömen bevaras. Sammanföringen kan inte ångras i appen."
                  : "Det här är ett förslag. Kontrollera namn, adress och kartposition."}
          </DialogDescription>
        </div>
        {!outcome && step !== "choices" && (
          <div className="grid min-w-0 gap-2 rounded-xl border bg-card p-3">
            <Identity place={review.manual} title="I er grupp" example={example} />
            <ArrowDown className="size-4 text-muted-foreground" aria-hidden />
            <Identity place={review.external} title="Stället som behålls" example={example} />
          </div>
        )}
        {!outcome && step === "compare" && (
          <p className="text-sm">
            {suggest
              ? "Gruppens ägare eller administratör behöver bekräfta förslaget."
              : "Besök och omdömen bevaras. Bekräfta bara om det är samma verksamhet."}
          </p>
        )}
        {!outcome &&
          step === "choices" &&
          conflicts.map((key) => {
            if (key === "nextStop") return null;
            const pair = review.choices[key]!;
            return (
              <fieldset key={key} className="grid min-w-0 gap-2">
                <legend className="mb-2 text-sm font-semibold">{labels[key]}</legend>
                {key === "notes" ? (
                  <>
                    <div className="grid min-w-0 gap-2 rounded-xl bg-muted p-3 text-sm whitespace-pre-wrap">
                      <p>{label(pair.manual)}</p>
                      <hr />
                      <p>{label(pair.external)}</p>
                    </div>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="notes"
                        checked={picked.notes === "both"}
                        onChange={() => setPicked({ ...picked, notes: "both" })}
                      />
                      Behåll båda
                    </label>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="notes"
                        checked={typeof picked.notes === "object"}
                        onChange={() => setPicked({ ...picked, notes: { combined: "" } })}
                      />
                      Skriv en gemensam anteckning
                    </label>
                    {typeof picked.notes === "object" && (
                      <textarea
                        value={picked.notes.combined}
                        aria-label="Gemensam anteckning"
                        className="min-h-24 w-full rounded-lg border p-2 text-base"
                        maxLength={2000}
                        onChange={(event) =>
                          setPicked({ ...picked, notes: { combined: event.target.value } })
                        }
                      />
                    )}
                  </>
                ) : (
                  (["manual", "external"] as const).map((side) => (
                    <label
                      key={side}
                      className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl border p-3 text-sm has-checked:border-primary"
                    >
                      <input
                        type="radio"
                        name={key}
                        checked={picked[key] === side}
                        onChange={() => setPicked({ ...picked, [key]: side })}
                      />
                      <span className="min-w-0 whitespace-pre-wrap">{label(pair[side])}</span>
                    </label>
                  ))
                )}
              </fieldset>
            );
          })}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            Det gick inte att spara. Kontrollera förslaget igen.
          </p>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          {outcome ? (
            <Button onClick={outcome === "stale" ? onReload : onClose}>
              {outcome === "stale" ? "Granska på nytt" : "Stäng"}
            </Button>
          ) : (
            <>
              <Button
                className="min-h-11"
                disabled={pending || (step === "choices" && !canContinue)}
                onClick={() => {
                  if (step === "compare" && !suggest) {
                    setStep(conflicts.length ? "choices" : "confirm");
                    return;
                  }
                  if (step === "choices") {
                    setStep("confirm");
                    return;
                  }
                  void submit();
                }}
              >
                {pending && <Loader2 className="animate-spin" />}
                {suggest
                  ? "Skicka förslag"
                  : step === "compare" && conflicts.length
                    ? "Granska skillnader"
                    : step === "confirm"
                      ? example
                        ? "Prova att slå ihop"
                        : "Slå ihop ställena"
                      : "Fortsätt"}
              </Button>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  step === "compare"
                    ? onClose()
                    : setStep(step === "confirm" && conflicts.length ? "choices" : "compare")
                }
              >
                {step === "compare" ? "Avbryt" : "Tillbaka"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
