// En typad låtsasbackend för live-läget. Svaren byggs med samma typer som
// appen tolkar dem med, så ett ändrat svarsformat blir ett typfel här i
// stället för ett test som går igenom på svar appen aldrig får. Typerna
// härleds från schemana som tests/contract validerar mot den riktiga databasen.
import type { Page, Route } from "@playwright/test";
import type { GroupPlacePracticalInfoResponse } from "../../../src/lib/matrundan/practical-info";
import {
  CURRENT_GROUP_STATE_RPC,
  PREVIOUS_GROUP_STATE_RPC,
} from "../../../src/lib/matrundan/read-model-version";
import type {
  GroupStatePayload,
  UserGroupRow as UserGroupResponseRow,
} from "../../../src/lib/matrundan/read-model-schema";

export type GroupState = GroupStatePayload;
export type GroupStateGroup = GroupState["group"];
export type GroupStateMember = GroupState["members"][number];
export type GroupStatePlace = GroupState["places"][number];
export type GroupStateVisit = GroupState["visits"][number];

/** En rad ur `list_user_groups_v4b`. Appen fyller själv i det som saknas. */
export type UserGroupRow = Pick<UserGroupResponseRow, "id" | "name"> &
  Partial<UserGroupResponseRow>;

export type RpcArgs = Record<string, unknown>;

/** Ett svar med annan status än 200, till exempel ett PostgREST-fel. */
export class RpcResponse {
  constructor(
    readonly status: number,
    /** Utelämnad kropp ger ett tomt svar, som 204 från PostgREST. */
    readonly body?: unknown,
  ) {}
}

/** Returnerar svarskroppen, eller ett `RpcResponse` för en annan status. */
export type RpcHandler = (args: RpcArgs, rpc: string) => unknown;

export interface LiveBackendOptions {
  /** Svar på `list_user_groups_v4b`. */
  groups?: UserGroupRow[] | (() => UserGroupRow[] | Promise<UserGroupRow[]>);
  /** Svar på läsmodellen för en grupp, både aktuell och föregående version. */
  groupState?: GroupState | ((groupId: string) => GroupState | Promise<GroupState>);
  /** Svar på `get_group_place_practical_info_v3`. */
  practicalInfo?:
    | GroupPlacePracticalInfoResponse
    | ((
        args: RpcArgs,
      ) => GroupPlacePracticalInfoResponse | Promise<GroupPlacePracticalInfoResponse>);
  /** Övriga RPC:er efter namn. Går före de inbyggda svaren ovan. */
  rpc?: Record<string, RpcHandler>;
  /**
   * Vad som händer med en RPC som inte har något svar: `pass-through` lämnar
   * den till routes som specen registrerat tidigare, och annars till nätet.
   * `empty-list` svarar med `[]`.
   */
  unknownRpc?: "pass-through" | "empty-list";
  /** Anropas för varje RPC som når backenden, även okända, för tester som räknar anrop. */
  onCall?: (rpc: string, args: RpcArgs) => void;
}

export function userGroup(row: UserGroupRow): UserGroupRow {
  return { emoji: "🍽️", role: "owner", lifecycleStatus: "active", ...row };
}

export function groupMember(
  member: Pick<GroupStateMember, "id" | "name"> & Partial<GroupStateMember>,
): GroupStateMember {
  return { avatar: "🙂", avatarImage: null, role: "owner", ...member };
}

export function groupState({
  currentUserId,
  group,
  ...rest
}: {
  currentUserId: string;
  group: Pick<GroupStateGroup, "id" | "name"> & Partial<GroupStateGroup>;
} & Partial<Omit<GroupState, "currentUserId" | "group">>): GroupState {
  return {
    currentUserId,
    group: {
      emoji: "🍽️",
      city: "",
      createdAt: new Date().toISOString(),
      ownerId: currentUserId,
      lifecycleStatus: "active",
      archivedAt: null,
      archivedBy: null,
      sharedVisitsCountForProgression: true,
      defaultSearchRadiusKm: 1,
      searchAreas: [],
      homeLocation: null,
      ...group,
    },
    members: [groupMember({ id: currentUserId, name: "Testanvändare" })],
    places: [],
    visits: [],
    favorites: [],
    activity: [],
    nextPlaceId: null,
    nextStopDateProposal: null,
    ...rest,
  };
}

export function groupPlace(
  place: Pick<GroupStatePlace, "id" | "name" | "addedBy"> & Partial<GroupStatePlace>,
): GroupStatePlace {
  return {
    category: "restaurang",
    cuisines: [],
    occasions: [],
    address: "",
    area: null,
    city: "Stockholm",
    lat: null,
    lng: null,
    photo: null,
    notes: null,
    addedAt: new Date().toISOString(),
    origin: "provider",
    collectionStatus: "active",
    archivedAt: null,
    archivedBy: null,
    ...place,
  };
}

export function practicalInfoResponse(
  info: Partial<GroupPlacePracticalInfoResponse> = {},
): GroupPlacePracticalInfoResponse {
  return {
    websiteOverride: null,
    openingHoursOverride: null,
    updatedBy: null,
    updatedByName: null,
    updatedAt: null,
    sharedFacts: { website: null, openingHours: null },
    ...info,
  };
}

export async function fulfillJson(route: Route, body: unknown, status = 200) {
  if (body === undefined) {
    await route.fulfill({ status, body: "" });
    return;
  }
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

function rpcName(route: Route) {
  return new URL(route.request().url()).pathname.split("/").pop() ?? "";
}

function rpcArgs(route: Route): RpcArgs {
  try {
    return (route.request().postDataJSON() ?? {}) as RpcArgs;
  } catch {
    return {};
  }
}

/**
 * Svarar på Supabase-RPC:er. Routes som specen registrerar efteråt går före,
 * eftersom Playwright prövar den senast registrerade först.
 */
export async function mockLiveBackend(page: Page, options: LiveBackendOptions) {
  const handlers = new Map<string, RpcHandler>();
  const { groups, groupState: state, practicalInfo: info } = options;

  if (groups) {
    handlers.set("list_user_groups_v4b", async () =>
      (typeof groups === "function" ? await groups() : groups).map(userGroup),
    );
  }
  if (state) {
    const readState: RpcHandler = (args) =>
      typeof state === "function" ? state(String(args._group_id)) : state;
    handlers.set(CURRENT_GROUP_STATE_RPC, readState);
    handlers.set(PREVIOUS_GROUP_STATE_RPC, readState);
  }
  if (info) {
    handlers.set("get_group_place_practical_info_v3", (args) =>
      typeof info === "function" ? info(args) : info,
    );
  }
  for (const [rpc, handler] of Object.entries(options.rpc ?? {})) handlers.set(rpc, handler);

  await page.route("**/rest/v1/rpc/**", async (route) => {
    const rpc = rpcName(route);
    const args = rpcArgs(route);
    options.onCall?.(rpc, args);
    const handler = handlers.get(rpc);
    if (!handler) {
      if (options.unknownRpc === "empty-list") await fulfillJson(route, []);
      else await route.fallback();
      return;
    }
    const result = await handler(args, rpc);
    if (result instanceof RpcResponse) await fulfillJson(route, result.body, result.status);
    else await fulfillJson(route, result ?? null);
  });
}
