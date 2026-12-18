import * as React from "react";
import { toast } from "sonner";
import { GeoapifyLocationInput } from "@/components/matrundan/GeoapifyLocationInput";
import { GroupSymbolPicker } from "@/components/matrundan/GroupSymbolPicker";
import { SearchAreaPill } from "@/components/matrundan/SearchAreaPill";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  GROUP_DESCRIPTION_MAX_LENGTH,
  replaceGroupSearchSettings,
  updateGroupIdentity,
  type VerifiedSearchArea,
} from "@/lib/matrundan/live-admin";
import {
  isBroadAdministrativeSearchArea,
  SEARCH_RADIUS_OPTIONS,
  searchAreaMode,
} from "@/lib/matrundan/search-areas";
import { useSession } from "@/lib/matrundan/session";
import type { HomeLocation, SearchArea, SearchRadiusKm } from "@/lib/matrundan/types";

const MAX_SEARCH_AREAS = 5;

function toVerifiedAreas(areas: SearchArea[]): VerifiedSearchArea[] {
  return areas
    .filter((area) => area.provider === "geoapify")
    .map((area) => ({
      label: area.label,
      lat: area.lat,
      lng: area.lng,
      provider: "geoapify",
      placeId: area.placeId,
      searchMode: searchAreaMode(area),
      resultType: area.resultType,
    }));
}

function areasKey(areas: VerifiedSearchArea[]): string {
  return JSON.stringify(
    areas.map(({ label, lat, lng, provider, placeId, searchMode, resultType }) => ({
      label,
      lat,
      lng,
      provider,
      placeId,
      searchMode: searchMode === "boundary" ? "boundary" : "point",
      resultType: resultType ?? null,
    })),
  );
}

