import type { EncodedReplay } from '@/src/core/replay/decode';
import {
  MISSING_OPPONENT_DECKS,
  MISSING_REPLAYS,
  OPPONENT_DECK_CAPTURED,
  REPLAY_CAPTURED,
  type MissingOpponentDecksMessage,
  type MissingReplaysMessage,
  type OpponentDeckCapturedMessage,
  type ReplayCapturedMessage,
} from '@/src/shell/messages';

const TOKEN_URL = 'https://auth.riftatlas.com/api/auth/token';
const RPC_URL = 'https://data.riftatlas-workers.com/rpc/';
const REPLAY_URL = 'https://realtime.riftatlas-workers.com/api/replays/';
// Without it the server sends the expanded replay, about 16 times larger than this compact one.
const COMPACT_REPLAY_TYPE = 'application/vnd.riftatlas.replay+json;version=2';
// Replays expire 6 hours after a game; 20 games covers that window.
const RECENT_GAME_COUNT = 20;

interface HistoryGame {
  id: string;
  players: { playerId: string; isYou: boolean }[];
  replay: { gameKey: string; status: string } | null;
}

// RiftAtlas sends a null decklist for a private deck.
interface HistoryDeck {
  playerId: string;
  decklist: string | null;
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return (await response.json()) as T;
}

// The same calls the RiftAtlas page makes: the session cookie buys a 10-minute
// token, which is used right away and never stored.
async function requestToken(): Promise<string> {
  const { token } = await fetchJson<{ token: string }>(TOKEN_URL, { method: 'POST', credentials: 'include' });
  return token;
}

function rpc<T>(name: string, args: unknown, token: string): Promise<T> {
  return fetchJson<T>(RPC_URL + name, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ args, token }),
  });
}

export async function syncReplays(): Promise<void> {
  const token = await requestToken();
  const { page: games } = await rpc<{ page: HistoryGame[] }>(
    'gameHistory:list',
    { paginationOpts: { numItems: RECENT_GAME_COUNT, cursor: null } },
    token,
  );
  const readyGameKeys = games.flatMap((game) => (game.replay?.status === 'ready' ? [game.replay.gameKey] : []));
  const query: MissingReplaysMessage = { type: MISSING_REPLAYS, gameKeys: readyGameKeys };
  const missingGameKeys: string[] = await browser.runtime.sendMessage(query);

  for (const gameKey of missingGameKeys) {
    const replay = await fetchJson<EncodedReplay>(REPLAY_URL + encodeURIComponent(gameKey), {
      headers: { authorization: `Bearer ${token}`, accept: COMPACT_REPLAY_TYPE },
    });
    const captured: ReplayCapturedMessage = { type: REPLAY_CAPTURED, gameKey, replay };
    await browser.runtime.sendMessage(captured);
  }
  await syncOpponentDecks(games, token);
}

// The opponent's decklist of each game with a stored replay, fetched once.
async function syncOpponentDecks(games: HistoryGame[], token: string): Promise<void> {
  const gamesByKey = new Map(games.flatMap((game) => (game.replay ? [[game.replay.gameKey, game] as const] : [])));
  const query: MissingOpponentDecksMessage = { type: MISSING_OPPONENT_DECKS, gameKeys: [...gamesByKey.keys()] };
  const missingGameKeys: string[] = await browser.runtime.sendMessage(query);

  for (const gameKey of missingGameKeys) {
    const game = gamesByKey.get(gameKey)!;
    const opponentId = game.players.find((player) => !player.isYou)?.playerId;
    const decks = await rpc<HistoryDeck[]>('gameHistory:decks', { gameId: game.id }, token);
    const decklist = decks.find((deck) => deck.playerId === opponentId)?.decklist ?? null;
    const captured: OpponentDeckCapturedMessage = { type: OPPONENT_DECK_CAPTURED, gameKey, decklist };
    await browser.runtime.sendMessage(captured);
  }
}
