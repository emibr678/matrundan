import { PLACE_MOTIF_URL } from "@/components/matrundan/place-motif-images";
import { PLACE_DECOR_COLORS, type PlaceDecor } from "@/lib/matrundan/place-decor";
import type { PlaceMotif, PlaceSymbol } from "@/lib/matrundan/place-symbol";
import type { PlaceCategory } from "@/lib/matrundan/types";

/**
 * Ritar ställets symbol (Issue #629): maten på ett underlag. Underlaget är ritat
 * här eftersom det varierar per ställe, motiven är bilder så att långa listor
 * inte fylls med tusentals SVG-element.
 */

/** Ytan är 104 × 104. Motiven är ritade i 100 × 100 med 24 enheters marginal. */
const VIEW_BOX = "0 0 104 104";
const CENTER = 52;
const MOTIF_IMAGE_SIZE = 148;

const CREAM = "#fffaf2";
const SHADOW = "#4a2413";

/** Utan id är stället inte sparat ännu och får en omålad tallrik. */
const UNPAINTED = { strong: "#c9b595", soft: "#f1e7d6" };
const UNPAINTED_CUTLERY = "#93795c";

const FOOD_SCALE: Record<PlaceCategory, number> = {
  restaurang: 0.68,
  café: 0.68,
  bageri: 0.74,
  snabbmat: 0.72,
  matvagn: 0.72,
  pub: 0.66,
};

type Ground = "plate" | "tray" | "cloth" | "cap";

const GROUND: Record<PlaceCategory, Ground> = {
  restaurang: "plate",
  café: "plate",
  bageri: "cloth",
  snabbmat: "tray",
  matvagn: "tray",
  pub: "cap",
};

const GROUND_RADIUS_CLASS: Record<Ground, string> = {
  plate: "rounded-full",
  cap: "rounded-full",
  tray: "rounded-[22%]",
  cloth: "rounded-[8%]",
};

/** Rundningen för ramar och markeringar som ska följa underlaget. */
export function placeSymbolRadiusClass(category: PlaceCategory): string {
  return GROUND_RADIUS_CLASS[GROUND[category]];
}

const round = (value: number) => Math.round(value * 10) / 10;

function around<T>(count: number, radius: number, draw: (x: number, y: number, a: number) => T) {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * 2 * Math.PI;
    return draw(CENTER + radius * Math.cos(angle), CENTER + radius * Math.sin(angle), angle);
  });
}

function wave(radius: number, height: number, count: number, steps: number): string {
  const points = Array.from({ length: steps }, (_, index) => {
    const angle = (index / steps) * 2 * Math.PI;
    const distance = radius + height * Math.cos(count * angle);
    return `${round(CENTER + distance * Math.cos(angle))} ${round(CENTER + distance * Math.sin(angle))}`;
  });
  return `M${points.join("L")}Z`;
}

// Prickar ritas som streck utan längd med runda ändar, så att hela kanten blir en enda path.
const dotsPath = (count: number, radius: number) =>
  around(count, radius, (x, y) => `M${round(x)} ${round(y)}h0`).join("");

const DOTS = dotsPath(16, 43.7);
const WAVE = wave(44.2, 2.9, 14, 140);
const WAVE_DOTS = Array.from({ length: 14 }, (_, index) => {
  const angle = ((index + 0.5) / 14) * 2 * Math.PI;
  return `M${round(CENTER + 47.2 * Math.cos(angle))} ${round(CENTER + 47.2 * Math.sin(angle))}h0`;
}).join("");
const RAYS = around(28, 44.3, (x, y, a) => {
  const [dx, dy] = [2.5 * Math.cos(a), 2.5 * Math.sin(a)];
  return `M${round(x - dx)} ${round(y - dy)}L${round(x + dx)} ${round(y + dy)}`;
}).join("");
const LEAVES = Array.from({ length: 14 }, (_, index) => {
  const angle = (index / 14) * 2 * Math.PI;
  const turn = angle + Math.PI / 2 + ((index % 2 ? 38 : -38) * Math.PI) / 180;
  const [x, y] = [CENTER + 43.7 * Math.cos(angle), CENTER + 43.7 * Math.sin(angle)];
  const [dx, dy] = [5 * Math.cos(turn), 5 * Math.sin(turn)];
  const degrees = round((turn * 180) / Math.PI);
  return `M${round(x - dx)} ${round(y - dy)}A5 2.3 ${degrees} 1 0 ${round(x + dx)} ${round(y + dy)}A5 2.3 ${degrees} 1 0 ${round(x - dx)} ${round(y - dy)}Z`;
}).join("");
const CAP = wave(47.3, 2.9, 21, 84);
const CLOTH_FRINGE = Array.from({ length: 11 }, (_, index) => `M4 ${12 + index * 8}h96`).join("");
const TRAY_FRAME =
  "M23 7H81A21 21 0 0 1 102 28V76A21 21 0 0 1 81 97H23A21 21 0 0 1 2 76V28A21 21 0 0 1 23 7Z" +
  "M22 14A13 13 0 0 0 9 27V78A13 13 0 0 0 22 91H82A13 13 0 0 0 95 78V27A13 13 0 0 0 82 14Z";
