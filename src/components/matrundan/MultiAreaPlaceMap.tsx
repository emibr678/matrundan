import * as React from "react";
import { PlaceDataAttribution } from "./PlaceDataAttribution";
import type { ExpressionSpecification, MapLayerMouseEvent, StyleSpecification } from "maplibre-gl";
import { ArrowRight, Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { drawCategoryIcon } from "@/lib/matrundan/map-category-icons";
import {
  waitForMapLibre,
  type MapLibreGeoJSONSource,
  type MapLibreMap,
} from "@/lib/matrundan/maplibre-client";
import {
  EMPTY_MULTI_AREA_BOUNDARIES,
  EMPTY_MULTI_AREA_CENTERS,
  EMPTY_MULTI_AREA_POINTS,
  EMPTY_MULTI_AREA_RADII,
  multiAreaBoundariesCollection,
  multiAreaBoundaryPositions,
  multiAreaCentersCollection,
  multiAreaItemsCollection,
  multiAreaRadiiCollection,
  multiAreaSelectedCollection,
} from "@/lib/matrundan/multi-area-map-data";
import type {
  PlaceCategory,
  SearchAreaBoundaryGeometry,
  SearchAreaMode,
} from "@/lib/matrundan/types";

export interface MultiAreaMapItem {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  category?: PlaceCategory;
  eyebrow?: string;
  description?: string;
  actionable?: boolean;
  actionLabel?: string;
  bulkSelected?: boolean;
  bulkSelectable?: boolean;
}

export interface MultiAreaMapCenter {
  id: string;
  label: string;
  lat: number;
  lng: number;
  searchMode?: SearchAreaMode;
  boundary?: SearchAreaBoundaryGeometry;
}

const SOURCE = "multi-area-items";
const CLUSTERS = "multi-area-clusters";
const COUNTS = "multi-area-counts";
const POINTS = "multi-area-points";
const POINT_ICONS = "multi-area-point-icons";
const SELECTED_SOURCE = "multi-area-selected";
const SELECTED = "multi-area-selected-point";
const SELECTED_ICON = "multi-area-selected-icon";
const BOUNDARY_SOURCE = "multi-area-boundaries";
const BOUNDARY_FILL = "multi-area-boundary-fill";
const BOUNDARY_LINE = "multi-area-boundary-line";
const CENTER_SOURCE = "multi-area-centers";
const CENTERS = "multi-area-center-points";
const CENTER_LABELS = "multi-area-center-labels";
const RADIUS_SOURCE = "multi-area-radii";
const RADIUS_FILL = "multi-area-radius-fill";
const RADIUS_LINE = "multi-area-radius-line";
const CATEGORY_IMAGE_PREFIX = "multi-area-category-";
const PLACE_CATEGORIES = [
  "restaurang",
  "café",
  "bageri",
  "snabbmat",
  "pub",
  "matvagn",
] as const satisfies readonly PlaceCategory[];

function themeColor(variable: string, fallback: string) {
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  if (!value) return fallback;

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return fallback;

  try {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    return `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
  } catch {
    return fallback;
  }
}

function fallbackStyle(background: string): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: "multi-area-fallback",
        type: "background",
        paint: { "background-color": background },
      },
    ],
  };
}

function supportsWebGl2() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

function categoryIconName(category: PlaceCategory) {
  return `${CATEGORY_IMAGE_PREFIX}${category}`;
}

function registerCategoryIcons(map: MapLibreMap, color: string) {
  for (const category of PLACE_CATEGORIES) {
    const name = categoryIconName(category);
    if (!map.hasImage(name)) {
      map.addImage(name, drawCategoryIcon(category, color), { pixelRatio: 2 });
    }
  }
}

const CATEGORY_ICON_EXPRESSION: ExpressionSpecification = [
  "match",
  ["get", "category"],
  "café",
  categoryIconName("café"),
  "bageri",
  categoryIconName("bageri"),
  "snabbmat",
  categoryIconName("snabbmat"),
  "pub",
  categoryIconName("pub"),
  "matvagn",
  categoryIconName("matvagn"),
  categoryIconName("restaurang"),
];

export function MultiAreaPlaceMap({
  items,
  centers,
  radiusKm,
  searchContextKey,
  selectedId,
  onSelect,
  onAction,
  onToggleBulkSelection,
  onShowList,
  onBounds,
  actionsDisabled = false,
  className,
}: {
  items: MultiAreaMapItem[];
  centers: MultiAreaMapCenter[];
  radiusKm: number;
  /** Resets the initial fit only when the search context changes, not on map refill. */
  searchContextKey?: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onAction?: (item: MultiAreaMapItem) => void;
  onToggleBulkSelection?: (item: MultiAreaMapItem) => void;
  onShowList?: () => void;
  onBounds?: (bounds: [number, number, number, number]) => void;
  actionsDisabled?: boolean;
  className?: string;
}) {
  const mappedItems = React.useMemo(
    () => items.filter((item) => item.lat != null && item.lng != null),
    [items],
  );
  const selected = mappedItems.find((item) => item.id === selectedId) ?? null;
  const coincident = React.useMemo(
    () =>
      selected
        ? mappedItems.filter((item) => item.lat === selected.lat && item.lng === selected.lng)
        : [],
    [mappedItems, selected],
  );
  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const lastFitContextRef = React.useRef<string | null>(null);
  const selectRef = React.useRef(onSelect);
  const clusterRequestRef = React.useRef(0);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error" | "webgl">("loading");
  const [renderedItemCount, setRenderedItemCount] = React.useState(0);
  const [externalTilesReady, setExternalTilesReady] = React.useState(false);
  const [layersReady, setLayersReady] = React.useState(false);
  const mapsKey = (import.meta as ImportMeta & { env?: { VITE_GEOAPIFY_MAPS_KEY?: string } }).env
    ?.VITE_GEOAPIFY_MAPS_KEY;

  React.useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  React.useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    let cancelled = false;
    setLayersReady(false);
    lastFitContextRef.current = null;
    setStatus("loading");
    setExternalTilesReady(false);
    setRenderedItemCount(0);

    if (!supportsWebGl2()) {
      setStatus("webgl");
      return;
    }

    void waitForMapLibre()
      .then((mapLibre) => {
        if (cancelled || !element.isConnected) return;
        const background = themeColor("--muted", "#ece7df");
        const map = new mapLibre.Map({
          container: element,
          style: mapsKey
            ? `https://maps.geoapify.com/v1/styles/osm-bright-grey/style.json?apiKey=${encodeURIComponent(mapsKey)}`
            : fallbackStyle(background),
          center: [18.0686, 59.3293],
          zoom: 12,
          minZoom: 3,
          maxZoom: 18,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          renderWorldCopies: false,
        });
        map.touchZoomRotate.disableRotation();
        // Playwright läser den riktiga kartan i utveckling och i e2e-bygget.
        // I ett produktionsbygge är villkoret falskt och raden försvinner.
        if (import.meta.env.DEV || import.meta.env.VITE_MATRUNDAN_E2E_HARNESS === "1") {
          ((window as Window & { matrundanE2eMaps?: unknown[] }).matrundanE2eMaps ??= []).push(map);
        }
        map.on("load", () => {
          if (!cancelled) setStatus("ready");
        });
        map.on("idle", () => {
          if (!cancelled && map.getLayer(POINTS) && map.getLayer(CLUSTERS)) {
            setRenderedItemCount(
              map.queryRenderedFeatures(undefined, { layers: [POINTS, CLUSTERS] }).length,
            );
          }
          // A loaded overlay or empty style is not evidence of a base map.
          if (mapsKey && !cancelled && map.isStyleLoaded() && map.areTilesLoaded()) {
            const baseLayers = map
              .getStyle()
              .layers.filter(
                (layer) => !layer.id.startsWith("multi-area-") && layer.type !== "background",
              );
            setExternalTilesReady(
              baseLayers.length > 0 &&
                map.queryRenderedFeatures(undefined, {
                  layers: baseLayers.map((layer) => layer.id),
                }).length > 0,
            );
          }
        });
        map.on("error", (event) => {
          console.error("[Matrundan] Flerområdeskartan kunde inte laddas:", event.error ?? event);
          if (!cancelled) {
            setLayersReady(false);
            setStatus("error");
            setExternalTilesReady(false);
          }
        });
        mapRef.current = map;
      })
      .catch((error) => {
        console.error("[Matrundan] MapLibre kunde inte laddas:", error);
        if (!cancelled) {
          setLayersReady(false);
          setStatus("error");
        }
      });
    return () => {
      cancelled = true;
      setLayersReady(false);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [mapsKey]);

  React.useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !map) return;
    const primary = themeColor("--primary", "#c96342");
    const background = themeColor("--background", "#fbf5e8");
    const foreground = themeColor("--foreground", "#3d2d27");

    try {
      registerCategoryIcons(map, foreground);
      map.addSource(BOUNDARY_SOURCE, { type: "geojson", data: EMPTY_MULTI_AREA_BOUNDARIES });
      map.addLayer({
        id: BOUNDARY_FILL,
        type: "fill",
        source: BOUNDARY_SOURCE,
        paint: { "fill-color": primary, "fill-opacity": 0.08 },
      });
      map.addLayer({
        id: BOUNDARY_LINE,
        type: "line",
        source: BOUNDARY_SOURCE,
        paint: { "line-color": primary, "line-opacity": 0.75, "line-width": 2 },
      });
      map.addSource(RADIUS_SOURCE, { type: "geojson", data: EMPTY_MULTI_AREA_RADII });
      map.addLayer({
        id: RADIUS_FILL,
        type: "fill",
        source: RADIUS_SOURCE,
        paint: { "fill-color": primary, "fill-opacity": 0.09 },
      });
      map.addLayer({
        id: RADIUS_LINE,
        type: "line",
        source: RADIUS_SOURCE,
        paint: { "line-color": primary, "line-opacity": 0.6, "line-width": 2 },
      });
      map.addSource(CENTER_SOURCE, { type: "geojson", data: EMPTY_MULTI_AREA_CENTERS });
      map.addLayer({
        id: CENTERS,
        type: "circle",
        source: CENTER_SOURCE,
        paint: {
          "circle-radius": 7,
          "circle-color": primary,
          "circle-stroke-color": background,
          "circle-stroke-width": 3,
        },
      });
      map.addLayer({
        id: CENTER_LABELS,
        type: "symbol",
        source: CENTER_SOURCE,
        minzoom: 10,
        layout: {
          "text-field": ["get", "label"],
          "text-size": 11,
          "text-offset": [0, 1.5],
          "text-anchor": "top",
          "text-optional": true,
        },
        paint: {
          "text-color": foreground,
          "text-halo-color": background,
          "text-halo-width": 2,
        },
      });
      map.addSource(SOURCE, {
        type: "geojson",
        data: EMPTY_MULTI_AREA_POINTS,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 38,
      });
      map.addLayer({
        id: CLUSTERS,
        type: "circle",
        source: SOURCE,
        filter: ["has", "point_count"],
        paint: {
          "circle-radius": ["step", ["get", "point_count"], 20, 10, 24, 30, 28],
          "circle-color": primary,
          "circle-stroke-color": background,
          "circle-stroke-width": 3,
        },
      });
      map.addLayer({
        id: COUNTS,
        type: "symbol",
        source: SOURCE,
        filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12 },
        paint: { "text-color": background },
      });
      map.addLayer({
        id: POINTS,
        type: "circle",
        source: SOURCE,
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": ["case", ["boolean", ["get", "bulkSelected"], false], 18, 14],
          "circle-color": background,
          "circle-stroke-color": primary,
          "circle-stroke-width": ["case", ["boolean", ["get", "bulkSelected"], false], 5, 2],
        },
      });
      map.addLayer({
        id: POINT_ICONS,
        type: "symbol",
        source: SOURCE,
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": CATEGORY_ICON_EXPRESSION,
          "icon-size": 0.95,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      map.addSource(SELECTED_SOURCE, { type: "geojson", data: EMPTY_MULTI_AREA_POINTS });
      map.addLayer({
        id: SELECTED,
        type: "circle",
        source: SELECTED_SOURCE,
        paint: {
          "circle-radius": 21,
          "circle-color": background,
          "circle-opacity": 0,
          "circle-stroke-color": primary,
          "circle-stroke-width": 3,
        },
      });
      map.addLayer({
        id: SELECTED_ICON,
        type: "symbol",
        source: SELECTED_SOURCE,
        layout: {
          "icon-image": CATEGORY_ICON_EXPRESSION,
          "icon-size": 0.95,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });

      const selectPoint = (event: MapLayerMouseEvent) => {
        const id = event.features?.[0]?.properties?.id;
        if (typeof id === "string") selectRef.current?.(id);
      };
      const zoomCluster = (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const clusterId = feature?.properties?.cluster_id;
        const source = map.getSource(SOURCE) as MapLibreGeoJSONSource | undefined;
        if (typeof clusterId !== "number" || !source || feature?.geometry.type !== "Point") return;
        const [lng, lat] = feature.geometry.coordinates;
        const request = ++clusterRequestRef.current;
        void source.getClusterExpansionZoom(clusterId).then(
          (zoom) => {
            if (request !== clusterRequestRef.current || mapRef.current !== map) return;
            map.easeTo({ center: [lng, lat], zoom: Math.min(zoom, 18), duration: 250 });
          },
          () => {
            // The source may have changed while the expansion zoom was resolving.
          },
        );
      };
      map.on("click", POINTS, selectPoint);
      map.on("click", POINT_ICONS, selectPoint);
      map.on("click", CLUSTERS, zoomCluster);
      setLayersReady(true);

      return () => {
        map.off("click", POINTS, selectPoint);
        map.off("click", POINT_ICONS, selectPoint);
        map.off("click", CLUSTERS, zoomCluster);
      };
    } catch (error) {
      console.error("[Matrundan] Flerområdeskartans lager kunde inte skapas:", error);
      setLayersReady(false);
      setStatus("error");
    }
  }, [status]);

  React.useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !layersReady || !map) return;
    clusterRequestRef.current += 1;
    (map.getSource(SOURCE) as MapLibreGeoJSONSource)?.setData(
      multiAreaItemsCollection(mappedItems),
    );
  }, [layersReady, mappedItems, status]);
  React.useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !layersReady || !map) return;
    (map.getSource(SELECTED_SOURCE) as MapLibreGeoJSONSource)?.setData(
      multiAreaSelectedCollection(selected),
    );
  }, [layersReady, selected, status]);
  React.useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !layersReady || !map) return;
    (map.getSource(BOUNDARY_SOURCE) as MapLibreGeoJSONSource)?.setData(
      multiAreaBoundariesCollection(centers),
    );
    (map.getSource(CENTER_SOURCE) as MapLibreGeoJSONSource)?.setData(
      multiAreaCentersCollection(centers),
    );
    (map.getSource(RADIUS_SOURCE) as MapLibreGeoJSONSource)?.setData(
      multiAreaRadiiCollection(centers, radiusKm),
    );
  }, [centers, layersReady, radiusKm, status]);

  React.useEffect(() => {
    const map = mapRef.current;
    if (!onBounds || !map || !layersReady) return;
    const report = () => {
      if (!map.getCanvas().clientWidth) return;
      const b = map.getBounds();
      onBounds([
        Math.max(-180, b.getWest()),
        b.getSouth(),
        Math.min(180, b.getEast()),
        b.getNorth(),
      ]);
    };
    map.on("moveend", report);
    map.on("resize", report);
    report();
    return () => {
      map.off("moveend", report);
      map.off("resize", report);
    };
  }, [layersReady, onBounds]);
  const fitContextKey =
    searchContextKey ??
    JSON.stringify([radiusKm, centers.map((center) => [center.id, center.lat, center.lng])]);
  React.useEffect(() => {
    const map = mapRef.current;
    if (status !== "ready" || !layersReady || !map) return;
    // Map refill, point selection and user pan/zoom must not reset the viewport.
    if (lastFitContextRef.current === fitContextKey) return;
    const points: [number, number][] = [
      ...centers.map((center) => [center.lng, center.lat] as [number, number]),
      ...centers.flatMap(multiAreaBoundaryPositions),
      ...(onBounds
        ? multiAreaRadiiCollection(centers, radiusKm).features.flatMap((f) =>
            f.geometry.coordinates[0].map(([lng, lat]): [number, number] => [lng, lat]),
          )
        : []),
      ...mappedItems.map((item) => [item.lng!, item.lat!] as [number, number]),
    ];
    if (points.length === 0) return;
    let cancelled = false;
    void waitForMapLibre().then((mapLibre) => {
      if (cancelled || mapRef.current !== map) return;
      lastFitContextRef.current = fitContextKey;
      map.resize();
      if (points.length === 1) {
        map.jumpTo({ center: points[0], zoom: 14 });
        return;
      }
      const bounds = points.reduce(
        (current, point) => current.extend(point),
        new mapLibre.LngLatBounds(points[0], points[0]),
      );
      map.fitBounds(bounds, {
        padding: { top: 48, right: 48, bottom: selected ? 230 : 72, left: 48 },
        maxZoom: 14,
        duration: 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [centers, fitContextKey, layersReady, mappedItems, selected, status, onBounds, radiusKm]);

  if (mappedItems.length === 0 && centers.length === 0) {
    return (
      <div
        className={`rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground ${className ?? ""}`}
      >
        Välj minst ett sökområde för att visa kartan.
      </div>
    );
  }

  const ready =
    status === "ready" &&
    layersReady &&
    (Boolean(onBounds) || mappedItems.length === 0 || renderedItemCount > 0);
  const unavailable = status === "error" || status === "webgl";
  const tileStatus = !mapsKey
    ? "missing"
    : unavailable
      ? "error"
      : externalTilesReady
        ? "ready"
        : "loading";
  const bulkSelectedCount = mappedItems.filter((item) => item.bulkSelected).length;
  const boundaryCount = centers.filter(
    (center) => center.searchMode === "boundary" && center.boundary,
  ).length;
  const pointAreaCount = centers.filter((center) => center.searchMode !== "boundary").length;

  return (
    <div
      className={`relative min-h-[340px] overflow-hidden rounded-2xl border border-border/70 bg-muted ${className ?? ""}`}
      role="region"
      aria-label="Karta över sökresultat och valda sökområden"
      data-map-ready={ready}
      data-map-rendered-items={renderedItemCount}
      data-map-renderer="maplibre-vector"
      data-map-tile-status={tileStatus}
      data-map-error-code={status === "webgl" ? "webgl" : status === "error" ? "runtime" : ""}
      data-map-cluster-profile="discovery"
      data-map-cluster-radius="38"
      data-clustering-disabled-at="15"
      data-map-point-visual="category-icon"
      data-map-icon-renderer="canvas"
      data-map-icon-layer={ready && mapRef.current?.getLayer(POINT_ICONS) ? "ready" : "missing"}
      data-map-category-icon-count="6"
      data-search-center-count={centers.length}
      data-search-boundary-count={boundaryCount}
      data-search-point-area-count={pointAreaCount}
      data-map-boundary-layer={
        ready && mapRef.current?.getLayer(BOUNDARY_LINE) ? "ready" : "missing"
      }
      data-bulk-selected-count={bulkSelectedCount}
    >
      <div ref={containerRef} className="absolute inset-0" />
      {unavailable ? (
        <div className="absolute inset-x-3 top-3 z-20 space-y-2 rounded-xl border bg-background/95 p-3 text-sm shadow-sm">
          <p>
            {status === "webgl"
              ? "Kartan fungerar inte i den här webbläsaren."
              : "Kartan kunde inte laddas."}
          </p>
          <p className="text-muted-foreground">Du kan fortfarande välja ett ställe i listan.</p>
          {onShowList ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11 lg:hidden"
              onClick={onShowList}
            >
              Visa listan
            </Button>
          ) : null}
        </div>
      ) : !ready ? (
        <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-xl border bg-background/90 px-3 py-2 text-xs text-muted-foreground shadow-sm">
          Laddar kartan…
        </div>
      ) : null}
      {!unavailable ? (
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-1 rounded-xl border bg-background/90 p-1 shadow-sm">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-9 w-9"
            onClick={() => mapRef.current?.zoomIn({ duration: 200 })}
            disabled={!ready}
            aria-label="Zooma in kartan"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-9 w-9"
            onClick={() => mapRef.current?.zoomOut({ duration: 200 })}
            disabled={!ready}
            aria-label="Zooma ut kartan"
          >
            <Minus className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
      {selected && !unavailable ? (
        <div className="absolute inset-x-3 bottom-8 z-20 rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur">
          <div className="min-w-0">
            {selected.eyebrow ? (
              <div className="truncate text-[11px] font-medium text-primary">
                {selected.bulkSelected ? "Vald · " : ""}
                {selected.eyebrow}
              </div>
            ) : null}
            <div className="break-words font-medium">{selected.name}</div>
            {coincident.length > 1 ? (
              <Button
                type="button"
                className="min-h-11 max-w-full px-0"
                variant="link"
                disabled={actionsDisabled}
                onClick={() =>
                  onSelect?.(coincident[(coincident.indexOf(selected) + 1) % coincident.length].id)
                }
              >
                Nästa på samma plats ({coincident.indexOf(selected) + 1} av {coincident.length})
              </Button>
            ) : null}
            {selected.description ? (
              <div className="break-words text-xs text-muted-foreground">
                {selected.description}
              </div>
            ) : null}
          </div>
          {selected.actionable !== false ? (
            <div
              className={`mt-3 grid gap-2 ${onToggleBulkSelection && selected.bulkSelectable !== false && onAction ? "grid-cols-2" : "grid-cols-1"}`}
            >
              {onToggleBulkSelection && selected.bulkSelectable !== false ? (
                <Button
                  type="button"
                  size="sm"
                  variant={selected.bulkSelected ? "secondary" : "outline"}
                  className="min-h-11"
                  disabled={actionsDisabled}
                  onClick={() => onToggleBulkSelection(selected)}
                >
                  {selected.bulkSelected ? <Check className="h-4 w-4" /> : null}
                  {selected.bulkSelected ? "Avmarkera" : "Markera"}
                </Button>
              ) : null}
              {onAction ? (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11"
                  disabled={actionsDisabled}
                  onClick={() => onAction(selected)}
                >
                  {selected.actionLabel ?? "Granska"} <ArrowRight className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-background/85 px-2 py-1 text-center text-[10px] text-muted-foreground backdrop-blur-sm">
        {mapsKey ? <PlaceDataAttribution map /> : "Kartpositioner visas utan extern kartbakgrund"}
      </div>
    </div>
  );
}
