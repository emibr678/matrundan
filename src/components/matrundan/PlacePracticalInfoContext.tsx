import * as React from "react";

import {
  exampleExternalInfoForPlace,
  type ExampleExternalInfoScenario,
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
  isOpeningHoursSchedule,
  openingHoursForDate,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import {
  locationNeedsAnswer,
  placeLocationKey,
  type ExternalPlaceLocation,
} from "@/lib/matrundan/place-location-sync";
import { normalizeWebsiteUrl } from "@/lib/matrundan/place-links";
import {
  answerLocalPlaceQuestion,
  answerPlaceFactQuestion,
  answerPlaceHoursStillValid,
  declinePlaceLocation,
  emptyGroupPlacePracticalInfo,
  emptyPlaceFactQuestions,
  getGroupPlacePracticalInfo,
  getLocalGroupPlacePracticalInfo,
  updateGroupPlacePracticalInfo,
  updateLocalGroupPlacePracticalInfo,
  type GroupPlacePracticalInfo,
  type PlaceFactQuestionField,
  type PlaceFactQuestions,
  type PracticalInfoSaveOutcome,
  type PracticalInfoSaveOptions,
  type PracticalInfoSaveResult,
  type UpdateGroupPlacePracticalInfoInput,
} from "@/lib/matrundan/practical-info";
import { checkWebsite, type WebsiteCheckStatus } from "@/lib/matrundan/website-check";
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

/** Exempelgruppens gemensamma uppgifter och frågor, minus dem man redan svarat på. */
function withExampleScenario(
  info: GroupPlacePracticalInfo,
  scenario: ExampleExternalInfoScenario | null,
): GroupPlacePracticalInfo {
  if (!scenario) return info;
  // Den som själv har skrivit in något med pennan har redan svarat.
  const open = <T extends { id: string | null }>(question: T | null, own?: unknown): T | null =>
    own || (question?.id && info.answeredQuestionIds.includes(question.id)) ? null : question;
  return {
    ...info,
    sharedFacts: scenario.sharedFacts,
    questions: {
      status: open(scenario.questions.status),
      website: open(scenario.questions.website, info.websiteOverride),
      openingHours: open(scenario.questions.openingHours, info.openingHoursOverride),
    },
  };
}

export interface PlacePracticalInfoContextValue {
  place: Place;
  effectivePlace: Place;
  groupId: string;
  practicalInfo: GroupPlacePracticalInfo;
  details: PlaceExternalDetails | null;
  resolved: ResolvedPracticalInfo;
  /** Exempelgruppen och demo sparar bara i webbläsaren. */
  browserOnly: boolean;
  /** Gruppen ser stället som stängt för gott. */
  closed: boolean;
  /** Obesvarade frågor. Tomt när användaren inte får svara. */
  questions: PlaceFactQuestions;
  /** Kartans adress skiljer sig och en ägare eller admin har inte svarat. */
  locationQuestion: ExternalPlaceLocation | null;
  websiteUrl: string | null;
  openingHours: OpeningHoursSchedule | null;
  todaySummary: string | null;
  hasExternalSource: boolean;
  canEdit: boolean;
  loading: boolean;
  websitePending: boolean;
  error: string | null;
  practicalInfoError: string | null;
  loadPracticalInfo: () => Promise<void>;
  savePracticalInfo: (
    input: UpdateGroupPlacePracticalInfoInput,
    options: PracticalInfoSaveOptions,
  ) => Promise<PracticalInfoSaveResult>;
  /** Provar en ny länk innan den sparas. Bara i riktiga grupper. */
  checkWebsite: (website: string) => Promise<WebsiteCheckStatus>;
  /** Svarar och läser om. Returnerar false när frågan redan var löst. */
  answerQuestion: (field: PlaceFactQuestionField, answer: boolean) => Promise<boolean>;
  answerLocation: (answer: boolean) => Promise<void>;
  setClosed: (closed: boolean) => Promise<void>;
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
  const { state, demoReadOnly, setPlaceClosed } = useStore();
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
      setPracticalInfo(withExampleScenario(next, exampleScenario));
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
    setError(null);
  }, [key, place.id, simulatedExternalInfo]);

  const loadExternalDetails = React.useCallback(async () => {
    if (!hasExternalSource) return;
    setLoading(true);
    setError(null);
    try {
      let nextDetails: PlaceExternalDetails;
      if (simulatedExternalInfo) {
        await Promise.resolve();
        if (!exampleScenario || exampleScenario.error || !exampleScenario.details) {
          throw new Error(exampleScenario?.error ?? "Uppgifterna kunde inte kontrolleras just nu.");
        }
        nextDetails = { ...exampleScenario.details, fetchedAt: new Date().toISOString() };
      } else {
        if (!key) return;
        nextDetails = await geoapifyPlaceDetails({
          data: { groupId, placeId: place.id, forceRefresh: false },
        });
        writeCache(key, nextDetails);
        // Kartkällan kan ha ändrats sedan sist, och då väntar en ny fråga.
        void loadPracticalInfo();
      }
      setDetails(nextDetails);
    } catch (caught) {
      setDetails(null);
      setError(
        caught instanceof Error ? caught.message : "Uppgifterna kunde inte kontrolleras just nu.",
      );
    } finally {
      setLoading(false);
    }
  }, [
    exampleScenario,
    groupId,
    hasExternalSource,
    key,
    loadPracticalInfo,
    place.id,
    simulatedExternalInfo,
  ]);

  React.useEffect(() => {
    if (!hasExternalSource || details || loading || error) return;
    void loadExternalDetails();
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
  const writableMember = canReport && !demoReadOnly;
  const browserOnly = mode !== "live";
  // Formuläret öppnas först när gruppens uppgifter är lästa, så att det alltid
  // utgår från en känd version.
  const canEdit = writableMember && !practicalInfoError && practicalInfoLoaded;
  const currentMember = state.members.find((member) => member.id === state.currentUserId);
  const closed =
    mode === "live" && practicalInfoLoaded && !practicalInfoError
      ? practicalInfo.closed
      : Boolean(place.permanentlyClosed);
  const questions = canEdit ? practicalInfo.questions : emptyPlaceFactQuestions();
  const canAnswerLocation =
    canEdit && (currentMember?.role === "ägare" || currentMember?.role === "admin");
  const locationQuestion =
    canAnswerLocation &&
    locationNeedsAnswer(effectivePlace, details?.location) &&
    placeLocationKey(details.location) !== practicalInfo.declinedLocationKey
      ? details.location
      : null;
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
      setPracticalInfo(withExampleScenario(next, exampleScenario));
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

  const checkPlaceWebsite = React.useCallback(
    async (website: string): Promise<WebsiteCheckStatus> =>
      mode === "live" ? checkWebsite(groupId, place.id, website) : "unknown",
    [groupId, mode, place.id],
  );

  const answerQuestion = React.useCallback(
    async (field: PlaceFactQuestionField, answer: boolean): Promise<boolean> => {
      const question = practicalInfo.questions[field];
      if (!question) return false;
      if (mode !== "live") {
        if (!question.id) return false;
        if (field === "status" && answer)
          await setPlaceClosed(place.id, question.value === "closed");
        answerLocalPlaceQuestion(
          groupId,
          place.id,
          {
            id: question.id,
            ...(answer && field === "website" && typeof question.value === "string"
              ? { website: question.value }
              : {}),
            ...(answer && field === "openingHours" && isOpeningHoursSchedule(question.value)
              ? { openingHours: question.value }
              : {}),
          },
          storageKind,
        );
        return true;
      }
      let saved = true;
      if (question.id) {
        saved = (await answerPlaceFactQuestion(groupId, place.id, question.id, answer)) === "saved";
      } else {
        await answerPlaceHoursStillValid(groupId, place.id, answer);
      }
      await loadPracticalInfo();
      // Märket för stängt finns också i listorna, som läses med gruppen.
      if (field === "status") window.dispatchEvent(new Event("matrundan:reload"));
      return saved;
    },
    [
      groupId,
      loadPracticalInfo,
      mode,
      place.id,
      practicalInfo.questions,
      setPlaceClosed,
      storageKind,
    ],
  );

  const answerLocation = React.useCallback(
    async (answer: boolean) => {
      const location = details?.location;
      if (!location) return;
      if (simulatedExternalInfo) {
        if (answer) {
          writeExampleLocationOverride(place.id, location);
          setExampleLocation(location);
        } else {
          answerLocalPlaceQuestion(
            groupId,
            place.id,
            { id: "location", declinedLocationKey: placeLocationKey(location) },
            storageKind,
          );
        }
        return;
      }
      if (answer) {
        await applyGeoapifyPlaceLocation({ data: { groupId, placeId: place.id } });
        window.dispatchEvent(new Event("matrundan:reload"));
      } else {
        await declinePlaceLocation(groupId, place.id, placeLocationKey(location));
        await loadPracticalInfo();
      }
    },
    [details?.location, groupId, loadPracticalInfo, place.id, simulatedExternalInfo, storageKind],
  );

  const setClosed = React.useCallback(
    async (nextClosed: boolean) => {
      await setPlaceClosed(place.id, nextClosed);
      if (mode === "live") await loadPracticalInfo();
    },
    [loadPracticalInfo, mode, place.id, setPlaceClosed],
  );

  const value = React.useMemo<PlacePracticalInfoContextValue>(
    () => ({
      place,
      effectivePlace,
      groupId,
      practicalInfo,
      details,
      resolved,
      browserOnly,
      closed,
      questions,
      locationQuestion,
      websiteUrl,
      openingHours,
      todaySummary,
      hasExternalSource,
      canEdit,
      loading,
      websitePending,
      error,
      practicalInfoError,
      loadPracticalInfo,
      savePracticalInfo,
      checkWebsite: checkPlaceWebsite,
      answerQuestion,
      answerLocation,
      setClosed,
    }),
    [
      place,
      effectivePlace,
      groupId,
      practicalInfo,
      details,
      resolved,
      browserOnly,
      closed,
      questions,
      locationQuestion,
      websiteUrl,
      openingHours,
      todaySummary,
      hasExternalSource,
      canEdit,
      loading,
      websitePending,
      error,
      practicalInfoError,
      loadPracticalInfo,
      savePracticalInfo,
      checkPlaceWebsite,
      answerQuestion,
      answerLocation,
      setClosed,
    ],
  );

  return (
    <PlacePracticalInfoContext.Provider value={value}>
      {children}
    </PlacePracticalInfoContext.Provider>
  );
}
