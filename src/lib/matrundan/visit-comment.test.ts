import { describe, expect, mock, test } from "bun:test";

import type { VisibleReview, Visit } from "./types";
import { selectVisitComment, visitCommentAuthorName } from "./visit-comment";

function review(overrides: Partial<VisibleReview> & Pick<VisibleReview, "userId">): VisibleReview {
  return {
    id: `review-${overrides.userId}`,
    overall: null,
    comment: null,
    ratingVisible: false,
    commentVisible: false,
    ...overrides,
  };
}

describe("selectVisitComment", () => {
  test("text och författare kommer från samma omdöme, inte från registreraren", () => {
    const selection = selectVisitComment(
      [
        review({ userId: "registrar", overall: 5, ratingVisible: true }),
        review({ userId: "sara", comment: "Bästa bullen.", commentVisible: true }),
      ],
      ["registrar", "sara"],
    );
    expect(selection).toEqual({ text: "Bästa bullen.", authorId: "sara" });
  });

  test("hoppar över dolda och tomma kommentarer men bevarar ordningen", () => {
    const selection = selectVisitComment(
      [
        review({ userId: "a", comment: "Dold", commentVisible: false }),
        review({ userId: "b", comment: "   ", commentVisible: true }),
        review({ userId: "c", comment: "Första synliga", commentVisible: true }),
        review({ userId: "d", comment: "Andra synliga", commentVisible: true }),
      ],
      ["a", "b", "c", "d"],
    );
    expect(selection).toEqual({ text: "Första synliga", authorId: "c" });
  });

  test("tar bara med faktiska deltagare", () => {
    expect(
      selectVisitComment(
        [review({ userId: "outside", comment: "Hej", commentVisible: true })],
        ["member"],
      ),
    ).toBeNull();
  });

  test("returnerar null utan omdömen", () => {
    expect(selectVisitComment(undefined, ["a"])).toBeNull();
    expect(selectVisitComment([], ["a"])).toBeNull();
  });
});

describe("visitCommentAuthorName", () => {
  const base: Pick<Visit, "participants" | "participantIds" | "commentAuthorId"> = {
    participantIds: ["sara", "emilia"],
    participants: [
      { id: "emilia", name: "Emilia", status: "active" },
      { id: "sara", name: "Sara", status: "left" },
      { id: "guest:1", name: "Gästen", status: "guest" },
    ],
    commentAuthorId: "sara",
  };

  test("använder deltagarens namn i gruppen", () => {
    expect(visitCommentAuthorName(base, () => "Fel")).toBe("Sara");
  });

  test("faller tillbaka på medlemsnamn och annars inget namn", () => {
    expect(visitCommentAuthorName({ ...base, participants: [] }, () => "Sara M")).toBe("Sara M");
    expect(visitCommentAuthorName({ ...base, participants: [] }, () => undefined)).toBeNull();
    expect(visitCommentAuthorName({ ...base, participants: [] }, () => "  ")).toBeNull();
  });

  test("gissar aldrig och visar aldrig namn för någon utanför deltagarna", () => {
    expect(visitCommentAuthorName({ ...base, commentAuthorId: undefined }, () => "X")).toBeNull();
    expect(visitCommentAuthorName({ ...base, commentAuthorId: "guest:1" }, () => "X")).toBeNull();
    expect(visitCommentAuthorName({ ...base, commentAuthorId: "outside" }, () => "X")).toBeNull();
  });
});

describe("live-urvalet", () => {
  test("delat besök: rätt kommentar och författare, snittet hålls separat", async () => {
    const visitRow = {
      id: "visit-1",
      placeId: "place-1",
      date: "2026-12-01",
      meal: "middag",
      isTakeaway: false,
      createdBy: "registrar",
      linkType: "shared",
      linkedBy: "registrar",
      linkedAt: "2026-12-02T10:00:00Z",
      externalParticipantCount: 2,
      countsForProgression: true,
      participantIds: ["registrar", "sara", "johan"],
      currentUserParticipationStatus: "participant",
      participants: [
        { id: "registrar", name: "Emilia", status: "active" },
        { id: "sara", name: "Sara", status: "active" },
        { id: "johan", name: "", status: "active" },
      ],
      reviews: [
        {
          id: "r-registrar",
          userId: "registrar",
          overall: 4,
          taste: 4,
          value: 4,
          service: 4,
          comment: null,
          ratingVisible: true,
          commentVisible: false,
        },
        {
          id: "r-johan",
          userId: "johan",
          overall: null,
          taste: null,
          value: null,
          service: null,
          comment: "   ",
          ratingVisible: false,
          commentVisible: true,
        },
        {
          id: "r-sara",
          userId: "sara",
          overall: 2,
          taste: 2,
          value: 2,
          service: 2,
          comment: "Saras minne",
          ratingVisible: true,
          commentVisible: true,
        },
      ],
      photos: [],
    };
    const payload = {
      currentUserId: "registrar",
      group: {
        id: "group-1",
        name: "Gruppen",
        createdAt: "2026-01-01T00:00:00Z",
        ownerId: "registrar",
        sharedVisitsCountForProgression: true,
      },
      members: [],
      places: [],
      visits: [visitRow],
      favorites: [],
      activity: [],
      nextPlaceId: null,
      nextStopDateProposal: null,
      nextStop: null,
    };
    mock.module("@/integrations/supabase/client", () => ({
      supabase: { rpc: async () => ({ data: payload, error: null }) },
    }));
    const { loadLiveGroup } = await import("./live-repository");
    const read = await loadLiveGroup("group-1");
    const visit = read.state.visits[0];

    expect(visit.comment).toBe("Saras minne");
    expect(visit.commentAuthorId).toBe("sara");
    expect(visit.overall).toBe(3);
    expect(visitCommentAuthorName(visit, () => null)).toBe("Sara");
    expect(visit.externalParticipantCount).toBe(2);
    read.dispose();
  });
});
