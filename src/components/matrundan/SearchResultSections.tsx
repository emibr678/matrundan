import * as React from "react";
import {
  canBulkAddSuggestion,
  needsPlaceComparison,
  unambiguousPlaceCandidate,
} from "@/lib/matrundan/place-discovery";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, ChevronRight, Link2 } from "lucide-react";
import { OwnPlaceSuggestionReportBadge, PlaceDataSignalBadge } from "./PlaceDataSignalNotice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { matchingPlace } from "@/lib/matrundan/add-place-utils";
import type { ManualSourceMatchReason } from "@/lib/matrundan/manual-place-source-linking";
import { MANUAL_SOURCE_MATCH_REASON_LABEL } from "@/lib/matrundan/manual-place-source-linking";
import { placeSignalKey, type PlaceDataSignal } from "@/lib/matrundan/place-data-signals";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import type { PlaceSuggestion } from "@/lib/matrundan/places-provider";
import { formatSearchDistanceKm } from "@/lib/matrundan/search-distance";
import { useOwnOpenPlaceSuggestionReportKeys } from "@/lib/matrundan/use-own-place-suggestion-reports";
import { usePlaceDataSignalsForSuggestions } from "@/lib/matrundan/use-place-data-signals";
import { CATEGORY_LABEL, type Place } from "@/lib/matrundan/types";

export interface SourceMatchResult {
  result: PlaceSuggestion;
  place: Place;
  reason: ManualSourceMatchReason;
}

