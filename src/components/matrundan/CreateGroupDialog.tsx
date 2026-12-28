import * as React from "react";
import { toast } from "sonner";
import { GeoapifyLocationInput } from "@/components/matrundan/GeoapifyLocationInput";
import { Button } from "@/components/ui/button";
import { GroupSymbolPicker } from "@/components/matrundan/GroupSymbolPicker";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  createGroupWithOwner,
  GROUP_DESCRIPTION_MAX_LENGTH,
  type VerifiedSearchArea,
} from "@/lib/matrundan/live-admin";
import { SEARCH_RADIUS_OPTIONS } from "@/lib/matrundan/search-areas";
import { useSession } from "@/lib/matrundan/session";
import type { SearchRadiusKm } from "@/lib/matrundan/types";

export function CreateGroupDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { refreshGroups, selectGroup } = useSession();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [emoji, setEmoji] = React.useState("🍽️");
  const [locationText, setLocationText] = React.useState("");
  const [verified, setVerified] = React.useState<VerifiedSearchArea | null>(null);
  const [radius, setRadius] = React.useState<SearchRadiusKm>(1);
  const [busy, setBusy] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);

  const locHasText = locationText.trim().length > 0;
  const locMatchesVerified = !!verified && locationText.trim() === verified.label.trim();
  const locInvalid = locHasText && !locMatchesVerified;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return toast.error("Ge din grupp ett namn.");
    if (locInvalid) {
      toast.error("Välj sökområdet från listan eller lämna fältet tomt.");
      return;
    }
    setBusy(true);
    try {
      const gid = await createGroupWithOwner(
        name.trim(),
        emoji,
        description.trim() || null,
        locMatchesVerified && verified ? [verified] : [],
        locMatchesVerified && verified?.searchMode !== "boundary" ? radius : 1,
      );
      await refreshGroups();
      if (gid) selectGroup(gid);
      toast.success("Gruppen är skapad!");
      onOpenChange(false);
      setName("");
      setDescription("");
      setLocationText("");
      setVerified(null);
      setRadius(1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte skapa gruppen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // Namnet är det man kom för att skriva.
          event.preventDefault();
          nameRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Skapa ny grupp</DialogTitle>
          <DialogDescription>
            Varje grupp har sina egna ställen och besök. Du blir automatiskt ägare och kan bjuda in
            fler efteråt.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cg-name">Gruppens namn</Label>
              <Input
                id="cg-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                ref={nameRef}
                placeholder="t.ex. Fredagsgänget"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cg-description">Kort beskrivning (valfritt)</Label>
              <Textarea
                id="cg-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
                rows={3}
                placeholder="t.ex. Vi utforskar matställen nära där vi bor."
                className="resize-none"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                En mening om vad ni vill upptäcka tillsammans. Samma personer kan ha flera grupper
                med olika syften.
              </p>
            </div>
            <GroupSymbolPicker value={emoji} onChange={setEmoji} />
            <div className="space-y-1.5">
              <Label htmlFor="cg-loc">Första sökområdet (valfritt)</Label>
              <GeoapifyLocationInput
                id="cg-loc"
                value={locationText}
                onChange={(text) => {
                  setLocationText(text);
                  if (verified && text !== verified.label) setVerified(null);
                }}
                onSelect={(value) => {
                  setVerified({
                    label: value.label,
                    lat: value.lat,
                    lng: value.lng,
                    provider: "geoapify",
                    placeId: value.placeId,
                    searchMode: value.searchMode ?? "point",
                    resultType: value.resultType,
                  });
                  setLocationText(value.label);
                }}
                onClearVerified={() => setVerified(null)}
                placeholder="t.ex. Värmdö kommun eller Gamla Enskede"
                allowBoundaryAreas
              />
              {locInvalid ? (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Välj sökområdet från listan eller lämna fältet tomt.
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {verified
                  ? verified.searchMode === "boundary"
                    ? "Ni söker i hela området."
                    : "Platsen och avståndet blir förvalda för gruppen."
                  : "Ni kan också välja och spara ett område när ni söker efter matställen."}
              </p>
            </div>
            {verified && verified.searchMode !== "boundary" ? (
              <div className="space-y-1.5">
                <Label htmlFor="cg-radius">Sökradie</Label>
                <Select
                  value={String(radius)}
                  onValueChange={(value) => setRadius(Number(value) as SearchRadiusKm)}
                >
                  <SelectTrigger id="cg-radius" className="min-h-11">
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
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Avbryt
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Skapar…" : "Skapa grupp"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
