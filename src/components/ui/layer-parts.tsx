"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Gemensam form för Dialog och Sheet (Issue #578).
 *
 * Ett lager består av en rubrikrad med Stäng, en scrollyta och vid behov en
 * fast knapprad, som i FlowLayer:
 *
 *   <DialogContent>
 *     <DialogHeader>…titel och beskrivning…</DialogHeader>
 *     <DialogBody>…innehåll som scrollar…</DialogBody>
 *     <DialogFooter>…knappar…</DialogFooter>
 *   </DialogContent>
 *
 * Stäng visas i rubrikraden, efter rubriken i tabbordningen. Saknar lagret
 * rubrikrad står Stäng uppe till höger. Rubriken får fokus när lagret öppnas,
 * om inte lagret självt väljer ett fält (`withLayerStartFocus`).
 */

export const layerCloseButtonClass =
  "grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/**
 * Dämpningen bakom ett modalt lager. Ligger flera lager ovanpå varandra syns
 * bara det översta lagrets dämpning, se `[data-layer-dim]` i styles.css.
 */
export const layerDimClass =
  "fixed inset-0 z-50 bg-black/60 transition-opacity duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";

export const layerTitleClass =
  "font-display text-xl leading-tight font-semibold [overflow-wrap:anywhere] outline-none";

interface LayerCloseSlot {
  close: React.ReactNode;
  claim: () => () => void;
}

const LayerCloseContext = React.createContext<LayerCloseSlot | null>(null);

/**
 * Låter rubrikraden visa lagrets Stäng. Finns ingen rubrikrad med Stäng
 * returnerar `fallback` knappen så att lagret kan visa den själv.
 */
export function LayerCloseProvider({
  close,
  children,
}: {
  close: React.ReactNode;
  children: (fallback: React.ReactNode) => React.ReactNode;
}) {
  const [claims, setClaims] = React.useState(0);
  const claim = React.useCallback(() => {
    setClaims((count) => count + 1);
    return () => setClaims((count) => count - 1);
  }, []);
  const value = React.useMemo(() => ({ close, claim }), [close, claim]);
  return (
    <LayerCloseContext.Provider value={value}>
      {children(claims === 0 ? close : null)}
    </LayerCloseContext.Provider>
  );
}

interface LayerHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Visa lagrets Stäng i raden. Sätts till false när raden är dold. */
  withClose?: boolean;
  /** En knapp före rubriken, till exempel Tillbaka, som i FlowLayer. */
  leading?: React.ReactNode;
  /** Knappar mellan rubriken och Stäng, till exempel en meny. */
  actions?: React.ReactNode;
}

export const LayerHeader = React.forwardRef<HTMLDivElement, LayerHeaderProps>(
  ({ className, children, withClose = true, leading, actions, ...props }, ref) => {
    const slot = React.useContext(LayerCloseContext);
    const claim = slot?.claim;
    const showClose = withClose && slot?.close != null;
    React.useLayoutEffect(() => {
      if (!withClose || !claim) return;
      return claim();
    }, [claim, withClose]);
    return (
      <div
        ref={ref}
        className={cn(
          "flex shrink-0 items-start gap-1 pt-2 pb-2",
          leading ? "pl-2" : "pl-4 sm:pl-6",
          showClose ? "pr-2" : "pr-4 sm:pr-6",
          className,
        )}
        {...props}
      >
        {leading}
        <div className={cn("min-w-0 flex-1 space-y-1 text-left", showClose ? "pt-2.5" : "pt-2")}>
          {children}
        </div>
        {actions}
        {showClose ? slot?.close : null}
      </div>
    );
  },
);
LayerHeader.displayName = "LayerHeader";

/**
 * Markerar en scrollyta med `data-more-above` och `data-more-below` när det
 * finns innehåll utanför synfältet. Kanterna tonas då ut (styles.css), så att
 * det syns att innehållet fortsätter under den fasta knappraden.
 */
export function useLayerScrollEdges<T extends HTMLElement>(forwardedRef?: React.ForwardedRef<T>) {
  const [node, setNode] = React.useState<T | null>(null);
  const ref = React.useCallback(
    (element: T | null) => {
      setNode(element);
      if (typeof forwardedRef === "function") forwardedRef(element);
      else if (forwardedRef) forwardedRef.current = element;
    },
    [forwardedRef],
  );

  React.useLayoutEffect(() => {
    if (!node) return;
    const update = () => {
      const rest = node.scrollHeight - node.clientHeight - node.scrollTop;
      node.toggleAttribute("data-more-above", node.scrollTop > 1);
      node.toggleAttribute("data-more-below", rest > 1);
    };
    // Innehåll som byts eller fälls ut ändrar höjden utan att ytan ändrar
    // storlek. Det syns som att ett direkt barn ändrar storlek, även när
    // ändringen sker längre ner. Bara barn som läggs till eller tas bort
    // behöver därför följas särskilt.
    const resize = new ResizeObserver(update);
    resize.observe(node);
    for (const child of Array.from(node.children)) resize.observe(child);
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((added) => {
          if (added instanceof Element) resize.observe(added);
        });
        record.removedNodes.forEach((removed) => {
          if (removed instanceof Element) resize.unobserve(removed);
        });
      }
      update();
    });
    mutations.observe(node, { childList: true });
    node.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      node.removeEventListener("scroll", update);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [node]);

  return ref;
}

export const LayerBody = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, forwardedRef) => {
    const ref = useLayerScrollEdges(forwardedRef);
    return (
      <div
        ref={ref}
        data-layer-body=""
        className={cn(
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-1 pb-4 sm:px-6 sm:pb-6",
          className,
        )}
        {...props}
      />
    );
  },
);
LayerBody.displayName = "LayerBody";

/**
 * Knappraden. Knapparna står i läsordning, sida vid sida när de ryms och
 * annars under varandra, med samma visuella ordning som tabbordningen.
 */
export const LayerFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      data-layer-footer=""
      className={cn(
        "relative z-[1] flex shrink-0 flex-wrap gap-2 border-t border-border/70 bg-background px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 *:min-h-11 *:flex-[1_1_auto]",
        className,
      )}
      {...props}
    />
  ),
);
LayerFooter.displayName = "LayerFooter";
