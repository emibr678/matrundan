import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { rpcClient } from "./rpc-client";
import type { AppState, Role, Visit, VisitPhoto } from "./types";

export const VISIT_PHOTO_BUCKET = "visit-photos";
export const VISIT_PHOTO_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const VISIT_PHOTO_MAX_EDGE = 2048;
export const VISIT_PHOTO_TARGET_BYTES = 350 * 1024;
export const VISIT_PHOTO_MAX_STORED_BYTES = 1_500_000;

export interface PreparedVisitPhoto {
  blob: Blob;
  mimeType: "image/jpeg";
  byteSize: number;
  width: number;
  height: number;
}

function isGroupAdmin(role: Role | null | undefined) {
  return role === "ägare" || role === "admin";
}

export function getVisitPhotos(visit: Pick<Visit, "photos" | "photo">): VisitPhoto[] {
  const photos = visit.photos?.length ? visit.photos : visit.photo ? [visit.photo] : [];
  return [...photos].sort((a, b) => {
    const aCreated = a.createdAt ?? a.updatedAt;
    const bCreated = b.createdAt ?? b.updatedAt;
    return aCreated.localeCompare(bCreated) || a.uploadedBy.localeCompare(b.uploadedBy);
  });
}

export function getOwnVisitPhotos(visit: Pick<Visit, "photos" | "photo">, userId: string) {
  return getVisitPhotos(visit).filter((photo) => photo.uploadedBy === userId);
}

// Demo fixtures from earlier versions have no revision.
export function photoKey(photo: VisitPhoto) {
  return (
    photo.revision ??
    photo.deliveryToken ??
    photo.storagePath ??
    [photo.uploadedBy, photo.updatedAt, photo.url].join(":")
  );
}

export function getOwnVisitPhoto(
  visit: Pick<Visit, "photos" | "photo">,
  currentUserId: string,
): VisitPhoto | undefined {
  return getVisitPhotos(visit).find((photo) => photo.uploadedBy === currentUserId);
}

export function representativeVisitPhoto(
  visit: Pick<Visit, "photos" | "photo">,
): VisitPhoto | null {
  return getVisitPhotos(visit)[0] ?? null;
}

export function applyPreparedVisitPhotoToDemoState(
  state: AppState,
  visitId: string,
  prepared: PreparedVisitPhoto,
  url: string,
  updatedAt = new Date().toISOString(),
  replace?: string,
  revision = crypto.randomUUID(),
): AppState {
  const visit = state.visits.find((item) => item.id === visitId);
  if (!visit) throw new Error("Besöket finns inte.");

  const role = state.members.find((member) => member.id === state.currentUserId)?.role;
  if (
    !canAddOrReplaceVisitPhoto(
      visit,
      state.currentUserId,
      role,
      state.group.lifecycleStatus === "archived",
    )
  ) {
    throw new Error("Endast faktiska deltagare kan lägga till en bild.");
  }

  const own = getOwnVisitPhotos(visit, state.currentUserId);
  const ownPhoto = own.find((photo) => photoKey(photo) === replace);
  if (replace && !ownPhoto) throw new Error("Bilden finns inte längre.");
  if (!replace && own.length >= 3) throw new Error("Du har redan tre bilder.");
  const nextPhoto: VisitPhoto = {
    url,
    revision,
    uploadedBy: state.currentUserId,
    mimeType: prepared.mimeType,
    byteSize: prepared.byteSize,
    width: prepared.width,
    height: prepared.height,
    createdAt: ownPhoto?.createdAt ?? ownPhoto?.updatedAt ?? updatedAt,
    updatedAt,
  };
  const previous = getVisitPhotos(visit);
  const photos = ownPhoto
    ? previous.map((item) => (item === ownPhoto ? nextPhoto : item))
    : [...previous, nextPhoto];
  const photo = representativeVisitPhoto({ photos, photo: null });

  return {
    ...state,
    visits: state.visits.map((item) => (item.id === visitId ? { ...item, photos, photo } : item)),
  };
}

