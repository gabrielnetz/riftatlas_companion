import type { Group } from '@/src/core/sharing/group-mates';
import { dataOf, supabase } from './supabase';

export interface GroupWithInvite extends Group {
  inviteCode: string;
}

interface GroupRow {
  id: string;
  name: string;
  invite_code: string;
  group_members: { user_id: string }[];
}

export async function myGroups(): Promise<GroupWithInvite[]> {
  const rows: GroupRow[] = dataOf(
    await supabase.from('groups').select('id, name, invite_code, group_members(user_id)').order('name'),
  );
  return rows.map(({ id, name, invite_code, group_members }) => ({
    id,
    name,
    inviteCode: invite_code,
    memberIds: group_members.map(({ user_id }) => user_id),
  }));
}

// The names of the user and everyone in their groups, by user id.
export async function displayNames(): Promise<Map<string, string>> {
  const rows: { user_id: string; display_name: string }[] = dataOf(
    await supabase.from('profiles').select('user_id, display_name'),
  );
  return new Map(rows.map(({ user_id, display_name }) => [user_id, display_name]));
}

export async function saveDisplayName(userId: string, name: string): Promise<void> {
  dataOf(await supabase.from('profiles').upsert({ user_id: userId, display_name: name }));
}

export async function createGroup(name: string): Promise<void> {
  dataOf(await supabase.from('groups').insert({ name }));
}

export async function joinGroup(inviteCode: string): Promise<void> {
  dataOf(await supabase.rpc('join_group', { code: inviteCode }));
}
