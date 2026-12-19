/**
 * Server-mutationer för medlems- och inbjudningsadministration.
 *
 * Klienten anropar bara SECURITY DEFINER-RPC:er här; ingen direkt tabell-
 * skrivning på memberships/invitations sker längre.
 */
import { supabase } from "@/integrations/supabase/client";
import { flushNotificationOutbox } from "./notifications.functions";
import type { ProfileAvatarKind } from "./avatar";
import type { SearchAreaMode, SearchRadiusKm } from "./types";

function toErr(e: unknown): Error {
  const msg =
    (e as { message?: string } | null)?.message ?? "Något gick fel mot servern. Försök igen.";
  return new Error(msg);
}

export interface CreatedInvitation {
  invitation_id: string;
  token: string;
  expires_at: string;
  is_multi_use: boolean;
}

export async function createGroupInvitation(
  groupId: string,
  invitedEmail: string | null,
  expiresInDays = 7,
): Promise<CreatedInvitation> {
  const { data, error } = await supabase.rpc("create_group_invitation", {
    _group_id: groupId,
    _invited_email: invitedEmail ?? undefined,
    _expires_in_days: expiresInDays,
  });
  if (error) throw toErr(error);
  return data as unknown as CreatedInvitation;
}

export interface GroupInviteCandidate {
  user_id: string;
  display_name: string;
  avatar_emoji: string | null;
  avatar_url: string | null;
  shared_group_names: string[];
  invitation_state: "pending" | null;
}

export async function listGroupInviteCandidates(groupId: string): Promise<GroupInviteCandidate[]> {
  const { data, error } = await supabase.rpc(
    "list_group_invite_candidates" as never,
    {
      _target_group_id: groupId,
    } as never,
  );
  if (error) throw toErr(error);
  return (data ?? []) as unknown as GroupInviteCandidate[];
}

export async function createGroupMemberInvitations(
  groupId: string,
  inviteeUserIds: string[],
): Promise<{
  created_count: number;
  already_pending_count: number;
  already_member_count: number;
}> {
  const { data, error } = await supabase.rpc(
    "create_group_member_invitations" as never,
    {
      _target_group_id: groupId,
      _invitee_user_ids: inviteeUserIds,
    } as never,
  );
  if (error) throw toErr(error);
  return data as unknown as {
    created_count: number;
    already_pending_count: number;
    already_member_count: number;
  };
}

export interface MyGroupInvitation {
  id: string;
  group_id: string;
  group_name: string;
  group_emoji: string | null;
  invited_by_name: string | null;
  expires_at: string;
}

export async function listMyGroupInvitations(): Promise<MyGroupInvitation[]> {
  const { data, error } = await supabase.rpc("list_my_group_invitations" as never);
  if (error) throw toErr(error);
  return (data ?? []) as unknown as MyGroupInvitation[];
}

export async function acceptGroupMemberInvitation(
  invitationId: string,
): Promise<{ group_id: string; already: boolean }> {
  const { data, error } = await supabase.rpc(
    "accept_group_member_invitation" as never,
    {
      _invitation_id: invitationId,
    } as never,
  );
  if (error) throw toErr(error);
  void flushNotificationOutbox().catch(() => {
    /* notiser får aldrig blockera anslutningen till gruppen */
  });
  return data as unknown as { group_id: string; already: boolean };
}

export async function declineGroupMemberInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "decline_group_member_invitation" as never,
    {
      _invitation_id: invitationId,
    } as never,
  );
  if (error) throw toErr(error);
}

export interface OwnGroupInvitation {
  id: string;
  invite_kind: "internal" | "email" | "link";
  invited_email: string | null;
  invited_user_id: string | null;
  invited_user_name: string | null;
  expires_at: string;
  created_at: string;
  state: "active" | "accepted" | "declined" | "revoked" | "expired";
}

export async function listOwnGroupInvitations(groupId: string): Promise<OwnGroupInvitation[]> {
  const { data, error } = await supabase.rpc(
    "list_own_group_invitations" as never,
    {
      _group_id: groupId,
    } as never,
  );
  if (error) throw toErr(error);
  return (data ?? []) as unknown as OwnGroupInvitation[];
}

