import { PlaceIdentityMark, type PlaceIdentity } from "@/components/matrundan/PlaceIdentityMark";
import { placeSymbolRadiusClass } from "@/components/matrundan/PlaceSymbolArt";
import { cn } from "@/lib/utils";

/** Symbolen i Nästa ställe. Slumpens tallrik landar här, se `next-stop-arrival.ts`. */
export function PlacePlate({
  place,
  className,
  accent = false,
}: {
  place: PlaceIdentity;
  className?: string;
  accent?: boolean;
}) {
  return (
    <span
      className={cn("relative block shrink-0", className)}
      data-arrive="plate"
      aria-hidden="true"
    >
      <PlaceIdentityMark place={place} size="fill" />
      {accent ? (
        <span
          data-arrive="ring"
          className={cn(
            "absolute -inset-[3px] ring-[1.5px] ring-primary/85",
            placeSymbolRadiusClass(place.category),
          )}
        />
      ) : null}
    </span>
  );
}
