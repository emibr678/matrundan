import { PlaceMergeAction } from "./PlaceMergeAction";
import * as React from "react";
import { PlaceDataAttribution } from "./PlaceDataAttribution";
import { useNavigate } from "@tanstack/react-router";
import type { PlaceResolution } from "@/lib/matrundan/place-discovery";
import {
  canBulkAddSuggestion,
  needsPlaceComparison,
  presentPlaceSearchResults,
  unambiguousPlaceCandidate,
} from "@/lib/matrundan/place-discovery";
import {
  Check,
  ChevronDown,
  ChevronRight,
  List,
  Loader2,
  Map,
  MapPin,
  Plus,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { MatrundanBrand } from "./MatrundanBrand";
import { MultiAreaPlaceMap, type MultiAreaMapItem } from "./MultiAreaPlaceMap";
import { FirstSearchAreaAction, FirstSearchAreaSaved } from "./FirstSearchAreaAction";
import { InlineSearchRadius, SearchAreaControls } from "./SearchAreaControls";
import {
  SearchResultSections,
  searchResultAssociationHint,
  type SourceMatchResult,
} from "./SearchResultSections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  configuredSearchAreas,
  matchingPlace,
  providerMessage,
} from "@/lib/matrundan/add-place-utils";
import {
  geoapifyLoadSearchAreaBoundaries,
  searchPlaceDiscovery,
  searchPlaceNameHints,
  type PlaceNameHint,
} from "@/lib/matrundan/geoapify.functions";
import {
  hiddenPlaceRecordKey,
  hiddenPlaceSuggestionKey,
  listDemoHiddenPlaceSuggestions,
  listGroupHiddenPlaceSuggestions,
} from "@/lib/matrundan/hidden-place-suggestions";
import {
  findManualSourceLinkCandidate,
  hasActiveProviderSource,
} from "@/lib/matrundan/manual-place-source-linking";
import {
  hasLocalManualSourceLink,
  listLocalManualSourceLinks,
  type LocalManualSourceLink,
} from "@/lib/matrundan/manual-place-source-links";
import {
  genericPlaceSearchSuggestions,
  resolvePlaceSearchIntent,
  type GenericPlaceSearchSuggestion,
} from "@/lib/matrundan/place-search-intent";
import {
  actionableSliceIndex,
  countActionableSuggestions,
  mergePlaceSearchPages,
  rankNewPlaceSearchPage,
  selectMapCandidates,
} from "@/lib/matrundan/place-search-pagination";
import { getPlacesProvider, type PlaceSuggestion } from "@/lib/matrundan/places-provider";
import { APP_ENVIRONMENT, OSM_PRODUCTION_ENABLED } from "@/lib/app-environment";
import { canUseOsmHybridSearch } from "@/lib/matrundan/osm-runtime-policy";
import { useDiscoveryMap } from "@/lib/matrundan/use-discovery-map";
import { useOsmHybridSearch } from "@/lib/matrundan/use-osm-hybrid-search";
import { resolveOsmStagingSelection } from "@/lib/matrundan/osm-staging.functions";
import { isOsmCatalogueFilter } from "@/lib/matrundan/osm-search-v2";
import {
  createOsmSelectionGuard,
  isHiddenOsmAlias,
  mergeHybridPreviewResults,
  resolveOsmSelectionIfCurrent,
  retainHybridPreviewOrder,
} from "@/lib/matrundan/osm-staging-preview";
import { formatPlaceAddressWithCity } from "@/lib/matrundan/place-location";
import { formatSearchDistanceKm } from "@/lib/matrundan/search-distance";
import {
  mergeAreaSearchResults,
  searchAreaMode,
  shortSearchAreaLabel,
  matchesSavedFirstSearchArea,
  type SavedFirstSearchArea,
} from "@/lib/matrundan/search-areas";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import {
  CATEGORY_LABEL,
  type SearchArea,
  type SearchAreaBoundaryGeometry,
  type SearchRadiusKm,
} from "@/lib/matrundan/types";

type ResultView = "lista" | "karta";
type ResultStatus = "available" | "linkable" | "existing";

const RESULT_PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const SLOW_SEARCH_MS = 3_000;
/** Defensivt tak på provideranrop per användarhandling. */
const MAX_PROVIDER_PAGES_PER_ACTION = 5;
type AreaProgress = {
  offsets: Record<string, number>;
  exhaustedIds: string[];
  streamCursors?: Record<
    string,
    import("@/lib/matrundan/geoapify-catalogue-search").SearchStreamCursor
  >;
};
type SearchBudget = { requests: number; credits: number };
const AUTO_SEARCH_BUDGET: SearchBudget = { requests: 25, credits: 40 };
const EXPLICIT_MORE_BUDGET: SearchBudget = { requests: 5, credits: 20 };

export interface PlaceDiscoverySnapshot {
  query: string;
  nameHints?: PlaceNameHint[];
  canonicalHints?: PlaceSuggestion[];
  nameHintsKey?: string;
  includeDistantNameHints?: boolean;
  selectedFilter?: GenericPlaceSearchSuggestion | null;
  selectedAreaIds: string[];
  temporaryAreas: SearchArea[];
  radiusKm: SearchRadiusKm;
  results: PlaceSuggestion[];
  resultsForSearchKey?: string;
  completedSearchKey?: string | null;
  failedAreas: string[];
  selectedId: string | null;
  resultView: ResultView;
  existingOpen: boolean;
  bulkMode: boolean;
  error: string | null;
  displayLimit: number;
  hasMore: boolean;
  nextOffset: number;
  areaProgress?: AreaProgress;
  budgetRemaining?: SearchBudget;
}

export type PlaceDiscoveryMobileMode = "browse" | "search" | "areas";

