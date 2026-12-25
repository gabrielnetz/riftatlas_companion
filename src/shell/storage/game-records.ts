import { parseDecklistText } from '@/src/core/decks/decklist-text';
import { linkNotes } from '@/src/core/notes/link-notes';
import type { GameNote } from '@/src/core/notes/note';
import { decodeReplay, type EncodedReplay } from '@/src/core/replay/decode';
import { GAME_RECORD_VERSION, replayGame, settleMatches, type GameRecord, type Replay, type ReplayGame } from '@/src/core/replay/game-record';
import { memberKey, memberRecord, type GroupMate } from '@/src/core/sharing/group-mates';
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
    const record = recordFromReplay(gameKey, (await db.replays.get(gameKey))!.replay);
    await db.gameRecords.put({ gameKey, version: GAME_RECORD_VERSION, record });
    records.set(gameKey, record);
  }
  const opponentDecks = new Map((await db.opponentDecks.toArray()).map(({ gameKey, decklist }) => [gameKey, decklist]));
  return settleMatches([...records.values()].filter((record) => record !== null)).map((record) =>
    withOpponentDeck(record, opponentDecks.get(record.gameKey)),
  );
}

// Group-mates' games, keyed apart from the user's own by memberRecord.
export async function loadMemberRecords(mates: GroupMate[]): Promise<GameRecord[]> {
  const [replayKeys, stored] = await Promise.all([db.memberReplays.toCollection().primaryKeys(), db.memberRecords.toArray()]);
  const records = new Map(
    stored
      .filter(({ version }) => version === GAME_RECORD_VERSION)
      .map(({ uploader, gameKey, record }) => [memberKey(uploader, gameKey), { uploader, record }]),
  );
  for (const [uploader, gameKey] of replayKeys) {
    if (records.has(memberKey(uploader, gameKey))) continue;
    const record = recordFromReplay(gameKey, (await db.memberReplays.get([uploader, gameKey]))!.replay);
    await db.memberRecords.put({ uploader, gameKey, version: GAME_RECORD_VERSION, record });
    records.set(memberKey(uploader, gameKey), { uploader, record });
  }
  const opponentDecks = new Map(
    mates.flatMap(({ userId, opponentDecks }) => opponentDecks.map(({ gameKey, decklist }) => [memberKey(userId, gameKey), decklist])),
  );
  const gamesByUploader = Map.groupBy([...records.values()], ({ uploader }) => uploader);
  return [...gamesByUploader].flatMap(([uploader, games]) =>
    settleMatches(games.flatMap(({ record }) => (record ? [record] : []))).map((record) =>
      memberRecord(uploader, withOpponentDeck(record, opponentDecks.get(memberKey(uploader, record.gameKey)))),
    ),
  );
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

function recordFromReplay(gameKey: string, replay: EncodedReplay): ReplayGame | null {
  try {
    return replayGame(decodeReplay(replay) as Replay);
  } catch (error) {
    console.warn(`[rb-companion] cannot read the replay of ${gameKey}`, error);
    return null;
  }
}
