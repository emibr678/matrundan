import * as React from "react";
import { toast } from "sonner";

import {
  exampleExternalInfoForPlace,
  readExampleLocationOverride,
  writeExampleLocationOverride,
} from "@/lib/matrundan/example-place-external-info";
import {
  applyGeoapifyPlaceLocation,
  geoapifyPlaceDetails,
  type PlaceExternalDetails,
} from "@/lib/matrundan/geoapify-place-details.functions";
import {
  openingHoursDaySummary,
  openingHoursForDate,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import {
  comparePlaceLocation,
  type ExternalPlaceLocation,
  type PlaceLocationDiff,
} from "@/lib/matrundan/place-location-sync";
import { normalizeWebsiteUrl } from "@/lib/matrundan/place-links";
import {
  emptyGroupPlacePracticalInfo,
  getGroupPlacePracticalInfo,
  getLocalGroupPlacePracticalInfo,
  updateGroupPlacePracticalInfo,
  updateLocalGroupPlacePracticalInfo,
  type GroupPlacePracticalInfo,
  type PracticalInfoField,
  type PracticalInfoSaveOutcome,
  type PracticalInfoSaveOptions,
  type PracticalInfoSaveResult,
  type UpdateGroupPlacePracticalInfoInput,
} from "@/lib/matrundan/practical-info";
import {
  resolvePracticalInfo,
  sameOpeningHours,
  type ResolvedPracticalInfo,
} from "@/lib/matrundan/practical-info-resolution";
import { useSession } from "@/lib/matrundan/session.tsx";
import { useStore } from "@/lib/matrundan/store";
import type { Place } from "@/lib/matrundan/types";

const CACHE_PREFIX = "matrundan.place-external-info.v3";
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface CacheEntry {
  cachedAt: string;
  details: PlaceExternalDetails;
}

function cacheKey(place: Place): string | null {
  const source = (place.sources ?? []).find(
    (candidate) => candidate.provider === "geoapify" && candidate.status === "active",
  );
  return source ? `${CACHE_PREFIX}.${source.providerPlaceId}` : null;
}

function readCache(key: string): PlaceExternalDetails | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as CacheEntry | null;
    if (!parsed?.cachedAt || !parsed.details?.fetchedAt) return null;
    if (Date.now() - new Date(parsed.cachedAt).getTime() > CACHE_MAX_AGE_MS) return null;
    return parsed.details;
  } catch {
    return null;
  }
}

function writeCache(key: string, details: PlaceExternalDetails): void {
  try {
    window.sessionStorage.setItem(
      key,
      JSON.stringify({ cachedAt: new Date().toISOString(), details } satisfies CacheEntry),
    );
  } catch {
    /* Cache är en optimering, aldrig ett krav för flödet. */
  }
}

function withLocation(place: Place, location: ExternalPlaceLocation | null): Place {
  if (!location) return place;
  return {
    ...place,
    address: location.address,
    area: location.area ?? undefined,
    city: location.city,
    lat: location.lat,
    lng: location.lng,
  };
}

function isInternalDemo(): boolean {
  return (
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "1"
  );
}

export interface PlacePracticalInfoContextValue {
  place: Place;
  effectivePlace: Place;
  groupId: string;
  practicalInfo: GroupPlacePracticalInfo;
  details: PlaceExternalDetails | null;
  resolved: ResolvedPracticalInfo;
  /** Exempelgruppen och demo sparar bara i webbläsaren och delar aldrig. */
  canShare: boolean;
  websiteUrl: string | null;
  openingHours: OpeningHoursSchedule | null;
  todaySummary: string | null;
  websiteConflict: boolean;
  openingHoursConflict: boolean;
  hasConflict: boolean;
  hasExternalSource: boolean;
  canEdit: boolean;
  canApplyLocation: boolean;
  loading: boolean;
  refreshing: boolean;
  applyingLocation: boolean;
  websitePending: boolean;
  error: string | null;
  practicalInfoError: string | null;
  locationDiff: PlaceLocationDiff | null;
  loadPracticalInfo: () => Promise<void>;
  loadExternalDetails: (forceRefresh?: boolean) => Promise<void>;
  setPracticalInfo: React.Dispatch<React.SetStateAction<GroupPlacePracticalInfo>>;
  savePracticalInfo: (
    input: UpdateGroupPlacePracticalInfoInput,
    options: PracticalInfoSaveOptions,
  ) => Promise<PracticalInfoSaveResult>;
  applyExternalPracticalInfo: (field: PracticalInfoField) => Promise<void>;
  applyExternalLocation: () => Promise<void>;
}

