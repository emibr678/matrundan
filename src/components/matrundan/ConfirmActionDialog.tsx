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

/**
 * Efter så lång tid säger frågan att det dröjer och går att stänga. Lika
 * länge får en avstämning ta innan utfallet räknas som okänt.
 */
export const CONFIRM_ACTION_SLOW_MS = 10_000;

/**
 * - `working`: åtgärden pågår. Frågan går inte att stänga.
 * - `slow`: åtgärden pågår fortfarande efter tio sekunder. Frågan går att stänga.
 * - `checking`: åtgärden felade och appen läser om läget. Frågan går att stänga.
 * - `unknown`: omläsningen gick inte. Ingen ny skrivning förrän läget är kontrollerat.
 * - `failed`: läget är kontrollerat och åtgärden är inte gjord. Den får göras om.
 */
type Phase = "working" | "slow" | "checking" | "unknown" | "failed";

interface Attempt {
  key: string;
  /** Försöket. Ett sent svar från ett äldre försök ändrar ingenting. */
  id: number;
  /** Avstämningen. Ett sent svar från en äldre avstämning ändrar ingenting. */
  check: number;
  phase: Phase;
  error?: string;
  /** Felet har redan visats som notis. */
  notified?: boolean;
}

interface Operation {
  run: () => Promise<void>;
  reconcile?: () => Promise<void>;
  onDone: () => void | Promise<void>;
  doneMessage: string;
  failMessage: string;
}

/** En monterad fråga. Den senaste för en åtgärd tar emot beskedet. */
interface Mounted {
  key: string;
  open: boolean;
  done: boolean;
  operation: Operation;
}

// Försöken lever utanför komponenten. En fråga som stängs, eller ett ark som
// monteras om, tappar därför inte en åtgärd som pågår. Samma åtgärd kan inte
// skickas igen förrän den är klar eller läget är kontrollerat.
const attempts = new Map<string, Attempt>();
const listeners = new Set<() => void>();
const mounted = new Set<{ current: Mounted }>();
let sequence = 0;

function publish(key: string, next: Attempt | null) {
  if (next) attempts.set(key, next);
  else attempts.delete(key);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isCurrent(key: string, id: number) {
  return attempts.get(key)?.id === id;
}

/** Den monterade frågan för åtgärden, helst en som visas. */
function mountedFor(key: string): Mounted | undefined {
  let fallback: Mounted | undefined;
  for (const entry of mounted) {
    if (entry.current.key !== key) continue;
    if (entry.current.open) return entry.current;
    fallback ??= entry.current;
  }
  return fallback;
}

function shown(key: string) {
  return mountedFor(key)?.open === true;
}

function notifyFailure(key: string, attempt: Attempt) {
  if (attempt.notified || shown(key) || !attempt.error) return attempt;
  toast.error(
    attempt.phase === "unknown"
      ? `${attempt.error} Vi kunde inte se om det gick igenom.`
      : attempt.error,
  );
  return { ...attempt, notified: true };
}

async function complete(key: string, id: number, operation: Operation) {
  if (!isCurrent(key, id)) return;
  publish(key, null);
  toast.success(operation.doneMessage);
  // Beskedet går till den fråga som visar åtgärden nu, även om den som startade
  // den hunnit monteras om. Finns ingen används den ursprungliga.
  await (mountedFor(key)?.operation.onDone ?? operation.onDone)();
}

async function check(key: string, id: number, operation: Operation) {
  const before = attempts.get(key);
  const reconcile = mountedFor(key)?.operation.reconcile ?? operation.reconcile;
  if (!before || before.id !== id || !reconcile) return;
  const token = ++sequence;
  publish(key, { ...before, check: token, phase: "checking" });
  const stillChecking = () => {
    const attempt = attempts.get(key);
    return attempt?.id === id && attempt.check === token ? attempt : null;
  };
  // En avstämning som dröjer gör utfallet okänt, men får fortfarande ge besked.
  const timer = window.setTimeout(() => {
    const attempt = stillChecking();
    if (attempt?.phase === "checking") {
      publish(key, notifyFailure(key, { ...attempt, phase: "unknown" }));
    }
  }, CONFIRM_ACTION_SLOW_MS);
  let read = true;
  try {
    await reconcile();
  } catch {
    read = false;
  }
  window.clearTimeout(timer);
  const attempt = stillChecking();
  if (!attempt) return;
  // Visar den nya läsningen att åtgärden är gjord avslutar frågan det (`done`).
  if (read && mountedFor(key)?.done) {
    await complete(key, id, operation);
    return;
  }
  // Visas inte frågan kommer beskedet som notis, en gång per försök.
  publish(key, notifyFailure(key, { ...attempt, phase: read ? "failed" : "unknown" }));
}

async function start(key: string, operation: Operation) {
  const previous = attempts.get(key);
  if (previous && previous.phase !== "failed") return;
  const id = ++sequence;
  publish(key, { key, id, check: 0, phase: "working" });
  const slowTimer = window.setTimeout(() => {
    const attempt = attempts.get(key);
    if (attempt?.id === id && attempt.phase === "working")
      publish(key, { ...attempt, phase: "slow" });
  }, CONFIRM_ACTION_SLOW_MS);
  try {
    await operation.run();
  } catch (error) {
    window.clearTimeout(slowTimer);
    const attempt = attempts.get(key);
    if (attempt?.id !== id) return;
    const message = error instanceof Error && error.message ? error.message : operation.failMessage;
    const failed: Attempt = { ...attempt, phase: "failed", error: message };
    if (mountedFor(key)?.operation.reconcile ?? operation.reconcile) {
      // Läget läses om innan felet räknas som ett fel. Ny skrivning väntar.
      publish(key, failed);
      await check(key, id, operation);
      return;
    }
    // Utan avstämning går felet inte att kontrollera, och åtgärden får göras om.
    publish(key, notifyFailure(key, failed));
    return;
  }
  window.clearTimeout(slowTimer);
  await complete(key, id, operation);
}

export interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Vilken åtgärd frågan gäller, till exempel `delete:<besök>`. Två frågor med
   * samma nyckel delar försök, även efter att frågan monterats om. Ta med
   * gruppen när åtgärden bara gäller i en grupp.
   */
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
  /** Läser om data efter ett fel, så att `done` visar det verkliga läget. Kastar om det inte gick. */
  reconcile?: () => Promise<void>;
  /** Körs när åtgärden har lyckats, även om frågan hunnit stängas. Ska tåla att subjektet bytts. */
  onDone: () => void | Promise<void>;
  doneMessage: string;
  failMessage: string;
}

