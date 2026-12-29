"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";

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

import { dismissLayerAbove, useFlowHistory } from "./flow-layer-history";

/**
 * Flödesskal för uppgifter i flera steg (Issue #577).
 *
 * - Helskärm på mobil och centrerat på desktop, med fast rubrikrad, en
 *   scrollyta och en fast knapprad.
 * - Tryck utanför stänger aldrig. Har något ändrats leder ✕, Esc och
 *   systemets bakåt i första steget till frågan "Släng utkastet?".
 * - ← och systemets bakåt går ett steg tillbaka med utkastet kvar.
 * - Fokus läggs på rubriken vid öppning och vid varje nytt steg, och återförs
 *   till öppnaren när skalet stängs. Försvinner öppnaren, till exempel ett
 *   menyval, går fokus till `returnFocusRef`.
 *
 * Systemets bakåt fångas med en egen historikpost medan skalet är öppet.
 * Posten bär routerns index ett steg fram, så att routern ser ett vanligt
 * bakåtsteg till samma adress när den tas bort. Ligger en fråga eller meny
 * ovanpå flödet stänger bakåt den först och lämnar flödet orört.
 */

export interface FlowLayerProgress {
  current: number;
  total: number;
}

export interface FlowLayerProps {
  open: boolean;
  /** Lagrets tillgängliga namn, samma i alla steg. */
  label: string;
  /** Synlig rubrik för steget. */
  title: string;
  subtitle?: React.ReactNode;
  progress?: FlowLayerProgress | null;
  /** Byts vid varje nytt steg: nollställer scroll och flyttar fokus till rubriken. */
  stepKey: string;
  /** Finns den visas ← och systemets bakåt går ett steg tillbaka. */
  onBack?: () => void;
  /** Stänger flödet utan fråga. Skalet frågar först när `dirty` är satt. */
  onClose: () => void;
  dirty: boolean;
  discardDescription: string;
  /** Hindrar stängning medan något sparas. */
  busy?: boolean;
  /** Får fokus vid stängning när öppnaren inte längre finns kvar. */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function FlowLayer({
  open,
  label,
  title,
  subtitle,
  progress,
  stepKey,
  onBack,
  onClose,
  dirty,
  discardDescription,
  busy = false,
  returnFocusRef,
  footer,
  children,
  className,
}: FlowLayerProps) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const openerRef = React.useRef<HTMLElement | null>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) setDiscardOpen(false);
  }, [open]);

  if (open && openerRef.current === null && typeof document !== "undefined") {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }

  const requestClose = React.useCallback(() => {
    if (busy) return;
    if (dirty) setDiscardOpen(true);
    else onClose();
  }, [busy, dirty, onClose]);

  const goBack = React.useCallback(() => {
    if (busy) return;
    if (onBack) onBack();
    else requestClose();
  }, [busy, onBack, requestClose]);

  useFlowHistory({
    open,
    onSystemBack: () => {
      // En fråga eller meny ovanpå flödet stängs först, som vid Esc.
      if (!dismissLayerAbove(contentRef.current)) goBack();
    },
  });

  React.useEffect(() => {
    if (!open) return;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [open, stepKey]);

  const closeButton = (
    <button
      type="button"
      onClick={requestClose}
      disabled={busy}
      aria-label="Stäng"
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
    >
      <X className="h-5 w-5" aria-hidden />
    </button>
  );

  return (
    <DialogPrimitive.Root open={open}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-layer-dim=""
          className="fixed inset-0 z-50 hidden bg-black/60 transition-opacity duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 sm:block"
        />
        <DialogPrimitive.Content
          ref={contentRef}
          aria-label={label}
          aria-labelledby={undefined}
          {...(subtitle ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            headingRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            const opener = openerRef.current;
            openerRef.current = null;
            const target = opener?.isConnected ? opener : returnFocusRef?.current;
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            // Ett fält som hanterar Esc självt (till exempel ett inline-fält
            // som stängs) märks med data-flow-escape="local".
            const target = event.target;
            if (target instanceof Element && target.closest('[data-flow-escape="local"]')) return;
            // Esc stänger flödet i alla steg, med samma skydd som ✕.
            requestClose();
          }}
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            "fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none",
            "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[min(52rem,calc(100dvh-3rem))] sm:w-[min(36rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:overflow-hidden sm:rounded-3xl sm:border sm:border-border/70 sm:shadow-xl",
            className,
          )}
        >
          <header className="flex shrink-0 items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1">
            {onBack ? (
              <button
                type="button"
                onClick={goBack}
                disabled={busy}
                aria-label="Tillbaka"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden />
              </button>
            ) : null}
            {/* Stäng sitter alltid uppe till höger, som i appens övriga lager. */}
            <div className={cn("min-w-0 flex-1", onBack ? "px-1" : "px-2")}>
              <DialogPrimitive.Title asChild>
                <h2
                  ref={headingRef}
                  tabIndex={-1}
                  className="font-display text-xl leading-tight font-semibold [overflow-wrap:anywhere] outline-none"
                >
                  {title}
                </h2>
              </DialogPrimitive.Title>
              {subtitle ? (
                <DialogPrimitive.Description className="text-[13px] leading-snug text-muted-foreground">
                  {subtitle}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            {closeButton}
          </header>
          {progress ? (
            <div
              role="progressbar"
              aria-label="Förlopp"
              aria-valuemin={1}
              aria-valuemax={progress.total}
              aria-valuenow={progress.current}
              aria-valuetext={`Steg ${progress.current} av ${progress.total}`}
              className="flex shrink-0 gap-1.5 px-4 pt-0.5 pb-2.5"
            >
              {Array.from({ length: progress.total }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "h-1 flex-1 rounded-full",
                    index < progress.current ? "bg-primary" : "bg-border",
                  )}
                />
              ))}
            </div>
          ) : null}
          <div
            ref={bodyRef}
            className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-1 pb-5"
          >
            {children}
          </div>
          {footer ? (
            <div className="shrink-0 border-t border-border/70 bg-background px-4 pt-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          ) : null}

          <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Släng utkastet?</AlertDialogTitle>
                <AlertDialogDescription>{discardDescription}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2">
                <AlertDialogCancel className="min-h-11">Fortsätt skriva</AlertDialogCancel>
                <AlertDialogAction
                  className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    setDiscardOpen(false);
                    onClose();
                  }}
                >
                  Släng
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
