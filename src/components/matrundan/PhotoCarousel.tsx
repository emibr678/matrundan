import * as React from "react";

import { smoothUnlessReduced } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { MissingVisitPhoto } from "./MissingVisitPhoto";

export interface PhotoCarouselHandle {
  show: (index: number) => void;
}

export interface PhotoCarouselItem {
  key: string;
  url?: string;
  /** Vems bilden är, till exempel "Sams bild". */
  label: string;
  /** Samma upphov som synlig etikett på bilden. */
  tag?: string;
}

/** Så länge får en påbörjad rörelse på sig innan svepet räknas som användarens. */
const PROGRAMMATIC_SCROLL_MS = 900;

/**
 * Bilder att svepa mellan, på besökets och ställets sida. `onSwipe` anropas
 * bara när personen själv bläddrar, aldrig när karusellen flyttas med `show`.
 */
export const PhotoCarousel = React.forwardRef<
  PhotoCarouselHandle,
  {
    label: string;
    items: PhotoCarouselItem[];
    /** Var "1 av 3" sitter. Nederst när ställets symbol inte ska konkurrera. */
    countAt?: "top" | "bottom";
    itemClassName?: string;
    onSwipe?: (index: number) => void;
    onOpen: (index: number) => void;
  }
>(function PhotoCarousel({ label, items, countAt = "top", itemClassName, onSwipe, onOpen }, ref) {
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const indexRef = React.useRef(0);
  const targetRef = React.useRef<number | null>(null);
  const timerRef = React.useRef<number | undefined>(undefined);

  const releaseTarget = React.useCallback(() => {
    window.clearTimeout(timerRef.current);
    targetRef.current = null;
  }, []);

  React.useEffect(() => releaseTarget, [releaseTarget]);

  React.useImperativeHandle(ref, () => ({
    show(index) {
      const scroller = scrollerRef.current;
      if (!scroller || index < 0 || index === indexRef.current) return;
      targetRef.current = index;
      indexRef.current = index;
      window.clearTimeout(timerRef.current);
      // Webbläsaren kan avbryta en mjuk rörelse, till exempel om sidan ritas om på vägen.
      // Då hoppar karusellen sista biten, så att bilden alltid hör till den markerade.
      timerRef.current = window.setTimeout(() => {
        scroller.scrollTo({ left: index * scroller.clientWidth, behavior: "auto" });
        releaseTarget();
      }, PROGRAMMATIC_SCROLL_MS);
      scroller.scrollTo({ left: index * scroller.clientWidth, behavior: smoothUnlessReduced() });
    },
  }));

  function syncIndex() {
    const scroller = scrollerRef.current;
    if (!scroller?.clientWidth) return;
    if (targetRef.current != null) {
      // Klart först när bilden är helt framme. En rörelse som avbryts på vägen
      // fullföljs av tidsgränsen i `show`.
      const left = targetRef.current * scroller.clientWidth;
      if (Math.abs(scroller.scrollLeft - left) < 2) releaseTarget();
      return;
    }
    const index = Math.max(
      0,
      Math.min(items.length - 1, Math.round(scroller.scrollLeft / scroller.clientWidth)),
    );
    if (index === indexRef.current) return;
    indexRef.current = index;
    onSwipe?.(index);
  }

  const tagClass =
    "pointer-events-none absolute rounded-full bg-card px-2.5 py-1 text-[13px] leading-tight font-semibold text-card-foreground shadow-sm";

  return (
    <section
      ref={scrollerRef}
      aria-label={label}
      onScroll={syncIndex}
      onPointerDown={releaseTarget}
      onWheel={releaseTarget}
      className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden"
    >
      {items.map((item, index) => (
        <div
          key={item.key}
          role="group"
          aria-label={item.label}
          className="relative w-full shrink-0 snap-start"
        >
          <button
            type="button"
            onClick={() => onOpen(index)}
            aria-label={`Öppna bild ${index + 1} av ${items.length}: ${item.label.toLocaleLowerCase("sv-SE")}`}
            className={cn(
              "block aspect-[2/1] w-full bg-muted focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
              itemClassName,
            )}
          >
            {item.url ? (
              <img
                src={item.url}
                alt=""
                // Ett ställe med många besök ska inte hämta alla bilder på en gång.
                loading={index === 0 ? "eager" : "lazy"}
                className="h-full w-full object-cover"
              />
            ) : (
              <MissingVisitPhoto />
            )}
          </button>
          {item.tag ? (
            <span
              aria-hidden="true"
              className={cn(tagClass, "top-2.5 left-2.5 max-w-[60%] truncate")}
            >
              {item.tag}
            </span>
          ) : null}
          {items.length > 1 ? (
            <span
              aria-hidden="true"
              className={cn(
                tagClass,
                "right-2.5 tabular-nums",
                countAt === "top" ? "top-2.5" : "bottom-2.5",
              )}
            >
              {index + 1} av {items.length}
            </span>
          ) : null}
        </div>
      ))}
    </section>
  );
});
