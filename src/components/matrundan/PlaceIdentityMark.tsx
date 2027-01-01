import { PlaceSymbolArt } from "@/components/matrundan/PlaceSymbolArt";
import { decorForPlace } from "@/lib/matrundan/place-decor";
import { resolvePlaceSymbol, type PlaceSymbolSource } from "@/lib/matrundan/place-symbol";
import { cn } from "@/lib/utils";

const SIZE_CLASS = {
  chip: "size-5",
  row: "size-9 sm:size-10",
  sm: "size-11",
  md: "size-14",
  detail: "-top-0.5 size-16 min-[390px]:size-20",
  /** Ytan runt om bestämmer måtten. */
  fill: "size-full",
} as const;

/** Under 48 px ritas symbolen förenklad. */
const SMALL_SIZES: PlaceIdentityMarkSize[] = ["chip", "row", "sm"];

export type PlaceIdentityMarkSize = keyof typeof SIZE_CLASS;

export type PlaceIdentity = PlaceSymbolSource & {
  /** Ställets id ger tallriken dess dekor. Sökträffar saknar id och får en omålad tallrik. */
  id?: string;
};

/** Ställets symbol, likadan på alla ytor. Namnet står alltid bredvid. */
export function PlaceIdentityMark({
  place,
  size = "md",
  className,
}: {
  place: PlaceIdentity;
  size?: PlaceIdentityMarkSize;
  className?: string;
}) {
  const symbol = resolvePlaceSymbol(place);
  const side = size === "detail";
  return (
    <span
      data-slot="place-identity-mark"
      data-size={size}
      data-motif={symbol.motif ?? "bestick"}
      className={cn("relative block shrink-0", SIZE_CLASS[size], className)}
      aria-hidden="true"
    >
      <PlaceSymbolArt
        symbol={symbol}
        category={place.category}
        decor={place.id ? decorForPlace(place.id) : null}
        small={SMALL_SIZES.includes(size)}
        side={side}
        className="block size-full"
      />
    </span>
  );
}
