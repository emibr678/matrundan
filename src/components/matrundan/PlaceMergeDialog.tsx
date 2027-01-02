import * as React from "react";
import { ArrowDown, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlaceMotifArt } from "@/components/matrundan/PlaceSymbolArt";
import { motifForSavedSymbol } from "@/lib/matrundan/place-symbol";
import { placeSymbolLabel } from "@/lib/matrundan/place-symbol-options";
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

/** Samma ritade symbol som i appen i övrigt, med namnet bredvid. */
function SymbolChoice({ value }: { value: string }) {
  const motif = motifForSavedSymbol(value);
  return (
    <span className="flex min-w-0 items-center gap-2">
      {motif !== undefined ? <PlaceMotifArt motif={motif} className="size-9 shrink-0" /> : null}
      <span className="min-w-0">{placeSymbolLabel(value)}</span>
    </span>
  );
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
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const errorRef = React.useRef<HTMLParagraphElement>(null);
  const shownStep = outcome ?? step;
  const firstStep = React.useRef(true);
  // Ett nytt steg i samma ruta får fokus på sin rubrik (Issue #578).
  React.useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    titleRef.current?.focus({ preventScroll: true });
  }, [shownStep]);
  React.useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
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
      <DialogContent closeButtonDisabled={pending} className="[overflow-wrap:anywhere]">
        <DialogHeader>
          {example && <p className="text-xs font-semibold text-primary">Exempel</p>}
          <DialogTitle ref={titleRef}>
            {outcome
              ? "Förslag om samma ställe"
              : step === "choices"
                ? "Vad vill ni behålla?"
                : step === "confirm"
                  ? "Slå ihop ställena?"
                  : "Är det här samma ställe?"}
          </DialogTitle>
          <DialogDescription>
            {outcome
              ? statusText
              : step === "choices"
                ? "Välj vilka uppgifter som ska visas för er grupp."
                : step === "confirm"
                  ? "Besök och omdömen bevaras. Sammanföringen kan inte ångras i appen."
                  : "Det här är ett förslag. Kontrollera namn, adress och kartposition."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody key={shownStep} className="grid min-w-0 gap-4">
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
                        {key === "symbol" ? (
                          <SymbolChoice value={label(pair[side])} />
                        ) : (
                          <span className="min-w-0 whitespace-pre-wrap">{label(pair[side])}</span>
                        )}
                      </label>
                    ))
                  )}
                </fieldset>
              );
            })}
          <div role="alert" className="empty:hidden">
            {error && (
              <p ref={errorRef} className="text-sm text-destructive">
                Det gick inte att spara. Kontrollera förslaget igen.
              </p>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          {outcome ? (
            <Button onClick={outcome === "stale" ? onReload : onClose}>
              {outcome === "stale" ? "Granska på nytt" : "Stäng"}
            </Button>
          ) : (
            <>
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
              <Button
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
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