const TRUCK_STRIPES = Array.from({ length: 6 }, (_, index) => `M${9 + index * 15} 14h7.5v77h-7.5Z`);

function trayChecks(size: number): string {
  const cells: string[] = [];
  for (let row = 0; row * size < 77; row += 1) {
    for (let column = row % 2; column * size < 86; column += 2) {
      const width = round(Math.min(size, 86 - column * size));
      const height = round(Math.min(size, 77 - row * size));
      cells.push(
        `M${round(9 + column * size)} ${round(14 + row * size)}h${width}v${height}h${-width}Z`,
      );
    }
  }
  return cells.join("");
}

type Pattern = PlaceDecor["pattern"];

const TRAY_CHECKS: Record<Pattern, string> = {
  band: trayChecks(9),
  rings: trayChecks(11.5),
  dots: trayChecks(7.7),
  rays: trayChecks(15),
  leaves: trayChecks(9),
  waves: trayChecks(11.5),
};

const CLOTH_STRIPES: Record<Pattern, { at: number[]; width: number }> = {
  band: { at: [16, 24, 80, 88], width: 4 },
  rings: { at: [20, 84], width: 9 },
  dots: { at: [12, 20, 28, 76, 84, 92], width: 3 },
  rays: { at: [16, 88], width: 5 },
  leaves: { at: [24, 30, 74, 80], width: 3 },
  waves: { at: [14, 22, 82, 90], width: 5 },
};

const CAP_RING: Record<Pattern, "line" | "dots" | "none"> = {
  band: "line",
  rings: "dots",
  dots: "none",
  rays: "line",
  leaves: "dots",
  waves: "none",
};

function PlateRim({ decor }: { decor: PlaceDecor }) {
  const { strong, soft } = PLACE_DECOR_COLORS[decor.color];
  const ring = { cx: CENTER, cy: CENTER, fill: "none", stroke: strong };
  const dots = { fill: "none", stroke: strong, strokeLinecap: "round" as const };
  switch (decor.pattern) {
    case "band":
      return <circle {...ring} r="44.5" strokeWidth="7" />;
    case "rings":
      return (
        <>
          <circle {...ring} r="47.3" strokeWidth="2.6" />
          <circle {...ring} r="41" strokeWidth="2.6" />
        </>
      );
    case "dots":
      return (
        <>
          <circle {...ring} r="43.7" stroke={soft} strokeWidth="11" />
          <path {...dots} d={DOTS} strokeWidth="6.6" />
        </>
      );
    case "rays":
      return <path {...dots} d={RAYS} strokeWidth="3" />;
    case "leaves":
      return (
        <>
          <circle {...ring} r="43.7" strokeWidth="1.4" />
          <path d={LEAVES} fill={strong} />
        </>
      );
    case "waves":
      return (
        <>
          <path d={WAVE} fill="none" stroke={strong} strokeWidth="2.8" strokeLinejoin="round" />
          <path {...dots} d={WAVE_DOTS} strokeWidth="3.4" />
        </>
      );
  }
}

