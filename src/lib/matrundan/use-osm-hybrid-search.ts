/** One OSM cursor over the union of selected areas and catalogue criteria. */
import * as React from "react";
import { searchOsmCatalogue } from "./geoapify.functions";
import {
  isOsmCatalogueFilter,
  osmCatalogueSuggestion,
  type OsmCatalogueCursor,
} from "./osm-search-v2";
import { mergeOsmPreviewPages } from "./osm-staging-preview";
import type { PlaceSuggestion } from "./places-provider";
import type { SearchArea, SearchRadiusKm } from "./types";

interface State {
  key: string;
  pending: boolean;
  loadingMore: boolean;
  rows: PlaceSuggestion[];
  cursor: OsmCatalogueCursor | null;
  settled: boolean;
  generation?: number;
  error: string | null;
}

const EMPTY_ROWS: PlaceSuggestion[] = [];

function blank(key: string): State {
  return {
    key,
    pending: true,
    loadingMore: false,
    rows: EMPTY_ROWS,
    cursor: null,
    settled: false,
    error: null,
  };
}

export function useOsmHybridSearch({
  enabled,
  groupId,
  areas,
  radiusKm,
  filterId,
  searchKey,
}: {
  enabled: boolean;
  groupId: string | null | undefined;
  areas: SearchArea[];
  radiusKm: SearchRadiusKm;
  filterId: string | null;
  searchKey: string;
}) {
  const key = JSON.stringify([groupId, searchKey]);
  const [state, setState] = React.useState<State>(() => blank(key));
  const [attempt, setAttempt] = React.useState(0);
  const requestRef = React.useRef(0);
  const inFlightRef = React.useRef<number | null>(null);
  const currentKeyRef = React.useRef(key);
  currentKeyRef.current = key;
  const filter = isOsmCatalogueFilter(filterId) ? filterId : null;
  const eligible = enabled && Boolean(groupId) && areas.length > 0 && filter !== null;

  const fetchPage = React.useCallback(
    async (cursor: OsmCatalogueCursor | null) => {
      if (!groupId || !filter) throw new Error("OSM-sökningen saknar sökkontext.");
      const response = await searchOsmCatalogue({
        data: {
          groupId,
          centers: areas.map((area) => ({
            id: area.id,
            label: area.label,
            lat: area.lat,
            lng: area.lng,
            searchMode: area.searchMode ?? "point",
            placeId: area.placeId,
          })),
          radiusKm,
          filterId: filter,
          cursor,
        },
      });
      const { page, failedAreaIds } = response;
      return {
        rows: page.results.map((row) => osmCatalogueSuggestion(row, filter, areas)),
        cursor: page.cursor ?? null,
        generation: page.generation,
        error: failedAreaIds.length ? "Alla valda områden kunde inte sökas." : null,
      };
    },
    [areas, filter, groupId, radiusKm],
  );

  React.useEffect(() => {
    const request = ++requestRef.current;
    inFlightRef.current = null;
    setState(blank(key));
    if (!eligible) return;
    void fetchPage(null)
      .then((page) => {
        if (requestRef.current !== request || currentKeyRef.current !== key) return;
        setState({ key, ...page, pending: false, loadingMore: false, settled: true });
      })
      .catch((error) => {
        if (requestRef.current !== request || currentKeyRef.current !== key) return;
        setState({
          ...blank(key),
          pending: false,
          settled: true,
          error: error instanceof Error ? error.message : "OSM-sökningen misslyckades.",
        });
      });
    return () => {
      ++requestRef.current;
    };
  }, [key, attempt, eligible, fetchPage]);

  const ready = state.key === key && eligible;
  const hasMore = Boolean(ready && state.cursor);
  const loadMore = React.useCallback(async () => {
    if (!ready || !state.cursor || inFlightRef.current !== null) return;
    const request = requestRef.current;
    inFlightRef.current = request;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await fetchPage(state.cursor);
      if (requestRef.current !== request || currentKeyRef.current !== key) return;
      setState((current) => ({
        ...current,
        ...page,
        rows: mergeOsmPreviewPages(current.rows, page.rows),
        loadingMore: false,
      }));
    } catch (error) {
      if (requestRef.current !== request || currentKeyRef.current !== key) return;
      setState((current) => ({
        ...current,
        loadingMore: false,
        error: error instanceof Error ? error.message : "Kunde inte hämta fler träffar.",
      }));
    } finally {
      if (inFlightRef.current === request) inFlightRef.current = null;
    }
  }, [fetchPage, key, ready, state.cursor]);

  return {
    rows: ready ? state.rows : EMPTY_ROWS,
    pending: ready && state.pending,
    loadingMore: ready && state.loadingMore,
    hasMore,
    settled: ready && state.settled,
    generation: ready ? state.generation : undefined,
    error: ready ? state.error : null,
    loadMore,
    retry: () => setAttempt((value) => value + 1),
  };
}