export function SearchResultSections({
  available,
  sourceMatches,
  existing,
  existingOpen,
  onExistingOpenChange,
  selectedId,
  selectedResultIds,
  bulkMode,
  onSelect,
  onToggleSelected,
  onAdd,
  onLinkSource,
  places,
  showNearestAreaLabel,
  pagination,
  disabled,
  readOnly = false,
}: {
  available: PlaceSuggestion[];
  sourceMatches: SourceMatchResult[];
  existing: PlaceSuggestion[];
  existingOpen: boolean;
  onExistingOpenChange: (open: boolean) => void;
  selectedId: string | null;
  selectedResultIds: Set<string>;
  bulkMode: boolean;
  onSelect: (id: string) => void;
  onToggleSelected: (result: PlaceSuggestion) => void;
  onAdd: (result: PlaceSuggestion) => void;
  onLinkSource: (match: SourceMatchResult) => void;
  places: Place[];
  showNearestAreaLabel: boolean;
  pagination?: React.ReactNode;
  disabled: boolean;
  readOnly?: boolean;
}) {
  const signalSuggestions = React.useMemo(() => {
    if (readOnly) return [];
    const seen = new Set<string>();
    return [...sourceMatches.map((match) => match.result), ...available, ...existing].filter(
      (suggestion) => {
        if (suggestion.kind === "canonical" || suggestion.provider === "openstreetmap")
          return false;
        const key = placeSignalKey({
          provider: suggestion.provider,
          providerPlaceId: suggestion.externalId,
        });
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      },
    );
  }, [available, existing, sourceMatches, readOnly]);
  const signals = usePlaceDataSignalsForSuggestions(signalSuggestions);
  const ownOpenReportKeys = useOwnOpenPlaceSuggestionReportKeys();
  const signalFor = React.useCallback(
    (suggestion: PlaceSuggestion) =>
      signals[
        placeSignalKey({
          provider: suggestion.provider,
          providerPlaceId: suggestion.externalId,
        })
      ],
    [signals],
  );
  const hasOwnOpenReport = React.useCallback(
    (suggestion: PlaceSuggestion) =>
      ownOpenReportKeys.has(
        placeSignalKey({
          provider: suggestion.provider,
          providerPlaceId: suggestion.externalId,
        }),
      ),
    [ownOpenReportKeys],
  );
  const statusFooterFor = React.useCallback(
    (suggestion: PlaceSuggestion, signal?: PlaceDataSignal): React.ReactNode | undefined => {
      const association = searchResultAssociationHint(suggestion);
      if (readOnly || suggestion.provider === "openstreetmap") {
        return association ? (
          <span className="text-[11px] text-muted-foreground">{association}</span>
        ) : undefined;
      }
      const ownReportOpen = hasOwnOpenReport(suggestion);
      const supporting =
        suggestion.searchMatchType === "tolerant"
          ? "Liknande namn"
          : suggestion.searchAreaGroup === "nearby"
            ? "Utanför vald radie"
            : suggestion.searchAreaGroup === "name-outside"
              ? "Namnträff utanför sökområdet"
              : association;
      if ((!signal || signal.closureStatus === "none") && !ownReportOpen && !supporting)
        return undefined;
      return (
        <div className="space-y-1.5">
          {supporting ? (
            <span className="text-[11px] text-muted-foreground">{supporting}</span>
          ) : null}
          {signal?.closureStatus !== "none" ? <PlaceDataSignalBadge signal={signal} /> : null}
          <OwnPlaceSuggestionReportBadge active={ownReportOpen} />
        </div>
      );
    },
    [hasOwnOpenReport, readOnly],
  );

  const orderedAvailable = [
    ...available.filter((row) => !row.searchAreaGroup),
    ...available.filter((row) => row.searchAreaGroup === "nearby"),
    ...available.filter((row) => row.searchAreaGroup === "name-outside"),
  ];
  return (
    <div className="space-y-4">
      {sourceMatches.length > 0 ? (
        <section aria-label="Möjliga matchningar i gruppen" className="space-y-2">
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Är det samma ställe?</p>
            <p className="mt-1">Jämför kartträffen med stället som redan finns i gruppen.</p>
          </div>
          {sourceMatches.map((match) => {
            const signal = signalFor(match.result);
            const statusFooter = statusFooterFor(match.result, signal);
            return (
              <SuggestionRow
                key={match.result.externalId}
                result={match.result}
                signal={signal}
                selected={selectedId === match.result.externalId}
                bulkSelected={false}
                bulkMode={false}
                showNearestAreaLabel={showNearestAreaLabel}
                interactionLabel={`Visa möjlig matchning för ${match.result.name}`}
                onSelect={() => onSelect(match.result.externalId)}
                footer={
                  <div className="space-y-2">
                    <span className="block text-[11px] text-muted-foreground">
                      Matchar {match.place.name}: {MANUAL_SOURCE_MATCH_REASON_LABEL[match.reason]}
                    </span>
                    {statusFooter}
                  </div>
                }
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 w-full sm:w-auto"
                    disabled={disabled}
                    onClick={() => onLinkSource(match)}
                  >
                    <Link2 className="h-4 w-4" /> Granska matchning
                  </Button>
                }
              />
            );
          })}
        </section>
      ) : null}

      <section className="space-y-2">
        {available.length > 0 ? (
          orderedAvailable.flatMap((result, index) => {
            const bulkSelected = selectedResultIds.has(result.externalId);
            const rowReadOnly = readOnly;
            const bulkEligible =
              result.provider !== "openstreetmap" && canBulkAddSuggestion(result);
            const reviewLabel = needsPlaceComparison(result)
              ? "Granska matchning"
              : result.canonical?.groupStatus === "archived"
                ? "Återställ"
                : null;
            const signal = signalFor(result);
            const previous = orderedAvailable.slice(0, index);
            const firstNearby =
              result.searchAreaGroup === "nearby" &&
              !previous.some((row) => row.searchAreaGroup === "nearby");
            const firstFar =
              result.searchAreaGroup === "name-outside" &&
              !previous.some((row) => row.searchAreaGroup === "name-outside");
            return [
              ...(firstNearby
                ? [
                    <h4 key="nearby-heading" className="pt-2 text-sm font-medium">
                      Nära ditt sökområde
                    </h4>,
                  ]
                : []),
              ...(firstFar
                ? [
                    <h4 key="name-outside-heading" className="pt-2 text-sm font-medium">
                      Namnträffar utanför sökområdet
                    </h4>,
                  ]
                : []),
              <SuggestionRow
                key={result.externalId}
                result={result}
                signal={signal}
                selected={!bulkMode && selectedId === result.externalId}
                bulkSelected={bulkSelected}
                bulkMode={!rowReadOnly && bulkMode && bulkEligible}
                showNearestAreaLabel={showNearestAreaLabel}
                disabled={!rowReadOnly && disabled}
                interactionLabel={
                  bulkMode
                    ? `${bulkSelected ? "Avmarkera" : "Välj"} ${result.name} för att lägga till flera`
                    : `Visa information om ${result.name}`
                }
                onSelect={() => {
                  onSelect(result.externalId);
                  if (rowReadOnly) return;
                  if (bulkMode && bulkEligible) onToggleSelected(result);
                  else onAdd(result);
                }}
                footer={statusFooterFor(result, signal)}
                action={
                  rowReadOnly ? (
                    <span className="text-[11px] text-muted-foreground">
                      Ej tilläggsbart i testet
                    </span>
                  ) : bulkMode && bulkEligible ? (
                    <label className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-muted/70">
                      <Checkbox
                        checked={bulkSelected}
                        onCheckedChange={() => onToggleSelected(result)}
                        disabled={disabled}
                        aria-label={`Välj ${result.name} för att lägga till flera`}
                      />
                    </label>
                  ) : reviewLabel ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 w-full shrink-0 sm:w-auto"
                      disabled={disabled}
                      onClick={() => onAdd(result)}
                    >
                      {reviewLabel}
                    </Button>
                  ) : undefined
                }
              />,
            ];
          })
        ) : sourceMatches.length === 0 && existing.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            Inga nya ställen i den här sökningen.
          </p>
        ) : null}
      </section>

      {pagination}

      {existing.length > 0 ? (
        <Collapsible open={existingOpen} onOpenChange={onExistingOpenChange}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-left text-sm font-medium"
            >
              <span>Redan i gruppen ({existing.length})</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform ${existingOpen ? "rotate-180" : ""}`}
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 space-y-2">
            {existing.map((result) => {
              const canonicalId =
                result.canonical?.placeId ??
                result.identity?.knownPlace?.placeId ??
                unambiguousPlaceCandidate(result)?.placeId;
              const place = result.kind
                ? places.find((p) => p.id === canonicalId)
                : matchingPlace(places, result);
              const signal = signalFor(result);
              return (
                <SuggestionRow
                  key={result.externalId}
                  result={result}
                  signal={signal}
                  selected={selectedId === result.externalId}
                  bulkSelected={false}
                  bulkMode={false}
                  showNearestAreaLabel={showNearestAreaLabel}
                  onSelect={() => onSelect(result.externalId)}
                  footer={statusFooterFor(result, signal)}
                  action={
                    place ? (
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="min-h-11 w-full sm:w-auto"
                      >
                        <Link to="/matstallen/$placeId" params={{ placeId: place.id }}>
                          Öppna
                        </Link>
                      </Button>
                    ) : (
                      <span className="flex min-h-11 items-center gap-1.5 text-xs text-muted-foreground">
                        <Check className="h-4 w-4" /> Tillagd
                      </span>
                    )
                  }
                />
              );
            })}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}

/** Explain weaker relevance, not the technical data source or a menu claim. */
export function searchResultAssociationHint(result: PlaceSuggestion): string | undefined {
  return result.searchEvidence?.kind === "association" ? "Kan passa din sökning" : undefined;
}

function searchAreaContextFor(result: PlaceSuggestion): string {
  const label = result.nearestAreaLabel?.trim();
  if (!label) return "";

  const alreadyShown = [result.area, result.city].some(
    (value) => value?.trim().localeCompare(label, "sv-SE", { sensitivity: "base" }) === 0,
  );
  return alreadyShown ? "" : label;
}

export function resultLocationContextFor(
  result: PlaceSuggestion,
  showNearestAreaLabel: boolean,
): string {
  const location = [result.area?.trim(), result.city?.trim()].filter(Boolean).join(" · ");
  if (result.distanceKm == null) {
    return [location, searchAreaContextFor(result)].filter(Boolean).join(" · ");
  }

  const distance = [location, `~${formatSearchDistanceKm(result.distanceKm)} km`]
    .filter(Boolean)
    .join(" · ");
  if (!showNearestAreaLabel) return distance;

  const label = result.nearestAreaLabel?.trim();
  if (!label) return distance;

  const alreadyShown = [result.area, result.city].some(
    (value) => value?.trim().localeCompare(label, "sv-SE", { sensitivity: "base" }) === 0,
  );
  return alreadyShown ? distance : `${distance} · närmast ${label}`;
}

function SuggestionRow({
  result,
  signal,
  selected,
  bulkSelected,
  bulkMode,
  showNearestAreaLabel,
  interactionLabel,
  onSelect,
  action,
  footer,
  disabled,
}: {
  result: PlaceSuggestion;
  signal?: PlaceDataSignal;
  selected: boolean;
  bulkSelected: boolean;
  bulkMode: boolean;
  showNearestAreaLabel: boolean;
  interactionLabel?: string;
  onSelect: () => void;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  disabled?: boolean;
}) {
  const location = resultLocationContextFor(result, showNearestAreaLabel);
  return (
    <div
      className={`relative flex min-w-0 flex-col gap-2 rounded-xl border bg-card px-3 py-2 sm:flex-row sm:items-center sm:p-3 ${
        selected || bulkSelected ? "border-primary/60 bg-primary/5" : "border-border/70"
      }`}
      data-bulk-selected={bulkSelected}
      data-closure-status={signal?.closureStatus ?? "none"}
    >
      <button
        type="button"
        className={`flex min-h-11 min-w-0 flex-1 items-start gap-2.5 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 ${bulkMode ? "pr-12" : ""}`}
        onClick={onSelect}
        disabled={disabled}
        aria-label={interactionLabel}
        aria-pressed={bulkMode ? bulkSelected : selected}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-xl sm:h-10 sm:w-10">
          {resolvePlaceSymbol({ category: result.category, cuisines: result.cuisines })}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium leading-snug">{result.name}</span>
          <span className="block break-words text-xs leading-snug text-muted-foreground">
            {CATEGORY_LABEL[result.category]}
            {result.cuisines?.length ? ` · ${result.cuisines.join(", ")}` : ""}
          </span>
          {result.kind === "canonical" ? (
            <span className="block text-[11px] text-muted-foreground">Förslag från Matrundan</span>
          ) : null}
          {location ? (
            <span className="block break-words text-xs leading-snug text-muted-foreground">
              {location}
            </span>
          ) : null}
          {result.address ? (
            <span className="block break-words text-xs leading-snug text-muted-foreground">
              {result.address}
            </span>
          ) : null}
          {footer ? <span className="mt-2 block break-words">{footer}</span> : null}
        </span>
        {!action ? (
          <ChevronRight
            className="h-4 w-4 shrink-0 self-center text-muted-foreground"
            aria-hidden="true"
          />
        ) : null}
      </button>
      {action ? (
        <div className={bulkMode ? "absolute right-2 top-2" : "shrink-0"}>{action}</div>
      ) : null}
    </div>
  );
}