function GroundArt({ category, decor }: { category: PlaceCategory; decor: PlaceDecor | null }) {
  const { strong, soft } = decor ? PLACE_DECOR_COLORS[decor.color] : UNPAINTED;
  const pattern = decor?.pattern ?? "band";

  switch (GROUND[category]) {
    case "cloth": {
      const { at, width } = CLOTH_STRIPES[pattern];
      return (
        <>
          <rect x="6" y="7.5" width="92" height="92" rx="6" fill={SHADOW} opacity=".14" />
          <path
            d={CLOTH_FRINGE}
            stroke={strong}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity=".55"
          />
          <rect x="7" y="5" width="90" height="94" rx="5" fill={CREAM} />
          <g stroke={strong} strokeWidth={width}>
            <path d={at.map((x) => `M${x} 5V99`).join("")} opacity=".8" />
            <path d={at.map((y) => `M7 ${y}H97`).join("")} opacity=".42" />
          </g>
        </>
      );
    }
    case "tray":
      return (
        <>
          <rect x="2" y="9" width="100" height="90" rx="21" fill={SHADOW} opacity=".16" />
          <rect x="8" y="13" width="88" height="79" rx="13" fill={CREAM} />
          <path
            d={category === "matvagn" ? TRUCK_STRIPES.join("") : TRAY_CHECKS[pattern]}
            fill={decor?.color === 5 ? "#b98a5e" : strong}
            opacity=".3"
          />
          <path d={TRAY_FRAME} fill={strong} fillRule="evenodd" />
          <rect
            x="2.8"
            y="7.8"
            width="98.4"
            height="88.4"
            rx="20"
            fill="none"
            stroke="#fff"
            strokeWidth="1.6"
            opacity=".35"
          />
        </>
      );
    case "cap": {
      const ring = CAP_RING[pattern];
      const tinted = ["band", "dots", "leaves"].includes(pattern);
      return (
        <>
          <path d={CAP} fill={SHADOW} opacity=".16" transform="translate(0 1.8)" />
          <path d={CAP} fill={strong} />
          <circle
            cx="52"
            cy="52"
            r="41.5"
            fill="none"
            stroke="#fff"
            strokeWidth="1.5"
            opacity=".4"
          />
          <circle cx="52" cy="52" r="37.5" fill={tinted ? soft : CREAM} />
          {ring !== "none" ? (
            <circle
              cx="52"
              cy="52"
              r="34"
              fill="none"
              stroke={strong}
              strokeWidth={ring === "line" ? 1.8 : 2.4}
              strokeDasharray={ring === "dots" ? "1 5.1" : undefined}
              strokeLinecap="round"
            />
          ) : null}
        </>
      );
    }
    case "plate":
      return (
        <>
          <circle cx="52" cy="53.5" r="50" fill={SHADOW} opacity=".16" />
          <circle cx="52" cy="52" r="50" fill={CREAM} />
          <circle cx="52" cy="52" r="49.4" fill="none" stroke="#dccbb1" strokeWidth="1.2" />
          {decor ? <PlateRim decor={decor} /> : null}
          <circle cx="52" cy="52" r="35.5" fill="#eadcc5" />
          <circle cx="52" cy="53" r="34.5" fill="#f8efe0" />
        </>
      );
  }
}

/** Under 48 px blir dekoren en ren färgkant, så att maten får plats. */
function SmallGroundArt({
  category,
  decor,
}: {
  category: PlaceCategory;
  decor: PlaceDecor | null;
}) {
  const edge = decor ? PLACE_DECOR_COLORS[decor.color].strong : UNPAINTED.strong;
  const ground = GROUND[category];
  if (ground === "plate" || ground === "cap") {
    return <circle cx="52" cy="52" r="46.7" fill={CREAM} stroke={edge} strokeWidth="6.5" />;
  }
  return (
    <rect
      x="6.5"
      y="6.5"
      width="91"
      height="91"
      rx={ground === "tray" ? 21 : 7}
      fill={CREAM}
      stroke={edge}
      strokeWidth="7"
    />
  );
}

function MotifImage({
  motif,
  scale,
  x = CENTER,
  y = CENTER,
}: {
  motif: PlaceMotif;
  scale: number;
  x?: number;
  y?: number;
}) {
  const size = MOTIF_IMAGE_SIZE * scale;
  return (
    <image
      href={PLACE_MOTIF_URL[motif]}
      x={x - size / 2}
      y={y - size / 2}
      width={size}
      height={size}
    />
  );
}

