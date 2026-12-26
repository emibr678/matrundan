/** Mjuk rörelse, utom när personen har bett om minskad rörelse. */
export function smoothUnlessReduced(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}
