/**
 * Förslaget flyttar in i planeringen när det väljs (Issue #602). På Hem växer
 * tallriken och namnet ihop med Nästa stopp-kortet, som ligger på samma plats.
 * Från arket flyger tallriken upp till stället på tur medan arket stängs.
 *
 * Kortet är redan på plats när rörelsen spelas. Elementen märks med
 * data-arrive: plate, name, veil och fade.
 */

export type DrawDeparture = {
  /** Tallriken som lämnas. */
  plate: HTMLElement;
  plateRect: DOMRect;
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
): DrawDeparture | null {
  if (!plate || prefersReducedMotion()) return null;
  return {
    plate,
    plateRect: plate.getBoundingClientRect(),
    nameRect: name?.getBoundingClientRect() ?? null,
    nameSize: name ? parseFloat(getComputedStyle(name).fontSize) : 0,
  };
}

function moveFrom(from: DOMRect, to: DOMRect, scale: number): string {
  return `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${scale})`;
}

/** Hem: förslagets kort blir gruppens Nästa stopp. */
export function playHomeArrival(card: HTMLElement, from: DrawDeparture): void {
  const part = (name: string) => card.querySelector<HTMLElement>(`[data-arrive="${name}"]`);
  const plate = part("plate");
  const name = part("name");
  const move: KeyframeAnimationOptions = { duration: 520, easing: EASING, fill: "backwards" };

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
  // Färgen kommer först när flytten nästan är klar, och namnet byter samtidigt.
  const tint: KeyframeAnimationOptions = { duration: 200, delay: 200, fill: "backwards" };
  part("veil")?.animate([{ opacity: 1 }, { opacity: 0 }], tint);
  name?.animate([{ color: "var(--foreground)" }, {}], tint);
  card.querySelectorAll('[data-arrive="fade"]').forEach((element) =>
    element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 240,
      delay: 240,
      fill: "backwards",
    }),
  );
}

/** Arket: en kopia av tallriken flyger ovanför arket och landar i kortet på tur. */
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