function canContributeVisitPhoto(
  visit: Pick<Visit, "linkType" | "participantIds">,
  currentUserId: string,
  _role: Role | null | undefined,
  groupArchived: boolean,
) {
  if (groupArchived || visit.linkType === "shared") return false;
  return visit.participantIds.includes(currentUserId);
}

export function canAddOrReplaceVisitPhoto(
  visit: Pick<Visit, "linkType" | "participantIds" | "photos" | "photo">,
  currentUserId: string,
  role: Role | null | undefined,
  groupArchived: boolean,
) {
  return canContributeVisitPhoto(visit, currentUserId, role, groupArchived);
}

export function canDeleteVisitPhoto(
  visit: Pick<Visit, "linkType" | "photos" | "photo">,
  targetUploadedBy: string,
  currentUserId: string,
  role: Role | null | undefined,
  groupArchived: boolean,
) {
  if (groupArchived || visit.linkType === "shared") return false;
  const targetExists = getVisitPhotos(visit).some((photo) => photo.uploadedBy === targetUploadedBy);
  if (!targetExists) return false;
  return targetUploadedBy === currentUserId || isGroupAdmin(role);
}

/** Samlad klientindikator för äldre anrop och generella affordances. */
export function canManageVisitPhoto(
  visit: Pick<Visit, "linkType" | "participantIds" | "photos" | "photo">,
  currentUserId: string,
  role: Role | null | undefined,
  groupArchived: boolean,
) {
  return (
    canAddOrReplaceVisitPhoto(visit, currentUserId, role, groupArchived) ||
    getVisitPhotos(visit).some((photo) =>
      canDeleteVisitPhoto(visit, photo.uploadedBy, currentUserId, role, groupArchived),
    )
  );
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Bilden kunde inte läsas. Välj en annan bild."));
    };
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Bilden kunde inte komprimeras."))),
      "image/jpeg",
      quality,
    );
  });
}

export async function prepareVisitPhoto(file: File): Promise<PreparedVisitPhoto> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Välj en bildfil.");
  }
  if (file.size > VISIT_PHOTO_MAX_INPUT_BYTES) {
    throw new Error("Bilden är för stor. Välj en bild under 15 MB.");
  }

  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error("Bilden saknar giltiga dimensioner.");
  }

  const initialScale = Math.min(
    1,
    VISIT_PHOTO_MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
  );
  let width = Math.max(1, Math.round(image.naturalWidth * initialScale));
  let height = Math.max(1, Math.round(image.naturalHeight * initialScale));
  let lastBlob: Blob | null = null;

  for (let sizeAttempt = 0; sizeAttempt < 4; sizeAttempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Bilden kunde inte bearbetas i den här webbläsaren.");
    context.drawImage(image, 0, 0, width, height);

    for (const quality of [0.86, 0.76, 0.66, 0.56]) {
      const blob = await canvasBlob(canvas, quality);
      lastBlob = blob;
      if (blob.size <= VISIT_PHOTO_TARGET_BYTES) {
        return {
          blob,
          mimeType: "image/jpeg",
          byteSize: blob.size,
          width,
          height,
        };
      }
    }

    if (sizeAttempt < 3) {
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
  }

  if (!lastBlob || lastBlob.size > VISIT_PHOTO_MAX_STORED_BYTES) {
    throw new Error("Bilden kunde inte komprimeras tillräckligt. Välj en mindre bild.");
  }
  return {
    blob: lastBlob,
    mimeType: "image/jpeg",
    byteSize: lastBlob.size,
    width,
    height,
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Bilden kunde inte sparas i exempelgruppen."));
    reader.readAsDataURL(blob);
  });
}