/** Bestick i ställets egen färg när vi inte vet vad som serveras. */
function Cutlery({ color, scale }: { color: string; scale: number }) {
  return (
    <g fill={color}>
      <path
        transform={`translate(${CENTER - 10 * scale} ${CENTER}) scale(${scale})`}
        d="M-6-24V-10C-6-4-2.6-3-2.6 1V24A2.6 2.6 0 0 0 2.6 24V1C2.6-3 6-4 6-10V-24H3.4V-11H1.3V-24H-1.3V-11H-3.4V-24Z"
      />
      <path
        transform={`translate(${CENTER + 10 * scale} ${CENTER}) scale(${scale})`}
        d="M-2.4-24C5-20 6.5-4 3 5H2.6V24A2.6 2.6 0 0 1-2.6 24V-23C-2.6-24-2.6-24-2.4-24Z"
      />
    </g>
  );
}

const SIDE_RADIUS = 25;
const SIDE_CENTER = 104 - SIDE_RADIUS * 0.92;

type ArtProps = {
  symbol: PlaceSymbol;
  category: PlaceCategory;
  decor: PlaceDecor | null;
};

function FoodArt({
  symbol,
  category,
  decor,
  small,
  side,
}: ArtProps & { small: boolean; side: boolean }) {
  const color = decor ? PLACE_DECOR_COLORS[decor.color].strong : UNPAINTED_CUTLERY;
  const ground = GROUND[category];
  const smallScale = ground === "tray" || ground === "cloth" ? 0.8 : 0.82;
  return (
    <>
      {symbol.motif ? (
        <MotifImage motif={symbol.motif} scale={small ? smallScale : FOOD_SCALE[category]} />
      ) : (
        <Cutlery color={color} scale={small ? 1.34 : 1.02} />
      )}
      {side && symbol.side ? (
        <g>
          <circle
            cx={SIDE_CENTER}
            cy={SIDE_CENTER + 1}
            r={SIDE_RADIUS + 1.5}
            fill={SHADOW}
            opacity=".18"
          />
          <circle
            cx={SIDE_CENTER}
            cy={SIDE_CENTER}
            r={SIDE_RADIUS - 0.7}
            fill={CREAM}
            stroke={color}
            strokeWidth="1.8"
          />
          <MotifImage
            motif={symbol.side}
            scale={SIDE_RADIUS * 0.0152}
            x={SIDE_CENTER}
            y={SIDE_CENTER}
          />
        </g>
      ) : null}
    </>
  );
}

/** Hela symbolen. Ytan runt om bestämmer storleken. */
export function PlaceSymbolArt({
  small = false,
  side = false,
  className,
  ...art
}: ArtProps & { small?: boolean; side?: boolean; className?: string }) {
  return (
    <svg viewBox={VIEW_BOX} className={className} overflow="visible" aria-hidden="true">
      {small ? <SmallGroundArt {...art} /> : <GroundArt {...art} />}
      <FoodArt {...art} small={small} side={side} />
    </svg>
  );
}

/** Bara underlaget. Kupan byter underlag och mat var för sig. Utan ställe är det en omålad tallrik. */
export function PlaceGroundArt({
  category = "restaurang",
  decor = null,
  className,
}: {
  category?: PlaceCategory;
  decor?: PlaceDecor | null;
  className?: string;
}) {
  return (
    <svg viewBox={VIEW_BOX} className={className} overflow="visible" aria-hidden="true">
      <GroundArt category={category} decor={decor} />
    </svg>
  );
}

/** Bara maten, i samma läge och storlek som på underlaget. */
export function PlaceFoodArt({ className, ...art }: ArtProps & { className?: string }) {
  return (
    <svg viewBox={VIEW_BOX} className={className} overflow="visible" aria-hidden="true">
      <FoodArt {...art} small={false} side />
    </svg>
  );
}

/** Motivet för sig, där platsen är för liten för ett underlag eller där man väljer motiv. */
export function PlaceMotifArt({
  motif,
  className,
}: {
  motif: PlaceMotif | null;
  className?: string;
}) {
  return (
    <svg viewBox={VIEW_BOX} className={className} overflow="visible" aria-hidden="true">
      {motif ? (
        <MotifImage motif={motif} scale={0.94} />
      ) : (
        <Cutlery color={UNPAINTED_CUTLERY} scale={1.6} />
      )}
    </svg>
  );
}
