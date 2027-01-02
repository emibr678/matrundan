import * as React from "react";
import { PlaceIdentityMark, type PlaceIdentity } from "./PlaceIdentityMark";
import { PlaceMotifArt } from "./PlaceSymbolArt";
import { motifForSavedSymbol, resolveAutomaticPlaceSymbol } from "@/lib/matrundan/place-symbol";
import { PLACE_SYMBOL_GROUPS } from "@/lib/matrundan/place-symbol-options";

export function PlaceSymbolPicker({
  source,
  value,
  onChange,
  disabled = false,
}: {
  source: PlaceIdentity;
  value: string | null;
  onChange: (symbol: string | null) => void;
  disabled?: boolean;
}) {
  const automatic = resolveAutomaticPlaceSymbol(source);
  // Ett äldre val kan vara sparat med en annan symbol som delar motiv, till exempel soppa och gryta.
  const selectedMotif = motifForSavedSymbol(value);

  // Ett sparat val kan ligga längre ned än det som ryms, så väljaren öppnas där valet syns.
  const rootRef = React.useRef<HTMLFieldSetElement>(null);
  const openedWithChoice = React.useRef(value !== null);
  React.useEffect(() => {
    if (!openedWithChoice.current) return;
    rootRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <fieldset ref={rootRef} className="space-y-3" disabled={disabled}>
      <legend className="sr-only">Symbol för stället</legend>
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-pressed={value == null}
        className={[
          "flex min-h-12 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          value == null ? "border-primary bg-primary/10" : "border-border/70 hover:bg-muted",
        ].join(" ")}
      >
        <PlaceIdentityMark place={{ ...source, symbolOverride: null }} size="sm" />
        <span className="min-w-0">
          <span className="block text-sm font-medium">Automatisk</span>
          <span className="block text-xs text-muted-foreground">
            {automatic.basis === "name"
              ? "Utifrån namnet, eftersom kök saknas"
              : "Utifrån typ, kök och inriktning"}
          </span>
        </span>
      </button>

      {PLACE_SYMBOL_GROUPS.map((group) => (
        <div key={group.title} role="group" aria-label={group.title} className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground" aria-hidden="true">
            {group.title}
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {group.options.map((option) => {
              const motif = motifForSavedSymbol(option.symbol) ?? null;
              const selected = selectedMotif === motif;
              return (
                <button
                  key={option.symbol}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange(option.symbol)}
                  className={[
                    "flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 transition",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    selected
                      ? "border-primary bg-primary/10 shadow-sm"
                      : "border-border/70 hover:bg-muted",
                  ].join(" ")}
                >
                  <PlaceMotifArt motif={motif} className="size-10" />
                  <span className="max-w-full text-center text-xs leading-tight">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