function uniquePhotoPath(groupId: string, visitId: string) {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${groupId}/${visitId}/${id}.jpg`;
}

const OPTIONAL_PATH = z.string().nullable();

export async function removeVisitPhotoStoragePaths(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return;
  const { error } = await supabase.storage
    .from(VISIT_PHOTO_BUCKET)
    .remove(unique)
    .catch((error) => ({ error }));
  if (error) console.error("[Matrundan] Kunde inte städa besöksfoto:", error);
}

async function removeStoragePath(path: string) {
  await removeVisitPhotoStoragePaths([path]);
}

export async function liveSaveVisitPhoto(
  groupId: string,
  visitId: string,
  photo: PreparedVisitPhoto,
  replace?: string,
): Promise<string> {
  const storagePath = uniquePhotoPath(groupId, visitId);
  const { error: uploadError } = await supabase.storage
    .from(VISIT_PHOTO_BUCKET)
    .upload(storagePath, photo.blob, {
      cacheControl: "3600",
      contentType: photo.mimeType,
      upsert: false,
    });
  if (uploadError) throw new Error(uploadError.message || "Kunde inte ladda upp fotot.");

  try {
    const { revision, previousPath } = await rpcClient.call(
      "save_visit_photo_v3",
      {
        _replace: replace ?? null,
        _group_id: groupId,
        _visit_id: visitId,
        _storage_path: storagePath,
        _mime_type: photo.mimeType,
        _byte_size: photo.byteSize,
        _width: photo.width,
        _height: photo.height,
      },
      z.object({ revision: z.string().uuid(), previousPath: OPTIONAL_PATH }),
      "Servern kunde inte koppla fotot till besöket.",
    );
    if (previousPath && previousPath !== storagePath) await removeStoragePath(previousPath);
    return revision;
  } catch (error) {
    await removeStoragePath(storagePath);
    throw error;
  }
}

export async function liveDeleteVisitPhoto(
  groupId: string,
  visitId: string,
  revision: string,
): Promise<void> {
  const previousPath = await rpcClient.call(
    "delete_visit_photo_v3",
    { _group_id: groupId, _visit_id: visitId, _revision: revision },
    OPTIONAL_PATH,
    "Servern kunde inte ta bort fotot från besöket.",
  );
  if (previousPath) await removeStoragePath(previousPath);
}

export async function createDeliveredVisitPhotoUrls(
  tokens: string[],
  options: { signal: AbortSignal; ownUrl: (url: string) => void },
) {
  const unique = [...new Set(tokens.filter(Boolean))];
  const result = new Map<string, string>();
  if (unique.length === 0 || typeof window === "undefined") return result;

  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken || options.signal.aborted) return result;

  await Promise.all(
    unique.map(async (token) => {
      try {
        const response = await fetch(`/api/visit-photo/${encodeURIComponent(token)}`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "image/*",
          },
          cache: "no-store",
          signal: options.signal,
        });
        if (!response.ok) return;
        const blob = await response.blob();
        if (options.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        options.ownUrl(url);
        result.set(token, url);
      } catch (error) {
        if (!options.signal.aborted) {
          console.error("[Matrundan] Kunde inte hämta delad besöksbild:", error);
        }
      }
    }),
  );

  return result;
}

export async function createSignedVisitPhotoUrls(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  const result = new Map<string, string>();
  if (unique.length === 0) return result;

  const { data, error } = await supabase.storage
    .from(VISIT_PHOTO_BUCKET)
    .createSignedUrls(unique, 6 * 60 * 60);
  if (error) {
    console.error("[Matrundan] Kunde inte signera besöksbilder:", error);
    return result;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) result.set(item.path, item.signedUrl);
  }
  return result;
}

export type PhotoChange = { prepared: PreparedVisitPhoto; replace?: string } | { remove: string };
export async function savePhotoChanges(
  changes: PhotoChange[],
  save: (change: PhotoChange) => Promise<string>,
) {
  const saved: string[] = [];
  const failures: { change: PhotoChange; message: string }[] = [];
  for (const change of changes) {
    try {
      saved.push(await save(change));
    } catch (error) {
      failures.push({
        change,
        message: error instanceof Error ? error.message : "Kunde inte spara bilden.",
      });
    }
  }
  return { saved, failures };
}
