import * as React from "react";

/** Under den här bredden ankras dialogen i överkant av den synliga ytan. */
const VISUAL_VIEWPORT_DIALOG_MAX_WIDTH = 1024;
const EDGE_GAP = 8;

/**
 * Håller en mobil dialog inom den yta användaren faktiskt ser.
 *
 * Androids mjukvarutangentbord krymper normalt bara den visuella ytan, inte
 * `100dvh` eller layoutytan. En centrerad dialog hamnar då delvis bakom
 * tangentbordet. Hooken ankrar dialogen i den synliga ytans överkant och ger den
 * en verklig maxhöjd, så att innehållet kan scrolla inuti medan rubrik och
 * handlingar syns. Från 1024 px gäller dialogens vanliga, centrerade layout.
 *
 * `fillRatio` ger dialogen en fast höjd som andel av den synliga ytan.
 * `keepFocusInView` scrollar ett fokuserat fält i dialogen till synligt läge när
 * ytan ändras, till exempel när tangentbordet visas.
 */
export function useVisualViewportDialog(
  getDialog: () => HTMLElement | null,
  active: boolean,
  options: { fillRatio?: number; keepFocusInView?: boolean } = {},
) {
  const getDialogRef = React.useRef(getDialog);
  getDialogRef.current = getDialog;
  const { fillRatio, keepFocusInView = false } = options;

  React.useLayoutEffect(() => {
    if (!active) return;
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      const dialog = getDialogRef.current();
      if (!dialog) return;
      if (window.innerWidth >= VISUAL_VIEWPORT_DIALOG_MAX_WIDTH) {
        dialog.style.removeProperty("height");
        dialog.style.removeProperty("max-height");
        dialog.style.removeProperty("top");
        return;
      }
      const visibleHeight = viewport?.height ?? window.innerHeight;
      const availableHeight = Math.max(180, visibleHeight - EDGE_GAP * 2);
      dialog.style.maxHeight = `${availableHeight}px`;
      if (fillRatio) {
        dialog.style.height = `${Math.min(visibleHeight * fillRatio, availableHeight)}px`;
      }
      dialog.style.top = `${(viewport?.offsetTop ?? 0) + EDGE_GAP}px`;
      if (!keepFocusInView) return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const focused = document.activeElement;
        if (!(focused instanceof HTMLElement) || focused === dialog) return;
        // "nearest" rör ingenting när fältet redan syns i dialogens scrollyta.
        if (dialog.contains(focused)) focused.scrollIntoView({ block: "nearest" });
      });
    };
    update();
    // Dialogen monteras i en portal och kan finnas först efter nästa bildruta.
    const mountFrame = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      window.cancelAnimationFrame(mountFrame);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [active, fillRatio, keepFocusInView]);
}
