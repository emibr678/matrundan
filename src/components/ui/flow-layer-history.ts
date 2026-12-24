import * as React from "react";
import { flushSync } from "react-dom";

/**
 * Historikposten för flödesskalet (Issue #577). Fångar systemets bakåt medan
 * skalet är öppet. Posten bär routerns index ett steg fram, så att routern ser
 * ett vanligt bakåtsteg till samma adress när den tas bort.
 */

const HISTORY_MARKER = "matrundanFlowLayer";

let pendingHistoryRestore: Promise<void> | null = null;

/**
 * Löses när skalets egen historikpost är borttagen. Används före navigering
 * direkt efter stängning, så att navigeringen inte hamnar på posten.
 */
export async function flowLayerHistorySettled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (pendingHistoryRestore) await pendingHistoryRestore;
}

/**
 * Stänger skalet och väntar tills dess historikpost är borta. Används när en
 * navigering följer direkt på stängningen, även efter ett asynkront sparande.
 */
export async function closeFlowLayer(close: () => void): Promise<void> {
  flushSync(close);
  await flowLayerHistorySettled();
}

/**
 * Stänger det översta lagret på samma sätt som Esc, till exempel en
 * bekräftelsefråga eller en meny. Lagrets egna skydd gäller, så att inget
 * stängs medan det sparar. Returnerar false när `base` självt ligger överst.
 */
export function dismissLayerAbove(base: Element | null): boolean {
  const layers = document.querySelectorAll(
    '[data-state="open"]:is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])',
  );
  // Lagren läggs sist i dokumentet när de öppnas, så det sista ligger överst.
  const top = layers[layers.length - 1];
  if (!top || top === base) return false;
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}

function historyState(): Record<string, unknown> {
  const state = window.history.state;
  return state && typeof state === "object" ? (state as Record<string, unknown>) : {};
}

export function useFlowHistory({
  open,
  onSystemBack,
}: {
  open: boolean;
  onSystemBack: () => void;
}) {
  const id = React.useId();
  const onSystemBackRef = React.useRef(onSystemBack);
  React.useEffect(() => {
    onSystemBackRef.current = onSystemBack;
  });

  React.useEffect(() => {
    if (!open || typeof window === "undefined") return;
    let active = true;
    let entryPresent = false;

    const pushEntry = () => {
      const current = historyState();
      const index = typeof current.__TSR_index === "number" ? current.__TSR_index : 0;
      window.history.pushState({ ...current, __TSR_index: index + 1, [HISTORY_MARKER]: id }, "");
      entryPresent = true;
    };

    const onPopState = () => {
      if (!active) return;
      if (historyState()[HISTORY_MARKER] === id) return;
      entryPresent = false;
      // Skalet är fortfarande öppet: lägg tillbaka posten och låt flödet
      // avgöra vad bakåt betyder (ett steg tillbaka eller stäng med skydd).
      pushEntry();
      onSystemBackRef.current();
    };

    pushEntry();
    window.addEventListener("popstate", onPopState);
    return () => {
      active = false;
      window.removeEventListener("popstate", onPopState);
      if (!entryPresent) return;
      // Låt en navigering som startades samtidigt med stängningen hinna
      // ersätta posten först; den ska då inte backas bort.
      const restore = new Promise<void>((resolve) => {
        setTimeout(() => {
          if (historyState()[HISTORY_MARKER] !== id) {
            resolve();
            return;
          }
          const done = () => {
            window.removeEventListener("popstate", done);
            resolve();
          };
          window.addEventListener("popstate", done);
          window.history.back();
        }, 0);
      });
      pendingHistoryRestore = restore.finally(() => {
        if (pendingHistoryRestore === restore) pendingHistoryRestore = null;
      });
    };
  }, [open, id]);
}
