import * as React from "react";

/** Blir sant när komponenten har visats så länge. Ger en hämtning tid innan den räknas som misslyckad. */
export function useElapsed(ms: number): boolean {
  const [elapsed, setElapsed] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setElapsed(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);
  return elapsed;
}
