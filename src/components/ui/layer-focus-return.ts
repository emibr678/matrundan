/**
 * Fokus tillbaka när en dialog, ett ark eller en fråga stängs (Issue #578).
 *
 * Radix lämnar bara tillbaka fokus till lagrets egen `Trigger`. Öppnas lagret
 * från ett menyval, ett annat lager, en länk eller ett vanligt knapptryck utan
 * `Trigger` hamnar fokus på `body`, och tangentbord och skärmläsare börjar om
 * från sidans början.
 *
 * Här sparas vid öppning varifrån lagret öppnades. Vid stängning görs ingenting
 * om fokus redan ligger på ett element, till exempel lagrets `Trigger` eller ett
 * lokalt fokusval. Annars flyttas fokus utan scroll till första mål som finns
 * kvar och syns:
 *
 * 1. öppnaren;
 * 2. knappen som öppnade menyn där öppnaren låg;
 * 3. samma mål för lagret som öppnaren låg i, steg för steg utåt;
 * 4. det lager som fortfarande är öppet, annars sidans huvudinnehåll.
 *
 * Varje lager känner bara sitt eget ursprung och lagret det öppnades från.
 * Det finns ingen global lista över öppna lager.
 */

const LAYER_SELECTOR = '[role="dialog"], [role="alertdialog"]';
const OPEN_LAYER_SELECTOR =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
const FOCUSABLE_SELECTOR =
  'button, a[href], input, select, textarea, summary, [tabindex], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]';
/** Ett tryck räknas som öppnare så här länge, för webbläsare som inte fokuserar knappar vid klick. */
const RECENT_PRESS_MS = 2000;

interface LayerOrigin {
  opener: HTMLElement | null;
  menuTrigger: HTMLElement | null;
  parent: LayerOrigin | null;
}

interface Press {
  element: HTMLElement;
  menuTrigger: HTMLElement | null;
  at: number;
}

const origins = new WeakMap<Element, LayerOrigin>();
let lastPress: Press | null = null;

function isBrowser() {
  return typeof document !== "undefined";
}

/** Knappen som öppnade menyn, även genom undermenyer. */
function menuTriggerOf(element: Element): HTMLElement | null {
  let trigger: HTMLElement | null = null;
  let menu = element.closest('[role="menu"]');
  for (let depth = 0; menu && depth < 4; depth += 1) {
    const id = menu.getAttribute("aria-labelledby");
    const next = id ? document.getElementById(id) : null;
    if (!(next instanceof HTMLElement)) break;
    trigger = next;
    menu = next.closest('[role="menu"]');
  }
  return trigger;
}

function rememberPress(event: Event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const element = target.closest(FOCUSABLE_SELECTOR);
  if (!(element instanceof HTMLElement)) return;
  lastPress = { element, menuTrigger: menuTriggerOf(element), at: Date.now() };
}

if (isBrowser()) {
  // Safari fokuserar inte knappar vid klick, och ett menyval kan vara borta
  // innan lagret hinner öppnas. Därför sparas även senaste tryck och fokus.
  document.addEventListener("pointerdown", rememberPress, true);
  document.addEventListener("focusin", rememberPress, true);
}

function usableOpener(element: Element | null, container: Element): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element !== document.body &&
    element.isConnected &&
    !container.contains(element)
  );
}

/** Anropas när lagret öppnas, innan det flyttar fokus in i sig självt. */
function rememberLayerOrigin(container: Element) {
  if (!isBrowser()) return;
  const active = document.activeElement;
  let opener: HTMLElement | null = null;
  let menuTrigger: HTMLElement | null = null;
  if (usableOpener(active, container)) {
    opener = active;
    menuTrigger = menuTriggerOf(active);
  } else if (
    lastPress &&
    Date.now() - lastPress.at < RECENT_PRESS_MS &&
    !container.contains(lastPress.element)
  ) {
    opener = lastPress.element;
    menuTrigger = lastPress.menuTrigger;
  }
  const anchor = menuTrigger ?? opener;
  const parentLayer = anchor?.closest(LAYER_SELECTOR);
  const parent =
    parentLayer && parentLayer !== container ? (origins.get(parentLayer) ?? null) : null;
  origins.set(container, { opener, menuTrigger, parent });
}

