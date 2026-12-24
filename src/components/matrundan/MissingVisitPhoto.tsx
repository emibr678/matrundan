import { useElapsed } from "./useElapsed";

/**
 * Bilderna hämtas efter besöket, och delade bilder hämtas om när gruppen
 * uppdateras. Så länge är ytan tom i stället för att påstå att något är fel.
 */
export function MissingVisitPhoto() {
  const failed = useElapsed(6000);
  return (
    <span className="grid h-full place-items-center px-4 text-center text-sm text-muted-foreground">
      {failed ? "Bilden kunde inte visas." : <span className="sr-only">Hämtar bilden…</span>}
    </span>
  );
}
