import type { DecklistEntry } from '../live/game-state';
import type { GameRecord } from '../replay/game-record';
import { tally, type Tally } from './matchups';

// One change from the registered main deck, over the games that made it.
export interface SideboardChange {
  cardCode: string;
  // Copies brought in, negative for copies taken out.
  copies: number;
  games: Tally;
}

const countsOf = (entries: DecklistEntry[] = []) => new Map(entries.map(({ cardCode, count }) => [cardCode, count]));

// The games' changes to their registered main deck, most often made first.
export function sideboardChanges(records: GameRecord[]): SideboardChange[] {
  const gamesByChange = new Map<string, { cardCode: string; copies: number; games: GameRecord[] }>();
  for (const record of records) {
    const registered = countsOf(record.me.registeredDeck.mainDeck);
    const played = countsOf(record.me.deck.mainDeck);
    for (const cardCode of new Set([...registered.keys(), ...played.keys()])) {
      const copies = (played.get(cardCode) ?? 0) - (registered.get(cardCode) ?? 0);
      if (copies === 0) continue;
      const key = `${cardCode} ${copies}`;
      const change = gamesByChange.get(key) ?? { cardCode, copies, games: [] };
      change.games.push(record);
      gamesByChange.set(key, change);
    }
  }
  return [...gamesByChange.values()]
    .map(({ cardCode, copies, games }) => ({ cardCode, copies, games: tally(games) }))
    .sort((a, b) => b.games.games - a.games.games || b.copies - a.copies);
}
