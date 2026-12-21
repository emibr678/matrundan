import * as React from "react";
import { Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FoodTagMultiSelect } from "@/components/matrundan/FoodTagMultiSelect";
import { OccasionPicker } from "@/components/matrundan/OccasionPicker";
import { PlaceSymbolPicker } from "@/components/matrundan/PlaceSymbolPicker";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { normalizeFoodTags } from "@/lib/matrundan/food-tags";
import { resolvePlaceSymbol } from "@/lib/matrundan/place-symbol";
import { usePlaceAdminAccess } from "@/lib/matrundan/use-place-admin-access";
import { useStore } from "@/lib/matrundan/store";
import {
  CATEGORY_LABEL,
  type Occasion,
  type Place,
  type PlaceCategory,
} from "@/lib/matrundan/types";

const CATEGORIES = Object.keys(CATEGORY_LABEL) as PlaceCategory[];

function sameFoodTags(left: string[], right: string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function PlaceAdminDialog({
  place,
  trigger,
}: {
  place: Place;
  /** Egen knapp; den får alltid dialogens tillgängliga namn. */
  trigger?: React.ReactElement;
}) {
  const { canOpen, canAdmin } = usePlaceAdminAccess(place);
  const { state, submitting, archivePlace, restorePlace, updatePlaceMetadata, visitsFor } =
    useStore();
  const placeRemoved = place.collectionStatus === "archived";
  const [symbolPickerOpen, setSymbolPickerOpen] = React.useState(false);
  const hasVisits = visitsFor(place.id).length > 0;
  const baseCuisines = normalizeFoodTags(place.canonicalCuisines ?? place.cuisines);
  const [open, setOpen] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [category, setCategory] = React.useState<PlaceCategory>(place.category);
  const [cuisines, setCuisines] = React.useState<string[]>(place.cuisines);
  const [occasions, setOccasions] = React.useState<Occasion[]>(place.occasions);
  const [symbolOverride, setSymbolOverride] = React.useState<string | null>(
    place.symbolOverride ?? null,
  );
  const [notes, setNotes] = React.useState(place.notes ?? "");

  React.useEffect(() => {
    if (!open) return;
    setCategory(place.category);
    setCuisines(place.cuisines);
    setOccasions(place.occasions);
    setSymbolOverride(place.symbolOverride ?? null);
    setNotes(place.notes ?? "");
    setSymbolPickerOpen(false);
  }, [open, place]);

  if (!canOpen) return null;

  async function save() {
    try {
      const normalizedCuisines = normalizeFoodTags(cuisines);
      await updatePlaceMetadata(place.id, {
        categoryOverride:
          category === (place.canonicalCategory ?? place.category) ? null : category,
        cuisinesOverride: sameFoodTags(normalizedCuisines, baseCuisines)
          ? null
          : normalizedCuisines,
        symbolOverride,
        occasions,
        notes: notes.trim() || null,
      });
      toast.success("Gruppens uppgifter om stället är uppdaterade.");
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara.");
    }
  }

  async function changeCollectionState(action: "remove" | "restore") {
    if (!canAdmin) return;
    try {
      if (action === "remove") await archivePlace(place.id);
      else await restorePlace(place.id);
      toast.success(
        action === "remove"
          ? "Matstället är borttaget från gruppens lista."
          : "Matstället är tillbaka i gruppens lista.",
      );
      setConfirmRemove(false);
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera stället.");
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild aria-label="Ändra gruppens uppgifter om stället">
          {trigger ?? (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 shrink-0 rounded-full px-3 text-muted-foreground hover:text-foreground"
            >
              <Pencil className="h-4 w-4" />
              Ändra
            </Button>
          )}
        </DialogTrigger>
        {/* Rubrik och knappar ligger fast; bara fälten scrollar. dvh följer den
            synliga ytan i mobilwebbläsare så att toppen inte hamnar under adressfältet. */}
        <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b border-border/60 px-5 pb-3 pr-12 pt-5 text-left">
            <DialogTitle>Ändra gruppens uppgifter om stället</DialogTitle>
            <DialogDescription>Ändringarna gäller bara i {state.group.name}.</DialogDescription>
          </DialogHeader>

          <div className="min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <FoodTagMultiSelect
              id="place-food-tags"
              value={cuisines}
              onChange={setCuisines}
              disabled={submitting}
              label="Kök och inriktning"
            />

            <OccasionPicker
              id="place-admin-occasions"
              value={occasions}
              onChange={setOccasions}
              disabled={submitting}
            />

            <div className="space-y-1.5">
              <Label htmlFor="place-group-note">Gruppens anteckning</Label>
              <Textarea
                id="place-group-note"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={3}
                placeholder="En privat anteckning för gruppen…"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="place-admin-category">Typ av ställe</Label>
              <Select
                value={category}
                onValueChange={(value) => setCategory(value as PlaceCategory)}
              >
                <SelectTrigger id="place-admin-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {CATEGORY_LABEL[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary text-xl"
                  >
                    {resolvePlaceSymbol({ ...place, category, cuisines, symbolOverride })}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium leading-none">Symbol</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {symbolOverride ? "Vald för gruppen" : "Automatisk"}
                    </span>
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 shrink-0"
                  aria-expanded={symbolPickerOpen}
                  onClick={() => setSymbolPickerOpen((value) => !value)}
                >
                  {symbolPickerOpen ? "Klar" : "Byt symbol"}
                </Button>
              </div>
              {symbolPickerOpen ? (
                <PlaceSymbolPicker
                  source={{ ...place, category, cuisines }}
                  value={symbolOverride}
                  onChange={setSymbolOverride}
                  disabled={submitting}
                />
              ) : null}
            </div>

            {canAdmin ? (
              <section
                aria-labelledby="place-admin-collection"
                className="border-t border-border/60 pt-4"
              >
                <h3 id="place-admin-collection" className="font-sans text-sm font-medium">
                  {placeRemoved ? "Inte längre i gruppens lista" : "I gruppens lista"}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {placeRemoved
                    ? "Tidigare besök och omdömen finns kvar i historiken. Lägg tillbaka stället för nya besök och planering."
                    : "Du kan ta bort stället från gruppens lista utan att radera tidigare besök eller omdömen."}
                </p>
                {placeRemoved ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 min-h-11 w-full"
                    disabled={submitting}
                    onClick={() => void changeCollectionState("restore")}
                  >
                    <RotateCcw className="h-4 w-4" /> Lägg tillbaka i gruppen
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="-ml-3 mt-1 min-h-11 text-destructive hover:text-destructive"
                    disabled={submitting}
                    onClick={() => setConfirmRemove(true)}
                  >
                    <Trash2 className="h-4 w-4" /> Ta bort från gruppen
                  </Button>
                )}
              </section>
            ) : null}
          </div>

          <DialogFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/60 px-5 py-3 sm:flex-row">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Avbryt
            </Button>
            <Button disabled={submitting} onClick={() => void save()}>
              Spara ändringar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canAdmin ? (
        <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
          <AlertDialogContent className="w-[calc(100vw-1rem)] sm:max-w-lg">
            <AlertDialogHeader>
              <AlertDialogTitle>Ta bort {place.name} från gruppen?</AlertDialogTitle>
              <AlertDialogDescription>
                {hasVisits
                  ? "Stället tas bort från gruppens lista. Tidigare besök och omdömen finns kvar i historiken, och du kan lägga till stället igen senare."
                  : "Stället tas bort från gruppens lista. Du kan lägga till det igen senare."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Avbryt</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void changeCollectionState("remove")}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Ta bort från gruppen
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  );
}
