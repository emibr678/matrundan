import * as React from "react";
import type { PlaceIdentity } from "@/components/matrundan/PlaceIdentityMark";
import { PlaceFoodArt, PlaceGroundArt, PlaceMotifArt } from "@/components/matrundan/PlaceSymbolArt";
import { decorForPlace } from "@/lib/matrundan/place-decor";
import { resolvePlaceSymbol, type PlaceMotif } from "@/lib/matrundan/place-symbol";

/**
 * Tallriken med kupan (Issue #602). Kupan lyfts, gruppens symboler dras in
 * under den och när den lyfts igen står ett ställe kvar. Inget på vägen
 * avslöjar vilket.
 *
 * Måtten är i den ritade tallrikens egna enheter, 104 × 104, och hela scenen
 * skalas med --plate-scale. Bara transform och opacity animeras.
 */

export type ClocheStageHandle = {
  /** Spelar avslöjandet. Löftet är klart när kupan är lyft eller hoppas över. */
  reveal: (options: {
    wasOpen: boolean;
    quick: boolean;
    pace: number;
    /** Det förra stället syns inte längre. Först då får det nya läggas under kupan. */
    onCleared: () => void;
  }) => Promise<void>;
  /** Lägger på kupan igen. */
  cover: () => Promise<void>;
  /** Tar bort kupan när förslaget har valts. */
  serve: () => Promise<void>;
  /** Tallriken, så att den kan flyttas till Nästa ställe. */
  element: () => HTMLElement | null;
  /** En liten skallra som visar att något finns under kupan. */
  nudge: () => void;
  /** Hoppar direkt till slutläget. */
  skip: () => void;
  /** Släpper animationerna när React har ritat samma slutläge. */
  settle: () => void;
};

const RIM_SLOTS = 8;
const RIM_RADIUS = 39;
const OPEN = "translate(-32px,-29px) rotate(-38deg)";
const UP = "translateY(-34px)";
const AWAY = "translate(-56px,-44px) rotate(-60deg)";
const RATTLE: Keyframe[] = [
  { transform: "none" },
  { transform: "rotate(4deg)" },
  { transform: "rotate(-4deg)" },
  { transform: "rotate(3deg)" },
  { transform: "rotate(-2deg)" },
  { transform: "none" },
];

/**
 * Olika motiv först. Ett enda ställe visas bara som prickar, så att det inte avslöjas.
 * Undefined är en prick, null är bestick.
 */
function rimMotifs(motifs: readonly (PlaceMotif | null)[]): (PlaceMotif | null | undefined)[] {
  const rim = Array<PlaceMotif | null | undefined>(RIM_SLOTS).fill(undefined);
  if (motifs.length < 2) return rim;
  const unique = [...new Set(motifs)];
  const rest = [...motifs];
  for (const motif of unique) rest.splice(rest.indexOf(motif), 1);
  const picked = [...unique, ...rest].slice(0, RIM_SLOTS);
  picked.forEach((motif, index) => {
    rim[Math.floor((index * RIM_SLOTS) / picked.length)] = motif;
  });
  return rim;
}

export const ClocheStage = React.forwardRef<
  ClocheStageHandle,
  {
    /** Motiven för allt som kan slumpas fram. */
    motifs: readonly (PlaceMotif | null)[];
    /** Stället under kupan. */
    dish: PlaceIdentity | null;
    open: boolean;
    onPress?: () => void;
  }
