import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatMealType, formatOwnVisitDate } from "@/lib/matrundan/sharing-selection";
import type { StrongVisitDuplicateCandidate } from "@/lib/matrundan/visit-duplicates";

export function VisitDuplicatePrompt({
  targetName,
  candidate,
  mode,
  busy,
  onDismiss,
  onUseExisting,
  onDifferentVisit,
}: {
  targetName?: string;
  candidate: StrongVisitDuplicateCandidate | null;
  mode: "register" | "share";
  busy: boolean;
  onDismiss: () => void;
  onUseExisting: () => void;
  onDifferentVisit: () => void;
}) {
  if (!candidate) return null;

  const visitSummary = `${formatOwnVisitDate(candidate.visitedOn)} · ${formatMealType(candidate.mealType)}`;

  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && onDismiss()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {mode === "register"
              ? "Det här besöket verkar redan finnas"
              : "Gruppen verkar redan ha det här besöket"}
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2">
            {targetName ? <span className="block font-medium">{targetName}</span> : null}
            <span className="block">
              Du har redan ett besök {visitSummary} där du är deltagare.
            </span>
            <span className="block">
              {mode === "register"
                ? "Öppna det befintliga besöket och komplettera där om det är samma händelse. Det du fyllt i här kopieras inte automatiskt."
                : "Behåll det befintliga besöket om det är samma händelse, eller fortsätt bara om det faktiskt var ett separat besök."}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {/* Tre val: rubriken har fokus, huvudvalet står först och Avbryt sist (Issue #578). */}
        <AlertDialogFooter layout="stack">
          <Button type="button" onClick={onUseExisting} disabled={busy}>
            {mode === "register" ? "Öppna och komplettera besöket" : "Behåll befintligt besök"}
          </Button>
          <Button type="button" variant="outline" onClick={onDifferentVisit} disabled={busy}>
            Det var ett annat besök
          </Button>
          <Button type="button" variant="ghost" onClick={onDismiss} disabled={busy}>
            Avbryt
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