/**
 * En fråga för en åtgärd som tar en stund (Issue #578, L8).
 *
 * Frågan ligger kvar medan åtgärden pågår och knappen visar att den arbetar.
 * Dröjer svaret mer än tio sekunder säger rutan det och går att stänga utan att
 * åtgärden avbryts. Svaret kommer då som en notis. Ett fel visas i rutan och
 * läses om innan ett nytt försök, så att en åtgärd som ändå hann genomföras inte
 * görs två gånger. Går det inte att läsa om får användaren kontrollera igen,
 * men inte göra om åtgärden. Försöket hör till åtgärden och inte till
 * komponenten, så samma åtgärd kan inte skickas igen medan den pågår.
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
  const operation: Operation = { run, reconcile, onDone, doneMessage, failMessage };
  const entry = React.useRef<Mounted>({ key: subjectKey, open, done, operation });
  entry.current = { key: subjectKey, open, done, operation };
  React.useEffect(() => {
    const self = entry;
    mounted.add(self);
    return () => {
      mounted.delete(self);
    };
  }, []);

  const current = React.useSyncExternalStore(
    subscribe,
    () => attempts.get(subjectKey) ?? null,
    () => null,
  );
  const messageRef = React.useRef<HTMLParagraphElement>(null);
  const phase = current?.phase ?? null;
  const canClose = phase !== "working";

  // Visar data att åtgärden ändå har genomförts räknas den som klar. Medan den
  // pågår väntar frågan på svaret, som avgör.
  React.useEffect(() => {
    if (!done || !current || current.phase === "working" || current.phase === "slow") return;
    if (current.phase === "checking") return;
    void complete(current.key, current.id, entry.current.operation);
  }, [current, done]);

  React.useEffect(() => {
    if (!open || !phase || phase === "working") return;
    messageRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, phase]);

  const pending = phase === "working" || phase === "slow";
  const showError = phase === "checking" || phase === "unknown" || phase === "failed";
  const status =
    phase === "slow"
      ? "Det tar längre tid än vanligt. Du kan vänta kvar eller stänga. Du får besked när det är klart."
      : phase === "checking"
        ? "Kontrollerar om det ändå gick igenom…"
        : phase === "unknown"
          ? "Vi kunde inte se om det gick igenom. Kontrollera igen innan du försöker på nytt."
          : null;
  const actionable = phase === null || phase === "failed" || phase === "unknown";
  // Att kontrollera läget är inget farligt val, även om åtgärden är det.
  const destructiveAction = destructive && phase !== "unknown" && phase !== "checking";

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !canClose) return;
        // Ett kontrollerat fel börjar om nästa gång. Pågående och okända
        // försök ligger kvar tills de har gett besked.
        if (!next && current?.phase === "failed") publish(subjectKey, null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {/* Platserna finns alltid, så att skärmläsare läser upp nya meddelanden. */}
        <div role="alert" className="empty:hidden">
          {showError && current?.error ? (
            <p
              ref={messageRef}
              className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              {current.error}
            </p>
          ) : null}
        </div>
        <div aria-live="polite" className="empty:hidden">
          {status ? (
            <p
              ref={showError ? undefined : messageRef}
              className="rounded-xl bg-secondary px-3 py-2.5 text-sm text-foreground"
            >
              {status}
            </p>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={!canClose}>
            {phase === null || phase === "failed" || phase === "working" ? "Avbryt" : "Stäng"}
          </AlertDialogCancel>
          <AlertDialogAction
            aria-disabled={actionable ? undefined : true}
            className={cn(
              destructiveAction &&
                "bg-destructive text-destructive-foreground hover:bg-destructive/90 hover:text-destructive-foreground",
              !actionable && "cursor-default opacity-70",
            )}
            onClick={(event) => {
              event.preventDefault();
              if (phase === "unknown" && current) {
                void check(subjectKey, current.id, entry.current.operation);
                return;
              }
              if (!actionable) return;
              void start(subjectKey, entry.current.operation);
            }}
          >
            {pending || phase === "checking" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {phase === "checking" ? "Kontrollerar…" : pendingLabel}
              </>
            ) : phase === "unknown" ? (
              "Kontrollera igen"
            ) : phase === "failed" ? (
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
