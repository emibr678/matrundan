import * as React from "react";
import { PlateArtwork } from "@/components/matrundan/PlacePlate";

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
  reveal: (options: { wasOpen: boolean; quick: boolean; pace: number }) => Promise<void>;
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
const OPEN = "translate(-20px,-25px) rotate(-30deg)";
const UP = "translateY(-34px)";
const AWAY = "translate(-44px,-40px) rotate(-52deg)";
const RATTLE: Keyframe[] = [
  { transform: "none" },
  { transform: "rotate(4deg)" },
  { transform: "rotate(-4deg)" },
  { transform: "rotate(3deg)" },
  { transform: "rotate(-2deg)" },
  { transform: "none" },
];

/** Olika symboler först. Ett enda ställe visas bara som prickar, så att det inte avslöjas. */
function rimSymbols(symbols: readonly string[]): (string | null)[] {
  const rim = Array<string | null>(RIM_SLOTS).fill(null);
  if (symbols.length < 2) return rim;
  const unique = [...new Set(symbols)];
  const rest = [...symbols];
  for (const symbol of unique) rest.splice(rest.indexOf(symbol), 1);
  const picked = [...unique, ...rest].slice(0, RIM_SLOTS);
  picked.forEach((symbol, index) => {
    rim[Math.floor((index * RIM_SLOTS) / picked.length)] = symbol;
  });
  return rim;
}

export const ClocheStage = React.forwardRef<
  ClocheStageHandle,
  {
    /** Symbolerna för allt som kan slumpas fram. */
    symbols: readonly string[];
    /** Symbolen under kupan. */
    dish: string | null;
    open: boolean;
    onPress?: () => void;
  }
>(function ClocheStage({ symbols, dish, open, onPress }, ref) {
  const gradientId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const clocheRef = React.useRef<SVGSVGElement>(null);
  const dishRef = React.useRef<HTMLSpanElement>(null);
  const rimRef = React.useRef<HTMLDivElement>(null);
  const running = React.useRef<Animation[]>([]);
  const skipped = React.useRef(false);
  const rim = rimSymbols(symbols);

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

    return {
      async reveal({ wasOpen, quick, pace }) {
        skipped.current = false;
        const cloche = clocheRef.current;
        const plate = dishRef.current;
        if (quick) {
          if (wasOpen) await play(cloche, [{ transform: OPEN }, { transform: "none" }], 180);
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
              ? play(
                  plate,
                  [
                    { opacity: 1, transform: "translateX(-50%)" },
                    { opacity: 0, transform: "translateX(-50%) scale(.4)" },
                  ],
                  140,
                )
              : null,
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
              { opacity: 0, transform: "translateX(-50%) scale(.45)" },
              { opacity: 1, transform: "translateX(-50%) scale(1.14)", offset: 0.65 },
              { opacity: 1, transform: "translateX(-50%) scale(1)" },
            ],
            0.72 * lift,
            { delay: 0.3 * lift, easing: "ease-out" },
          ),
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
        <PlateArtwork className="absolute inset-0 drop-shadow-md" />
        <div ref={rimRef}>
          {rim.map((symbol, index) => (
            <span
              key={index}
              className="absolute left-1/2 top-1/2 -ml-[11px] -mt-[11px] grid h-[22px] w-[22px] place-items-center text-[15px] leading-none"
              style={{
                transform: `rotate(${index * 45}deg) translateY(${-RIM_RADIUS}px)`,
                opacity: open ? 0 : 1,
              }}
            >
              {symbol ?? <span className="h-[5px] w-[5px] rounded-full bg-[#e4cfb6]" />}
            </span>
          ))}
        </div>
        <span
          ref={dishRef}
          className="absolute left-1/2 top-[31px] text-[40px] leading-none"
          style={{ transform: "translateX(-50%)", opacity: open ? 1 : 0 }}
        >
          {dish}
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
