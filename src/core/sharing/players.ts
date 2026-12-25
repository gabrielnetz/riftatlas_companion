import type { Group } from './group-mates';

export interface Players {
  // The user's id, absent when signed out.
  myUserId: string | null;
  // Group-mates' names, by user id.
  mates: Map<string, string>;
  groups: Group[];
}

// Whose games show, by user id, with null for the user.
export type ShownPlayers = ReadonlySet<string | null>;

export const ME = 'Me';

// The group's members other than the user.
export function groupMateIds({ memberIds }: Group, myUserId: string | null): string[] {
  return memberIds.filter((userId) => userId !== myUserId);
}

// The user first, then group-mates by name.
export function shownPlayerNames(shown: ShownPlayers, { mates }: Players): string[] {
  const mateNames = [...shown].flatMap((userId) => (userId === null ? [] : [mates.get(userId) ?? 'Unnamed'])).sort();
  return shown.has(null) ? [ME, ...mateNames] : mateNames;
}

// The user first, then group-mates by name: the order players take colours in, so
// a player keeps theirs whoever else is shown.
export function colourOrder({ mates }: Players): (string | null)[] {
  return [null, ...[...mates].sort(([, a], [, b]) => a.localeCompare(b)).map(([userId]) => userId)];
}
