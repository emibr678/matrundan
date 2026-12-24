import * as React from "react";
import { Star } from "lucide-react";

export function RatingStars({
  value,
  max = 5,
  size = 16,
  className,
  showEmpty = false,
}: {
  value: number;
  max?: number;
  size?: number;
  className?: string;
  showEmpty?: boolean;
}) {
  if (value <= 0 && !showEmpty) return null;

  return (
    <div
      className={["flex items-center gap-0.5", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      {Array.from({ length: max }).map((_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative block shrink-0" style={{ width: size, height: size }}>
            <Star
              width={size}
              height={size}
              className="absolute inset-0 fill-transparent stroke-muted-foreground/50"
            />
            {fill > 0 ? (
              <span
                className="absolute inset-y-0 left-0 overflow-hidden"
                style={{ width: `${fill * 100}%` }}
              >
                <Star
                  width={size}
                  height={size}
                  className="max-w-none fill-mustard stroke-mustard-foreground/40"
                />
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Ett betyg 1–5 som radiogrupp: en tabbstopp per grupp och piltangenter för att
 * byta värde (WAI-ARIA radio group). Ett tryck på det valda betyget med pekare
 * rensar det, som tidigare; tangentbordet väljer bara.
 */
export function RatingInput({
  value,
  onChange,
  size = 28,
  label,
  layout = "stacked",
}: {
  value: number;
  onChange: (v: number) => void;
  size?: number;
  label?: string;
  /** "row" lägger etiketten till vänster om stjärnorna (Registrera besök, #577). */
  layout?: "stacked" | "row";
}) {
  const accessibleLabel = label ?? "Betyg";
  const labelId = React.useId();
  const starRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const tabStop = value >= 1 && value <= 5 ? value : 1;

  function select(next: number) {
    onChange(next);
    starRefs.current[next - 1]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      next = value >= 5 ? 1 : value + 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      next = value <= 1 ? 5 : value - 1;
    } else if (event.key === "Home") {
      next = 1;
    } else if (event.key === "End") {
      next = 5;
    }
    if (next == null) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div
      className={
        layout === "row" ? "flex flex-wrap items-center justify-between gap-x-3" : "space-y-1.5"
      }
    >
      <div
        id={labelId}
        className={
          label
            ? layout === "row"
              ? "text-[15px] font-medium text-foreground"
              : "text-sm font-medium text-foreground"
            : "sr-only"
        }
      >
        {accessibleLabel}
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={layout === "row" ? "-mr-1 flex items-center" : "flex items-center"}
        onKeyDown={handleKeyDown}
      >
        {Array.from({ length: 5 }).map((_, i) => {
          const v = i + 1;
          const active = v <= value;
          return (
            <button
              key={v}
              ref={(element) => {
                starRefs.current[i] = element;
              }}
              type="button"
              role="radio"
              aria-checked={value === v}
              aria-label={`${accessibleLabel}: ${v} av 5`}
              tabIndex={v === tabStop ? 0 : -1}
              // detail är 0 när klicket kommer från tangentbordet (Mellanslag/Enter).
              onClick={(event) => onChange(value === v && event.detail !== 0 ? 0 : v)}
              className="flex min-h-11 items-center justify-center rounded-md px-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star
                aria-hidden="true"
                width={size}
                height={size}
                className={
                  active
                    ? "fill-mustard stroke-mustard-foreground/50"
                    : "fill-transparent stroke-muted-foreground/60"
                }
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