export type InvitationState = "valid" | "expired" | "revoked" | "accepted" | "invalid";

export interface InvitationPreview {
  valid: boolean;
  state: InvitationState;
  group_id?: string;
  group_name?: string;
  group_emoji?: string | null;
  expires_at?: string;
  email_bound?: boolean;
  is_multi_use?: boolean;
}

export async function getInvitationPreview(token: string): Promise<InvitationPreview> {
  const { data, error } = await supabase.rpc("get_invitation_preview", {
    _token: token,
  });
  if (error) throw toErr(error);
  return data as unknown as InvitationPreview;
}

export async function acceptGroupInvitation(
  token: string,
): Promise<{ group_id: string; already: boolean }> {
  const { data, error } = await supabase.rpc("accept_group_invitation", {
    _token: token,
  });
  if (error) throw toErr(error);
  void flushNotificationOutbox().catch(() => {
    /* notiser får aldrig blockera anslutningen till gruppen */
  });
  return data as unknown as { group_id: string; already: boolean };
}

export async function revokeGroupInvitation(invitationId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_group_invitation", {
    _invitation_id: invitationId,
  });
  if (error) throw toErr(error);
}

export interface InvitationListItem {
  id: string;
  invite_kind: "internal" | "email" | "link";
  invited_email: string | null;
  invited_user_id: string | null;
  invited_user_name: string | null;
  role: string;
  invited_by: string;
  invited_by_name: string | null;
  expires_at: string;
  accepted_at: string | null;
  declined_at: string | null;
  revoked_at: string | null;
  created_at: string;
  state: "active" | "accepted" | "declined" | "revoked" | "expired";
}

export async function listGroupInvitations(groupId: string): Promise<InvitationListItem[]> {
  const { data, error } = await supabase.rpc("list_group_invitations", {
    _group_id: groupId,
  });
  if (error) throw toErr(error);
  return (data ?? []) as unknown as InvitationListItem[];
}

export async function updateProfile(
  displayName: string,
  avatar: {
    kind: ProfileAvatarKind;
    emoji: string | null;
    seed: string | null;
  },
): Promise<void> {
  const current = await supabase.rpc("update_profile_v2", {
    _display_name: displayName,
    _avatar_kind: avatar.kind,
    _avatar_emoji: avatar.kind === "emoji" ? (avatar.emoji ?? undefined) : undefined,
    _avatar_seed: avatar.kind === "generated" ? (avatar.seed ?? undefined) : undefined,
  });
  if (!current.error) return;

  const missingV2 = current.error.message.includes("update_profile_v2");
  if (!missingV2) throw toErr(current.error);

  if (avatar.kind === "generated") {
    throw new Error(
      "Matrundan-avataren kan provas här, men kan sparas först när databasuppdateringen är genomförd.",
    );
  }

  const legacy = await supabase.rpc("update_profile", {
    _display_name: displayName,
    _avatar_emoji: avatar.kind === "emoji" ? (avatar.emoji ?? undefined) : undefined,
  });
  if (legacy.error) throw toErr(legacy.error);
}

export interface VerifiedSearchArea {
  label: string;
  lat: number;
  lng: number;
  provider: "geoapify";
  placeId: string;
  searchMode?: SearchAreaMode;
  resultType?: string;
}

/** Legacy-alias medan äldre gruppflöden fortfarande kan referera till namnet. */
export type VerifiedHomeLocation = VerifiedSearchArea;

export const GROUP_DESCRIPTION_MAX_LENGTH = 160;

export interface GroupIdentityInput {
  name: string;
  emoji: string | null;
  description: string | null;
}

export async function updateGroupIdentity(
  groupId: string,
  input: GroupIdentityInput,
): Promise<void> {
  const { error } = await supabase.rpc(
    "update_group_identity_v1" as never,
    {
      _group_id: groupId,
      _name: input.name,
      _emoji: input.emoji ?? undefined,
      _description: input.description?.trim() || undefined,
    } as never,
  );
  if (error) throw toErr(error);
}