export function GroupBasicsSettingsSection({
  groupId,
  initialName,
  initialEmoji,
  onDirtyChange,
}: {
  groupId: string;
  initialName: string;
  initialEmoji: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { refreshGroups, userGroups } = useSession();
  const initialDescription = userGroups.find((group) => group.id === groupId)?.description ?? "";
  const [name, setName] = React.useState(initialName);
  const [emoji, setEmoji] = React.useState(initialEmoji);
  const [description, setDescription] = React.useState(initialDescription);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(() => ({
    name: initialName.trim(),
    emoji: initialEmoji,
    description: initialDescription.trim(),
  }));

  const normalizedDescription = description.trim();
  const dirty =
    name.trim() !== saved.name ||
    emoji !== saved.emoji ||
    normalizedDescription !== saved.description;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  async function save() {
    const normalizedName = name.trim();
    if (normalizedName.length < 2) {
      toast.error("Gruppnamnet måste vara minst två tecken.");
      return;
    }
    if (normalizedDescription.length > GROUP_DESCRIPTION_MAX_LENGTH) {
      toast.error(`Gruppbeskrivningen får vara högst ${GROUP_DESCRIPTION_MAX_LENGTH} tecken.`);
      return;
    }

    setBusy(true);
    try {
      await updateGroupIdentity(groupId, {
        name: normalizedName,
        emoji,
        description: normalizedDescription || null,
      });
      await refreshGroups();
      setName(normalizedName);
      setDescription(normalizedDescription);
      setSaved({ name: normalizedName, emoji, description: normalizedDescription });
      window.dispatchEvent(new CustomEvent("matrundan:reload"));
      toast.success("Gruppuppgifterna är uppdaterade.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara gruppuppgifterna.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4 rounded-2xl border-border/70 p-4">
      <div className="space-y-1.5">
        <Label htmlFor="gs-name">Namn</Label>
        <Input id="gs-name" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gs-description">Kort beskrivning (valfritt)</Label>
        <Textarea
          id="gs-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
          rows={3}
          placeholder="t.ex. Vi utforskar matställen nära där vi bor."
          className="resize-none"
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          En kort mening om gruppens gemensamma matresa. {description.length} av{" "}
          {GROUP_DESCRIPTION_MAX_LENGTH} tecken.
        </p>
      </div>
      <GroupSymbolPicker value={emoji} onChange={setEmoji} legacySymbol={saved.emoji} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {dirty ? "Osparade ändringar" : "Alla ändringar är sparade"}
        </span>
        <Button onClick={() => void save()} disabled={busy || !dirty} className="min-h-11">
          {busy ? "Sparar…" : "Spara ändringar"}
        </Button>
      </div>
    </Card>
  );
}

export function GroupSearchAreasSettingsSection({
  groupId,
  initialSearchAreas,
  initialRadius,
  initialHome,
  onDirtyChange,
}: {
  groupId: string;
  initialSearchAreas: SearchArea[];
  initialRadius: SearchRadiusKm;
  initialHome: HomeLocation | null;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const initialAreas = React.useMemo(
    () => toVerifiedAreas(initialSearchAreas),
    [initialSearchAreas],
  );
  const [areas, setAreas] = React.useState<VerifiedSearchArea[]>(initialAreas);
  const [radius, setRadius] = React.useState<SearchRadiusKm>(initialRadius);
  const [locationText, setLocationText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(() => ({
    areas: areasKey(initialAreas),
    ids: initialAreas.map((a) => a.placeId),
    radius: initialRadius,
  }));
  const { refreshGroups } = useSession();

  const dirty = areasKey(areas) !== saved.areas || radius !== saved.radius;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const atAreaLimit = areas.length >= MAX_SEARCH_AREAS;
  const broadLegacyPoints = areas.filter(
    (area) =>
      area.searchMode !== "boundary" &&
      isBroadAdministrativeSearchArea(area.resultType, area.label),
  );
  const boundaryCount = areas.filter((area) => area.searchMode === "boundary").length;
  const legacyOnly = areas.length === 0 && !!initialHome && !initialHome.verified;

  function addArea(value: VerifiedSearchArea) {
    if (areas.some((area) => area.placeId === value.placeId)) {
      toast.info("Det området finns redan i gruppen.");
      setLocationText("");
      return;
    }
    if (atAreaLimit) {
      toast.error("En grupp kan ha högst fem sökområden.");
      return;
    }
    setAreas((current) => [...current, value]);
    setLocationText("");
  }

  async function save() {
    setBusy(true);
    try {
      await replaceGroupSearchSettings(groupId, areas, radius, saved.ids, saved.radius);
      await refreshGroups();
      setSaved({ areas: areasKey(areas), radius, ids: areas.map((a) => a.placeId) });
      window.dispatchEvent(new CustomEvent("matrundan:reload"));
      toast.success("Sökområdena är uppdaterade.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara sökområdena.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4 rounded-2xl border-border/70 p-4">
      <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/20 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Vanliga sökområden</div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              Alla är valda när sökningen öppnas och kan avmarkeras tillfälligt.
            </p>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {areas.length} av {MAX_SEARCH_AREAS}
          </span>
        </div>

        {areas.length > 0 ? (
          <div
            className="flex min-w-0 flex-wrap gap-1.5"
            role="list"
            aria-label="Sparade sökområden"
          >
            {areas.map((area) => (
              <SearchAreaPill
                key={`${area.provider}:${area.placeId}`}
                area={area}
                onRemove={() =>
                  setAreas((current) => current.filter((item) => item.placeId !== area.placeId))
                }
                removeAriaLabel={`Ta bort ${area.label} från gruppens sökområden`}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-2.5 text-xs text-muted-foreground">
            Inga vanliga sökområden ännu. Ni kan fortfarande välja ett område direkt i sökningen.
          </p>
        )}

        {boundaryCount > 0 ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {boundaryCount === 1 ? "Ett område söks" : `${boundaryCount} områden söks`} inom sin
            verifierade geografiska gräns.
          </p>
        ) : null}

        {atAreaLimit ? (
          <p className="text-[11px] text-muted-foreground">
            Fem områden är valda. Ta bort ett för att lägga till ett annat.
          </p>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="gs-add-area" className="text-xs">
              Lägg till område
            </Label>
            <GeoapifyLocationInput
              id="gs-add-area"
              value={locationText}
              onChange={setLocationText}
              onSelect={addArea}
              placeholder="Sök kommun, ort, stadsdel eller adress"
              disabled={busy}
              allowBoundaryAreas
            />
          </div>
        )}

        {broadLegacyPoints.length > 0 ? (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
            Ett äldre brett val behåller sitt tidigare punktbeteende. Ta bort och välj området igen
            om ni vill använda dess verifierade geografiska gräns.
          </p>
        ) : null}
        {legacyOnly ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Gruppen har ett äldre område ({initialHome?.label}). Välj det igen från listan.
          </p>
        ) : null}

        <div className="space-y-1">
          <Label htmlFor="gs-radius" className="text-xs">
            Avstånd runt adresser och platser
          </Label>
          <Select
            value={String(radius)}
            onValueChange={(value) => setRadius(Number(value) as SearchRadiusKm)}
            disabled={busy}
          >
            <SelectTrigger id="gs-radius" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEARCH_RADIUS_OPTIONS.map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {value === 50 ? "Större avstånd · inom 50 km" : `Inom ${value} km`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Gäller punktbaserade val som adresser. Boundaryområden söks inom sin egen gräns.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {dirty ? "Osparade ändringar" : "Alla ändringar är sparade"}
        </span>
        <Button onClick={() => void save()} disabled={busy || !dirty} className="min-h-11">
          {busy ? "Sparar…" : "Spara ändringar"}
        </Button>
      </div>
    </Card>
  );
}

export function GroupSearchSettingsSection({
  groupId,
  initialName,
  initialEmoji,
  initialSearchAreas,
  initialRadius,
  initialHome,
  onDirtyChange,
}: {
  groupId: string;
  initialName: string;
  initialEmoji: string;
  initialSearchAreas: SearchArea[];
  initialRadius: SearchRadiusKm;
  initialHome: HomeLocation | null;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [basicsDirty, setBasicsDirty] = React.useState(false);
  const [searchDirty, setSearchDirty] = React.useState(false);

  React.useEffect(() => {
    onDirtyChange?.(basicsDirty || searchDirty);
  }, [basicsDirty, onDirtyChange, searchDirty]);

  return (
    <div className="space-y-5">
      <GroupBasicsSettingsSection
        groupId={groupId}
        initialName={initialName}
        initialEmoji={initialEmoji}
        onDirtyChange={setBasicsDirty}
      />
      <GroupSearchAreasSettingsSection
        groupId={groupId}
        initialSearchAreas={initialSearchAreas}
        initialRadius={initialRadius}
        initialHome={initialHome}
        onDirtyChange={setSearchDirty}
      />
    </div>
  );
}