export function PlaceDiscovery({
  searchOpen,
  initialQuery = "",
  resolutions = {},
  addedResultIds,
  selectedResults,
  bulkBusy,
  snapshot,
  onSnapshotChange,
  mobileMode,
  onMobileModeChange,
  onSearchAreaCriteriaChange,
  onToggleSelected,
  onClearSelected,
  onAddSelected,
  onBeginAdd,
  onBeginNameHint,
  onLinkSource,
  onMissingPlace,
  onClose,
}: {
  searchOpen: boolean;
  initialQuery?: string;
  resolutions?: Record<string, PlaceResolution>;
  addedResultIds: Set<string>;
  selectedResults: PlaceSuggestion[];
  bulkBusy: boolean;
  snapshot?: PlaceDiscoverySnapshot | null;
  onSnapshotChange?: (snapshot: PlaceDiscoverySnapshot) => void;
  mobileMode: PlaceDiscoveryMobileMode;
  onMobileModeChange: (mode: PlaceDiscoveryMobileMode) => void;
  onSearchAreaCriteriaChange: () => void;
  onToggleSelected: (suggestion: PlaceSuggestion) => void;
  onClearSelected: () => void;
  onAddSelected: () => void;
  onBeginAdd: (suggestion: PlaceSuggestion) => void;
  onBeginNameHint: (hint: PlaceNameHint, hiddenKeys: Set<string>) => void;
  onLinkSource: (match: SourceMatchResult) => void;
  onMissingPlace: (name: string) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { state, submitting } = useStore();
  const { mode, activeGroupId, exampleMode, user } = useSession();
  const isLive = mode === "live";
  const canUseOsm = canUseOsmHybridSearch({
    environment: APP_ENVIRONMENT,
    signedIn: Boolean(user),
    liveMode: isLive && !exampleMode,
    productionEnabled: OSM_PRODUCTION_ENABLED,
  });
  const groupId = isLive ? activeGroupId : state.group.id;
  const currentRole = state.members.find((member) => member.id === state.currentUserId)?.role;
  const canLinkSources = currentRole === "ägare" || currentRole === "admin";
  const localStorageKind = exampleMode ? "session" : "local";
  const savedAreas = React.useMemo(() => configuredSearchAreas(state, isLive), [isLive, state]);
  const selectedResultIds = React.useMemo(
    () => new Set(selectedResults.map((result) => result.externalId)),
    [selectedResults],
  );
  const [query, setQuery] = React.useState(snapshot?.query ?? initialQuery);
  const [selectedFilter, setSelectedFilter] = React.useState<GenericPlaceSearchSuggestion | null>(
    snapshot?.selectedFilter ?? null,
  );
  const effectiveQuery = selectedFilter?.label ?? query.trim();
  const filterSelection = React.useMemo(
    () => (selectedFilter ? { kind: selectedFilter.kind, id: selectedFilter.id } : undefined),
    [selectedFilter],
  );
  const [nameHints, setNameHints] = React.useState<PlaceNameHint[]>(snapshot?.nameHints ?? []);
  const [canonicalHints, setCanonicalHints] = React.useState<PlaceSuggestion[]>(
    snapshot?.canonicalHints ?? [],
  );
  const [nameHintsKey, setNameHintsKey] = React.useState(snapshot?.nameHintsKey ?? "");
  const [nameHintsLoading, setNameHintsLoading] = React.useState(false);
  const [nameHintsError, setNameHintsError] = React.useState<string | null>(null);
  const [includeDistantNameHints, setIncludeDistantNameHints] = React.useState(
    snapshot?.includeDistantNameHints ?? false,
  );
  const [selectedAreaIds, setSelectedAreaIds] = React.useState<string[]>(
    snapshot?.selectedAreaIds ?? savedAreas.map((area) => area.id),
  );
  // What this dialog session saved as the group's first area; the confirmation is
  // shown only while the selection still is exactly that choice.
  const [savedFirstArea, setSavedFirstArea] = React.useState<
    (SavedFirstSearchArea & { groupId: string }) | null
  >(null);
  const [temporaryAreas, setTemporaryAreas] = React.useState<SearchArea[]>(
    snapshot?.temporaryAreas ?? [],
  );
  const [radiusKm, setRadiusKm] = React.useState<SearchRadiusKm>(
    snapshot?.radiusKm ?? state.group.defaultSearchRadiusKm ?? 1,
  );
  const currentSearchKey = JSON.stringify([
    groupId,
    query.trim(),
    selectedFilter?.id ?? null,
    radiusKm,
    savedAreas
      .filter((area) => selectedAreaIds.includes(area.id))
      .map((area) => [area.id, area.lat, area.lng, searchAreaMode(area), area.placeId]),
    temporaryAreas.map((area) => [area.id, area.lat, area.lng, searchAreaMode(area), area.placeId]),
  ]);
  const currentNameHintsKey = currentSearchKey + (includeDistantNameHints ? ":distant" : ":nearby");
  const loadedNameHintsKeyRef = React.useRef<string | null>(
    snapshot?.nameHintsKey === currentNameHintsKey ? currentNameHintsKey : null,
  );
  const [resultsForSearchKey, setResultsForSearchKey] = React.useState(
    snapshot?.resultsForSearchKey ?? currentSearchKey,
  );
  const resultMatchesSearch = resultsForSearchKey === currentSearchKey;
  const [completedSearchKey, setCompletedSearchKey] = React.useState<string | null>(
    snapshot?.completedSearchKey ?? null,
  );
  const [results, setResults] = React.useState<PlaceSuggestion[]>(snapshot?.results ?? []);
  const [hiddenKeys, setHiddenKeys] = React.useState<Set<string>>(() => new Set());
  const [localSourceLinks, setLocalSourceLinks] = React.useState<LocalManualSourceLink[]>([]);
  const [hiddenLoading, setHiddenLoading] = React.useState(true);
  const [failedAreas, setFailedAreas] = React.useState<string[]>(snapshot?.failedAreas ?? []);
  const [selectedId, setSelectedId] = React.useState<string | null>(snapshot?.selectedId ?? null);
  const [resultView, setResultView] = React.useState<ResultView>(snapshot?.resultView ?? "lista");
  const [existingOpen, setExistingOpen] = React.useState(snapshot?.existingOpen ?? false);
  const [bulkMode, setBulkMode] = React.useState(snapshot?.bulkMode ?? false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(snapshot?.error ?? null);
  const [retry, setRetry] = React.useState(0);
  const [continuationFailed, setContinuationFailed] = React.useState(false);
  const explicitFilterRef = React.useRef<string | null>(null);
  const [displayLimit, setDisplayLimit] = React.useState(
    snapshot?.displayLimit ?? RESULT_PAGE_SIZE,
  );
  const [hasMore, setHasMore] = React.useState(snapshot?.hasMore ?? false);
  const [nextOffset, setNextOffset] = React.useState(snapshot?.nextOffset ?? 0);
  const [areaProgress, setAreaProgress] = React.useState<AreaProgress>(
    snapshot?.areaProgress ?? { offsets: {}, exhaustedIds: [] },
  );
  const [budgetRemaining, setBudgetRemaining] = React.useState<SearchBudget>(
    snapshot?.budgetRemaining ?? AUTO_SEARCH_BUDGET,
  );
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [osmResolvingId, setOsmResolvingId] = React.useState<string | null>(null);
  const osmSelectionGuard = React.useRef(createOsmSelectionGuard());
  const hiddenRequestRef = React.useRef(0);
  const [verifiedOsmAliases, setVerifiedOsmAliases] = React.useState<{
    groupId: string;
    keys: Record<string, string>;
  } | null>(null);
  const [queuedMore, setQueuedMore] = React.useState(false);
  const [mapFilling, setMapFilling] = React.useState(false);
  const completedMapFillKeyRef = React.useRef<string | null>(null);
  const attemptedMapFillKeyRef = React.useRef<string | null>(null);
  const [boundaryGeometryByAreaId, setBoundaryGeometryByAreaId] = React.useState<
    Record<string, SearchAreaBoundaryGeometry>
  >({});
  const [failedBoundaryGeometryIds, setFailedBoundaryGeometryIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const requestRef = React.useRef(0);
  // Reuse only a fully settled result for exactly the same search key.
  const skipInitialSearchRef = React.useRef(
    snapshot?.completedSearchKey === currentSearchKey &&
      snapshot?.resultsForSearchKey === currentSearchKey,
  );
  const previousBulkBusyRef = React.useRef(false);
  const interactionsDisabled = submitting || bulkBusy || osmResolvingId !== null;

  React.useEffect(() => {
    onSnapshotChange?.({
      query,
      nameHints,
      canonicalHints,
      nameHintsKey,
      includeDistantNameHints,
      selectedFilter,
      selectedAreaIds,
      temporaryAreas,
      radiusKm,
      results,
      resultsForSearchKey,
      completedSearchKey,
      failedAreas,
      selectedId,
      resultView,
      existingOpen,
      bulkMode,
      error,
      displayLimit,
      hasMore,
      nextOffset,
      areaProgress,
      budgetRemaining,
    });
  }, [
    areaProgress,
    budgetRemaining,
    bulkMode,
    canonicalHints,
    completedSearchKey,
    displayLimit,
    error,
    existingOpen,
    failedAreas,
    hasMore,
    includeDistantNameHints,
    nameHints,
    nameHintsKey,
    nextOffset,
    onSnapshotChange,
    query,
    radiusKm,
    resultView,
    results,
    selectedFilter,
    resultsForSearchKey,
    selectedAreaIds,
    selectedId,
    temporaryAreas,
  ]);

  const activeAreas = React.useMemo(() => {
    const selected = savedAreas.filter((area) => selectedAreaIds.includes(area.id));
    return [...selected, ...temporaryAreas].slice(0, 5);
  }, [savedAreas, selectedAreaIds, temporaryAreas]);
  const latestSelection = React.useRef({ areas: activeAreas, radiusKm });
  React.useLayoutEffect(() => {
    latestSelection.current = { areas: activeAreas, radiusKm };
  }, [activeAreas, radiusKm]);
  const handleFirstAreaSaved = React.useCallback(
    (saved: SavedFirstSearchArea) => {
      if (!groupId) return;
      setSavedFirstArea({ ...saved, groupId });
      const { areas, radiusKm: currentRadius } = latestSelection.current;
      // The user already moved on: there is no matching view to confirm in.
      if (!matchesSavedFirstSearchArea(areas, currentRadius, saved))
        toast.message("Sökområdet har sparats för gruppen.");
    },
    [groupId],
  );

  // All main catalogue filters use the isolated index in authenticated staging.
  const osmPreviewEnabled =
    canUseOsm &&
    Boolean(groupId) &&
    activeAreas.length > 0 &&
    isOsmCatalogueFilter(selectedFilter?.id);
  const mapFilter = osmPreviewEnabled
    ? (selectedFilter?.id ?? null)
    : !selectedFilter && !effectiveQuery
      ? "map:all"
      : null;
  const geography = useDiscoveryMap({
    key: currentSearchKey,
    enabled: canUseOsm && searchOpen && !hiddenLoading,
    groupId,
    areas: activeAreas,
    radiusKm,
    filterId: mapFilter,
    mobileMap: resultView === "karta",
  });
  const osmSearch = useOsmHybridSearch({
    enabled: osmPreviewEnabled && searchOpen,
    groupId,
    areas: activeAreas,
    radiusKm,
    filterId: selectedFilter?.id ?? null,
    searchKey: currentSearchKey,
  });
  const { hasMore: osmHasMore, loadMore: loadOsmMore, loadingMore: osmLoadingMore } = osmSearch;

  // Invalidate even when a search returns to an earlier key (A → B → A).
  React.useLayoutEffect(() => {
    const guard = osmSelectionGuard.current;
    guard.invalidate();
    setOsmResolvingId(null);
    return () => guard.invalidate();
  }, [groupId, currentSearchKey, searchOpen, osmPreviewEnabled]);

  React.useLayoutEffect(() => {
    requestRef.current++;
    setLoadingMore(false);
    setMapFilling(false);
    setQueuedMore(false);
    completedMapFillKeyRef.current = null;
    attemptedMapFillKeyRef.current = null;
  }, [groupId, currentSearchKey, searchOpen]);

  const isHiddenSuggestion = React.useCallback(
    (result: PlaceSuggestion) =>
      hiddenKeys.has(hiddenPlaceSuggestionKey(result)) ||
      (verifiedOsmAliases !== null &&
        verifiedOsmAliases.groupId === groupId &&
        isHiddenOsmAlias(result, verifiedOsmAliases.keys, hiddenKeys)),
    [groupId, hiddenKeys, verifiedOsmAliases],
  );

  async function beginAddSuggestion(result: PlaceSuggestion): Promise<void> {
    if (result.provider !== "openstreetmap") {
      onBeginAdd(result);
      return;
    }
    if (!searchOpen || !canUseOsm || !mapFilter || !groupId || osmResolvingId) return;
    const parsed = /^(node|way|relation):([1-9][0-9]{0,18})$/.exec(result.externalId);
    if (!parsed || result.lat == null || result.lng == null || !mapFilter) {
      toast.error("Matstället kunde inte öppnas. Prova att söka efter namnet.");
      return;
    }
    const guard = osmSelectionGuard.current;
    const attempt = guard.begin();
    const isCurrent = () => guard.isCurrent(attempt);
    setOsmResolvingId(result.externalId);
    try {
      const resolved = await resolveOsmSelectionIfCurrent(
        () =>
          resolveOsmStagingSelection({
            data: {
              groupId,
              osmType: parsed[1] as "node" | "way" | "relation",
              osmId: parsed[2],
              lat: result.lat!,
              lng: result.lng!,
              filterId: mapFilter,
              phase: result.searchEvidence?.kind === "association" ? "related" : "direct",
            },
          }),
        async (confirmed) => {
          // The verified Geoapify row may be absent from the original page.
          const version = hiddenRequestRef.current;
          const rows = await listGroupHiddenPlaceSuggestions(groupId);
          const keys = new Set(rows.map(hiddenPlaceRecordKey));
          if (version !== hiddenRequestRef.current) {
            throw new Error("Gruppens dolda träffar ändrades. Försök igen.");
          }
          if (isCurrent()) setHiddenKeys(keys);
          return keys.has(hiddenPlaceSuggestionKey(confirmed));
        },
        isCurrent,
      );
      if (!resolved || !isCurrent()) return;
      const { confirmed, hidden } = resolved;
      const identity = result.searchIdentityKey ?? "osm:" + result.externalId;
      setVerifiedOsmAliases((previous) => ({
        groupId,
        keys: {
          ...(previous?.groupId === groupId ? previous.keys : {}),
          [identity]: hiddenPlaceSuggestionKey(confirmed),
        },
      }));
      if (hidden) {
        toast.error("Stället är dolt för gruppen och kan inte väljas här.");
        return;
      }
      onBeginAdd(confirmed);
    } catch {
      if (!isCurrent()) return;
      toast.error(
        "Matstället kunde inte kontrolleras. Prova att söka efter namnet eller lägg till manuellt.",
      );
    } finally {
      if (isCurrent()) setOsmResolvingId(null);
    }
  }

  const nameHintsActive =
    isLive && !selectedFilter && mobileMode === "search" && query.trim().length >= 3;

  // Two independent reads run in parallel: Geoapify for discovery, the
  // group's existing authenticated read-model for private canonical hints.
  React.useEffect(() => {
    if (!nameHintsActive || !groupId || activeAreas.length === 0) {
      loadedNameHintsKeyRef.current = null;
      setNameHints([]);
      setCanonicalHints([]);
      setNameHintsError(null);
      setNameHintsLoading(false);
      setNameHintsKey("");
      return;
    }
    // Only a changed query/area/search horizon needs another provider call.
    // Returning from a detail dialog reuses already completed suggestions.
    if (loadedNameHintsKeyRef.current === currentNameHintsKey) return;
    let active = true;
    setNameHintsLoading(true);
    setNameHintsError(null);
    setNameHints([]);
    setCanonicalHints([]);
    const key = currentNameHintsKey;
    const timer = window.setTimeout(async () => {
      const centers = activeAreas.map((area) => ({
        id: area.id,
        label: area.label,
        lat: area.lat,
        lng: area.lng,
        searchMode: searchAreaMode(area),
        ...(area.placeId ? { placeId: area.placeId } : {}),
      }));
      const settled = await Promise.allSettled([
        searchPlaceNameHints({
          data: {
            groupId,
            text: query.trim(),
            centers,
            radiusKm,
            includeDistant: includeDistantNameHints,
          },
        }),
        searchPlaceDiscovery({
          data: {
            groupId,
            text: query.trim(),
            intentMode: "literal",
            centers,
            radiusKm,
            searchPhase: "hints",
            providerRequestLimit: 5,
            providerCreditLimit: 10,
          },
        }),
      ]);
      if (!active) return;
      const failedHintAreas =
        settled[0].status === "fulfilled" ? settled[0].value.failedAreaLabels : [];
      if (
        settled.every((outcome) => outcome.status === "fulfilled") &&
        failedHintAreas.length === 0
      ) {
        loadedNameHintsKeyRef.current = key;
      }
      if (settled[0].status === "fulfilled") setNameHints(settled[0].value.hints);
      if (settled[1].status === "fulfilled") {
        setCanonicalHints(settled[1].value.results.filter((result) => result.kind === "canonical"));
      }
      if (settled.some((result) => result.status === "rejected")) {
        setNameHintsError(
          settled.every((result) => result.status === "rejected")
            ? "Sökförslagen kunde inte hämtas. Försök igen."
            : "Alla sökförslag kunde inte hämtas.",
        );
      } else if (failedHintAreas.length > 0) {
        setNameHintsError(
          `Kunde inte hämta sökförslag för ${failedHintAreas.join(", ")}. Övriga förslag visas.`,
        );
      }
      setNameHintsKey(key);
      setNameHintsLoading(false);
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    activeAreas,
    currentNameHintsKey,
    groupId,
    includeDistantNameHints,
    isLive,
    nameHintsActive,
    query,
    radiusKm,
    retry,
  ]);

  const activeAreasWithGeometry = React.useMemo(
    () =>
      activeAreas.map((area) => {
        const boundary = area.boundary ?? boundaryGeometryByAreaId[area.id];
        return boundary ? { ...area, boundary } : area;
      }),
    [activeAreas, boundaryGeometryByAreaId],
  );
  const hasPointAreas = activeAreas.some((area) => searchAreaMode(area) === "point");
  const failedBoundaryGeometryLabels = activeAreas
    .filter((area) => failedBoundaryGeometryIds.has(area.id))
    .map((area) => shortSearchAreaLabel(area.label));

  React.useEffect(() => {
    if (!isLive) return;
    const pending = activeAreas.filter(
      (area) =>
        searchAreaMode(area) === "boundary" &&
        !area.boundary &&
        !boundaryGeometryByAreaId[area.id] &&
        !failedBoundaryGeometryIds.has(area.id),
    );
    if (pending.length === 0) return;

    let cancelled = false;
    void geoapifyLoadSearchAreaBoundaries({
      data: {
        areas: pending.map((area) => ({
          id: area.id,
          placeId: area.placeId,
          resultType: area.resultType,
        })),
      },
    })
      .then((rows) => {
        if (cancelled) return;
        const resolved: Record<string, SearchAreaBoundaryGeometry> = {};
        const failed = new Set<string>();
        for (const row of rows) {
          if (row.searchMode === "boundary" && row.boundary) resolved[row.id] = row.boundary;
          else failed.add(row.id);
        }
        if (Object.keys(resolved).length > 0) {
          setBoundaryGeometryByAreaId((current) => ({ ...current, ...resolved }));
        }
        if (failed.size > 0) {
          setFailedBoundaryGeometryIds((current) => new Set([...current, ...failed]));
        }
      })
      .catch((caught) => {
        if (cancelled) return;
        console.warn("[Matrundan] kunde inte hämta sökområdesgränser för kartan:", caught);
        setFailedBoundaryGeometryIds(
          (current) => new Set([...current, ...pending.map((area) => area.id)]),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [activeAreas, boundaryGeometryByAreaId, failedBoundaryGeometryIds, isLive]);

  React.useEffect(() => {
    if (previousBulkBusyRef.current && !bulkBusy && selectedResults.length === 0) {
      setBulkMode(false);
    }
    previousBulkBusyRef.current = bulkBusy;
  }, [bulkBusy, selectedResults.length]);

  React.useEffect(() => {
    if (!bulkMode && !bulkBusy && selectedResults.length > 0) onClearSelected();
  }, [bulkBusy, bulkMode, onClearSelected, selectedResults.length]);

  React.useEffect(() => {
    if (isLive || !groupId) {
      setLocalSourceLinks([]);
      return;
    }
    const load = () => setLocalSourceLinks(listLocalManualSourceLinks(groupId, localStorageKind));
    load();
    window.addEventListener("matrundan:manual-place-source-links-changed", load);
    return () => window.removeEventListener("matrundan:manual-place-source-links-changed", load);
  }, [groupId, isLive, localStorageKind]);

  const loadHiddenSuggestions = React.useCallback(async () => {
    const request = ++hiddenRequestRef.current;
    if (!groupId) {
      setHiddenKeys(new Set());
      setHiddenLoading(false);
      return;
    }
    setHiddenLoading(true);
    try {
      const rows = isLive
        ? await listGroupHiddenPlaceSuggestions(groupId)
        : listDemoHiddenPlaceSuggestions(groupId);
      if (request === hiddenRequestRef.current) {
        setHiddenKeys(new Set(rows.map(hiddenPlaceRecordKey)));
      }
    } catch (caught) {
      if (request !== hiddenRequestRef.current) return;
      console.warn("[Matrundan] kunde inte läsa dolda sökträffar:", caught);
      setHiddenKeys(new Set());
    } finally {
      if (request === hiddenRequestRef.current) setHiddenLoading(false);
    }
  }, [groupId, isLive]);

  React.useEffect(() => {
    void loadHiddenSuggestions();
    const handleChanged = () => void loadHiddenSuggestions();
    window.addEventListener("matrundan:hidden-place-suggestions-changed", handleChanged);
    return () => {
      hiddenRequestRef.current++;
      window.removeEventListener("matrundan:hidden-place-suggestions-changed", handleChanged);
    };
  }, [loadHiddenSuggestions]);

  const isActionableSuggestion = React.useCallback(
    (suggestion: PlaceSuggestion) => {
      if (isHiddenSuggestion(suggestion)) return false;
      if (addedResultIds.has(suggestion.externalId)) return false;
      if (state.places.some((place) => hasActiveProviderSource(place, suggestion))) return false;
      if (hasLocalManualSourceLink(localSourceLinks, suggestion)) return false;
      if (isLive) {
        const canonical =
          suggestion.canonical ??
          suggestion.identity?.knownPlace ??
          unambiguousPlaceCandidate(suggestion);
        const own = canonical ? state.places.find((p) => p.id === canonical.placeId) : undefined;
        return (own?.collectionStatus ?? canonical?.groupStatus) !== "active";
      }
      const match = matchingPlace(state.places, suggestion);
      return !(match && match.collectionStatus !== "archived");
    },
    [addedResultIds, isHiddenSuggestion, isLive, localSourceLinks, state.places],
  );
  const isActionableRef = React.useRef(isActionableSuggestion);
  React.useEffect(() => {
    isActionableRef.current = isActionableSuggestion;
  }, [isActionableSuggestion]);

  const fillProviderPages = React.useCallback(
    async ({
      seed,
      startOffset,
      startProgress,
      startBudget,
      targetActionable,
      isStale,
      onProgress,
      maxPages = MAX_PROVIDER_PAGES_PER_ACTION,
    }: {
      seed: PlaceSuggestion[];
      startOffset: number;
      startProgress: AreaProgress;
      startBudget: SearchBudget;
      targetActionable: number;
      isStale: () => boolean;
      onProgress?: (currentResults: PlaceSuggestion[]) => void;
      maxPages?: number;
    }) => {
      let collected = seed;
      const failedAreaLabels = new Set<string>();
      let canonicalIncomplete = false;
      let offset = startOffset;
      let progress: AreaProgress = {
        offsets: { ...startProgress.offsets },
        exhaustedIds: [...startProgress.exhaustedIds],
        streamCursors: startProgress.streamCursors,
      };
      let moreAvailable = false;
      let remaining: SearchBudget = { ...startBudget };
      let pages = 0;
      let recoveryPending = false;

      while (pages < maxPages && remaining.requests > 0 && remaining.credits > 0) {
        const isRecoveryPass: boolean = recoveryPending;
        const textSearch = effectiveQuery.length >= 2;
        const response: Awaited<ReturnType<typeof searchPlaceDiscovery>> =
          await searchPlaceDiscovery({
            data: {
              groupId: groupId!,
              text: effectiveQuery || undefined,
              intentMode: selectedFilter ? "auto" : "literal",
              selectedFilter: filterSelection,
              centers: activeAreas.map((area) => ({
                id: area.id,
                label: shortSearchAreaLabel(area.label),
                lat: area.lat,
                lng: area.lng,
                searchMode: searchAreaMode(area),
                placeId: area.placeId,
              })),
              radiusKm,
              limit: RESULT_PAGE_SIZE,
              searchPhase: isRecoveryPass ? "recovery" : textSearch ? "primary" : "complete",
              offset: isRecoveryPass ? startOffset : offset,
              streamCursors: isRecoveryPass ? startProgress.streamCursors : progress.streamCursors,
              areaOffsets: isRecoveryPass ? startProgress.offsets : progress.offsets,
              exhaustedAreaIds: isRecoveryPass ? startProgress.exhaustedIds : progress.exhaustedIds,
              providerRequestLimit: remaining.requests,
              providerCreditLimit: remaining.credits,
            },
          });
        if (isStale()) return null;
        pages += 1;
        remaining = {
          requests: Math.max(0, remaining.requests - response.budgetUsage.requests),
          credits: Math.max(0, remaining.credits - response.budgetUsage.reservedCredits),
        };
        canonicalIncomplete ||= response.canonicalIncomplete;
        collected = mergePlaceSearchPages(
          collected,
          rankNewPlaceSearchPage(response.results, selectedFilter ? "" : effectiveQuery),
        );
        // Make fully verified results usable while later pages are still loading.
        onProgress?.(collected);
        response.failedAreaLabels.forEach((label: string) => failedAreaLabels.add(label));
        // Recovery adds verified candidates but does not advance primary-area cursors.
        // Preserve pagination for a full first Places page without name matches.
        if (!isRecoveryPass) {
          moreAvailable = response.hasMore;
          offset = response.nextOffset;
          progress = {
            offsets: response.areaOffsets,
            exhaustedIds: response.exhaustedAreaIds,
            streamCursors: response.streamCursors,
          };
        }
        recoveryPending = !isRecoveryPass && response.pendingRecovery;
        // Stop if providers were limited or an area failed; never spin through its cursor.
        if (response.budgetUsage.limited || response.failedAreaIds.length > 0) break;
        // Display verified primary hits first; recovery uses the same remaining budget.
        if (recoveryPending) continue;
        if (!moreAvailable) break;
        // A structured search advances each stream once per explicit action. Do not
        // silently scan hundreds of broad candidates to fill a sparse dish query.
        if (selectedFilter) break;
        if (countActionableSuggestions(collected, isActionableRef.current) >= targetActionable)
          break;
      }

      return {
        results: collected,
        failedAreaLabels: [
          ...failedAreaLabels,
          ...(canonicalIncomplete
            ? ["alla Matrundan-ställen (sök mer precist eller försök igen)"]
            : []),
        ],
        hasMore: moreAvailable,
        nextOffset: offset,
        areaProgress: progress,
        budgetRemaining: remaining,
      };
    },
    [activeAreas, effectiveQuery, filterSelection, groupId, radiusKm, selectedFilter],
  );

  React.useEffect(() => {
    setLoadingMore(false);
    setMapFilling(false);
    setQueuedMore(false);
    setContinuationFailed(false);
    if (!searchOpen) return;
    // Vänta in gömda förslag: fyllnaden till 20 handlingsbara träffar räknar mot
    // hiddenKeys, så en sökning som startar under laddningen kan bli underfylld.
    if (hiddenLoading) return;
    if (nameHintsActive) {
      // Never launch multi-page Places name recovery while the user types.
      setResults([]);
      setResultsForSearchKey(currentSearchKey);
      setCompletedSearchKey(null);
      setLoading(false);
      setError(null);
      setFailedAreas([]);
      setHasMore(false);
      setAreaProgress({ offsets: {}, exhaustedIds: [] });
      return;
    }
    if (skipInitialSearchRef.current) {
      skipInitialSearchRef.current = false;
      return;
    }
    // A one- or two-letter fragment is not a useful Places query; it would
    // fetch 50 generic POIs and filter them locally. Keep lightweight category
    // suggestions available without spending provider credits per keystroke.
    if (effectiveQuery.length > 0 && effectiveQuery.length < 3) {
      setResults([]);
      setResultsForSearchKey(currentSearchKey);
      setFailedAreas([]);
      setError(null);
      setLoading(false);
      setDisplayLimit(RESULT_PAGE_SIZE);
      setHasMore(false);
      setNextOffset(0);
      setAreaProgress({ offsets: {}, exhaustedIds: [] });
      setBudgetRemaining(AUTO_SEARCH_BUDGET);
      setCompletedSearchKey(currentSearchKey);
      return;
    }
    if (activeAreas.length === 0) {
      setResults([]);
      setResultsForSearchKey(currentSearchKey);
      setFailedAreas([]);
      setError(null);
      setDisplayLimit(RESULT_PAGE_SIZE);
      setHasMore(false);
      setNextOffset(0);
      setAreaProgress({ offsets: {}, exhaustedIds: [] });
      setBudgetRemaining(AUTO_SEARCH_BUDGET);
      setQueuedMore(false);
      setLoading(false);
      setCompletedSearchKey(currentSearchKey);
      return;
    }
    setCompletedSearchKey(null);
    const requestId = ++requestRef.current;
    const explicitFilter = explicitFilterRef.current === selectedFilter?.id;
    explicitFilterRef.current = null;
    const timer = window.setTimeout(
      async () => {
        setLoading(true);
        setError(null);
        setFailedAreas([]);
        let verifiedResults: PlaceSuggestion[] = [];
        try {
          let nextResults: PlaceSuggestion[];
          let nextFailedAreas: string[] = [];
          let moreAvailable = false;
          let followingOffset = 0;
          let followingProgress: AreaProgress = { offsets: {}, exhaustedIds: [] };
          let followingBudget = AUTO_SEARCH_BUDGET;
          if (isLive) {
            const filled = await fillProviderPages({
              seed: [],
              startOffset: 0,
              startProgress: followingProgress,
              startBudget: AUTO_SEARCH_BUDGET,
              targetActionable: RESULT_PAGE_SIZE,
              isStale: () => requestId !== requestRef.current,
              onProgress: (currentResults) => {
                if (requestId !== requestRef.current) return;
                verifiedResults = currentResults;
                setResults(currentResults);
                setResultsForSearchKey(currentSearchKey);
              },
            });
            if (!filled) return;
            nextResults = filled.results;
            nextFailedAreas = filled.failedAreaLabels;
            moreAvailable = filled.hasMore;
            followingOffset = filled.nextOffset;
            followingProgress = filled.areaProgress;
            followingBudget = filled.budgetRemaining;
          } else {
            const settled = await Promise.allSettled(
              activeAreas.map(async (area) => ({
                area,
                results: await getPlacesProvider().search({
                  query: effectiveQuery || undefined,
                  intentMode: selectedFilter ? "auto" : "literal",
                  selectedFilter: filterSelection,
                  center: { lat: area.lat, lng: area.lng },
                  areaLabel: shortSearchAreaLabel(area.label),
                  radiusKm,
                  searchMode: searchAreaMode(area),
                  boundary: area.boundary,
                }),
              })),
            );
            const successful = settled.flatMap((outcome) =>
              outcome.status === "fulfilled"
                ? [
                    {
                      areaId: outcome.value.area.id,
                      areaLabel: shortSearchAreaLabel(outcome.value.area.label),
                      results: outcome.value.results,
                    },
                  ]
                : [],
            );
            nextFailedAreas = settled.flatMap((outcome, index) =>
              outcome.status === "rejected" ? [shortSearchAreaLabel(activeAreas[index].label)] : [],
            );
            if (successful.length === 0 && nextFailedAreas.length > 0) {
              throw new Error("Kunde inte söka i de valda områdena.");
            }
            nextResults = rankNewPlaceSearchPage(
              mergeAreaSearchResults(successful, 50),
              selectedFilter ? "" : effectiveQuery,
            );
          }
          if (requestId !== requestRef.current) return;
          setResults(nextResults);
          setResultsForSearchKey(currentSearchKey);
          setFailedAreas(nextFailedAreas);
          setDisplayLimit(RESULT_PAGE_SIZE);
          setHasMore(moreAvailable);
          setNextOffset(followingOffset);
          setAreaProgress(followingProgress);
          setBudgetRemaining(followingBudget);
          setCompletedSearchKey(currentSearchKey);
          // Keep an explicit point/autocomplete choice if the refreshed result still exists.
          setSelectedId((current) =>
            nextResults.some((result) => result.externalId === current) ? current : null,
          );
        } catch (caught) {
          if (requestId !== requestRef.current) return;
          setResults(verifiedResults);
          setResultsForSearchKey(currentSearchKey);
          setHasMore(false);
          setNextOffset(0);
          setAreaProgress({ offsets: {}, exhaustedIds: [] });
          setBudgetRemaining(AUTO_SEARCH_BUDGET);
          setError(providerMessage(caught));
          setCompletedSearchKey(currentSearchKey);
        } finally {
          if (requestId === requestRef.current) setLoading(false);
        }
      },
      explicitFilter ? 0 : SEARCH_DEBOUNCE_MS,
    );
    return () => {
      window.clearTimeout(timer);
      requestRef.current++;
    };
  }, [
    activeAreas,
    currentSearchKey,
    fillProviderPages,
    hiddenLoading,
    isLive,
    nameHintsActive,
    query,
    effectiveQuery,
    filterSelection,
    selectedFilter,
    radiusKm,
    retry,
    searchOpen,
  ]);

  // Wait for the first result page from both sources, then freeze displayed
  // order across subsequent provider pages. Avoid resorting rows under users.
  const hybridPresentationKey = JSON.stringify([groupId, currentSearchKey]);
  const [hybridPresentation, setHybridPresentation] = React.useState<{
    key: string;
    rows: PlaceSuggestion[];
  }>({ key: "", rows: [] });
  React.useEffect(() => {
    if (!osmPreviewEnabled || completedSearchKey !== currentSearchKey || !osmSearch.settled) return;
    const incoming = mergeHybridPreviewResults(
      results,
      osmSearch.rows,
      selectedFilter ? "" : effectiveQuery,
    );
    setHybridPresentation((previous) => ({
      key: hybridPresentationKey,
      rows:
        previous.key === hybridPresentationKey
          ? retainHybridPreviewOrder(previous.rows, incoming)
          : incoming,
    }));
  }, [
    completedSearchKey,
    currentSearchKey,
    effectiveQuery,
    hybridPresentationKey,
    osmPreviewEnabled,
    osmSearch.rows,
    osmSearch.settled,
    results,
    selectedFilter,
  ]);

  const filteredResults = React.useMemo(
    () =>
      presentPlaceSearchResults(
        (osmPreviewEnabled
          ? hybridPresentation.key === hybridPresentationKey
            ? hybridPresentation.rows
            : []
          : resultMatchesSearch
            ? results
            : []
        )
          .map((result) => {
            const resolution = resolutions[result.externalId];
            return resolution
              ? {
                  ...result,
                  ...resolution.provider,
                  identity: {
                    providerPlaceId: result.externalId,
                    providerVersion:
                      resolution.providerVersion ?? result.identity?.providerVersion ?? "",
                    knownPlace: result.identity?.knownPlace ?? null,
                    candidates: resolution.candidates ?? [],
                    reviewRequired: resolution.status === "review_required",
                    identityConflict: resolution.status === "identity_conflict",
                  },
                }
              : result;
          })
          .filter((result) => !isHiddenSuggestion(result)),
      ),
    [
      isHiddenSuggestion,
      hybridPresentation,
      hybridPresentationKey,
      osmPreviewEnabled,
      resolutions,
      resultMatchesSearch,
      results,
    ],
  );
  const visibleResults = React.useMemo(
    () =>
      filteredResults.slice(
        0,
        actionableSliceIndex(filteredResults, isActionableSuggestion, displayLimit),
      ),
    [displayLimit, filteredResults, isActionableSuggestion],
  );
  const shownActionableCount = countActionableSuggestions(visibleResults, isActionableSuggestion);
  const bufferedActionableCount = countActionableSuggestions(
    filteredResults,
    isActionableSuggestion,
  );
  const bufferedRemaining = Math.max(0, bufferedActionableCount - shownActionableCount);
  const canShowMore = bufferedRemaining > 0 || hasMore || osmSearch.hasMore;
  const searchInFlight =
    loading ||
    hiddenLoading ||
    !resultMatchesSearch ||
    (osmPreviewEnabled && (!osmSearch.settled || hybridPresentation.key !== hybridPresentationKey));
  const isInitialSearchLoading = searchInFlight && visibleResults.length === 0;
  const showSearchWait = searchOpen && !nameHintsActive && activeAreas.length > 0 && searchInFlight;
  const [longSearch, setLongSearch] = React.useState(false);
  React.useEffect(() => {
    setLongSearch(false);
    if (!showSearchWait) return;
    const timer = window.setTimeout(() => setLongSearch(true), SLOW_SEARCH_MS);
    return () => window.clearTimeout(timer);
  }, [currentSearchKey, retry, showSearchWait]);

  const nextHybridMore = React.useRef({ key: hybridPresentationKey, source: "osm" });
  const showMoreResults = React.useCallback(
    async (retryContinuation = false) => {
      if (searchInFlight || loadingMore || osmLoadingMore) return;
      const targetActionable = shownActionableCount + RESULT_PAGE_SIZE;
      if (!retryContinuation && bufferedRemaining > 0) {
        setDisplayLimit(targetActionable);
        if (bufferedActionableCount >= targetActionable) return;
      }
      if (mapFilling) {
        // Preserve the user's explicit "Visa fler" action while map refill settles.
        setQueuedMore(true);
        return;
      }
      if (nextHybridMore.current.key !== hybridPresentationKey)
        nextHybridMore.current = { key: hybridPresentationKey, source: "osm" };
      if (
        !retryContinuation &&
        osmHasMore &&
        (!hasMore || nextHybridMore.current.source === "osm")
      ) {
        nextHybridMore.current.source = "geoapify";
        const requestId = requestRef.current;
        await loadOsmMore();
        if (requestId === requestRef.current) setDisplayLimit(targetActionable);
        return;
      }
      nextHybridMore.current.source = "osm";
      if ((!hasMore && !retryContinuation) || !isLive) return;
      const requestId = requestRef.current;
      setLoadingMore(true);
      try {
        const filled = await fillProviderPages({
          seed: results,
          startOffset: nextOffset,
          startProgress: areaProgress,
          startBudget: EXPLICIT_MORE_BUDGET,
          targetActionable: osmPreviewEnabled
            ? countActionableSuggestions(results, isActionableRef.current) + RESULT_PAGE_SIZE
            : targetActionable,
          isStale: () => requestId !== requestRef.current,
        });
        if (!filled) return;
        setResults(filled.results);
        setHasMore(filled.hasMore);
        setNextOffset(filled.nextOffset);
        setAreaProgress(filled.areaProgress);
        setFailedAreas(filled.failedAreaLabels);
        setContinuationFailed(filled.hasMore && filled.failedAreaLabels.length > 0);
        setError(null);
        setDisplayLimit(targetActionable);
        if (
          !filled.failedAreaLabels.length &&
          !osmHasMore &&
          !osmPreviewEnabled &&
          countActionableSuggestions(filled.results, isActionableRef.current) <=
            shownActionableCount
        ) {
          toast.info("Inga nya träffar i den här omgången.", {
            description: filled.hasMore
              ? "Sökningen är inte färdig. Du kan söka vidare."
              : "Nu har vi sökt klart i de valda områdena.",
          });
        }
      } catch (caught) {
        if (requestId !== requestRef.current) return;
        console.warn("[Matrundan] kunde inte hämta fler sökträffar:", caught);
        setContinuationFailed(true);
        setError(providerMessage(caught));
      } finally {
        if (requestId === requestRef.current) setLoadingMore(false);
      }
    },
    [
      areaProgress,
      bufferedActionableCount,
      bufferedRemaining,
      fillProviderPages,
      hybridPresentationKey,
      hasMore,
      isLive,
      loadingMore,
      mapFilling,
      nextOffset,
      osmHasMore,
      loadOsmMore,
      osmLoadingMore,
      osmPreviewEnabled,
      results,
      searchInFlight,
      shownActionableCount,
    ],
  );

  const osmFailed = osmPreviewEnabled && Boolean(osmSearch.error);
  const providerFailed = Boolean(error || failedAreas.length);
  const searchFailed = providerFailed || osmFailed;
  const canRetry =
    !searchInFlight && !loadingMore && !osmLoadingMore && !mapFilling && !interactionsDisabled;

  function retrySearchResults() {
    if (!canRetry) return;
    if (osmFailed) osmSearch.retry();
    if (providerFailed) {
      if (continuationFailed && !osmFailed) void showMoreResults(true);
      else setRetry((value) => value + 1);
    }
  }

  React.useEffect(() => {
    if (!mapFilling && queuedMore) {
      setQueuedMore(false);
      void showMoreResults();
    }
  }, [mapFilling, queuedMore, showMoreResults]);

  React.useEffect(() => {
    const mapVisible = resultView === "karta" || window.matchMedia("(min-width: 1024px)").matches;
    if (!mapVisible) {
      // Reset even if pagination/budget is currently exhausted; a new visit may retry.
      attemptedMapFillKeyRef.current = null;
      return;
    }
    if (
      (geography.visible && mapFilter && !geography.failed) ||
      selectedFilter ||
      !isLive ||
      !groupId ||
      hiddenLoading ||
      loading ||
      !resultMatchesSearch ||
      loadingMore ||
      queuedMore ||
      mapFilling ||
      !hasMore ||
      results.length === 0 ||
      results.length >= 200 ||
      budgetRemaining.requests <= 0 ||
      budgetRemaining.credits <= 0
    )
      return;

    // The same textual query with a different structured filter is a new search.
    const searchKey = JSON.stringify([groupId, currentSearchKey]);
    const attemptKey = JSON.stringify([searchKey, retry]);
    if (
      completedMapFillKeyRef.current === searchKey ||
      attemptedMapFillKeyRef.current === attemptKey
    )
      return;
    // Guard against an automatic retry loop when the provider remains unavailable.
    attemptedMapFillKeyRef.current = attemptKey;
    const requestId = requestRef.current;
    const budget: SearchBudget = {
      requests: Math.min(8, budgetRemaining.requests),
      credits: budgetRemaining.credits,
    };
    setMapFilling(true);
    void fillProviderPages({
      seed: results,
      startOffset: nextOffset,
      startProgress: areaProgress,
      startBudget: budget,
      maxPages: 8,
      targetActionable: 200,
      isStale: () => requestRef.current !== requestId,
      onProgress: (currentResults) => {
        if (requestRef.current === requestId) setResults(currentResults);
      },
    })
      .then((filled) => {
        if (!filled || requestRef.current !== requestId) return;
        if (filled.failedAreaLabels.length === 0) {
          completedMapFillKeyRef.current = searchKey;
        }
        setResults(filled.results);
        setHasMore(filled.hasMore);
        setNextOffset(filled.nextOffset);
        setAreaProgress(filled.areaProgress);
        setBudgetRemaining({
          requests: Math.max(
            0,
            budgetRemaining.requests - (budget.requests - filled.budgetRemaining.requests),
          ),
          credits: Math.max(
            0,
            budgetRemaining.credits - (budget.credits - filled.budgetRemaining.credits),
          ),
        });
        setFailedAreas((current) => [...new Set([...current, ...filled.failedAreaLabels])]);
      })
      .catch((error) => {
        if (requestRef.current === requestId) {
          console.warn("[Matrundan] Kartans komplettering kunde inte slutföras:", error);
        }
      })
      .finally(() => {
        if (requestRef.current === requestId) setMapFilling(false);
      });
  }, [
    activeAreas,
    areaProgress,
    budgetRemaining,
    currentSearchKey,
    fillProviderPages,
    groupId,
    hasMore,
    hiddenLoading,
    isLive,
    loading,
    loadingMore,
    mapFilling,
    geography.visible,
    geography.failed,
    mapFilter,
    queuedMore,
    nextOffset,
    query,
    radiusKm,
    resultMatchesSearch,
    resultView,
    results,
    retry,
    selectedFilter,
  ]);

  const allSourceMatches = React.useMemo<SourceMatchResult[]>(() => {
    if (!canLinkSources || isLive) return [];
    return filteredResults.flatMap((result) => {
      if (
        addedResultIds.has(result.externalId) ||
        state.places.some((place) => hasActiveProviderSource(place, result)) ||
        hasLocalManualSourceLink(localSourceLinks, result)
      )
        return [];
      const match = findManualSourceLinkCandidate(state.places, result);
      return match ? [{ result, place: match.place, reason: match.reason }] : [];
    });
  }, [addedResultIds, canLinkSources, filteredResults, isLive, localSourceLinks, state.places]);
  const visibleResultIds = React.useMemo(
    () => new Set(visibleResults.map((result) => result.externalId)),
    [visibleResults],
  );
  const sourceMatches = React.useMemo(
    () => allSourceMatches.filter((match) => visibleResultIds.has(match.result.externalId)),
    [allSourceMatches, visibleResultIds],
  );
  const sourceMatchIds = React.useMemo(
    () => new Set(allSourceMatches.map((match) => match.result.externalId)),
    [allSourceMatches],
  );

  const statusForResult = React.useCallback(
    (suggestion: PlaceSuggestion): ResultStatus => {
      if (
        addedResultIds.has(suggestion.externalId) ||
        state.places.some((place) => hasActiveProviderSource(place, suggestion)) ||
        hasLocalManualSourceLink(localSourceLinks, suggestion)
      )
        return "existing";
      if (sourceMatchIds.has(suggestion.externalId)) return "linkable";
      if (isLive) {
        const canonical =
          suggestion.canonical ??
          suggestion.identity?.knownPlace ??
          unambiguousPlaceCandidate(suggestion);
        const own = canonical ? state.places.find((p) => p.id === canonical.placeId) : undefined;
        return (own?.collectionStatus ?? canonical?.groupStatus) === "active"
          ? "existing"
          : "available";
      }
      const match = matchingPlace(state.places, suggestion);
      return match && match.collectionStatus !== "archived" ? "existing" : "available";
    },
    [addedResultIds, isLive, localSourceLinks, sourceMatchIds, state.places],
  );
  const availableResults = React.useMemo(
    () => visibleResults.filter((result) => statusForResult(result) === "available"),
    [statusForResult, visibleResults],
  );
  const existingResults = React.useMemo(
    () => visibleResults.filter((result) => statusForResult(result) === "existing"),
    [statusForResult, visibleResults],
  );

  // Include visible list rows first, then fill the map from its larger, already fetched pool.
  // Never render an unverified cross-group match: status and visibility still apply.
  const geographicRows = geography.current?.rows;
  const geographicReady = Boolean(
    geography.current && !geography.current.partial && !geography.failed,
  );
  const mapResults = React.useMemo(() => {
    const allowed = filteredResults.filter(
      (result) => existingOpen || statusForResult(result) !== "existing",
    );
    if (!geographicRows)
      return selectMapCandidates(
        allowed,
        activeAreas.map((area) => area.id),
        visibleResultIds,
      );
    // Suppress known aliases before merging to keep hidden or already linked rows out of cluster counts.
    const known = new Set(
      [...results, ...filteredResults].map((row) => row.searchIdentityKey).filter(Boolean),
    );
    return mergeHybridPreviewResults(
      allowed,
      geographicRows.filter(
        (row) =>
          !known.has(row.searchIdentityKey) &&
          !isHiddenSuggestion(row) &&
          (existingOpen || statusForResult(row) !== "existing"),
      ),
      "",
    );
  }, [
    activeAreas,
    existingOpen,
    filteredResults,
    statusForResult,
    visibleResultIds,
    geographicRows,
    isHiddenSuggestion,
    results,
  ]);
  React.useEffect(() => {
    if (selectedId && !mapResults.some((result) => result.externalId === selectedId)) {
      setSelectedId(null);
    }
  }, [mapResults, selectedId]);

  function toggleBulkMode() {
    if (bulkMode) {
      onClearSelected();
      setBulkMode(false);
      return;
    }
    setExistingOpen(false);
    setBulkMode(true);
  }

  function handleMapSelect(id: string) {
    setSelectedId(id);
  }

  const mapItems = React.useMemo<MultiAreaMapItem[]>(
    () =>
      mapResults.map((result) => {
        const nearestArea =
          activeAreas.find((area) => area.id === result.nearestAreaId) ??
          activeAreas.find((area) => shortSearchAreaLabel(area.label) === result.nearestAreaLabel);
        const areaContext = nearestArea
          ? searchAreaMode(nearestArea) === "boundary"
            ? ` · i ${shortSearchAreaLabel(nearestArea.label)}`
            : result.distanceKm != null
              ? ` · ~${formatSearchDistanceKm(result.distanceKm)} km från ${shortSearchAreaLabel(nearestArea.label)}`
              : ` · nära ${shortSearchAreaLabel(nearestArea.label)}`
          : result.distanceKm != null
            ? ` · ~${formatSearchDistanceKm(result.distanceKm)} km`
            : "";
        return {
          id: result.externalId,
          name: result.name,
          lat: result.lat,
          lng: result.lng,
          category: result.category,
          actionable: true,
          bulkSelectable:
            result.provider !== "openstreetmap" &&
            statusForResult(result) === "available" &&
            canBulkAddSuggestion(result),
          actionLabel:
            result.provider === "openstreetmap"
              ? osmResolvingId === result.externalId
                ? "Kontrollerar…"
                : "Lägg till"
              : statusForResult(result) === "existing"
                ? "Öppna stället"
                : statusForResult(result) === "linkable" || needsPlaceComparison(result)
                  ? "Granska matchning"
                  : (result.canonical ?? unambiguousPlaceCandidate(result))?.groupStatus ===
                      "archived"
                    ? "Återställ"
                    : "Lägg till",
          bulkSelected: bulkMode && selectedResultIds.has(result.externalId),
          eyebrow: `${CATEGORY_LABEL[result.category]}${areaContext}${result.searchAreaGroup === "nearby" ? " · utanför vald radie" : ""}`,
          description: [
            result.cuisines?.join(", "),
            result.address,
            result.area,
            result.city,
            searchResultAssociationHint(result),
          ]
            .filter(Boolean)
            .join(" · "),
        };
      }),
    [mapResults, activeAreas, statusForResult, osmResolvingId, bulkMode, selectedResultIds],
  );
  const unmappedCount = mapResults.filter(
    (result) => result.lat == null || result.lng == null,
  ).length;
  const mappableResultCount = mapResults.length - unmappedCount;
  const actionableResultCount = sourceMatches.length + availableResults.length;
  const paginationButton = canShowMore ? (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="min-h-11 w-full"
      disabled={searchInFlight || loadingMore || osmLoadingMore || interactionsDisabled}
      onClick={() => void showMoreResults()}
    >
      {loadingMore || osmLoadingMore ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Laddar fler…
        </>
      ) : (
        "Visa fler"
      )}
    </Button>
  ) : null;
  const mapAvailable = Boolean(canUseOsm && groupId && mapFilter && !hiddenLoading);
  const showEmptyMap = mapAvailable && geography.visible;
  const mapStatus = geography.pending
    ? "Uppdaterar kartan…"
    : geography.failed || geography.current?.partial
      ? "Ofullständig karta"
      : geography.current?.overflow
        ? "Zooma in för att se fler ställen"
        : geography.current?.bounds
          ? "Visar ställen i kartutsnittet"
          : geography.current
            ? `${mappableResultCount}${hasMore || searchFailed ? "+" : ""} träffar i sökområdet`
            : `Visar ${mappableResultCount} ställen på kartan`;
  const retryMap =
    geography.failed || geography.current?.partial ? (
      <Button type="button" variant="ghost" size="sm" onClick={geography.retry}>
        Försök igen med kartan
      </Button>
    ) : null;
  const mergeAnchors = visibleResults.flatMap((result) => {
    const known = result.canonical ?? result.identity?.knownPlace;
    return state.places
      .filter(
        (place) =>
          place.id === known?.placeId ||
          hasActiveProviderSource(place, result) ||
          place.name.trim().toLocaleLowerCase("sv") === result.name.trim().toLocaleLowerCase("sv"),
      )
      .map((place) => place.id);
  });
  const resultSections = (
    <SearchResultSections
      available={availableResults}
      sourceMatches={sourceMatches}
      existing={existingResults}
      existingOpen={existingOpen}
      onExistingOpenChange={setExistingOpen}
      pagination={paginationButton}
      selectedId={selectedId}
      selectedResultIds={selectedResultIds}
      bulkMode={bulkMode}
      onSelect={setSelectedId}
      onToggleSelected={(result) => {
        if (result.provider !== "openstreetmap") onToggleSelected(result);
      }}
      onAdd={(result) => {
        void beginAddSuggestion(result);
      }}
      onLinkSource={onLinkSource}
      places={state.places}
      showNearestAreaLabel={activeAreas.length > 1}
      disabled={interactionsDisabled}
    />
  );
  const mapCenters = React.useMemo(
    () =>
      activeAreasWithGeometry.map((area) => ({
        id: area.id,
        label: shortSearchAreaLabel(area.label),
        lat: area.lat,
        lng: area.lng,
        searchMode: searchAreaMode(area),
        boundary: area.boundary,
      })),
    [activeAreasWithGeometry],
  );
  const map = (
    <MultiAreaPlaceMap
      items={mapItems}
      centers={mapCenters}
      radiusKm={radiusKm}
      searchContextKey={JSON.stringify([
        currentSearchKey,
        mapCenters.map((area) => Boolean(area.boundary)),
      ])}
      selectedId={selectedId}
      onSelect={handleMapSelect}
      onAction={(item) => {
        const result = mapResults.find((candidate) => candidate.externalId === item.id);
        if (!result) return;
        if (result.provider === "openstreetmap") {
          void beginAddSuggestion(result);
          return;
        }
        const sourceMatch = allSourceMatches.find((match) => match.result.externalId === item.id);
        if (sourceMatch) {
          onLinkSource(sourceMatch);
          return;
        }
        if (statusForResult(result) === "existing") {
          const placeId =
            (result.canonical ?? result.identity?.knownPlace ?? unambiguousPlaceCandidate(result))
              ?.placeId ?? matchingPlace(state.places, result)?.id;
          if (placeId) void navigate({ to: "/matstallen/$placeId", params: { placeId } });
        } else onBeginAdd(result);
      }}
      onToggleBulkSelection={
        bulkMode
          ? (item) => {
              const result = mapResults.find((candidate) => candidate.externalId === item.id);
              if (
                result &&
                result.provider !== "openstreetmap" &&
                statusForResult(result) === "available"
              )
                onToggleSelected(result);
            }
          : undefined
      }
      actionsDisabled={interactionsDisabled}
      onBounds={geography.visible && mapFilter ? geography.onBounds : undefined}
      onShowList={() => setResultView("lista")}
      className="h-[55vh] min-h-[340px] lg:h-[52vh] lg:min-h-[390px]"
    />
  );
  const genericSuggestions = React.useMemo(
    () => (selectedFilter ? [] : genericPlaceSearchSuggestions(query, 4)),
    [query, selectedFilter],
  );
  const placeAutocompleteSuggestions = React.useMemo(
    () =>
      query.trim().length < 2
        ? []
        : nameHintsActive
          ? canonicalHints.filter((result) => !hiddenKeys.has(hiddenPlaceSuggestionKey(result)))
          : filteredResults.slice(0, 6),
    [canonicalHints, filteredResults, hiddenKeys, nameHintsActive, query],
  );
  const searchAreaSummary =
    activeAreas.length === 1
      ? shortSearchAreaLabel(activeAreas[0].label)
      : `${activeAreas.length} sökområden`;
  const showRadiusInSummary =
    activeAreas.length > 0 && activeAreas.every((area) => searchAreaMode(area) === "point");
  const firstChoice = !savedAreas.length && !activeAreas.length;
  const editingMobileAreas = mobileMode === "areas" || firstChoice;
  function changeRadius(radius: SearchRadiusKm) {
    if (radius !== radiusKm) onSearchAreaCriteriaChange();
    setRadiusKm(radius);
    setIncludeDistantNameHints(false);
  }
  // Promote a temporary area only if it is still selected when the read model catches up.
  React.useEffect(() => {
    const promoted = savedAreas.filter((a) =>
      temporaryAreas.some((t) => t.provider === a.provider && t.placeId === a.placeId),
    );
    if (!promoted.length) return;
    setSelectedAreaIds((ids) => Array.from(new Set([...ids, ...promoted.map((a) => a.id)])));
    setTemporaryAreas((rows) =>
      rows.filter(
        (t) => !promoted.some((a) => a.provider === t.provider && a.placeId === t.placeId),
      ),
    );
  }, [savedAreas, temporaryAreas]);
  const showingMobileSuggestions = mobileMode === "search";
  // Only the shortcut is intent-sensitive. Typed searches remain literal, and
  // manual registration is still available from the full result view.
  const canOfferMissingInSuggestions =
    showingMobileSuggestions &&
    activeAreas.length > 0 &&
    query.trim().length >= 2 &&
    resolvePlaceSearchIntent(query).kind === "text";
  const openManualAdd = () => onMissingPlace(query.trim());
  // Navigation to the full list/map is never conditional on the suggestion count.
  const confirmedMore = bufferedRemaining > 0;
  const finishedCount = !searchInFlight && !hasMore && actionableResultCount > 0;
  const resultCountText = confirmedMore
    ? ` (${actionableResultCount}+)`
    : finishedCount
      ? ` (${actionableResultCount})`
      : "";

  const activateSearchSuggestion = (suggestion: PlaceSuggestion) => {
    onMobileModeChange("browse");
    const sourceMatch = allSourceMatches.find(
      (match) => match.result.externalId === suggestion.externalId,
    );
    if (sourceMatch) {
      onLinkSource(sourceMatch);
      return;
    }
    if (statusForResult(suggestion) === "existing") {
      const placeId =
        (
          suggestion.canonical ??
          suggestion.identity?.knownPlace ??
          unambiguousPlaceCandidate(suggestion)
        )?.placeId ?? matchingPlace(state.places, suggestion)?.id;
      if (placeId) void navigate({ to: "/matstallen/$placeId", params: { placeId } });
      return;
    }
    void beginAddSuggestion(suggestion);
  };

  return (
    <div
      className="lg:space-y-4 max-lg:flex max-lg:flex-col max-lg:gap-2 group-data-[compact-search=true]/search-dialog:min-h-0 group-data-[compact-search=true]/search-dialog:flex-1"
      data-mobile-place-mode={mobileMode}
      data-search-area-editing={editingMobileAreas ? "true" : "false"}
    >
      {!firstChoice ? (
        <div className="flex min-w-0 shrink-0 items-center rounded-xl border border-border/70 bg-muted/30 lg:hidden">
          <button
            type="button"
            aria-label={editingMobileAreas ? "Dölj sökområden" : "Ändra sökområden"}
            aria-expanded={editingMobileAreas}
            aria-controls="mobile-search-area-editor"
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50 lg:hidden"
            onClick={() => {
              document.getElementById("place-query")?.blur();
              document.getElementById("search-area-query")?.blur();
              onMobileModeChange(editingMobileAreas ? "browse" : "areas");
            }}
          >
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-medium">
              {editingMobileAreas
                ? "Sökområden"
                : activeAreas.length
                  ? searchAreaSummary
                  : "Välj sökområde"}
            </span>

            <ChevronDown
              className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${editingMobileAreas ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          {showRadiusInSummary && !editingMobileAreas ? (
            <InlineSearchRadius
              id="quick-radius"
              radiusKm={radiusKm}
              onRadiusChange={changeRadius}
            />
          ) : null}
        </div>
      ) : null}
      <div
        id="mobile-search-area-editor"
        className={
          editingMobileAreas
            ? "space-y-2 rounded-xl border border-border/70 bg-muted/10 p-3 lg:space-y-3 lg:border-0 lg:bg-transparent lg:p-0"
            : "hidden lg:block"
        }
      >
        <SearchAreaControls
          heading="Valda områden"
          addAreaActionLabel="Lägg till område eller adress"
          savedAreas={savedAreas}
          selectedAreaIds={selectedAreaIds}
          onSelectedAreaIdsChange={(ids) => {
            onSearchAreaCriteriaChange();
            setSelectedAreaIds(ids);
            setIncludeDistantNameHints(false);
          }}
          temporaryAreas={temporaryAreas}
          onTemporaryAreasChange={(areas) => {
            onSearchAreaCriteriaChange();
            if (firstChoice && areas.length && window.matchMedia("(max-width: 1023px)").matches)
              onMobileModeChange("areas");
            setTemporaryAreas(areas);
            setIncludeDistantNameHints(false);
          }}
          radiusKm={radiusKm}
          onRadiusChange={changeRadius}
          isLive={isLive}
          fallbackCity={state.group.city}
          mobileEditorOpen={editingMobileAreas}
        />
        {savedFirstArea !== null &&
        savedFirstArea.groupId === groupId &&
        matchesSavedFirstSearchArea(activeAreas, radiusKm, savedFirstArea) ? (
          <FirstSearchAreaSaved />
        ) : isLive &&
          !exampleMode &&
          groupId &&
          groupId === state.group.id &&
          !savedAreas.length &&
          !state.group.homeLocation &&
          state.group.lifecycleStatus !== "archived" &&
          temporaryAreas.length > 0 ? (
          <FirstSearchAreaAction
            key={groupId}
            groupId={groupId}
            areas={temporaryAreas}
            radius={radiusKm}
            expectedRadius={state.group.defaultSearchRadiusKm ?? 1}
            onSaved={handleFirstAreaSaved}
          />
        ) : null}
        {editingMobileAreas ? (
          <div className="space-y-3 border-t border-border/60 pt-3 lg:hidden">
            {selectedFilter ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">{selectedFilter.groupLabel}:</span>
                <span className="inline-flex max-w-full items-center rounded-full border border-border bg-muted/40 px-3 py-1 font-medium">
                  <span className="truncate">{selectedFilter.label}</span>
                </span>
              </div>
            ) : null}
            {activeAreas.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 w-full"
                onClick={() => {
                  document.getElementById("search-area-query")?.blur();
                  onMobileModeChange("browse");
                }}
              >
                Visa resultat
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        className={
          editingMobileAreas
            ? "hidden min-w-0 lg:block"
            : "min-w-0 group-data-[compact-search=true]/search-dialog:flex group-data-[compact-search=true]/search-dialog:min-h-0 group-data-[compact-search=true]/search-dialog:flex-1 group-data-[compact-search=true]/search-dialog:flex-col"
        }
      >
        <PlaceSearchCombobox
          query={query}
          onQueryChange={(value) => {
            setCompletedSearchKey(null);
            setQuery(value);
            setSelectedFilter(null);
            setIncludeDistantNameHints(false);
          }}
          onSelectFilter={(selection) => {
            explicitFilterRef.current = selection.id;
            setCompletedSearchKey(null);
            setSelectedFilter(selection);
            setQuery("");
            setIncludeDistantNameHints(false);
            setResultView("lista");
            onMobileModeChange("browse");
          }}
          loading={
            nameHintsActive
              ? nameHintsLoading || nameHintsKey !== currentNameHintsKey
              : searchInFlight
          }
          error={nameHintsActive ? nameHintsError : error}
          incomplete={!nameHintsActive && failedAreas.length > 0}
          noAreas={activeAreas.length === 0}
          onRetry={() => setRetry((value) => value + 1)}
          genericSuggestions={genericSuggestions}
          placeSuggestions={placeAutocompleteSuggestions}
          nameHints={nameHintsActive && nameHintsKey === currentNameHintsKey ? nameHints : []}
          canChangeHintDistance={
            nameHintsActive &&
            activeAreas.length > 0 &&
            !nameHintsLoading &&
            nameHintsKey === currentNameHintsKey &&
            !nameHintsError
          }
          distantHintsActive={includeDistantNameHints}
          onChangeHintDistance={setIncludeDistantNameHints}
          outsideHeading={
            activeAreas.length === 1
              ? searchAreaMode(activeAreas[0]) === "point"
                ? "Utanför sökradien"
                : "Utanför sökområdet"
              : "Utanför sökområdena"
          }
          focused={showingMobileSuggestions}
          suppressSuggestions={editingMobileAreas}
          onFocusChange={(focused) => onMobileModeChange(focused ? "search" : "browse")}
          onSelectPlace={activateSearchSuggestion}
          onSelectHint={(hint) => onBeginNameHint(hint, hiddenKeys)}
          onMissingPlace={canOfferMissingInSuggestions ? openManualAdd : undefined}
          interactionsDisabled={interactionsDisabled}
        />
      </div>

      {selectedFilter && !editingMobileAreas ? (
        <div className="flex min-w-0 items-center gap-2" data-testid="active-place-search-filter">
          <span className="text-xs text-muted-foreground">{selectedFilter.groupLabel}:</span>
          <button
            type="button"
            className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-border bg-muted/40 px-3 text-sm font-medium text-foreground hover:bg-muted"
            aria-label={`Ta bort filtret ${selectedFilter.label}`}
            onClick={() => setSelectedFilter(null)}
          >
            <span className="truncate">{selectedFilter.label}</span>
            <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {selectedFilter?.id === "category:matvagn" ? (
        <p className="text-sm text-muted-foreground" role="status">
          Här visas bara kända matvagnar i Matrundan.{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() =>
              setSelectedFilter({
                kind: "category",
                id: "category:snabbmat",
                label: "Snabbmat",
                groupLabel: "Typ",
                searchValue: "Snabbmat",
              })
            }
          >
            Sök bredare med Snabbmat
          </button>
        </p>
      ) : null}
      {selectedFilter?.hint === "Renodlat matställe" ? (
        <p className="text-sm text-muted-foreground">
          Avser renodlade matställen enligt platskällan. Menyalternativ räcker inte.
        </p>
      ) : null}

      {showingMobileSuggestions && query.trim().length < 2 ? (
        <p className="text-sm text-muted-foreground lg:hidden">
          Sök efter ett matställe eller välj ett kök.
        </p>
      ) : null}
      {showingMobileSuggestions ? (
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 w-full shrink-0 lg:hidden"
          onClick={() => {
            onMobileModeChange("browse");
            document.getElementById("place-query")?.blur();
          }}
        >
          {query.trim() ? `Visa sökresultat${resultCountText}` : "Visa ställen i området"}
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      ) : null}

      <div
        data-testid="place-discovery-results"
        className={
          editingMobileAreas || mobileMode !== "browse"
            ? "hidden lg:block"
            : "max-lg:min-h-[min(40dvh,16rem)] lg:overflow-visible"
        }
      >
        <div role="status" aria-atomic="true">
          {showSearchWait ? (
            <div
              className={
                isInitialSearchLoading
                  ? "flex min-h-28 items-center justify-center gap-2 text-sm text-muted-foreground"
                  : "flex min-h-9 items-center gap-2 text-xs text-muted-foreground"
              }
            >
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {longSearch ? "Sökningen tar lite längre tid" : "Söker…"}
            </div>
          ) : null}
        </div>
        {activeAreas.length === 0 ? (
          firstChoice ? null : (
            <Empty text="Sök och välj minst ett sökområde." />
          )
        ) : isInitialSearchLoading ? null : (
          <>
            {osmResolvingId ? (
              <p className="text-xs text-muted-foreground" role="status">
                Kontrollerar matstället…
              </p>
            ) : null}
            {searchFailed ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                <p className="min-w-0 flex-1 break-words" role="status">
                  {failedAreas.length > 0
                    ? `Kunde inte söka klart i alla valda områden. ${visibleResults.length > 0 ? "Träffarna du fick visas nedan." : ""}`
                    : visibleResults.length > 0
                      ? "Alla sökresultat kunde inte hämtas. Träffarna du fick visas nedan."
                      : "Sökresultaten kunde inte hämtas."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={!canRetry}
                  onClick={retrySearchResults}
                >
                  {continuationFailed && !osmFailed
                    ? "Försök hämta fler igen"
                    : osmFailed && !providerFailed
                      ? "Försök igen"
                      : "Sök igen"}
                </Button>
              </div>
            ) : null}
            {failedBoundaryGeometryLabels.length > 0 ? (
              <div className="rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                Kunde inte visa gränsen för {failedBoundaryGeometryLabels.join(", ")} på kartan.
                Sökningen använder fortfarande det valda området.
              </div>
            ) : null}
            {visibleResults.length === 0 && !showEmptyMap ? (
              <div className="space-y-3 rounded-xl border border-dashed border-border/70 bg-card/60 p-5 text-center">
                <div>
                  <p className="text-sm font-medium">
                    {searchFailed
                      ? "Inga träffar kunde visas"
                      : canShowMore
                        ? "Inga träffar i det hämtade urvalet"
                        : "Inga matställen hittades"}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {searchFailed
                      ? "Försök igen med samma sökval."
                      : canShowMore
                        ? "Sökningen är inte uttömd. Sök vidare för att hämta fler ställen i samma område."
                        : hasPointAreas
                          ? "Prova större avstånd runt punktvalen eller andra sökområden. Om stället saknas kan du lägga till det."
                          : "Prova andra sökområden. Om stället saknas kan du lägga till det."}
                  </p>
                </div>
                {canShowMore ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-11"
                    disabled={
                      searchInFlight ||
                      loadingMore ||
                      osmLoadingMore ||
                      mapFilling ||
                      interactionsDisabled
                    }
                    onClick={() => void showMoreResults()}
                  >
                    {loadingMore || osmLoadingMore ? "Söker…" : "Sök vidare i området"}
                  </Button>
                ) : null}
                {mapAvailable ? (
                  <Button type="button" variant="outline" onClick={() => setResultView("karta")}>
                    Visa karta
                  </Button>
                ) : null}
                {!canOfferMissingInSuggestions ? (
                  <MissingPlaceButton disabled={interactionsDisabled} onActivate={openManualAdd} />
                ) : null}
              </div>
            ) : (
              <>
                {!bulkMode && !interactionsDisabled && (
                  <PlaceMergeAction placeIds={mergeAnchors} onMerged={onClose} />
                )}
                {actionableResultCount > 0 || mapAvailable ? (
                  <>
                    <h3 className="text-sm font-medium lg:hidden">
                      {osmPreviewEnabled ? "Sökresultat" : "Ställen att lägga till"}
                    </h3>
                    <div className="lg:hidden">
                      <ResultToggle value={resultView} onChange={setResultView} />
                      <div className="mt-1 flex min-h-11 items-center justify-between gap-3">
                        <span className="text-xs text-muted-foreground">
                          {resultView === "karta"
                            ? mapStatus
                            : `Visar ${actionableResultCount}${confirmedMore ? "+" : ""} ${actionableResultCount === 1 ? "träff" : "träffar"}${!confirmedMore && hasMore ? " hittills" : " i listan"}`}
                        </span>
                        {availableResults.some((result) => result.provider !== "openstreetmap") ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-11 shrink-0"
                            disabled={interactionsDisabled}
                            onClick={toggleBulkMode}
                          >
                            {bulkMode ? "Avbryt" : "Välj flera"}
                          </Button>
                        ) : null}
                      </div>
                      <div className="mt-1">
                        {resultView === "lista" ? (
                          resultSections
                        ) : (
                          <div className="space-y-3">
                            {map}
                            {retryMap}
                            {!geographicReady && !geography.pending ? paginationButton : null}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="hidden min-h-11 items-center justify-between gap-3 lg:flex">
                      <h3 className="text-sm font-medium">
                        {osmPreviewEnabled ? "Sökresultat" : "Ställen att lägga till"}
                      </h3>
                      {availableResults.some((result) => result.provider !== "openstreetmap") ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-11 shrink-0"
                          disabled={interactionsDisabled}
                          onClick={toggleBulkMode}
                        >
                          {bulkMode ? "Avbryt" : "Välj flera"}
                        </Button>
                      ) : null}
                    </div>
                    <div className="hidden gap-4 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                      <div className="max-h-[52vh] overflow-y-auto pr-1">{resultSections}</div>
                      <div>
                        {geography.visible && mapFilter ? (
                          <p className="text-xs text-muted-foreground" role="status">
                            {mapStatus}
                          </p>
                        ) : null}
                        {map}
                        {retryMap}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="lg:hidden">{resultSections}</div>
                    <div className="hidden lg:block">{resultSections}</div>
                  </>
                )}
                {unmappedCount > 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    {unmappedCount} {unmappedCount === 1 ? "träff saknar" : "träffar saknar"}{" "}
                    kartposition och visas bara i listan.
                  </p>
                ) : null}
                {!canOfferMissingInSuggestions ? (
                  <div className="mt-3 border-t border-border/60 pt-3">
                    <MissingPlaceButton
                      className="w-full sm:w-auto"
                      disabled={interactionsDisabled}
                      onActivate={openManualAdd}
                    />
                  </div>
                ) : null}
              </>
            )}
          </>
        )}

        {bulkMode && selectedResults.length > 0 ? (
          <div className="sticky bottom-2 z-30 rounded-2xl border border-primary/25 bg-background/95 p-2 shadow-lg backdrop-blur">
            <div className="flex min-w-0 items-center gap-2">
              <span className="min-w-0 flex-1 text-sm font-medium">
                {selectedResults.length}{" "}
                {selectedResults.length === 1 ? "ställe valt" : "ställen valda"}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 shrink-0"
                disabled={interactionsDisabled}
                onClick={onClearSelected}
              >
                Rensa
              </Button>
            </div>
            <Button
              type="button"
              className="mt-1 min-h-11 w-full"
              disabled={interactionsDisabled}
              onClick={onAddSelected}
            >
              {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Lägg till {selectedResults.length}{" "}
              {selectedResults.length === 1 ? "ställe" : "ställen"}
            </Button>
          </div>
        ) : null}

        {addedResultIds.size > 0 ? (
          <div
            className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-sm"
            role="status"
          >
            <Check className="h-4 w-4 shrink-0 text-primary" />
            {addedResultIds.size}{" "}
            {addedResultIds.size === 1 ? "ställe hanterat" : "ställen hanterade"} i den här omgången
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 pt-3">
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground">
            {isLive ? (
              <>
                Platsdata: <PlaceDataAttribution />
                {canUseOsm ? (
                  <>
                    {" · "}
                    <a
                      href="https://download.geofabrik.de/europe/sweden.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      OSM-källdata
                    </a>
                  </>
                ) : null}
              </>
            ) : (
              "Fiktiv demodata för utveckling."
            )}
          </p>
          <Button
            variant="secondary"
            className="min-h-11 shrink-0"
            disabled={bulkBusy}
            onClick={onClose}
          >
            Klar
          </Button>
        </div>
      </div>
    </div>
  );
}

function ResultToggle({
  value,
  onChange,
}: {
  value: ResultView;
  onChange: (value: ResultView) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
      <button
        type="button"
        className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium ${value === "lista" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
        onClick={() => onChange("lista")}
        aria-pressed={value === "lista"}
      >
        <List className="h-4 w-4" /> Lista
      </button>
      <button
        type="button"
        className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium ${value === "karta" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
        onClick={() => onChange("karta")}
        aria-pressed={value === "karta"}
      >
        <Map className="h-4 w-4" /> Karta
      </button>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border/70 bg-card/60 p-6 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

type PlaceSearchOption =
  | {
      kind: "generic";
      key: string;
      label: string;
      meta: string;
      suggestion: GenericPlaceSearchSuggestion;
    }
  | { kind: "place"; key: string; label: string; meta: string; suggestion: PlaceSuggestion }
  | { kind: "hint"; key: string; label: string; meta: string; hint: PlaceNameHint };

function placeOptionMeta(suggestion: PlaceSuggestion): string {
  const location = suggestion.address?.trim()
    ? formatPlaceAddressWithCity(suggestion.address, suggestion.city)
    : [suggestion.area, suggestion.city].filter(Boolean).join(" · ");
  return [
    CATEGORY_LABEL[suggestion.category],
    location,
    suggestion.kind === "canonical" ? "Förslag från Matrundan" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function PlaceSearchCombobox({
  query,
  onQueryChange,
  onSelectFilter,
  loading,
  error,
  incomplete,
  noAreas,
  onRetry,
  genericSuggestions,
  placeSuggestions,
  nameHints,
  outsideHeading,
  canChangeHintDistance,
  distantHintsActive,
  onChangeHintDistance,
  focused,
  suppressSuggestions,
  onFocusChange,
  onSelectPlace,
  onSelectHint,
  onMissingPlace,
  interactionsDisabled,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onSelectFilter: (selection: GenericPlaceSearchSuggestion) => void;
  loading: boolean;
  error: string | null;
  incomplete: boolean;
  noAreas: boolean;
  onRetry: () => void;
  genericSuggestions: GenericPlaceSearchSuggestion[];
  placeSuggestions: PlaceSuggestion[];
  nameHints: PlaceNameHint[];
  outsideHeading: string;
  canChangeHintDistance: boolean;
  distantHintsActive: boolean;
  onChangeHintDistance: (includeDistant: boolean) => void;
  focused: boolean;
  suppressSuggestions: boolean;
  onFocusChange: (focused: boolean) => void;
  onSelectPlace: (suggestion: PlaceSuggestion) => void;
  onSelectHint: (hint: PlaceNameHint) => void;
  onMissingPlace?: () => void;
  interactionsDisabled: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [activeIx, setActiveIx] = React.useState(-1);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const blurTimeoutRef = React.useRef<number | null>(null);
  const listboxRef = React.useRef<HTMLDivElement>(null);
  const [canScrollSuggestions, setCanScrollSuggestions] = React.useState(false);
  const genericOptions: PlaceSearchOption[] = genericSuggestions.slice(0, 2).map((suggestion) => ({
    kind: "generic",
    key: suggestion.id,
    label: suggestion.displayLabel ?? suggestion.label,
    meta: suggestion.hint ?? `${suggestion.groupLabel} · Visa matställen`,
    suggestion,
  }));
  // Keep mobile suggestions concise; all results remain available in browse mode.
  const normalizedQuery = query.trim().toLocaleLowerCase("sv-SE");
  const placeOptions: PlaceSearchOption[] = [
    ...placeSuggestions.map((suggestion) => ({
      kind: "place" as const,
      key: suggestion.externalId,
      label: suggestion.name,
      meta: placeOptionMeta(suggestion),
      suggestion,
    })),
    ...nameHints.map((hint) => ({
      kind: "hint" as const,
      key: hint.placeId,
      label: hint.name,
      meta: [hint.address || hint.area, hint.city].filter(Boolean).join(" · "),
      hint,
    })),
  ];
  const outside = (option: PlaceSearchOption) =>
    option.kind === "hint"
      ? option.hint.outsideArea
      : option.kind === "place" && option.suggestion.searchAreaGroup === "name-outside";
  const nameRelevance = (option: PlaceSearchOption) => {
    const label = option.label.toLocaleLowerCase("sv-SE");
    if (label === normalizedQuery) return 0;
    if (label.startsWith(normalizedQuery)) return 1;
    if (label.includes(normalizedQuery)) return 2;
    return option.kind === "place" && option.suggestion.searchMatchType === "tolerant" ? 3 : 4;
  };
  const sourceRank = (option: PlaceSearchOption) =>
    option.kind === "hint" || (option.kind === "place" && option.suggestion.kind !== "canonical")
      ? 0
      : 1;
  const rankedOptions = placeOptions
    .sort(
      (a, b) =>
        Number(outside(a)) - Number(outside(b)) ||
        nameRelevance(a) - nameRelevance(b) ||
        sourceRank(a) - sourceRank(b),
    )
    .slice(0, (focused ? 3 : 5) - genericOptions.length);
  const nearbyOptions = rankedOptions.filter((option) => !outside(option));
  const outsideOptions = rankedOptions.filter(outside);
  const options = [...genericOptions, ...nearbyOptions, ...outsideOptions];
  const hasQuery = query.trim().length >= 2;
  const showList = !suppressSuggestions && (open || focused) && hasQuery;

  React.useLayoutEffect(() => {
    const listbox = listboxRef.current;
    if (!focused || !showList || !listbox) {
      setCanScrollSuggestions(false);
      return;
    }
    const measure = () => {
      setCanScrollSuggestions(listbox.scrollTop + listbox.clientHeight < listbox.scrollHeight - 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(listbox);
    for (const child of listbox.children) observer.observe(child);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener("resize", measure);
    };
  }, [focused, showList, query, options.length, loading, error, incomplete]);

  React.useEffect(() => {
    setActiveIx(-1);
  }, [query]);

  React.useEffect(
    () => () => {
      if (blurTimeoutRef.current != null) window.clearTimeout(blurTimeoutRef.current);
    },
    [],
  );

  React.useEffect(() => {
    // Leaving the dedicated mobile search also dismisses any old popup state.
    if (!focused && document.activeElement !== inputRef.current) setOpen(false);
  }, [focused]);

  function select(option: PlaceSearchOption) {
    if (option.kind === "generic") {
      onSelectFilter(option.suggestion);
      setOpen(false);
      onFocusChange(false);
      inputRef.current?.blur();
      setActiveIx(-1);
      return;
    }
    if (option.kind === "hint") {
      onSelectHint(option.hint);
      setActiveIx(-1);
      return;
    }
    onSelectPlace(option.suggestion);
    setOpen(false);
    onFocusChange(false);
    inputRef.current?.blur();
    setActiveIx(-1);
  }

  function activateMissingPlace() {
    setOpen(false);
    setActiveIx(-1);
    onMissingPlace?.();
  }

  function move(direction: 1 | -1) {
    if (options.length === 0) return;
    setActiveIx((current) =>
      current < 0
        ? direction === 1
          ? 0
          : options.length - 1
        : (current + direction + options.length) % options.length,
    );
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      move(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Enter" && showList && options[activeIx]) {
      event.preventDefault();
      select(options[activeIx]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      onFocusChange(false);
      inputRef.current?.blur();
      setActiveIx(-1);
    }
  }

  function renderGroup(label: string, groupOptions: PlaceSearchOption[], offset: number) {
    if (groupOptions.length === 0) return null;
    return (
      <div
        role="group"
        aria-label={label}
        className="border-t border-border/60 pt-1 first:border-t-0 first:pt-0 group-data-[compact-search=true]/search-dialog:pt-0"
      >
        <p className="flex items-center gap-1.5 px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground group-data-[compact-search=true]/search-dialog:sr-only">
          {label}
        </p>
        {groupOptions.map((option, index) => {
          const optionIndex = offset + index;
          return (
            <div
              key={`${option.kind}:${option.key}`}
              id={`place-search-opt-${optionIndex}`}
              role="option"
              aria-selected={optionIndex === activeIx}
            >
              <button
                type="button"
                className={[
                  "flex min-h-11 w-full min-w-0 items-center gap-2 rounded px-2 py-2 text-left hover:bg-accent group-data-[compact-search=true]/search-dialog:py-1",
                  optionIndex === activeIx ? "bg-accent" : "",
                ].join(" ")}
                // Commit selection on click/tap release. Selecting on touch pointerdown
                // can mount the details dialog beneath the still-active finger,
                // potentially activating its Google Maps link on release.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block group-data-[compact-search=true]/search-dialog:flex group-data-[compact-search=true]/search-dialog:flex-wrap group-data-[compact-search=true]/search-dialog:items-baseline group-data-[compact-search=true]/search-dialog:justify-between group-data-[compact-search=true]/search-dialog:gap-x-2">
                    <span className="block min-w-0 max-w-full break-words font-medium text-foreground">
                      {option.label}
                    </span>
                    {outside(option) ? (
                      <span className="hidden max-w-full text-[11px] leading-snug text-muted-foreground group-data-[compact-search=true]/search-dialog:block">
                        {outsideHeading === "Utanför sökradien" ? "Utanför radien" : outsideHeading}
                      </span>
                    ) : null}
                  </span>
                  {option.meta ? (
                    <span className="mt-0.5 block min-w-0 break-words text-xs leading-snug text-muted-foreground">
                      {option.meta}
                    </span>
                  ) : null}
                </span>
                {option.kind === "place" || option.kind === "hint" ? (
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="min-w-0 space-y-1.5 group-data-[compact-search=true]/search-dialog:flex group-data-[compact-search=true]/search-dialog:min-h-0 group-data-[compact-search=true]/search-dialog:flex-1 group-data-[compact-search=true]/search-dialog:flex-col"
      onFocusCapture={() => {
        if (blurTimeoutRef.current != null) window.clearTimeout(blurTimeoutRef.current);
        blurTimeoutRef.current = null;
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (blurTimeoutRef.current != null) window.clearTimeout(blurTimeoutRef.current);
        blurTimeoutRef.current = window.setTimeout(() => {
          // On Android the keyboard may close without ending the search.
          if (window.matchMedia("(min-width: 1024px)").matches) {
            setOpen(false);
            onFocusChange(false);
          } else if (!focused) {
            setOpen(false);
          }
          blurTimeoutRef.current = null;
        }, 150);
      }}
    >
      <Label htmlFor="place-query" className="max-lg:sr-only">
        Sök matställen
      </Label>
      <div className="relative min-w-0 group-data-[compact-search=true]/search-dialog:flex group-data-[compact-search=true]/search-dialog:min-h-0 group-data-[compact-search=true]/search-dialog:flex-1 group-data-[compact-search=true]/search-dialog:flex-col">
        <Search className="pointer-events-none absolute left-3 top-[22px] h-4 w-4 -translate-y-1/2 text-muted-foreground lg:top-1/2" />
        <Input
          ref={inputRef}
          id="place-query"
          className="shrink-0 pl-9 pr-10"
          placeholder="Namn, kök eller typ"
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            onFocusChange(true);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={showList ? "place-search-listbox" : undefined}
          aria-activedescendant={
            showList && options[activeIx] ? `place-search-opt-${activeIx}` : undefined
          }
        />
        {query.length > 0 ? (
          <button
            type="button"
            aria-label="Rensa sökning"
            className="absolute right-1 top-0 flex min-h-11 min-w-10 items-center justify-center text-muted-foreground"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onQueryChange("");
              setOpen(false);
              onFocusChange(false);
              inputRef.current?.blur();
            }}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
        {showList ? (
          <>
            <div className="relative mt-2 min-w-0 rounded-md border bg-popover shadow-sm lg:absolute lg:inset-x-0 lg:top-full lg:z-30 lg:mt-1 lg:shadow-md group-data-[compact-search=true]/search-dialog:flex group-data-[compact-search=true]/search-dialog:min-h-0 group-data-[compact-search=true]/search-dialog:flex-1 group-data-[compact-search=true]/search-dialog:flex-col">
              <div
                ref={listboxRef}
                onScroll={() => {
                  const listbox = listboxRef.current;
                  if (listbox) {
                    setCanScrollSuggestions(
                      listbox.scrollTop + listbox.clientHeight < listbox.scrollHeight - 2,
                    );
                  }
                }}
                id="place-search-listbox"
                role="listbox"
                aria-label="Förslag på kök, typer och matställen"
                aria-busy={loading}
                aria-describedby={
                  focused && canScrollSuggestions ? "place-search-scroll-hint" : undefined
                }
                className={[
                  "min-w-0 overflow-auto overscroll-contain p-1 text-sm lg:max-h-72 group-data-[compact-search=true]/search-dialog:min-h-12 group-data-[compact-search=true]/search-dialog:max-h-none group-data-[compact-search=true]/search-dialog:flex-1",
                  onMissingPlace
                    ? "max-h-[clamp(3rem,calc(var(--search-viewport-height,100dvh)_-_21rem),18rem)]"
                    : "max-h-[clamp(3rem,calc(var(--search-viewport-height,100dvh)_-_14rem),18rem)]",
                ].join(" ")}
              >
                {error || incomplete ? (
                  <div className="space-y-2 rounded-lg bg-muted/50 px-2 py-2 text-xs" role="status">
                    <p>{error ?? "Alla ställen kunde inte hämtas. Försök igen."}</p>
                    <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                      Försök igen
                    </Button>
                  </div>
                ) : null}
                {options.length === 0 ? (
                  <p className="px-2 py-2 text-muted-foreground">
                    {noAreas
                      ? "Välj ett sökområde först"
                      : loading
                        ? "Söker…"
                        : query.trim().length < 6
                          ? "Skriv lite mer för att hitta rätt ställe"
                          : error || incomplete
                            ? "Sökningen kunde inte slutföras"
                            : "Inga förslag medan du skriver"}
                  </p>
                ) : (
                  <>
                    {renderGroup("Kök och typer", genericOptions, 0)}
                    {renderGroup("Matställen", nearbyOptions, genericOptions.length)}
                    {renderGroup(
                      outsideHeading,
                      outsideOptions,
                      genericOptions.length + nearbyOptions.length,
                    )}
                    {loading ? (
                      <p className="px-2 py-2 text-xs text-muted-foreground">
                        Söker fler matställen…
                      </p>
                    ) : null}
                  </>
                )}
                {canChangeHintDistance ? (
                  <div className="mt-1 border-t border-border/60 px-1 pt-1">
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded px-2 text-left text-sm font-medium text-foreground hover:bg-accent"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onChangeHintDistance(!distantHintsActive)}
                    >
                      <span>{distantHintsActive ? "Visa närmare förslag" : "Sök längre bort"}</span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                ) : null}
              </div>
              {onMissingPlace ? (
                <div className="shrink-0 border-t border-border/60 px-1">
                  <MissingPlaceButton
                    variant="ghost"
                    className="w-full justify-start px-2 text-muted-foreground"
                    disabled={interactionsDisabled}
                    onActivate={activateMissingPlace}
                  />
                </div>
              ) : null}
            </div>
            {focused && canScrollSuggestions ? (
              <p
                id="place-search-scroll-hint"
                className="mt-1 flex items-center justify-center gap-1 text-xs text-muted-foreground lg:hidden group-data-[compact-search=true]/search-dialog:sr-only"
              >
                Scrolla för fler förslag
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

function MissingPlaceButton({
  disabled,
  onActivate,
  className = "",
  variant = "outline",
}: {
  disabled?: boolean;
  onActivate: () => void;
  className?: string;
  variant?: "outline" | "ghost";
}) {
  const armedRef = React.useRef(false);
  return (
    <Button
      type="button"
      variant={variant}
      className={`min-h-11 ${className}`}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onPointerCancel={() => {
        armedRef.current = false;
      }}
      onPointerDown={() => {
        armedRef.current = true;
      }}
      onClick={(event) => {
        const fromKeyboard = event.detail === 0;
        const fromOwnPointer = armedRef.current;
        armedRef.current = false;
        if (!fromKeyboard && !fromOwnPointer) return;
        onActivate();
      }}
    >
      <Plus className="h-4 w-4" />
      Lägg till ett ställe som saknas
    </Button>
  );
}
