import { cn } from "@/lib/utils";

/** Tallriken som bär ställets symbol, både när ett förslag slumpas och i Nästa ställe. */
export function PlateArtwork({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 104 104" className={className} aria-hidden="true">
      <circle cx="52" cy="52" r="50" fill="#fffaf2" stroke="#e1d3bf" strokeWidth="1.4" />
      <circle cx="52" cy="52" r="47.5" fill="none" stroke="rgba(193,96,66,.45)" />
      <circle cx="52" cy="52" r="29" fill="#f4eadb" />
      <circle
        cx="52"
        cy="52"
        r="31"
        fill="none"
        stroke="rgba(193,96,66,.3)"
        strokeDasharray="2 4"
      />
    </svg>
  );
}

export function PlacePlate({
  symbol,
  className,
  accent = false,
}: {
  symbol: string;
  className?: string;
  accent?: boolean;
}) {
  return (
    <span
      className={cn(
        "relative grid h-[3.25rem] w-[3.25rem] shrink-0 place-items-center rounded-full shadow-md",
        className,
      )}
      data-arrive="plate"
      aria-hidden="true"
    >
      <PlateArtwork className="absolute inset-0 h-full w-full" />
      {accent ? (
        <span
          data-arrive="ring"
          className="absolute -inset-px rounded-full ring-[1.5px] ring-primary/85"
        />
      ) : null}
      <span
        className={accent ? "relative text-4xl leading-none" : "relative text-[2rem] leading-none"}
      >
        {symbol}
      </span>
    </span>
  );
}
