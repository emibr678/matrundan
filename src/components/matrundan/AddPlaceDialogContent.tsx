import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { unambiguousPlaceCandidate, type PlaceResolution } from "@/lib/matrundan/place-discovery";
import { ArrowLeft, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AddPlaceResultDialogs } from "./AddPlaceResultDialogs";
import { ManualAddPlaceForm, type ManualAddPlaceSnapshot } from "./ManualAddPlaceForm";
import {
  PlaceDiscovery,
  type PlaceDiscoveryMobileMode,
  type PlaceDiscoverySnapshot,
} from "./PlaceDiscovery";
import type { SourceMatchResult } from "./SearchResultSections";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { emojiForCategory, matchingPlace, providerMessage } from "@/lib/matrundan/add-place-utils";
import { resolvePlaceNameHint, type PlaceNameHint } from "@/lib/matrundan/geoapify.functions";
import { hasActiveProviderSource } from "@/lib/matrundan/manual-place-source-linking";
import {
  completedBulkExternalIds,
  remainingBulkSelections,
  successfulBulkPlaceCount,
  toProviderPlaceBatchInput,
  toggleBulkPlaceSelection,
  type BulkPlaceAddItemResult,
  type BulkPlaceAddResult,
} from "@/lib/matrundan/bulk-place-add";
import {
  hiddenPlaceRecordKey,
  hiddenPlaceSuggestionKey,
  listDemoHiddenPlaceSuggestions,
  listGroupHiddenPlaceSuggestions,
} from "@/lib/matrundan/hidden-place-suggestions";
import {
  linkLiveProviderSourceToManualPlace,
  linkLocalManualSource,
} from "@/lib/matrundan/manual-place-source-links";
import { liveCreateOrLinkProviderPlacesBatch } from "@/lib/matrundan/live-mutations";
import type { PlaceSuggestion } from "@/lib/matrundan/places-provider";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";

type AddPlaceView = "search" | "fallback";

function comparisonLocation(place?: { address: string; city: string }): string {
  if (!place) return "";
  const addressCity = place.address.split(",").at(-1)?.trim().toLocaleLowerCase("sv-SE");
  return addressCity === place.city.trim().toLocaleLowerCase("sv-SE")
    ? place.address
    : [place.address, place.city].filter(Boolean).join(", ");
}

