import { describe, expect, it } from 'vitest';
import type { TournamentList } from '../decks/riftools';
import type { DecklistEntry, LiveCard, LiveSnapshot, SnapshotMessage } from '../live/game-state';
import { recordedMatchMessages } from '../test-samples';
import { battlefieldShares, faceDownOdds, listOdds, opponentSight, type OpponentSight } from './opponent-deck';

const faceDown = (id: string): LiveCard => ({ id, name: '', isPlaceholder: true, source: 'mainDeck' });
const faceUp = (id: string, name: string, fields: Partial<LiveCard> = {}): LiveCard => ({
  id,
  name,
  isPlaceholder: false,
  source: 'mainDeck',
  ...fields,
});

describe('opponentSight', () => {
  const snapshot: LiveSnapshot = {
    players: [
      { id: 'me', board: { hand: [faceUp('mine', 'Mine')] } },
      {
        id: 'them',
        board: {
          hand: [faceDown('h1'), faceDown('h2')],
          deck: [faceDown('d1'), faceDown('d2'), faceDown('d3')],
          battlefieldA: [faceDown('hidden'), faceUp('unit', 'Unit')],
          trash: [faceUp('t1', 'Spell'), faceUp('t2', 'Spell')],
          champion: [faceUp('champ', 'Champion', { source: 'champion' })],
          runeArea: [faceUp('r1', 'Rune', { source: 'rune', exhausted: true }), faceUp('r2', 'Rune', { source: 'rune' })],
          floatingEnergy: 1,
        },
      },
    ],
    chainEntries: [
      { id: 'ability', card: faceUp('ability-card', 'Unit', { ownerPlayerId: 'them' }), sourceCardId: 'unit' },
      { id: 'spell', card: faceUp('s1', 'Spell', { ownerPlayerId: 'them' }) },
    ],
  };

  it("counts the opponent's face-down cards, revealed cards and open energy", () => {
    expect(opponentSight(snapshot, 'me')).toEqual({
      unseen: 6,
      unseenInHand: 2,
      faceDownOnBoard: 1,
      revealed: { Unit: 1, Spell: 3 },
      openEnergy: 2,
    });
  });
});

const recordedMessages = recordedMatchMessages();

describe.skipIf(!recordedMessages)('opponentSight on a recorded game', () => {
  it('sees every main deck card as either face down or revealed', () => {
    for (const message of recordedMessages!.filter((m): m is SnapshotMessage => m.type === 'authoritative_snapshot')) {
      const me = message.snapshot.players.find((player) => player.deck)!;
      const sight = opponentSight(message.snapshot, me.id);
      const revealed = Object.values(sight.revealed).reduce((sum, count) => sum + count, 0);
      expect(sight.unseen + revealed).toBe(39);
    }
  });
});

function list(mainDeck: DecklistEntry[], sideboard: DecklistEntry[] = [], battlefields: DecklistEntry[] = []): TournamentList {
  return { path: '', eventName: '', eventDate: '', players: 0, rank: 0, sections: { mainDeck, sideboard, battlefields } };
}

const sight = (fields: Partial<OpponentSight>): OpponentSight => ({
  unseen: 10,
  unseenInHand: 0,
  faceDownOnBoard: 0,
  revealed: {},
  openEnergy: 0,
  ...fields,
});

describe('listOdds', () => {
  it('averages copies, counting a list without the card as 0', () => {
    const lists = [
      list([{ cardCode: 'A', name: 'Card A', count: 3 }]),
      list([
        { cardCode: 'A', name: 'Card A', count: 2 },
        { cardCode: 'B', name: 'Card B', count: 1 },
      ]),
    ];
    expect(listOdds(lists, sight({})).mainDeck.map(({ name, copies }) => [name, copies])).toEqual([
      ['Card A', 2.5],
      ['Card B', 0.5],
    ]);
  });

  it('counts an alt art as its card', () => {
    const lists = [list([{ cardCode: 'A', name: 'Card A', count: 2 }]), list([{ cardCode: 'AA', name: 'Card A', count: 2 }])];
    expect(listOdds(lists, sight({})).mainDeck).toEqual([{ cardCode: 'A', name: 'Card A', copies: 2, chanceInHand: 0 }]);
  });

  it('takes revealed copies off the main deck first, then the sideboard', () => {
    const lists = [list([{ cardCode: 'A', name: 'Card A', count: 1 }], [{ cardCode: 'A', name: 'Card A', count: 2 }])];
    const odds = listOdds(lists, sight({ revealed: { 'Card A': 2 } }));
    expect(odds.mainDeck[0]!.copies).toBe(0);
    expect(odds.sideboard[0]!.copies).toBe(1);
  });

  it('gives the chance that the hand holds an unrevealed copy, averaged over the lists', () => {
    // One copy among 4 unseen cards, 2 of them in hand: 1 - (3/4)(2/3) = 1/2.
    const lists = [list([{ cardCode: 'A', name: 'Card A', count: 1 }]), list([])];
    const odds = listOdds(lists, sight({ unseen: 4, unseenInHand: 2 }));
    expect(odds.mainDeck[0]!.chanceInHand).toBeCloseTo(0.25);
  });
});

const card = (name: string, count: number): DecklistEntry => ({ cardCode: name, name, count });

describe('battlefieldShares', () => {
  it('gives the share of lists running each battlefield, the most run first', () => {
    const lists = [list([], [], [card('A', 1), card('B', 1)]), list([], [], [card('B', 1), card('C', 1)])];
    expect(battlefieldShares(lists).map(({ name, share }) => [name, share])).toEqual([
      ['B', 1],
      ['A', 0.5],
      ['C', 0.5],
    ]);
  });
});

describe('faceDownOdds', () => {
  const hidden = new Set(['X', 'Y', 'Z']);
  const isHidden = (candidate: { name: string }) => hidden.has(candidate.name);

  it('weighs Hidden cards by unrevealed copies and leaves out lists without any', () => {
    const lists = [list([card('X', 2), card('Y', 1), card('Other', 3)]), list([card('Other', 3)])];
    const odds = faceDownOdds(lists, sight({}), { isHidden, withSideboard: false });
    expect(odds.map(({ name, share }) => [name, share])).toEqual([
      ['X', 2 / 3],
      ['Y', 1 / 3],
    ]);
  });

  it('takes off revealed copies and adds the sideboard only when asked', () => {
    const lists = [list([card('X', 2), card('Y', 1)], [card('Z', 1)])];
    const odds = (withSideboard: boolean) =>
      faceDownOdds(lists, sight({ revealed: { X: 1 } }), { isHidden, withSideboard }).map(({ name, share }) => [name, share]);
    expect(odds(false)).toEqual([
      ['X', 0.5],
      ['Y', 0.5],
    ]);
    expect(odds(true)).toEqual([
      ['X', 1 / 3],
      ['Y', 1 / 3],
      ['Z', 1 / 3],
    ]);
  });
});
