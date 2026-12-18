import * as React from "react";
import { searchOsmMap } from "./geoapify.functions";
import { osmCatalogueSuggestion } from "./osm-search-v2";
import type { PlaceSuggestion } from "./places-provider";
import type { SearchArea, SearchRadiusKm } from "./types";
import { bufferBounds, containsBounds, type MapBounds } from "./discovery-bounds";

type Snapshot = {
  key: string;
  rows: PlaceSuggestion[];
  overflow: boolean;
  partial: boolean;
  bounds?: MapBounds;
};
export function useDiscoveryMap({
  key,
  enabled,
  groupId,
  areas,
  radiusKm,
  filterId,
  mobileMap,
}: {
  key: string;
  enabled: boolean;
  groupId?: string | null;
  areas: SearchArea[];
  radiusKm: SearchRadiusKm;
  filterId: string | null;
  mobileMap: boolean;
}) {
  const [desktop, setDesktop] = React.useState(false);
  React.useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [viewport, setViewport] = React.useState<{ key: string; bounds: MapBounds }>();
  const onBounds = React.useCallback((bounds: MapBounds) => setViewport({ key, bounds }), [key]);
  const [snapshot, setSnapshot] = React.useState<Snapshot>();
  const [failure, setFailure] = React.useState<string>();
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);
  const active = enabled && !!filterId && !!groupId && areas.length > 0;
  const visible = active && (mobileMap || desktop);
  const current = active && snapshot?.key === key ? snapshot : undefined;
  const view = viewport?.key === key ? viewport.bounds : undefined;
  const local = Boolean(current?.bounds || current?.overflow);
  const needsView =
    local &&
    view &&
    (!current?.bounds ||
      (current.overflow
        ? JSON.stringify(bufferBounds(view)) !== JSON.stringify(current.bounds)
        : !containsBounds(current.bounds, view)));
  const requested = React.useMemo(
    () => (needsView && view ? bufferBounds(view) : undefined),
    [needsView, view],
  );
  const requestKey = JSON.stringify([key, requested, attempt]);
  const pending = visible && (!current || !!needsView) && failure !== requestKey;
  React.useEffect(() => {
    if (!pending || !groupId || !filterId) return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        void searchOsmMap({
          data: {
            groupId,
            centers: areas.map(({ id, label, lat, lng, searchMode, placeId }) => ({
              id,
              label,
              lat,
              lng,
              searchMode: searchMode ?? "point",
              placeId,
            })),
            radiusKm,
            filterId,
            bounds: requested,
          },
        })
          .then((page) => {
            if (cancelled) return;
            const rows = page.points.map(
              ([
                osmType,
                osmId,
                name,
                amenity,
                shop,
                cuisine,
                lat,
                lng,
                distanceM,
                nearestAreaId,
                matchingAreaIds,
                matchConceptId,
                rank,
              ]) =>
                osmCatalogueSuggestion(
                  {
                    osmType,
                    osmId,
                    name,
                    amenity,
                    shop,
                    cuisine,
                    lat,
                    lng,
                    distanceM,
                    nearestAreaId,
                    matchingAreaIds,
                    matchConceptId,
                    matchPhase: rank === 0 ? "direct" : "related",
                  },
                  filterId,
                  areas,
                ),
            );
            setSnapshot({
              key,
              rows,
              overflow: page.overflow,
              partial: page.failedAreaIds.length > 0,
              bounds: requested,
            });
            setFailure(undefined);
          })
          .catch(() => {
            if (!cancelled) setFailure(requestKey);
          });
      },
      requested ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      cancelled = true;
    };
    // requestKey includes the normalized bounds, group, areas, radius, query and retry.
  }, [pending, requestKey, groupId, filterId, key, radiusKm, areas, requested]);
  return {
    current,
    pending,
    failed: active && failure === requestKey,
    onBounds,
    retry: () => {
      setSnapshot(undefined);
      retry();
    },
    visible,
  };
}