>(function ClocheStage({ motifs, dish, open, onPress }, ref) {
  const gradientId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const clocheRef = React.useRef<SVGSVGElement>(null);
  const dishRef = React.useRef<HTMLSpanElement>(null);
  /** Ställets eget underlag ligger ovanpå den omålade tallriken och tonas in när kupan lyfts. */
  const groundRef = React.useRef<HTMLSpanElement>(null);
  const blankRef = React.useRef<HTMLSpanElement>(null);
  const rimRef = React.useRef<HTMLDivElement>(null);
  const running = React.useRef<Animation[]>([]);
  const skipped = React.useRef(false);
  const rim = rimMotifs(motifs);

  React.useEffect(() => {
    const animations = running;
    return () => animations.current.forEach((animation) => animation.cancel());
  }, []);

  React.useImperativeHandle(ref, () => {
    const play = (
      element: Element | null,
      keyframes: Keyframe[],
      duration: number,
      options: KeyframeAnimationOptions = {},
    ): Promise<unknown> => {
      if (!element) return Promise.resolve();
      const animation = element.animate(keyframes, { duration, fill: "both", ...options });
      running.current.push(animation);
      if (skipped.current) animation.finish();
      return animation.finished.catch(() => undefined);
    };

    /** Det nya underlaget tonas in ovanpå det gamla, som försvinner först när det är täckt. */
    const swapGround = (to: "place" | "blank", duration: number, delay = 0) => {
      const place = to === "place";
      return Promise.all([
        play(
          groundRef.current,
          [{ opacity: place ? 0 : 1 }, { opacity: place ? 1 : 0 }],
          duration,
          {
            delay,
          },
        ),
        play(
          blankRef.current,
          place
            ? [{ opacity: 1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }]
            : [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1 }],
          duration,
          { delay },
        ),
      ]);
    };

    return {
      async reveal({ wasOpen, quick, pace, onCleared }) {
        skipped.current = false;
        const cloche = clocheRef.current;
        const plate = dishRef.current;
        if (quick) {
          if (wasOpen) await play(cloche, [{ transform: OPEN }, { transform: "none" }], 180);
          onCleared();
        } else {
          const slots = Array.from(rimRef.current?.children ?? []);
          await Promise.all([
            play(
              cloche,
              [{ transform: wasOpen ? OPEN : "none" }, { transform: UP }],
              240 * Math.max(pace, 0.6),
              { easing: "ease-out" },
            ),
            wasOpen
              ? Promise.all([
                  play(
                    plate,
                    [
                      { opacity: 1, transform: "none" },
                      { opacity: 0, transform: "scale(.4)" },
                    ],
                    140,
                  ),
                  swapGround("blank", 140),
                ]).then(onCleared)
              : onCleared(),
            ...slots.map((slot, index) => {
              const at = (turn: number, radius: number, scale: number) =>
                `rotate(${index * 45 + turn}deg) translateY(${-radius}px) scale(${scale})`;
              return play(
                slot,
                [
                  {
                    opacity: wasOpen ? 0 : 1,
                    transform: at(0, RIM_RADIUS, 1),
                    easing: "ease-in",
                  },
                  { opacity: 1, transform: at(200, RIM_RADIUS, 1), offset: 0.42 },
                  { opacity: 1, transform: at(520, 26, 0.9), offset: 0.8 },
                  { opacity: 0, transform: at(690, 0, 0.4) },
                ],
                1250 * pace,
                { delay: 120 * pace },
              );
            }),
          ]);
          await play(
            cloche,
            [
              { transform: UP, easing: "cubic-bezier(.6,0,.9,.6)" },
              { transform: "translateY(2px) scale(1.04,.94)", offset: 0.75 },
              { transform: "none" },
            ],
            230 * Math.max(pace, 0.6),
          );
          if (pace > 0.4) {
            const first = pace === 1;
            await play(cloche, RATTLE, first ? 560 : 240, { delay: first ? 60 : 0 });
          }
        }
        const lift = 560 * Math.max(pace, 0.55);
        await Promise.all([
          play(
            cloche,
            [
              { transform: "none" },
              { transform: "translateY(-3px) rotate(2deg)", offset: 0.18 },
              { transform: OPEN },
            ],
            lift,
            { easing: "cubic-bezier(.3,.6,.2,1)" },
          ),
          play(
            plate,
            [
              { opacity: 0, transform: "scale(.45)" },
              { opacity: 1, transform: "scale(1.14)", offset: 0.65 },
              { opacity: 1, transform: "scale(1)" },
            ],
            0.72 * lift,
            { delay: 0.3 * lift, easing: "ease-out" },
          ),
          swapGround("place", 0.4 * lift, 0.3 * lift),
        ]);
      },
      async cover() {
        skipped.current = false;
        await Promise.all([
          play(
            clocheRef.current,
            [
              { transform: OPEN },
              { transform: "translateY(1.5px)", offset: 0.82 },
              { transform: "none" },
            ],
            280,
            { easing: "cubic-bezier(.5,0,.7,.6)" },
          ),
          play(dishRef.current, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 240),
          swapGround("blank", 60, 200),
        ]);
      },
      async serve() {
        skipped.current = false;
        await play(
          clocheRef.current,
          [
            { transform: OPEN, opacity: 1 },
            { transform: AWAY, opacity: 0 },
          ],
          200,
          { easing: "ease-in" },
        );
      },
      element: () => rootRef.current,
      nudge() {
        clocheRef.current?.animate(RATTLE, { duration: 560 });
      },
      skip() {
        skipped.current = true;
        running.current.forEach((animation) => animation.finish());
      },
      settle() {
        running.current.forEach((animation) => animation.cancel());
        running.current = [];
      },
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="relative h-[calc(104px*var(--plate-scale))] w-[calc(104px*var(--plate-scale))] shrink-0 [--plate-scale:1.15] max-[379px]:[--plate-scale:1.08] [@media(max-height:700px)]:[--plate-scale:1]"
      data-testid="next-stop-cloche"
      data-open={open}
      onClick={onPress}
      aria-hidden="true"
    >
      <div className="absolute left-0 top-0 h-[104px] w-[104px] origin-top-left scale-[var(--plate-scale)] select-none">
        <span
          ref={blankRef}
          className="absolute inset-0 drop-shadow-md"
          style={{ opacity: open ? 0 : 1 }}
        >
          <PlaceGroundArt className="size-full" />
        </span>
        <span
          ref={groundRef}
          className="absolute inset-0 drop-shadow-md"
          style={{ opacity: open ? 1 : 0 }}
        >
          {dish ? (
            <PlaceGroundArt
              category={dish.category}
              decor={dish.id ? decorForPlace(dish.id) : null}
              className="size-full"
            />
          ) : null}
        </span>
        <div ref={rimRef}>
          {rim.map((motif, index) => (
            <span
              key={index}
              className="absolute left-1/2 top-1/2 -ml-[11px] -mt-[11px] grid h-[22px] w-[22px] place-items-center"
              style={{
                transform: `rotate(${index * 45}deg) translateY(${-RIM_RADIUS}px)`,
                opacity: open ? 0 : 1,
              }}
            >
              {motif === undefined ? (
                <span className="h-[5px] w-[5px] rounded-full bg-[#e4cfb6]" />
              ) : (
                <PlaceMotifArt motif={motif} className="size-5" />
              )}
            </span>
          ))}
        </div>
        <span
          ref={dishRef}
          className="absolute inset-0"
          style={{ opacity: open ? 1 : 0 }}
          data-motif={dish ? (resolvePlaceSymbol(dish).motif ?? "bestick") : undefined}
        >
          {dish ? (
            <PlaceFoodArt
              symbol={resolvePlaceSymbol(dish)}
              category={dish.category}
              decor={dish.id ? decorForPlace(dish.id) : null}
              className="size-full"
            />
          ) : null}
        </span>
        <svg
          ref={clocheRef}
          viewBox="0 0 88 64"
          className="absolute left-[23px] top-[28px] h-[42.2px] w-[58px] drop-shadow-md"
          style={{ transformOrigin: "50% 90%", transform: open ? OPEN : "none" }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="1">
              <stop offset="0" stopColor="#b9583a" />
              <stop offset=".32" stopColor="#e59b74" />
              <stop offset=".55" stopColor="#c46443" />
              <stop offset="1" stopColor="#8d3d24" />
            </linearGradient>
          </defs>
          <path d="M6 56A38 38 0 0 1 82 56Z" fill={`url(#${gradientId})`} />
          <path
            d="M19 46a26 26 0 0 1 15-20"
            stroke="rgba(255,240,225,.7)"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <rect x="2" y="54" width="84" height="7" rx="3.5" fill="#8d3d24" />
          <rect x="40.5" y="14" width="7" height="6" rx="1" fill="#8d3d24" />
          <circle cx="44" cy="12" r="5.5" fill="#a24a2d" />
          <circle cx="42.5" cy="10.5" r="1.6" fill="rgba(255,240,225,.7)" />
        </svg>
      </div>
    </div>
  );
});