function isModalLayer(element: Element) {
  // Popover använder också role="dialog" men är inget modalt lager.
  return !element.parentElement?.hasAttribute("data-radix-popper-content-wrapper");
}

function topOpenLayer(): HTMLElement | null {
  const layers = [...document.querySelectorAll<HTMLElement>(OPEN_LAYER_SELECTOR)].filter(
    isModalLayer,
  );
  return layers.at(-1) ?? null;
}

function canTakeFocus(element: HTMLElement | null, topLayer: HTMLElement | null) {
  if (!element || !element.isConnected) return false;
  if (element.getClientRects().length === 0) return false;
  if (element.closest("[inert]")) return false;
  if (element.matches(":disabled")) return false;
  const layer = element.closest(LAYER_SELECTOR);
  if (layer && layer.getAttribute("data-state") === "closed") return false;
  return topLayer ? topLayer.contains(element) : true;
}

function focusIsLost() {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    active === document.documentElement ||
    !active.isConnected
  );
}

function returnTarget(origin: LayerOrigin | undefined): HTMLElement | null {
  const topLayer = topOpenLayer();
  for (let current = origin ?? null; current; current = current.parent) {
    for (const candidate of [current.opener, current.menuTrigger]) {
      if (canTakeFocus(candidate, topLayer)) return candidate;
    }
  }
  if (topLayer) return topLayer;
  const main = document.getElementById("innehall");
  return main && main.hasAttribute("tabindex") ? main : null;
}

/**
 * Anropas från lagrets `onCloseAutoFocus` när ingen lokal hanterare har tagit
 * över. Radix lämnar fokus till sin `Trigger` direkt efter, så kontrollen görs
 * först när det är klart.
 */
function returnFocusAfterLayer(container: Element) {
  if (!isBrowser()) return;
  const origin = origins.get(container);
  origins.delete(container);
  queueMicrotask(() => {
    if (!focusIsLost()) return;
    returnTarget(origin)?.focus({ preventScroll: true });
  });
}

/**
 * Lägger fokusreturen till lagrets egna `onOpenAutoFocus` och
 * `onCloseAutoFocus`. En lokal hanterare som anropar `preventDefault` vid
 * stängning bestämmer själv över fokus.
 */
export function withLayerFocusReturn<
  P extends {
    onOpenAutoFocus?: (event: Event) => void;
    onCloseAutoFocus?: (event: Event) => void;
  },
>(props: P): P {
  const { onOpenAutoFocus, onCloseAutoFocus } = props;
  return {
    ...props,
    onOpenAutoFocus: (event: Event) => {
      if (event.currentTarget instanceof Element) rememberLayerOrigin(event.currentTarget);
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
      if (event.currentTarget instanceof Element) returnFocusAfterLayer(event.currentTarget);
    },
  };
}

/**
 * Lägger rubriken som startfokus när lagret inte väljer något själv. Rubriken
 * är märkt med `data-layer-title` och har `tabIndex={-1}`.
 */
export function withLayerStartFocus<P extends { onOpenAutoFocus?: (event: Event) => void }>(
  props: P,
  options: { keepDefaultWhen?: (content: HTMLElement) => boolean } = {},
): P {
  const { onOpenAutoFocus } = props;
  return {
    ...props,
    onOpenAutoFocus: (event: Event) => {
      onOpenAutoFocus?.(event);
      if (event.defaultPrevented) return;
      const content = event.currentTarget;
      if (!(content instanceof HTMLElement)) return;
      if (options.keepDefaultWhen?.(content)) return;
      event.preventDefault();
      const title = content.querySelector<HTMLElement>("[data-layer-title]");
      (title ?? content).focus({ preventScroll: true });
    },
  };
}
