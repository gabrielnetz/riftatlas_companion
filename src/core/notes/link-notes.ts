import type { GameRecord } from '../replay/game-record';
import type { GameNote } from './note';

export interface LinkedNotes {
  byGame: Map<string, GameNote[]>;
  // Notes taken outside a game, or in a game with no stored replay.
  unlinked: GameNote[];
}

// A note belongs to the first game in its room that ended after the note was
// written, or to the room's last game when written after it ended.
export function linkNotes(records: GameRecord[], notes: GameNote[]): LinkedNotes {
  const gamesByRoom = new Map<string, GameRecord[]>();
  for (const record of [...records].sort((a, b) => a.endedAt - b.endedAt)) {
    gamesByRoom.set(record.roomCode, [...(gamesByRoom.get(record.roomCode) ?? []), record]);
  }

  const byGame = new Map<string, GameNote[]>();
  const unlinked: GameNote[] = [];
  for (const note of notes) {
    const games = note.roomCode === null ? undefined : gamesByRoom.get(note.roomCode);
    const game = games?.find((record) => record.endedAt >= note.createdAt) ?? games?.at(-1);
    if (game) byGame.set(game.gameKey, [...(byGame.get(game.gameKey) ?? []), note]);
    else unlinked.push(note);
  }
  return { byGame, unlinked };
}