const PlacePracticalInfoContext = React.createContext<PlacePracticalInfoContextValue | null>(null);

export function usePlacePracticalInfo(): PlacePracticalInfoContextValue {
  const value = React.useContext(PlacePracticalInfoContext);
  if (!value) throw new Error("PlacePracticalInfoProvider saknas.");
  return value;
}

export function PlacePracticalInfoProvider({
  place,
  groupId,
  canReport,
  children,
}: {
  place: Place;
  groupId: string;
  canReport: boolean;
  children: React.ReactNode;
}) {
  const { mode, exampleMode } = useSession();
  const { state, demoReadOnly } = useStore();
  const simulatedExternalInfo = exampleMode || (mode !== "live" && isInternalDemo());
  const key = React.useMemo(() => cacheKey(place), [place]);
  const exampleScenario = React.useMemo(
    () => (simulatedExternalInfo ? exampleExternalInfoForPlace(place) : null),
    [place, simulatedExternalInfo],
  );
  const [exampleLocation, setExampleLocation] = React.useState<ExternalPlaceLocation | null>(() =>
    simulatedExternalInfo ? readExampleLocationOverride(place.id) : null,
  );
  const [details, setDetails] = React.useState<PlaceExternalDetails | null>(() =>
    !simulatedExternalInfo && key ? readCache(key) : null,
  );
  const [practicalInfo, setPracticalInfo] = React.useState<GroupPlacePracticalInfo>(
    emptyGroupPlacePracticalInfo,
  );
  const [practicalInfoLoaded, setPracticalInfoLoaded] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [applyingLocation, setApplyingLocation] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [practicalInfoError, setPracticalInfoError] = React.useState<string | null>(null);
  const storageKind = exampleMode ? "session" : "local";
  const actor = state.members.find((member) => member.id === state.currentUserId);
  const effectivePlace = React.useMemo(
    () => withLocation(place, simulatedExternalInfo ? exampleLocation : null),
    [exampleLocation, place, simulatedExternalInfo],
  );
  const hasExternalSource = simulatedExternalInfo ? Boolean(exampleScenario) : Boolean(key);

  React.useEffect(() => {
    setExampleLocation(simulatedExternalInfo ? readExampleLocationOverride(place.id) : null);
  }, [place.id, simulatedExternalInfo]);

  // Varje läsning får ett nummer. Ett sent svar för en tidigare grupp, ett
  // tidigare ställe eller en äldre läsning skriver aldrig över ett nyare.
  const practicalInfoRequest = React.useRef(0);
  const loadPracticalInfo = React.useCallback(async () => {
    const request = ++practicalInfoRequest.current;
    try {
      const next =
        mode === "live"
          ? await getGroupPlacePracticalInfo(groupId, place.id)
          : getLocalGroupPlacePracticalInfo(groupId, place.id, storageKind);
      if (request !== practicalInfoRequest.current) return;
      setPracticalInfo(
        exampleScenario ? { ...next, sharedFacts: exampleScenario.sharedFacts } : next,
      );
      setPracticalInfoError(null);
    } catch (caught) {
      if (request !== practicalInfoRequest.current) return;
      setPracticalInfo(emptyGroupPlacePracticalInfo());
      setPracticalInfoError(
        caught instanceof Error ? caught.message : "Webbplats och öppettider kunde inte hämtas.",
      );
    } finally {
      if (request === practicalInfoRequest.current) setPracticalInfoLoaded(true);
    }
  }, [exampleScenario, groupId, mode, place.id, storageKind]);

  React.useEffect(() => {
    void loadPracticalInfo();
    const changed = () => void loadPracticalInfo();
    window.addEventListener("matrundan:practical-info-changed", changed);
    return () => window.removeEventListener("matrundan:practical-info-changed", changed);
  }, [loadPracticalInfo]);

  React.useEffect(() => {
    setDetails(!simulatedExternalInfo && key ? readCache(key) : null);
    setLoading(false);
    setRefreshing(false);
    setError(null);
  }, [key, place.id, simulatedExternalInfo]);

  const loadExternalDetails = React.useCallback(
    async (forceRefresh = false) => {
      if (!hasExternalSource) return;
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        let nextDetails: PlaceExternalDetails;
        if (simulatedExternalInfo) {
          await Promise.resolve();
          if (!exampleScenario || exampleScenario.error || !exampleScenario.details) {
            throw new Error(
              exampleScenario?.error ?? "Uppgifterna kunde inte kontrolleras just nu.",
            );
          }
          nextDetails = {
            ...exampleScenario.details,
            fetchedAt: new Date().toISOString(),
          };
        } else {
          if (!key) return;
          nextDetails = await geoapifyPlaceDetails({
            data: { groupId, placeId: place.id, forceRefresh },
          });
          writeCache(key, nextDetails);
        }
        setDetails(nextDetails);
        if (forceRefresh) {
          toast.success("Uppgifterna har kontrollerats.", {
            description: "Inget ändras förrän gruppen väljer att använda en ny uppgift.",
          });
        }
      } catch (caught) {
        setDetails(null);
        setError(
          caught instanceof Error ? caught.message : "Uppgifterna kunde inte kontrolleras just nu.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [exampleScenario, groupId, hasExternalSource, key, place.id, simulatedExternalInfo],
  );

  React.useEffect(() => {
    if (!hasExternalSource || details || loading || error) return;
    void loadExternalDetails(false);
  }, [details, error, hasExternalSource, loadExternalDetails, loading]);

  const resolved = React.useMemo(
    () =>
      resolvePracticalInfo({
        group: {
          website: practicalInfo.websiteOverride,
          openingHours: practicalInfo.openingHoursOverride,
          websiteUpdatedAt: practicalInfo.websiteUpdatedAt,
          openingHoursUpdatedAt: practicalInfo.openingHoursUpdatedAt,
        },
        shared: practicalInfo.sharedFacts,
        provider: details
          ? {
              website: details.website,
              openingHours: details.openingHours,
              fetchedAt: details.fetchedAt,
              websiteVerifiedAt: details.websiteVerifiedAt ?? null,
              openingHoursVerifiedAt: details.openingHoursVerifiedAt ?? null,
              websiteMissingSince: details.websiteMissingSince ?? null,
              openingHoursMissingSince: details.openingHoursMissingSince ?? null,
              openingHoursCheckDate: details.openingHoursCheckDate ?? null,
            }
          : null,
        placeWebsite: normalizeWebsiteUrl(place.website) ?? null,
        hasExternalSource,
      }),
    [details, hasExternalSource, place.website, practicalInfo],
  );
  const websiteUrl = resolved.website.value;
  const openingHours = resolved.openingHours.value;
  const today = openingHours
    ? openingHoursForDate(openingHours, new Date(), details?.timezone ?? null)
    : null;
  const todaySummary = today ? openingHoursDaySummary(today) : null;
  const websiteConflict = Boolean(
    resolved.website.kind === "group" &&
    resolved.website.fallback &&
    resolved.website.fallback !== resolved.website.value,
  );
  const openingHoursConflict = Boolean(
    resolved.openingHours.kind === "group" &&
    resolved.openingHours.fallback &&
    !sameOpeningHours(resolved.openingHours.fallback, resolved.openingHours.value),
  );
  const hasConflict = websiteConflict || openingHoursConflict;
  const writableMember = canReport && !demoReadOnly;
  const canShare = mode === "live";
  // Formuläret öppnas först när gruppens uppgifter är lästa, så att det alltid
  // utgår från en känd version.
  const canEdit = writableMember && !practicalInfoError && practicalInfoLoaded;
  const currentMember = state.members.find((member) => member.id === state.currentUserId);
  const canApplyLocation =
    writableMember && (currentMember?.role === "ägare" || currentMember?.role === "admin");
  const locationDiff = comparePlaceLocation(effectivePlace, details?.location);
  const externalPending = hasExternalSource && !details && !error;
  const websitePending = !practicalInfoLoaded || externalPending;

  const savePracticalInfo = React.useCallback(
    async (
      input: UpdateGroupPlacePracticalInfoInput,
      options: PracticalInfoSaveOptions,
    ): Promise<PracticalInfoSaveResult> => {
      if (!actor) throw new Error("Medlemmen kunde inte identifieras.");
      if (mode === "live") {
        const result = await updateGroupPlacePracticalInfo(groupId, place.id, input, options);
        await loadPracticalInfo();
        window.dispatchEvent(new Event("matrundan:reload"));
        return result;
      }
      if (options.expectedUpdatedAt !== practicalInfo.updatedAt) {
        throw new Error(
          "Uppgifterna har just ändrats av någon annan i gruppen. Öppna dem igen och försök på nytt.",
        );
      }
      const localOutcome = (changed: boolean, next: unknown): PracticalInfoSaveOutcome =>
        !changed ? "unchanged" : next == null ? "cleared" : "local";
      const next = updateLocalGroupPlacePracticalInfo(
        groupId,
        place.id,
        input,
        actor,
        storageKind,
        options.fields,
      );
      setPracticalInfo(
        exampleScenario ? { ...next, sharedFacts: exampleScenario.sharedFacts } : next,
      );
      return {
        website: localOutcome(
          next.websiteOverride !== practicalInfo.websiteOverride,
          next.websiteOverride,
        ),
        openingHours: localOutcome(
          !sameOpeningHours(next.openingHoursOverride, practicalInfo.openingHoursOverride),
          next.openingHoursOverride,
        ),
        updatedAt: next.updatedAt,
      };
    },
    [
      actor,
      exampleScenario,
      groupId,
      loadPracticalInfo,
      mode,
      place.id,
      practicalInfo,
      storageKind,
    ],
  );

  const applyExternalPracticalInfo = React.useCallback(
    async (field: PracticalInfoField) => {
      if (!canEdit) return;
      const clearWebsite = field === "website" && websiteConflict;
      const clearOpeningHours = field === "opening_hours" && openingHoursConflict;
      if (!clearWebsite && !clearOpeningHours) return;

      try {
        // Bara det valda fältet skrivs; det andra fältet och källan lämnas orörda.
        await savePracticalInfo(
          {
            websiteOverride: null,
            openingHoursOverride: null,
            sourceUrl: practicalInfo.sourceUrl,
            sourceNote: practicalInfo.sourceNote,
          },
          {
            fields: [field],
            shareFields: [],
            shareSourceUrl: null,
            expectedUpdatedAt: practicalInfo.updatedAt,
          },
        );
        toast.success(
          field === "website"
            ? "Gruppen använder nu den hittade webbplatsen."
            : "Gruppen använder nu de hittade öppettiderna.",
        );
      } catch (caught) {
        toast.error(caught instanceof Error ? caught.message : "Uppgifterna kunde inte sparas.");
      }
    },
    [canEdit, openingHoursConflict, savePracticalInfo, practicalInfo, websiteConflict],
  );

  const applyExternalLocation = React.useCallback(async () => {
    if (!canApplyLocation || !details?.location || !locationDiff?.hasChanges) return;
    setApplyingLocation(true);
    try {
      if (simulatedExternalInfo) {
        writeExampleLocationOverride(place.id, details.location);
        setExampleLocation(details.location);
      } else {
        const result = await applyGeoapifyPlaceLocation({
          data: { groupId, placeId: place.id },
        });
        toast.success("Adressen och kartpositionen är uppdaterade.", {
          description: result.sourceLinked
            ? "Stället är också kopplat till sin OpenStreetMap-källa."
            : "Gruppens webbplats och öppettider är oförändrade.",
        });
        window.dispatchEvent(new Event("matrundan:reload"));
        return;
      }
      toast.success("Den nya adressen används i det simulerade läget.", {
        description: "Ändringen sparas bara i den här webbläsarfliken.",
      });
    } catch (caught) {
      toast.error(
        caught instanceof Error ? caught.message : "De hittade uppgifterna kunde inte användas.",
      );
    } finally {
      setApplyingLocation(false);
    }
  }, [
    canApplyLocation,
    details?.location,
    groupId,
    locationDiff?.hasChanges,
    place.id,
    simulatedExternalInfo,
  ]);

  const value = React.useMemo<PlacePracticalInfoContextValue>(
    () => ({
      place,
      effectivePlace,
      groupId,
      practicalInfo,
      details,
      resolved,
      canShare,
      websiteUrl,
      openingHours,
      todaySummary,
      websiteConflict,
      openingHoursConflict,
      hasConflict,
      hasExternalSource,
      canEdit,
      canApplyLocation,
      loading,
      refreshing,
      applyingLocation,
      websitePending,
      error,
      practicalInfoError,
      locationDiff,
      loadPracticalInfo,
      loadExternalDetails,
      setPracticalInfo,
      savePracticalInfo,
      applyExternalPracticalInfo,
      applyExternalLocation,
    }),
    [
      place,
      effectivePlace,
      groupId,
      practicalInfo,
      details,
      resolved,
      canShare,
      websiteUrl,
      openingHours,
      todaySummary,
      websiteConflict,
      openingHoursConflict,
      hasConflict,
      hasExternalSource,
      canEdit,
      canApplyLocation,
      loading,
      refreshing,
      applyingLocation,
      websitePending,
      error,
      practicalInfoError,
      locationDiff,
      loadPracticalInfo,
      loadExternalDetails,
      savePracticalInfo,
      applyExternalPracticalInfo,
      applyExternalLocation,
    ],
  );

  return (
    <PlacePracticalInfoContext.Provider value={value}>
      {children}
    </PlacePracticalInfoContext.Provider>
  );
}
