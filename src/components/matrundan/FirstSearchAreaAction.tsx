import * as React from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useSession } from "@/lib/matrundan/session";
import { saveFirstSearchArea } from "@/lib/matrundan/geoapify.functions";
import type { SearchArea, SearchRadiusKm } from "@/lib/matrundan/types";

export function FirstSearchAreaAction({
  groupId,
  areas,
  radius,
  expectedRadius,
}: {
  groupId: string;
  areas: SearchArea[];
  radius: SearchRadiusKm;
  expectedRadius: SearchRadiusKm;
}) {
  const { refreshGroups } = useSession();
  const [selected, setSelected] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState("");
  const current = React.useRef(false);
  const saving = React.useRef(false);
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
    setBusy(true);
    setError("");
    try {
      const result = await saveFirstSearchArea({
        data: {
          groupId,
          ...area.lookup,
          placeId: area.placeId,
          mode: area.searchMode ?? "point",
          radius: point ? radius : null,
          expectedRadius,
        },
      });
      if (result.status === "changed") {
        if (current.current)
          setError("Välj platsen på nytt för att spara den. Du kan fortsätta söka.");
        return;
      }
      if (current.current) {
        setDone(true);
        toast.message(
          result.status === "saved"
            ? "Sökområdet har sparats för gruppen."
            : "Gruppens förval har ändrats. Din sökning är kvar.",
        );
      }
      window.dispatchEvent(new CustomEvent("matrundan:reload"));
      void refreshGroups().catch(() => {
        if (current.current) toast.message("Öppna gruppen igen för att se aktuella sökområden.");
      });
    } catch {
      if (current.current) setError("Kunde inte spara. Försök igen eller fortsätt söka.");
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
            {point ? `Inom ${radius} km från ${area.label}` : `Hela ${area.label}`} blir förvalt för
            alla i gruppen nästa gång ni söker.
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
