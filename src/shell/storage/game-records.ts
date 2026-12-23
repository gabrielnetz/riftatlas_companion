import { parseDecklistText } from '@/src/core/decks/decklist-text';
import { linkNotes } from '@/src/core/notes/link-notes';
import type { GameNote } from '@/src/core/notes/note';
import { decodeReplay } from '@/src/core/replay/decode';
import { GAME_RECORD_VERSION, gameRecord, type GameRecord, type Replay } from '@/src/core/replay/game-record';
import { db } from './db';

// Records come from the stored replays. Each replay is decoded once per record
// version, so opening the dashboard only reads replays added since.
export async function loadGameRecords(): Promise<GameRecord[]> {
  const [gameKeys, stored] = await Promise.all([db.replays.toCollection().primaryKeys(), db.gameRecords.toArray()]);
  const records = new Map(
    stored.filter(({ version }) => version === GAME_RECORD_VERSION).map(({ gameKey, record }) => [gameKey, record]),
  );
  for (const gameKey of gameKeys) {
    if (records.has(gameKey)) continue;
    const record = await recordFromReplay(gameKey);
    await db.gameRecords.put({ gameKey, version: GAME_RECORD_VERSION, record });
    records.set(gameKey, record);
  }
  const opponentDecks = new Map((await db.opponentDecks.toArray()).map(({ gameKey, decklist }) => [gameKey, decklist]));
  return [...records.values()]
    .filter((record) => record !== null)
    .map((record) => withOpponentDeck(record, opponentDecks.get(record.gameKey)));
}

// The notes linked to one game, as the dashboard links them: other games in its
// room decide where its notes end.
export async function gameNotes(gameKey: string): Promise<GameNote[]> {
  const records = await loadGameRecords();
  const game = records.find((record) => record.gameKey === gameKey);
  if (!game) return [];
  const roomGames = records.filter((record) => record.roomCode === game.roomCode);
  const roomNotes = await db.notes.where('roomCode').equals(game.roomCode).toArray();
  return linkNotes(roomGames, roomNotes).byGame.get(gameKey) ?? [];
}

// Opponent decks arrive after the replay, so they join records on load instead
// of being stored in them.
function withOpponentDeck(record: GameRecord, decklist: string | null | undefined): GameRecord {
  if (!decklist) return record;
  try {
    return { ...record, opponent: { ...record.opponent, deck: parseDecklistText(decklist) } };
  } catch (error) {
    console.warn(`[rb-companion] cannot read the opponent decklist of ${record.gameKey}`, error);
    return record;
  }
}

async function recordFromReplay(gameKey: string): Promise<GameRecord | null> {
  const stored = await db.replays.get(gameKey);
  try {
    return gameRecord(decodeReplay(stored!.replay) as Replay);
  } catch (error) {
    console.warn(`[rb-companion] cannot read the replay of ${gameKey}`, error);
    return null;
  }
}
