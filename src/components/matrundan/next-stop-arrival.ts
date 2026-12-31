/**
 * Förslaget flyttar in i planeringen när det väljs (Issue #602). På Hem växer
 * tallriken och namnet ihop med Nästa ställe-kortet, som ligger på samma plats.
 * Från arket flyger tallriken upp till förslagen medan arket stängs.
 *
 * Kortet är redan på plats när rörelsen spelas. Elementen märks med
 * data-arrive: plate, name, ring och fade.
 */

export type DrawDeparture = {
  /** Tallriken som lämnas. */
  plate: HTMLElement;
  plateRect: DOMRect;
  cardHeight: number;
  nameRect: DOMRect | null;
  nameSize: number;
};

const EASING = "cubic-bezier(.3,.7,.2,1)";

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function captureDeparture(
  plate: HTMLElement | null,
  name: HTMLElement | null,
  card: HTMLElement | null,
): DrawDeparture | null {
  if (!plate || prefersReducedMotion()) return null;
  return {
    plate,
    plateRect: plate.getBoundingClientRect(),
    cardHeight: card?.getBoundingClientRect().height ?? 0,
    nameRect: name?.getBoundingClientRect() ?? null,
    nameSize: name ? parseFloat(getComputedStyle(name).fontSize) : 0,
  };
}

function moveFrom(from: DOMRect, to: DOMRect, scale: number): string {
  return `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${scale})`;
}

/** Hem: förslagets kort blir gruppens Nästa ställe. */
export function playHomeArrival(card: HTMLElement, from: DrawDeparture): void {
  const part = (name: string) => card.querySelector<HTMLElement>(`[data-arrive="${name}"]`);
  const plate = part("plate");
  const name = part("name");
  const move: KeyframeAnimationOptions = { duration: 560, easing: EASING, fill: "backwards" };

  if (plate) {
    const to = plate.getBoundingClientRect();
    plate.style.transformOrigin = "0 0";
    plate.animate(
      [
        { transform: moveFrom(from.plateRect, to, from.plateRect.width / to.width) },
        { transform: "none" },
      ],
      move,
    );
  }
  if (name && from.nameRect) {
    const to = name.getBoundingClientRect();
    const scale = from.nameSize / parseFloat(getComputedStyle(name).fontSize);
    name.style.transformOrigin = "0 0";
    name.animate([{ transform: moveFrom(from.nameRect, to, scale) }, { transform: "none" }], move);
  }
  // Låt även innehållet under kortet följa med när slumpkortet krymper.
  const height = card.getBoundingClientRect().height;
  if (from.cardHeight > height) {
    card.animate([{ height: `${from.cardHeight}px` }, { height: `${height}px` }], move);
  }
  // Ringen markerar gruppens val när tallriken landar. Planeringen kommer sist.
  part("ring")?.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 220,
    delay: 300,
    fill: "backwards",
  });
  card.querySelectorAll('[data-arrive="fade"]').forEach((element) =>
    element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 240,
      delay: 360,
      fill: "backwards",
    }),
  );
}

/** Arket: en kopia av tallriken flyger ovanför arket och landar bland förslagen. */
export function playQueueArrival(card: HTMLElement, from: DrawDeparture): void {
  const plate = card.querySelector<HTMLElement>('[data-arrive="plate"]');
  if (!plate) return;
  const to = plate.getBoundingClientRect();
  if (to.bottom < 0 || to.top > window.innerHeight) return;

  const ghost = plate.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("data-arrive");
  ghost.dataset.arrivalGhost = "";
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${to.left}px`,
    top: `${to.top}px`,
    margin: "0",
    zIndex: "60",
    pointerEvents: "none",
    transformOrigin: "0 0",
  });
  document.body.append(ghost);
  from.plate.style.visibility = "hidden";
  plate.style.visibility = "hidden";
  const land = () => {
    ghost.remove();
    plate.style.visibility = "";
  };
  ghost
    .animate(
      [
        { transform: moveFrom(from.plateRect, to, from.plateRect.width / to.width) },
        { transform: "none" },
      ],
      { duration: 560, easing: EASING, fill: "both" },
    )
    .finished.then(land, land);
}
