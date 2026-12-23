import type { GameRecord } from '../replay/game-record';

export const SESSION_GAP_MS = 3 * 60 * 60 * 1000;

// Games in play order, split into sessions wherever more than `gap` passes
// between the end of one game and the start of the next.
export function groupSessions(records: GameRecord[], gap = SESSION_GAP_MS): GameRecord[][] {
  const sessions: GameRecord[][] = [];
  for (const record of [...records].sort((a, b) => a.startedAt - b.startedAt)) {
    const session = sessions.at(-1);
    const previous = session?.at(-1);
    if (session && previous && record.startedAt - previous.endedAt <= gap) session.push(record);
    else sessions.push([record]);
  }
  return sessions;
}
