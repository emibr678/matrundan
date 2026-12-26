import * as React from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { persistDemoState } from "@/lib/matrundan/demo-state";
import { setOwnDemoVisitParticipation } from "@/lib/matrundan/demo-visit-participation";
import { setOwnVisitParticipation } from "@/lib/matrundan/live-visit-participation";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";

/** Rättar det egna deltagandet på ett besök som någon annan har registrerat. */
export function useOwnVisitParticipation(
  visitId: string | null,
  onChanged: () => void | Promise<void>,
) {
  const { state } = useStore();
  const { mode, activeGroupId, exampleMode } = useSession();
  const [saving, setSaving] = React.useState(false);

  async function update(participating: boolean): Promise<boolean> {
    if (saving || !visitId) return false;
    setSaving(true);
    try {
      if (mode === "live") {
        if (!activeGroupId) throw new Error("Ingen aktiv grupp.");
        await setOwnVisitParticipation(activeGroupId, visitId, participating);
      } else {
        persistDemoState(setOwnDemoVisitParticipation(state, visitId, participating), exampleMode);
      }
      toast.success(
        participating ? "Du är åter deltagare på besöket." : "Deltagandet är korrigerat.",
      );
      if (mode === "live") await onChanged();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte ändra deltagandet.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { saving, update };
}

export function DeclineParticipationDialog({
  open,
  onOpenChange,
  saving,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  saving: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Var du inte med på besöket?</AlertDialogTitle>
          <AlertDialogDescription>
            Då tas du bort som deltagare i alla grupper där besöket finns. Dina nivåer och
            utmärkelser räknas om och ditt eventuella omdöme döljs. Du kan återställa deltagandet
            senare om det var ett misstag.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Avbryt</AlertDialogCancel>
          <AlertDialogAction
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {saving ? "Sparar…" : "Ja, jag var inte med"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
