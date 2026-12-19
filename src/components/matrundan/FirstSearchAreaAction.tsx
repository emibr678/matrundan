import * as React from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useSession } from "@/lib/matrundan/session";
import { saveFirstSearchArea } from "@/lib/matrundan/geoapify.functions";
import { shortSearchAreaLabel, type SavedFirstSearchArea } from "@/lib/matrundan/search-areas";
import type { SearchArea, SearchRadiusKm } from "@/lib/matrundan/types";

const SAVE_FAILED = "Det gick inte att spara just nu. Försök igen – din sökning är kvar.";
const RESELECT = "Platsen kunde inte bekräftas. Välj den igen i sökfältet och spara sedan.";

export function FirstSearchAreaSaved() {
  return (
    <p
      role="status"
      className="flex min-w-0 items-center gap-1.5 border-t border-border/60 pt-2 text-sm text-muted-foreground"
    >
      <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      Sparat som gruppens förval
    </p>
  );
}

export function FirstSearchAreaAction({
  groupId,
  areas,
  radius,
  expectedRadius,
  onSaved,
}: {
  groupId: string;
  areas: SearchArea[];
  radius: SearchRadiusKm;
  expectedRadius: SearchRadiusKm;
  onSaved: (saved: SavedFirstSearchArea) => void;
}) {
  const { refreshGroups } = useSession();
  const [selected, setSelected] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState("");
  const current = React.useRef(false);
  const saving = React.useRef(false);
  // A repeated "changed" for the same choice will not pass on retry (the provider
  // answer is cached), so the second one asks for a fresh choice instead.
  const changedFor = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
    };
  }, []);
  const area = areas.length === 1 ? areas[0] : areas.find((a) => a.placeId === selected);
  const point = area?.searchMode !== "boundary";
  async function save() {
    if (!area?.lookup || saving.current) return;
    saving.current = true;
    // Captured at click: the saved choice, even if the selection changes meanwhile.
    const saved: SavedFirstSearchArea = { placeId: area.placeId, radius: point ? radius : null };
    const choice = `${area.id}|${saved.radius}`;
    setBusy(true);
    setError("");
    try {
      const result = await saveFirstSearchArea({
        data: {
          groupId,
          ...area.lookup,
          placeId: area.placeId,
          mode: area.searchMode ?? "point",
          radius: saved.radius,
          expectedRadius,
        },
      });
      if (result.status === "changed") {
        const repeated = changedFor.current === choice;
        changedFor.current = choice;
        if (current.current) setError(repeated ? RESELECT : SAVE_FAILED);
        return;
      }
      changedFor.current = null;
      if (result.status === "saved") {
        onSaved(saved);
      } else if (current.current) {
        setDone(true);
        toast.message("Gruppens förval har ändrats. Din sökning är kvar.");
      }
      window.dispatchEvent(new CustomEvent("matrundan:reload"));
      void refreshGroups().catch(() => {
        if (current.current) toast.message("Öppna gruppen igen för att se aktuella sökområden.");
      });
    } catch {
      changedFor.current = null;
      if (current.current) setError(SAVE_FAILED);
    } finally {
      saving.current = false;
      if (current.current) setBusy(false);
    }
  }
  if (done) return null;
  return (
    <div className="space-y-1 border-t border-border/60 pt-2">
      {areas.length > 1 ? (
        <label className="block text-sm">
          Spara ett område för gruppen
          <select
            className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border bg-background px-2"
            value={area?.placeId ?? ""}
            disabled={busy}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Välj område (valfritt)</option>
            {areas.map((a) => (
              <option key={a.placeId} value={a.placeId}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {area?.lookup ? (
        <>
          <p className="break-words text-xs leading-relaxed text-muted-foreground">
            Nästa gång någon i gruppen söker är{" "}
            {point
              ? `${shortSearchAreaLabel(area.label)} (${radius} km)`
              : `hela ${shortSearchAreaLabel(area.label)}`}{" "}
            redan valt.
          </p>
          <Button
            type="button"
            className="min-h-11 px-0"
            variant="link"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? "Sparar…" : "Spara för gruppen"}
          </Button>
        </>
      ) : null}
      {error ? (
        <p role="status" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
