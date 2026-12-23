import { describe, expect, it } from 'vitest';
import {
  applyCommit,
  gameFromSnapshot,
  zoneCards,
  type LiveCard,
  type LiveChainEntry,
  type LiveSnapshot,
  type SnapshotMessage,
} from '../live/game-state';
import type { Replay } from '../replay/game-record';
import { recordedMatchMessages, storedReplays } from '../test-samples';
import {
  chanceToDraw,
  deckView,
  livePlayerId,
  observeOwnDeck,
  startOwnDeck,
  type OwnDeck,
} from './own-deck';

const ownCard = (id: string, cardCode: string): LiveCard => ({
  id,
  cardCode,
  name: cardCode,
  isPlaceholder: false,
  source: 'mainDeck',
  ownerPlayerId: 'me',
});
const hidden = (index: number): LiveCard => ({ id: `hidden:${index}`, name: '', isPlaceholder: true, source: 'mainDeck' });
const hiddenCards = (count: number): LiveCard[] => Array.from({ length: count }, (_, index) => hidden(index));

function table(decklist: Record<string, number>, board: Record<string, unknown>, chainEntries: LiveChainEntry[] = []) {
  const mainDeck = Object.entries(decklist).map(([cardCode, count]) => ({ cardCode, name: cardCode, count }));
  const snapshot: LiveSnapshot = { chainEntries, players: [{ id: 'me', deck: { sections: { mainDeck } }, board }] };
  return snapshot;
}

function chances(snapshot: LiveSnapshot, deck: OwnDeck, ...group: string[]) {
  const view = deckView(snapshot, deck);
  return [1, 2].map((draws) => chanceToDraw(view, new Set(group), draws));
}

function cardsInDeck(snapshot: LiveSnapshot, deck: OwnDeck) {
  return Object.fromEntries(deckView(snapshot, deck).cards.map(({ cardCode, inDeck }) => [cardCode, inDeck]));
}

describe('own deck', () => {
  it('gives the chance of drawing a card group from the unseen cards', () => {
    const snapshot = table({ A: 3, B: 3, C: 4 }, { deck: hiddenCards(9), hand: [ownCard('a1', 'A')] });
    const deck = startOwnDeck(snapshot, 'me')!;

    expect(cardsInDeck(snapshot, deck)).toEqual({ A: 2, B: 3, C: 4 });
    const [next, withinTwo] = chances(snapshot, deck, 'A');
    expect(next).toBeCloseTo(2 / 9);
    expect(withinTwo).toBeCloseTo(1 - (7 / 9) * (6 / 8));
    const [groupNext, groupWithinTwo] = chances(snapshot, deck, 'A', 'B');
    expect(groupNext).toBeCloseTo(5 / 9);
    expect(groupWithinTwo).toBeCloseTo(1 - (4 / 9) * (3 / 8));
  });

  it('counts a card on the chain once, whether or not it is still on the board', () => {
    const unitAbility = { id: 'chain1', card: ownCard('chain-a', 'A'), sourceCardId: 'a1' };
    const spell = { id: 'chain2', card: ownCard('chain-b', 'B'), sourceCardId: 'b1' };
    const snapshot = table({ A: 2, B: 2 }, { deck: hiddenCards(2), base: [ownCard('a1', 'A')] }, [unitAbility, spell]);

    expect(cardsInDeck(snapshot, startOwnDeck(snapshot, 'me')!)).toEqual({ A: 1, B: 1 });
  });

  it('knows a peeked card on top of the deck', () => {
    const deckZone = [...hiddenCards(8), ownCard('b1', 'B')];
    const snapshot = table({ A: 3, B: 3, C: 4 }, { deck: deckZone, hand: [ownCard('a1', 'A')] });
    const deck = startOwnDeck(snapshot, 'me')!;

    expect(cardsInDeck(snapshot, deck).B).toBe(3);
    expect(chances(snapshot, deck, 'B')).toEqual([1, 1]);
    const [next, withinTwo] = chances(snapshot, deck, 'A');
    expect(next).toBe(0);
    expect(withinTwo).toBeCloseTo(2 / 8);
  });

  it('keeps cards the mulligan recycled to the bottom out of the top draws', () => {
    const decklist = { A: 2, B: 8 };
    const deck = startOwnDeck(table(decklist, { deck: hiddenCards(8), hand: [ownCard('a1', 'A'), ownCard('b1', 'B')] }), 'me')!;
    const afterMulligan = table(decklist, {
      deck: hiddenCards(8),
      hand: [ownCard('b1', 'B'), ownCard('b2', 'B')],
      recycledDeckBottomCount: 1,
    });
    observeOwnDeck(deck, afterMulligan);

    expect(deck.recycledToBottom).toEqual(['A']);
    const [next, withinTwo] = chances(afterMulligan, deck, 'A');
    expect(next).toBeCloseTo(1 / 7);
    expect(withinTwo).toBeCloseTo(1 - (6 / 7) * (5 / 6));
  });

  it('uses the deck as sideboarded after tracking started', () => {
    const deck = startOwnDeck(table({ A: 3, B: 3 }, { deck: hiddenCards(6) }), 'me')!;
    const sideboarded = table({ A: 2, B: 3, C: 1 }, { deck: hiddenCards(6) });
    observeOwnDeck(deck, sideboarded);

    expect(cardsInDeck(sideboarded, deck)).toEqual({ A: 2, B: 3, C: 1 });
  });

  it('records no recycled cards when more cards left sight than the recycle count rose', () => {
    const decklist = { A: 2, B: 8 };
    const deck = startOwnDeck(table(decklist, { deck: hiddenCards(8), hand: [ownCard('a1', 'A'), ownCard('b1', 'B')] }), 'me')!;
    observeOwnDeck(deck, table(decklist, { deck: hiddenCards(10), hand: [], recycledDeckBottomCount: 1 }));

    expect(deck.recycledToBottom).toEqual([]);
  });
});