export function AddPlaceDialogContent({
  open,
  onOpenChange,
  initialQuery = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuery?: string;
}) {
  const { state, addPlace } = useStore();
  const navigate = useNavigate();
  const { mode, activeGroupId, exampleMode } = useSession();
  const [manualSnapshot, setManualSnapshot] = React.useState<ManualAddPlaceSnapshot | null>(null);
  const [manualInitialName, setManualInitialName] = React.useState("");
  const [view, setView] = React.useState<AddPlaceView>("search");
  const [mobileMode, setMobileMode] = React.useState<PlaceDiscoveryMobileMode>("browse");
  const [pending, setPending] = React.useState<PlaceSuggestion | null>(null);
  const [pendingNameHint, setPendingNameHint] = React.useState<{
    hint: PlaceNameHint;
    error: string | null;
  } | null>(null);
  const nameHintAttemptRef = React.useRef(0);
  const nameHintHiddenKeysRef = React.useRef<Set<string>>(new Set());
  const [pendingSourceMatch, setPendingSourceMatch] = React.useState<SourceMatchResult | null>(
    null,
  );
  const [addedResultIds, setAddedResultIds] = React.useState<Set<string>>(() => new Set());
  const [selectedResults, setSelectedResults] = React.useState<PlaceSuggestion[]>([]);
  const [discoverySnapshot, setDiscoverySnapshot] = React.useState<PlaceDiscoverySnapshot | null>(
    null,
  );
  const [resolutions, setResolutions] = React.useState<Record<string, PlaceResolution>>({});
  const currentScopeRef = React.useRef({ groupId: activeGroupId, mode });
  currentScopeRef.current = { groupId: activeGroupId, mode };
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [sourceLinkBusy, setSourceLinkBusy] = React.useState(false);
  const searchDialogRef = React.useRef<HTMLDivElement | null>(null);
  const searchScrollTopRef = React.useRef(0);
  const browseScrollTopRef = React.useRef(0);
  const returningToSearchRef = React.useRef(false);
  const manualTransitionRef = React.useRef<AddPlaceView | null>(null);
  const manualBackRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const removeHiddenSelections = () => {
      const groupId = mode === "live" ? activeGroupId : state.group.id;
      if (!groupId) return;

      void Promise.resolve(
        mode === "live"
          ? listGroupHiddenPlaceSuggestions(groupId)
          : listDemoHiddenPlaceSuggestions(groupId),
      )
        .then((rows) => {
          const hiddenKeys = new Set(rows.map(hiddenPlaceRecordKey));
          setSelectedResults((current) =>
            current.filter((result) => !hiddenKeys.has(hiddenPlaceSuggestionKey(result))),
          );
        })
        .catch((error) => {
          console.warn("[Matrundan] kunde inte rensa dolda bulkval:", error);
        });
    };

    window.addEventListener("matrundan:hidden-place-suggestions-changed", removeHiddenSelections);
    return () =>
      window.removeEventListener(
        "matrundan:hidden-place-suggestions-changed",
        removeHiddenSelections,
      );
  }, [activeGroupId, mode, state.group.id]);

  function changeMobileMode(next: PlaceDiscoveryMobileMode) {
    if (next === mobileMode) return;
    if (mobileMode === "browse" && next !== "browse") {
      browseScrollTopRef.current = searchDialogRef.current?.scrollTop ?? 0;
    }
    setMobileMode(next);
  }

  React.useEffect(() => {
    nameHintAttemptRef.current += 1;
    setPendingNameHint(null);
    setPending(null);
    setPendingSourceMatch(null);
    setSelectedResults([]);
    setAddedResultIds(new Set());
    setDiscoverySnapshot(null);
    setResolutions({});
    setManualSnapshot(null);
    setManualInitialName("");
    setView("search");
    setMobileMode("browse");
    manualTransitionRef.current = null;
  }, [activeGroupId, mode]);

  function handleOpenChange(nextOpen: boolean, closeDetails = false) {
    if (!nextOpen && (bulkBusy || sourceLinkBusy)) return;
    if (
      !nextOpen &&
      !closeDetails &&
      (pending != null || pendingNameHint != null || pendingSourceMatch != null)
    )
      return;
    if (!nextOpen && !bulkBusy && !sourceLinkBusy) {
      nameHintAttemptRef.current += 1;
      setPendingNameHint(null);
      setPending(null);
      setPendingSourceMatch(null);
      setSelectedResults([]);
      setAddedResultIds(new Set());
      setDiscoverySnapshot(null);
      setView("search");
      setMobileMode("browse");
      searchScrollTopRef.current = 0;
      browseScrollTopRef.current = 0;
      returningToSearchRef.current = false;
      manualTransitionRef.current = null;
    }
    onOpenChange(nextOpen);
  }

  function rememberSearchPosition() {
    searchScrollTopRef.current = searchDialogRef.current?.scrollTop ?? 0;
    returningToSearchRef.current = true;
  }

  function openManualAdd(name: string) {
    if (mobileMode === "browse") {
      browseScrollTopRef.current = searchDialogRef.current?.scrollTop ?? 0;
    }
    setManualInitialName(name);
    manualTransitionRef.current = "fallback";
    setView("fallback");
  }

  function cancelNameHint() {
    nameHintAttemptRef.current += 1;
    setPendingNameHint(null);
  }

  async function beginNameHint(hint: PlaceNameHint, hiddenKeys: Set<string>) {
    // Only the existing, authenticated group may resolve a real provider identity.
    const groupId = mode === "live" ? activeGroupId : null;
    const request = ++nameHintAttemptRef.current;
    const scope = { ...currentScopeRef.current };
    nameHintHiddenKeysRef.current = new Set(hiddenKeys);
    rememberSearchPosition();
    setPendingNameHint({ hint, error: null });

    if (!groupId) {
      setPendingNameHint({ hint, error: "Ingen aktiv grupp att söka i." });
      return;
    }

    const stale = () =>
      request !== nameHintAttemptRef.current ||
      scope.mode !== currentScopeRef.current.mode ||
      scope.groupId !== currentScopeRef.current.groupId;

    try {
      const selected = await resolvePlaceNameHint({
        data: { groupId, placeId: hint.placeId, name: hint.name, lat: hint.lat, lng: hint.lng },
      });
      if (stale()) return;
      if (nameHintHiddenKeysRef.current.has(hiddenPlaceSuggestionKey(selected))) {
        setPendingNameHint({
          hint,
          error: "Stället är dolt för gruppen och kan inte väljas här.",
        });
        return;
      }

      const known =
        selected.canonical ?? selected.identity?.knownPlace ?? unambiguousPlaceCandidate(selected);
      const activePlace =
        state.places.find((place) => hasActiveProviderSource(place, selected)) ??
        (known ? state.places.find((place) => place.id === known.placeId) : undefined) ??
        matchingPlace(state.places, selected);
      const existingPlaceId =
        activePlace?.collectionStatus === "active"
          ? activePlace.id
          : known?.groupStatus === "active"
            ? known.placeId
            : null;
      if (existingPlaceId) {
        setPendingNameHint(null);
        void navigate({ to: "/matstallen/$placeId", params: { placeId: existingPlaceId } });
        return;
      }

      // Same result dialog stays open while its preliminary content becomes
      // the verified place. No actions are rendered before this state.
      setPending(selected);
      setPendingNameHint(null);
    } catch (error) {
      if (!stale()) setPendingNameHint({ hint, error: providerMessage(error) });
    }
  }

  function beginAdd(suggestion: PlaceSuggestion) {
    if (view === "search") setMobileMode("browse");
    rememberSearchPosition();
    setPending(suggestion);
  }

  function beginSourceMatch(match: SourceMatchResult) {
    setMobileMode("browse");
    rememberSearchPosition();
    setPendingSourceMatch(match);
  }

  function markCompleted(externalIds: string[]) {
    setAddedResultIds((current) => {
      const next = new Set(current);
      externalIds.forEach((id) => next.add(id));
      return next;
    });
  }

  function handleSingleAdded(externalId: string) {
    markCompleted([externalId]);
    setSelectedResults((current) => current.filter((result) => result.externalId !== externalId));
  }

  async function addDemoResults(items: PlaceSuggestion[]): Promise<BulkPlaceAddResult> {
    const results: BulkPlaceAddItemResult[] = [];

    for (const [index, suggestion] of items.entries()) {
      const existing = state.places.find(
        (place) =>
          place.name.trim().toLocaleLowerCase("sv") ===
            suggestion.name.trim().toLocaleLowerCase("sv") &&
          place.address.trim().toLocaleLowerCase("sv") ===
            suggestion.address.trim().toLocaleLowerCase("sv"),
      );
      try {
        const added = await addPlace({
          name: suggestion.name,
          category: suggestion.category,
          cuisines: suggestion.cuisines ?? [],
          occasions: [],
          address: suggestion.address,
          area: suggestion.area,
          city: suggestion.city,
          lat: suggestion.lat,
          lng: suggestion.lng,
          addedBy: state.currentUserId,
          photo: emojiForCategory(suggestion.category),
          notes: undefined,
          origin: "provider",
        });
        results.push({
          externalId: suggestion.externalId,
          name: suggestion.name,
          status: existing?.collectionStatus === "archived" ? "restored" : "added",
          placeId: added.id,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Kunde inte lägga till stället.";
        results.push({
          externalId: suggestion.externalId,
          name: suggestion.name,
          status: /redan|already|duplicate|unique/i.test(message) ? "existing" : "failed",
          message,
        });
      }
      if (index < items.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1));
      }
    }

    return {
      items: results,
      added: results.filter((item) => item.status === "added").length,
      restored: results.filter((item) => item.status === "restored").length,
      existing: results.filter((item) => item.status === "existing").length,
      failed: results.filter((item) => item.status === "failed").length,
    };
  }

  async function addSelectedResults() {
    if (bulkBusy || selectedResults.length === 0) return;
    setBulkBusy(true);
    const operationScope = currentScopeRef.current;
    try {
      if (mode === "live" && !activeGroupId) throw new Error("Ingen aktiv grupp.");
      const result =
        mode === "live"
          ? await liveCreateOrLinkProviderPlacesBatch(
              activeGroupId!,
              selectedResults.map(toProviderPlaceBatchInput),
            )
          : await addDemoResults(selectedResults);

      if (
        operationScope.groupId !== currentScopeRef.current.groupId ||
        operationScope.mode !== currentScopeRef.current.mode
      )
        return;
      setResolutions((current) => ({
        ...current,
        ...Object.fromEntries(
          result.items
            .filter((item) => item.resolution)
            .map((item) => [item.externalId, item.resolution!]),
        ),
      }));
      const completedIds = completedBulkExternalIds(result);
      markCompleted(completedIds);
      const reviewItem = result.items.find((item) => item.resolution?.status === "review_required");
      setSelectedResults((current) =>
        remainingBulkSelections(current, result).filter(
          (item) =>
            !result.items.some(
              (outcome) => outcome.externalId === item.externalId && outcome.resolution,
            ),
        ),
      );
      if (reviewItem?.resolution) {
        const selected = selectedResults.find((item) => item.externalId === reviewItem.externalId);
        if (selected) {
          const identity = {
            providerPlaceId: selected.externalId,
            providerVersion: reviewItem.resolution.providerVersion ?? "",
            knownPlace: null,
            candidates: reviewItem.resolution.candidates ?? [],
            reviewRequired: true,
            identityConflict: false,
          };
          setPending({ ...selected, ...reviewItem.resolution.provider, identity });
        }
      }

      if (mode === "live" && completedIds.length > 0) {
        window.dispatchEvent(new Event("matrundan:reload"));
      }

      const addedCount = successfulBulkPlaceCount(result);
      if (result.failed > 0) {
        toast.warning(
          `${addedCount} ${addedCount === 1 ? "ställe tillagt" : "ställen tillagda"}. ${result.failed} kunde inte läggas till.`,
          {
            description: reviewItem
              ? "Granska matchningen som öppnats innan du fortsätter."
              : "De misslyckade ställena är fortfarande valda så att du kan försöka igen.",
          },
        );
      } else if (addedCount > 0) {
        toast.success(`${addedCount} ${addedCount === 1 ? "ställe tillagt" : "ställen tillagda"}`, {
          description:
            result.existing > 0
              ? `${result.existing} fanns redan i gruppen. Uppgifter kan kompletteras löpande.`
              : "Uppgifter kan kompletteras löpande i gruppens lista.",
        });
      } else {
        toast.info("De valda ställena finns redan i gruppen.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte lägga till ställena.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmSourceLink() {
    if (!pendingSourceMatch || sourceLinkBusy) return;
    const groupId = mode === "live" ? activeGroupId : state.group.id;
    if (!groupId) {
      toast.error("Ingen aktiv grupp.");
      return;
    }

    setSourceLinkBusy(true);
    try {
      if (mode === "live") {
        await linkLiveProviderSourceToManualPlace(
          groupId,
          pendingSourceMatch.place.id,
          pendingSourceMatch.result,
        );
        window.dispatchEvent(new Event("matrundan:reload"));
      } else {
        linkLocalManualSource(
          groupId,
          pendingSourceMatch.place.id,
          pendingSourceMatch.result,
          exampleMode ? "session" : "local",
        );
      }
      markCompleted([pendingSourceMatch.result.externalId]);
      setSelectedResults((current) =>
        current.filter((result) => result.externalId !== pendingSourceMatch.result.externalId),
      );
      toast.success("Den externa källan är länkad", {
        description: `${pendingSourceMatch.place.name} behåller samma historik och gruppuppgifter.`,
      });
      setPendingSourceMatch(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Källan kunde inte länkas.");
    } finally {
      setSourceLinkBusy(false);
    }
  }

  const searchDialogOpen =
    open && pending == null && pendingNameHint == null && pendingSourceMatch == null;

  React.useLayoutEffect(() => {
    if (!searchDialogOpen || manualTransitionRef.current !== view) return;
    manualTransitionRef.current = null;
    const dialog = searchDialogRef.current;
    if (view === "fallback") {
      if (dialog) dialog.scrollTop = 0;
      manualBackRef.current?.focus({ preventScroll: true });
    } else if (mobileMode === "search") {
      dialog?.querySelector<HTMLInputElement>("#place-query")?.focus({ preventScroll: true });
    } else {
      dialog?.focus({ preventScroll: true });
    }
  }, [mobileMode, searchDialogOpen, view]);

  // Keep the active mobile editor inside the visual viewport, including with Android IME.
  React.useLayoutEffect(() => {
    if (!searchDialogOpen || view !== "search") return;
    const viewport = window.visualViewport;
    const dialog = searchDialogRef.current;
    if (!dialog) return;
    const update = () => {
      const height = Math.max(200, viewport?.height ?? window.innerHeight);
      // The visual viewport, not a device or keyboard guess, determines the compact layout.
      dialog.dataset.compactSearch = String(
        mobileMode === "search" && window.innerWidth < 1024 && height <= 480,
      );
      dialog.style.setProperty("--search-viewport-height", `${height}px`);
      dialog.style.setProperty("--search-viewport-top", `${viewport?.offsetTop ?? 0}px`);
      if (mobileMode === "search") {
        dialog.scrollTop = 0;
      } else if (document.activeElement?.id === "search-area-query") {
        const input = document.activeElement as HTMLElement;
        const visibleBottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight);
        const hiddenByKeyboard = input.getBoundingClientRect().bottom - (visibleBottom - 16);
        if (hiddenByKeyboard > 0) dialog.scrollTop += hiddenByKeyboard;
      }
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      delete dialog.dataset.compactSearch;
    };
  }, [mobileMode, searchDialogOpen, view]);

  // Keep the search field visible when the keyboard opens and restore browse position on exit.
  React.useLayoutEffect(() => {
    if (!searchDialogOpen || view !== "search" || returningToSearchRef.current) return;
    const dialog = searchDialogRef.current;
    if (!dialog) return;
    const top = mobileMode === "browse" ? browseScrollTopRef.current : 0;
    dialog.scrollTop = top;
    const frame = window.requestAnimationFrame(() => {
      dialog.scrollTop = top;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mobileMode, searchDialogOpen, view]);

  React.useLayoutEffect(() => {
    if (!searchDialogOpen || !returningToSearchRef.current) return;

    const restore = () => {
      if (searchDialogRef.current) {
        searchDialogRef.current.scrollTop = searchScrollTopRef.current;
      }
    };
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      restore();
      secondFrame = window.requestAnimationFrame(restore);
    });
    const timeout = window.setTimeout(() => {
      restore();
      returningToSearchRef.current = false;
    }, 120);

    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(timeout);
    };
  }, [searchDialogOpen]);

  return (
    <>
      <Dialog open={searchDialogOpen} onOpenChange={handleOpenChange}>
        <DialogContent
          ref={searchDialogRef}
          onEscapeKeyDown={(event) => {
            if (mobileMode === "areas" && view === "search") {
              event.preventDefault();
              if (document.activeElement?.id === "search-area-query") {
                (document.activeElement as HTMLElement).blur();
              } else {
                setMobileMode("browse");
              }
              return;
            }
            if (mobileMode === "search" && view === "search") {
              event.preventDefault();
              setMobileMode("browse");
              document.getElementById("place-query")?.blur();
              return;
            }
            // The first Escape dismisses the suggestions; a second closes the dialog.
            if (
              event.target instanceof Element &&
              event.target.closest('[role="combobox"][aria-expanded="true"]')
            ) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={(event) => {
            if (view === "search" && window.matchMedia("(max-width: 1023px)").matches) {
              event.preventDefault();
              searchDialogRef.current?.focus({ preventScroll: true });
              return;
            }
            if (!returningToSearchRef.current) return;
            event.preventDefault();
            searchDialogRef.current?.focus({ preventScroll: true });
          }}
          data-search-mode={mobileMode === "search" && view === "search" ? "expanded" : "normal"}
          data-search-shell={mobileMode === "search" && view === "search" ? "focused" : "browse"}
          className={[
            "max-h-[94dvh] w-[calc(100vw-1rem)] overflow-y-auto max-w-5xl rounded-2xl focus:outline-none sm:rounded-lg",
            view === "search"
              ? "group/search-dialog max-lg:top-[calc(var(--search-viewport-top,0px)_+_0.5rem)] max-lg:max-h-[calc(var(--search-viewport-height,100dvh)_-_1rem)] max-lg:translate-y-0 max-lg:gap-3 max-lg:duration-0 data-[compact-search=true]:flex data-[compact-search=true]:h-[calc(var(--search-viewport-height,100dvh)_-_1rem)] data-[compact-search=true]:flex-col data-[compact-search=true]:gap-1.5 data-[compact-search=true]:p-3"
              : "",
          ].join(" ")}
        >
          <DialogHeader
            className={
              view === "search"
                ? `max-lg:relative max-lg:min-h-11 max-lg:flex-row max-lg:items-center max-lg:justify-center max-lg:space-y-0 max-lg:text-center group-data-[compact-search=true]/search-dialog:shrink-0 ${mobileMode === "search" ? "max-lg:px-11" : "max-lg:px-0"}`
                : undefined
            }
          >
            {mobileMode === "search" && view === "search" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tillbaka till resultaten"
                className="min-h-11 min-w-11 max-lg:absolute max-lg:left-0 lg:hidden"
                onClick={() => {
                  setMobileMode("browse");
                  document.getElementById("place-query")?.blur();
                }}
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            ) : null}
            <DialogTitle className="font-display text-2xl group-data-[compact-search=true]/search-dialog:text-xl">
              {view === "search" ? (
                mobileMode === "search" ? (
                  <>
                    <span className="sr-only lg:not-sr-only">Lägg till matställe</span>
                    <span aria-hidden="true" className="lg:hidden">
                      Sök matställe
                    </span>
                  </>
                ) : (
                  "Lägg till matställe"
                )
              ) : (
                "Lägg till manuellt"
              )}
            </DialogTitle>
            <DialogDescription className={view === "search" ? "sr-only" : undefined}>
              {view === "search"
                ? "Sök efter ett matställe. Om du inte hittar rätt ställe kan du lägga till det som saknas."
                : "Fyll i namn och plats så att gruppen hittar rätt."}
            </DialogDescription>
          </DialogHeader>

          {view === "search" ? (
            <PlaceDiscovery
              searchOpen={searchDialogOpen}
              initialQuery={initialQuery}
              resolutions={resolutions}
              addedResultIds={addedResultIds}
              selectedResults={selectedResults}
              bulkBusy={bulkBusy || sourceLinkBusy}
              snapshot={discoverySnapshot}
              onSnapshotChange={setDiscoverySnapshot}
              mobileMode={mobileMode}
              onMobileModeChange={changeMobileMode}
              onSearchAreaCriteriaChange={() => {
                // A changed search must start at the top of the new result set.
                // Reopening the editor without changing criteria preserves the old position.
                browseScrollTopRef.current = 0;
              }}
              onToggleSelected={(suggestion) =>
                setSelectedResults((current) => toggleBulkPlaceSelection(current, suggestion))
              }
              onClearSelected={() => setSelectedResults([])}
              onAddSelected={() => void addSelectedResults()}
              onBeginAdd={beginAdd}
              onBeginNameHint={(hint, hiddenKeys) => void beginNameHint(hint, hiddenKeys)}
              onLinkSource={beginSourceMatch}
              onMissingPlace={openManualAdd}
              onClose={() => handleOpenChange(false)}
            />
          ) : (
            <>
              <Button
                ref={manualBackRef}
                type="button"
                variant="ghost"
                className="min-h-11 w-fit px-2"
                onClick={() => {
                  manualTransitionRef.current = "search";
                  setView("search");
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                Tillbaka till sök
              </Button>
              <ManualAddPlaceForm
                onClose={() => handleOpenChange(false)}
                onProviderFound={beginAdd}
                initialName={manualInitialName}
                snapshot={manualSnapshot}
                onSnapshotChange={setManualSnapshot}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
      <AddPlaceResultDialogs
        parentOpen={open}
        pending={pending}
        onPendingChange={setPending}
        pendingNameHint={pendingNameHint}
        onCancelNameHint={cancelNameHint}
        onRetryNameHint={() => {
          if (pendingNameHint) {
            void beginNameHint(pendingNameHint.hint, nameHintHiddenKeysRef.current);
          }
        }}
        onAdded={handleSingleAdded}
        onCloseAll={() => handleOpenChange(false, true)}
        parentBusy={bulkBusy || sourceLinkBusy}
      />
      <AlertDialog
        open={open && pendingSourceMatch != null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !sourceLinkBusy) setPendingSourceMatch(null);
        }}
      >
        <AlertDialogContent className="w-[calc(100vw-1rem)] rounded-2xl sm:rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Är det samma ställe?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 text-left">
              <span className="block">
                Kartträffen <strong>{pendingSourceMatch?.result.name}</strong> verkar motsvara
                <strong> {pendingSourceMatch?.place.name}</strong> som redan finns i gruppen.
              </span>
              <span className="grid gap-2 rounded-xl bg-muted/50 p-3 text-xs">
                <span>
                  <strong>Sökträff:</strong> {comparisonLocation(pendingSourceMatch?.result)}
                </span>
                <span>
                  <strong>Stället i gruppen:</strong>{" "}
                  {comparisonLocation(pendingSourceMatch?.place)}
                </span>
              </span>
              <span className="block">
                Kartinformationen kompletterar stället. Besök, omdömen och gruppuppgifter ligger
                kvar.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sourceLinkBusy}>Tillbaka</AlertDialogCancel>
            <Button
              className="h-auto min-h-11 whitespace-normal"
              disabled={sourceLinkBusy}
              onClick={() => void confirmSourceLink()}
            >
              {sourceLinkBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              Ja, använd stället som redan finns
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
