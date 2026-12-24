import type { Group } from './group-mates';

// The players filter offers the user, each group-mate by name and each group.
export const ME = 'Me';
export const groupOption = (name: string) => `${name} (group)`;

export interface Players {
  // The user's id, absent when signed out.
  myUserId: string | null;
  // Group-mates' names, by user id.
  mates: Map<string, string>;
  groups: Group[];
}

export function playerOptions({ mates, groups }: Players): string[] {
  return [ME, ...[...mates.values()].sort(), ...groups.map(({ name }) => groupOption(name))];
}

// The players whose games show, by user id, with null for the user; every
// player when none is picked.
export function pickedPlayers(picks: ReadonlySet<string>, { myUserId, mates, groups }: Players): Set<string | null> | 'all' {
  if (picks.size === 0) return 'all';
  const shown = new Set<string | null>();
  if (picks.has(ME)) shown.add(null);
  for (const [userId, name] of mates) if (picks.has(name)) shown.add(userId);
  for (const { name, memberIds } of groups) {
    if (!picks.has(groupOption(name))) continue;
    for (const userId of memberIds) shown.add(userId === myUserId ? null : userId);
  }
  return shown;
}