function expectEveryDeckCardAccounted(snapshot: LiveSnapshot, deck: OwnDeck) {
  const view = deckView(snapshot, deck);
  const counts = view.cards.map(({ inDeck }) => inDeck);
  const player = snapshot.players.find((candidate) => candidate.id === deck.playerId)!;
  expect(counts.filter((count) => count < 0)).toEqual([]);
  expect(counts.reduce((sum, count) => sum + count, 0)).toBe(zoneCards(player, 'deck').length);
  expect(view.order.length).toBe(zoneCards(player, 'deck').length);
}

// A full-information replay frame as the player's live view shows it: their own
// deck is placeholders, except cards they have peeked at.
function liveView(state: LiveSnapshot, playerId: string): LiveSnapshot {
  const players = state.players.map((player) => {
    if (player.id !== playerId) return player;
    const peeked = new Set((player.board.deckPeek as { cardIds: string[] } | undefined)?.cardIds);
    const deckZone = zoneCards(player, 'deck').map((card, index) => (peeked.has(card.id) ? card : hidden(index)));
    return { ...player, board: { ...player.board, deck: deckZone } };
  });
  return { ...state, players };
}

const replays = storedReplays();
const recordedMessages = recordedMatchMessages();

describe.skipIf(replays.length === 0)('own deck on stored replays', () => {
  it.each(replays)('accounts for every deck card on every frame of $name', ({ replay }) => {
    const deck = startOwnDeck(replay.frames[0]!.state, replay.viewerPlayerId)!;
    for (const { state } of replay.frames) expectEveryDeckCardAccounted(state, deck);
  });

  it('finds the recycled cards at the bottom of full-information decks', () => {
    const viewersDeck = ({ viewerPlayerId, frames }: Replay) =>
      zoneCards(frames[0]!.state.players.find((player) => player.id === viewerPlayerId)!, 'deck');
    const fullInformation = replays.filter(({ replay }) => viewersDeck(replay).every((card) => !card.isPlaceholder));
    expect(fullInformation.length).toBeGreaterThan(0);

    for (const { replay } of fullInformation) {
      const me = replay.viewerPlayerId;
      const deck = startOwnDeck(liveView(replay.frames[0]!.state, me), me)!;
      for (const { state } of replay.frames) {
        observeOwnDeck(deck, liveView(state, me));
        const fullDeck = zoneCards(state.players.find((player) => player.id === me)!, 'deck');
        const bottom = fullDeck.slice(0, deck.recycledToBottom.length).map((card) => card.cardCode);
        expect(bottom.sort()).toEqual([...deck.recycledToBottom].sort());
      }
      expect(deck.recycledToBottom.length).toBe(deck.recycledCount);
      expect(deck.recycledCount).toBeGreaterThan(0);
    }
  });
});

describe.skipIf(!recordedMessages)('own deck on a recorded game', () => {
  it('follows the live state through the mulligan and every commit', () => {
    const [first, ...rest] = recordedMessages!;
    const game = gameFromSnapshot(first as SnapshotMessage);
    const deck = startOwnDeck(game.snapshot, livePlayerId(game.snapshot)!)!;
    const final = rest.at(-1)!;
    for (const message of rest) {
      if (message.type !== 'authoritative_patch_commit' || message.sequence >= final.sequence) continue;
      applyCommit(game, message);
      observeOwnDeck(deck, game.snapshot);
      expectEveryDeckCardAccounted(game.snapshot, deck);
    }

    expect(deck.recycledToBottom.sort()).toEqual(['OGN-199', 'UNL-153']);
  });
});
