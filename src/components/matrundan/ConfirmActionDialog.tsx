import * as React from "react";
import { Loader2 } from "lucide-react";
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
import { cn } from "@/lib/utils";

/** Efter så lång tid säger frågan att det dröjer och går att stänga. */
export const CONFIRM_ACTION_SLOW_MS = 10_000;

type Phase = "working" | "slow" | "checking" | "failed";

interface Attempt {
  key: string;
  phase: Phase;
  error?: string;
}

export interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Det frågan gäller, till exempel besökets id. Ett pågående anrop hör till sitt subjekt. */
  subjectKey: string;
  title: React.ReactNode;
  description: React.ReactNode;
  actionLabel: string;
  /** Visas på knappen medan åtgärden pågår, till exempel "Raderar…". */
  pendingLabel: string;
  destructive?: boolean;
  /** Utför åtgärden. Kastar vid fel. */
  run: () => Promise<void>;
  /**
   * Sant när åtgärden syns som genomförd i appens data, till exempel att
   * besöket inte längre finns. Används för att stämma av ett fel vars
   * verkliga utfall är okänt.
   */
  done?: boolean;
  /** Läser om data efter ett fel, så att `done` visar det verkliga läget. */
  reconcile?: () => Promise<void>;
  /** Körs när åtgärden har lyckats, även om frågan hunnit stängas. */
  onDone: () => void | Promise<void>;
  doneMessage: string;
  failMessage: string;
}

/**
 * En fråga för en åtgärd som tar en stund (Issue #578, L8).
 *
 * Frågan ligger kvar medan åtgärden pågår och knappen visar att den arbetar.
 * Ett fel visas i rutan. Dröjer svaret mer än tio sekunder säger rutan det och
 * går att stänga utan att åtgärden avbryts. Svaret kommer då som en notis.
 * Öppnas frågan igen medan åtgärden pågår visar den samma läge. Efter ett fel
 * läses data om innan ett nytt försök, så att en åtgärd som ändå hann
 * genomföras inte görs två gånger.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  subjectKey,
  title,
  description,
  actionLabel,
  pendingLabel,
  destructive = false,
  run,
  done = false,
  reconcile,
  onDone,
  doneMessage,
  failMessage,
}: ConfirmActionDialogProps) {
  const [attempt, setAttempt] = React.useState<Attempt | null>(null);
  const attemptRef = React.useRef<Attempt | null>(null);
  const openRef = React.useRef(open);
  openRef.current = open;
  const subjectRef = React.useRef(subjectKey);
  subjectRef.current = subjectKey;
  const onDoneRef = React.useRef(onDone);
  onDoneRef.current = onDone;
  const messageRef = React.useRef<HTMLParagraphElement>(null);

  const update = React.useCallback((next: Attempt | null) => {
    attemptRef.current = next;
    setAttempt(next);
  }, []);

  const current = attempt?.key === subjectKey ? attempt : null;
  const phase = current?.phase ?? null;
  const busy = phase === "working" || phase === "checking";
  const canClose = !busy;

  const finish = React.useCallback(
    async (key: string, handler: () => void | Promise<void>) => {
      if (attemptRef.current?.key !== key) return;
      update(null);
      toast.success(doneMessage);
      await handler();
    },
    [doneMessage, update],
  );

  // Visar data att åtgärden ändå har genomförts räknas den som klar.
  React.useEffect(() => {
    if (done && current && current.phase !== "working") void finish(current.key, onDoneRef.current);
  }, [current, done, finish]);

  React.useEffect(() => {
    if (!open || !phase || phase === "working") return;
    messageRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, phase]);

  async function start() {
    const key = subjectKey;
    // Avslutningen hör till det subjekt som åtgärden startades för, även om
    // frågan hunnit visa ett annat när svaret kommer.
    const handler = onDone;
    const previous = attemptRef.current;
    if (previous?.key === key && previous.phase !== "failed") return;
    update({ key, phase: "working" });
    const slowTimer = window.setTimeout(() => {
      if (attemptRef.current?.key === key && attemptRef.current.phase === "working") {
        update({ key, phase: "slow" });
      }
    }, CONFIRM_ACTION_SLOW_MS);
    try {
      await run();
      window.clearTimeout(slowTimer);
      await finish(key, handler);
    } catch (error) {
      window.clearTimeout(slowTimer);
      if (attemptRef.current?.key !== key) return;
      const message = error instanceof Error && error.message ? error.message : failMessage;
      const stillShown = openRef.current && subjectRef.current === key;
      if (!stillShown) toast.error(message);
      update({ key, phase: reconcile ? "checking" : "failed", error: message });
      if (!reconcile) return;
      try {
        await reconcile();
      } catch {
        // Gick det inte att läsa om visas felet som det är.
      }
      if (attemptRef.current?.key === key && attemptRef.current.phase === "checking") {
        update({ key, phase: "failed", error: message });
      }
    }
  }

  const slow = phase === "slow";
  const failed = phase === "failed" || phase === "checking";

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !canClose) return;
        if (!next && current?.phase === "failed") update(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {/* Platserna finns alltid, så att skärmläsare läser upp nya meddelanden. */}
        <div aria-live="polite" className="empty:hidden">
          {slow ? (
            <p
              ref={messageRef}
              className="rounded-xl bg-secondary px-3 py-2.5 text-sm text-foreground"
            >
              Det tar längre tid än vanligt. Du kan vänta kvar eller stänga. Du får besked när det
              är klart.
            </p>
          ) : null}
        </div>
        <div role="alert" className="empty:hidden">
          {failed && current?.error ? (
            <p
              ref={messageRef}
              className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              {current.error}
            </p>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={!canClose}>{slow ? "Stäng" : "Avbryt"}</AlertDialogCancel>
          <AlertDialogAction
            aria-disabled={phase === "failed" || phase === null ? undefined : true}
            className={cn(
              destructive &&
                "bg-destructive text-destructive-foreground hover:bg-destructive/90 hover:text-destructive-foreground",
              phase !== null && phase !== "failed" && "cursor-default opacity-70",
            )}
            onClick={(event) => {
              event.preventDefault();
              if (phase !== null && phase !== "failed") return;
              void start();
            }}
          >
            {phase === "working" || phase === "slow" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {pendingLabel}
              </>
            ) : failed ? (
              "Försök igen"
            ) : (
              actionLabel
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
