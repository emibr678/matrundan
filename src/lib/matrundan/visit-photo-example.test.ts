import { expect, test } from "bun:test";
import { EXAMPLE_IDS, EXAMPLE_STATE } from "./example-data";
import {
  canAddOrReplaceVisitPhoto,
  canDeleteVisitPhoto,
  getOwnVisitPhoto,
  getOwnVisitPhotos,
  applyPreparedVisitPhotoToDemoState,
  photoKey,
  savePhotoChanges,
  getVisitPhotos,
} from "./visit-photo";

test("exempelgruppen visar två individuellt ägda deltagarbilder", () => {
  const visit = EXAMPLE_STATE.visits.find(
    (item) => item.id === EXAMPLE_IDS.visits.repeatCafeLatest,
  );
  const alex = EXAMPLE_STATE.members.find((member) => member.id === EXAMPLE_IDS.members.alex);

  expect(visit).toBeDefined();
  expect(getVisitPhotos(visit!).map((photo) => photo.uploadedBy)).toEqual([
    EXAMPLE_IDS.members.robin,
    EXAMPLE_IDS.members.alex,
  ]);
  expect(visit?.photo?.uploadedBy).toBe(EXAMPLE_IDS.members.robin);
  expect(getOwnVisitPhoto(visit!, EXAMPLE_STATE.currentUserId)?.uploadedBy).toBe(
    EXAMPLE_IDS.members.alex,
  );
  expect(alex?.role).toBe("ägare");
  expect(canAddOrReplaceVisitPhoto(visit!, EXAMPLE_STATE.currentUserId, alex?.role, false)).toBe(
    true,
  );
  expect(
    canDeleteVisitPhoto(
      visit!,
      EXAMPLE_IDS.members.robin,
      EXAMPLE_STATE.currentUserId,
      alex?.role,
      false,
    ),
  ).toBe(true);
});

test("tre egna bilder, riktat byte och oförändrad bild från en annan deltagare", () => {
  const id = EXAMPLE_IDS.visits.repeatCafeLatest;
  const own = (state: typeof EXAMPLE_STATE) =>
    getOwnVisitPhotos(
      state.visits.find((v) => v.id === id)!,
      state.currentUserId,
    );
  const prepared = {
    blob: new Blob(),
    width: 300,
    height: 200,
    mimeType: "image/jpeg" as const,
    byteSize: 123,
  };
  const add = (state: typeof EXAMPLE_STATE, url: string, key?: string) =>
    applyPreparedVisitPhotoToDemoState(state, id, prepared, url, undefined, key);
  const full = add(add(EXAMPLE_STATE, "two"), "three");
  expect(own(full)).toHaveLength(3);
  expect(() => add(full, "four")).toThrow("tre bilder");
  const key = photoKey(own(full)[1]);
  const edited = add(full, "replacement", key);
  expect(own(edited).map((p) => p.url)).toEqual([own(full)[0].url, "replacement", "three"]);
  expect(() => add(edited, "stale", key)).toThrow();
  expect(edited.visits.find((v) => v.id === id)?.photo?.uploadedBy).toBe(EXAMPLE_IDS.members.robin);
});

test("sekventiell sparning lämnar bara misslyckade ändringar till nytt försök", async () => {
  const jobs = ["one", "two", "three"].map((remove) => ({ remove }));
  const seen: string[] = [];
  const first = await savePhotoChanges(jobs, async (change) => {
    if (!("remove" in change)) throw Error();
    seen.push(change.remove);
    await Promise.resolve();
    if (change.remove === "two") throw Error("offline");
    seen.push("ok");
    return change.remove;
  });
  expect(seen).toEqual(["one", "ok", "two", "three", "ok"]);
  expect(first.saved).toEqual(["one", "three"]);
  expect(first.failures.map((f) => f.change)).toEqual([jobs[1]]);
});
