import { PlaceIdentityMark, type PlaceIdentity } from "./PlaceIdentityMark";
import { PlaceMotifArt } from "./PlaceSymbolArt";
import { motifForSavedSymbol, resolveAutomaticPlaceSymbol } from "@/lib/matrundan/place-symbol";
import { PLACE_SYMBOL_OPTIONS } from "@/lib/matrundan/place-symbol-options";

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

  return (
    <fieldset className="space-y-3" disabled={disabled}>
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

      <div className="flex min-w-0 flex-wrap gap-2">
        {PLACE_SYMBOL_OPTIONS.map((option) => {
          const motif = motifForSavedSymbol(option.symbol) ?? null;
          const selected = selectedMotif === motif;
          return (
            <button
              key={option.symbol}
              type="button"
              title={option.label}
              aria-label={option.label}
              aria-pressed={selected}
              onClick={() => onChange(option.symbol)}
              className={[
                "grid h-12 w-12 place-items-center rounded-xl border transition",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                selected
                  ? "border-primary bg-primary/10 shadow-sm"
                  : "border-border/70 hover:bg-muted",
              ].join(" ")}
            >
              <PlaceMotifArt motif={motif} className="size-9" />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