export interface GroupSettingsInput {
  name: string;
  emoji: string | null;
  /**
   * Legacy-kompatibilitet. Nya områden sparas separat via
   * replaceGroupSearchSettings.
   */
  homeLocation: VerifiedHomeLocation | null | "clear";
  sharedVisitsCountForProgression?: boolean;
}

export async function updateGroupSettings(
  groupId: string,
  input: GroupSettingsInput,
): Promise<void> {
  const home = input.homeLocation;
  const rpcArgs: {
    _group_id: string;
    _name: string;
    _emoji?: string;
    _home_label?: string;
    _home_lat?: number;
    _home_lng?: number;
    _home_provider?: string;
    _home_place_id?: string;
    _clear_home?: boolean;
    _shared_visits_count_for_progression?: boolean;
  } = {
    _group_id: groupId,
    _name: input.name,
    _emoji: input.emoji ?? undefined,
    _shared_visits_count_for_progression: input.sharedVisitsCountForProgression ?? undefined,
  };
  if (home === "clear") {
    rpcArgs._clear_home = true;
  } else if (home && typeof home === "object") {
    rpcArgs._home_label = home.label;
    rpcArgs._home_lat = home.lat;
    rpcArgs._home_lng = home.lng;
    rpcArgs._home_provider = home.provider;
    rpcArgs._home_place_id = home.placeId;
  }
  const { error } = await supabase.rpc("update_group_settings", rpcArgs);
  if (error) throw toErr(error);
}

function searchAreaPayload(area: VerifiedSearchArea) {
  return {
    label: area.label,
    lat: area.lat,
    lng: area.lng,
    provider: area.provider,
    placeId: area.placeId,
    searchMode: area.searchMode === "boundary" ? "boundary" : "point",
    resultType: area.resultType?.trim() || undefined,
  };
}

export async function replaceGroupSearchSettings(
  groupId: string,
  areas: VerifiedSearchArea[],
  defaultRadiusKm: SearchRadiusKm,
  expectedIds: string[],
  expectedRadius: SearchRadiusKm,
): Promise<void> {
  const { error } = await supabase.rpc(
    "replace_group_search_settings_checked" as never,
    {
      _group_id: groupId,
      _areas: areas.map(searchAreaPayload),
      _expected_ids: expectedIds,
      _expected_radius: expectedRadius,
      _default_radius_km: defaultRadiusKm,
    } as never,
  );
  if (error) throw toErr(error);
}

export async function setMemberRole(
  groupId: string,
  userId: string,
  role: "member" | "admin",
): Promise<void> {
  const { error } = await supabase.rpc("set_member_role", {
    _group_id: groupId,
    _user_id: userId,
    _role: role,
  });
  if (error) throw toErr(error);
}

export async function removeGroupMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("remove_group_member", {
    _group_id: groupId,
    _user_id: userId,
  });
  if (error) throw toErr(error);
}

export async function leaveGroup(groupId: string): Promise<void> {
  const { error } = await supabase.rpc("leave_group", { _group_id: groupId });
  if (error) throw toErr(error);
}

export async function transferGroupOwnership(groupId: string, newOwnerId: string): Promise<void> {
  const { error } = await supabase.rpc("transfer_group_ownership", {
    _group_id: groupId,
    _new_owner_id: newOwnerId,
  });
  if (error) throw toErr(error);
}

export async function createGroupWithOwner(
  name: string,
  emoji: string | null,
  description: string | null,
  searchAreas: VerifiedSearchArea[] | VerifiedSearchArea | null,
  defaultRadiusKm: SearchRadiusKm = 1,
): Promise<string> {
  const areas = Array.isArray(searchAreas) ? searchAreas : searchAreas ? [searchAreas] : [];
  const { data, error } = await supabase.rpc(
    "create_group_with_owner_v3" as never,
    {
      _name: name,
      _emoji: emoji ?? undefined,
      _description: description?.trim() || undefined,
      _search_areas: areas.map(searchAreaPayload),
      _default_radius_km: defaultRadiusKm,
    } as never,
  );
  if (error) throw toErr(error);
  return data as unknown as string;
}
