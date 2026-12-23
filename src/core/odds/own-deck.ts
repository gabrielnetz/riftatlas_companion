import { zoneCards, type DecklistEntry, type LiveCard, type LiveSnapshot } from '../live/game-state';
import { chanceOfMissing } from './hypergeometric';

// The player's own main deck, from their live view of the match. The server
// sends the deck as placeholders, top card last, except cards the player has
// peeked at. Cards are told apart by card code.

type CardCounts = Map<string, number>;

export interface OwnDeck {
  playerId: string;
  // Cards the mulligan put on the bottom of the deck; their order there is unknown.
  recycledToBottom: string[];
  // The last observed state, to tell which cards the next one recycles.
  inSight: Map<string, string>;
  recycledCount: number;
}

// Unseen cards are either recycled ones still on the bottom or any of the rest.
type PoolName = 'recycled' | 'rest';
type DeckSlot = { card: string } | { pool: PoolName };

// What the side panel shows, as plain data so it can be sent between extension pages.
export interface DeckView {
  cards: { cardCode: string; name: string; copies: number; inDeck: number }[];
  // The deck from the top: peeked cards are known, every other slot is a random card of its pool.
  order: DeckSlot[];
  pools: Record<PoolName, Record<string, number>>;
}

type OwnCard = LiveCard & { cardCode: string };

export function isOwnMainDeckCard(card: LiveCard | undefined, playerId: string): card is OwnCard {
  return card?.ownerPlayerId === playerId && card.source === 'mainDeck' && !card.isPlaceholder && !!card.cardCode;
}

// Own main-deck cards the player can see, card id to card code: on any board,
// peeked deck cards included, or on the chain. A unit whose ability is on the
// chain also stays on the board, so chain cards are keyed by their source card.
function cardsInSight(snapshot: LiveSnapshot, playerId: string): Map<string, string> {
  const inSight = new Map<string, string>();
  for (const player of snapshot.players) {
    for (const zone of Object.keys(player.board)) {
      for (const card of zoneCards(player, zone)) {
        if (isOwnMainDeckCard(card, playerId)) inSight.set(card.id, card.cardCode);
      }
    }
  }
  for (const { card, sourceCardId } of snapshot.chainEntries) {
    if (isOwnMainDeckCard(card, playerId)) inSight.set(sourceCardId ?? card.id, card.cardCode);
  }
  return inSight;
}

function deckZone(snapshot: LiveSnapshot, playerId: string): LiveCard[] {
  const player = snapshot.players.find((candidate) => candidate.id === playerId);
  return player ? zoneCards(player, 'deck') : [];
}

function recycledCount(snapshot: LiveSnapshot, playerId: string): number {
  const count = snapshot.players.find((player) => player.id === playerId)?.board.recycledDeckBottomCount;
  return typeof count === 'number' ? count : 0;
}

export function livePlayerId(snapshot: LiveSnapshot): string | undefined {
  return snapshot.players.find((player) => player.deck)?.id;
}

// Read from each new state: sideboarding replaces the deck after the game has started.
function mainDecklist(snapshot: LiveSnapshot, playerId: string): DecklistEntry[] | undefined {
  return snapshot.players.find((player) => player.id === playerId)?.deck?.sections.mainDeck;
}

export function startOwnDeck(snapshot: LiveSnapshot, playerId: string): OwnDeck | null {
  if (!mainDecklist(snapshot, playerId)) return null;
  return {
    playerId,
    recycledToBottom: [],
    inSight: cardsInSight(snapshot, playerId),
    recycledCount: recycledCount(snapshot, playerId),
  };
}

// Call with each new state. When the recycle count rises by as many cards as
// went out of sight, those are the cards now on the bottom of the deck.
export function observeOwnDeck(deck: OwnDeck, snapshot: LiveSnapshot): void {
  const inSight = cardsInSight(snapshot, deck.playerId);
  const count = recycledCount(snapshot, deck.playerId);
  const outOfSight = [...deck.inSight].filter(([id]) => !inSight.has(id)).map(([, code]) => code);
  if (count > deck.recycledCount && outOfSight.length === count - deck.recycledCount) {
    deck.recycledToBottom.push(...outOfSight);
  }
  deck.inSight = inSight;
  deck.recycledCount = count;
}

function addCount(counts: CardCounts, code: string, change: number): void {
  counts.set(code, (counts.get(code) ?? 0) + change);
}

function total(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

function countOf(counts: Record<string, number>, group: ReadonlySet<string>): number {
  return [...group].reduce((sum, code) => sum + (counts[code] ?? 0), 0);
}

export function deckView(snapshot: LiveSnapshot, deck: OwnDeck): DeckView {
  const decklist = mainDecklist(snapshot, deck.playerId)!;
  // The cards behind the placeholders: the decklist minus every card in sight.
  const unseen: CardCounts = new Map(decklist.map(({ cardCode, count }) => [cardCode, count]));
  for (const code of cardsInSight(snapshot, deck.playerId).values()) addCount(unseen, code, -1);

  // A recycled card is still on the bottom unless every unseen copy of it is gone.
  const recycled: CardCounts = new Map();
  for (const code of deck.recycledToBottom) {
    if ((unseen.get(code) ?? 0) > (recycled.get(code) ?? 0)) addCount(recycled, code, 1);
  }
  const rest: CardCounts = new Map([...unseen].map(([code, count]) => [code, count - (recycled.get(code) ?? 0)]));
  const pools = { recycled: Object.fromEntries(recycled), rest: Object.fromEntries(rest) };

  const inDeck = new Map(unseen);
  let placeholdersBelow = 0;
  const order = deckZone(snapshot, deck.playerId).map((card): DeckSlot => {
    if (!isOwnMainDeckCard(card, deck.playerId)) {
      return { pool: placeholdersBelow++ < total(pools.recycled) ? 'recycled' : 'rest' };
    }
    addCount(inDeck, card.cardCode, 1);
    return { card: card.cardCode };
  });

  return {
    cards: decklist.map(({ cardCode, name, count }) => ({
      cardCode,
      name,
      copies: count,
      inDeck: inDeck.get(cardCode) ?? 0,
    })),
    order: order.reverse(),
    pools,
  };
}

// Chance that the next `draws` cards off the top include a card of `group`.
export function chanceToDraw(view: DeckView, group: ReadonlySet<string>, draws: number): number {
  const drawn = view.order.slice(0, draws);
  if (drawn.some((slot) => 'card' in slot && group.has(slot.card))) return 1;

  const chanceToMissFrom = (pool: PoolName) =>
    chanceOfMissing(
      total(view.pools[pool]),
      countOf(view.pools[pool], group),
      drawn.filter((slot) => 'pool' in slot && slot.pool === pool).length,
    );
  return 1 - chanceToMissFrom('recycled') * chanceToMissFrom('rest');
}
