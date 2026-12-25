import { cn } from "@/lib/utils";

/** Gruppen ser stället som stängt för gott. Minnena finns kvar. */
export function ClosedBadge({ className }: { className?: string }) {
  return (
    <span
      data-testid="place-closed-badge"
      className={cn(
        "inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full bg-foreground/80 px-2 text-[11px] font-medium text-background",
        className,
      )}
    >
      Stängt för gott
    </span>
  );
}
