import { describe, expect, it } from 'vitest';
import type { LiveCard, LiveChainEntry } from '../live/game-state';
import { storedReplays } from '../test-samples';
import { cardTimeline } from './card-timeline';
import type { Replay, ReplayState } from './game-record';

const card = (id: string): LiveCard => ({ id, cardCode: id.toUpperCase(), name: id, isPlaceholder: false, source: 'mainDeck', ownerPlayerId: 'me' });

function frame(actionType: string, phase: string, turn: number, board: Record<string, LiveCard[]>, chainEntries: LiveChainEntry[] = []) {
  const state = { phase, playerTurnCounts: { me: turn }, chainEntries, players: [{ id: 'me', board }], matchFormat: 'bo1', turnNumber: 0 };
  return { sequence: 0, actionType, state: state as ReplayState };
}

describe('cardTimeline', () => {
  it('follows the deal, mulligan, draws and plays of own cards', () => {
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(card) as [LiveCard, LiveCard, LiveCard, LiveCard, LiveCard];
    const replay: Replay = {
      replayId: 'ABCDE:1:1:2',
      viewerPlayerId: 'me',
      completedAt: 3,
      frames: [
        frame('respond_sideboard_skip', 'mulligan', 0, { hand: [a, b, c] }),
        frame('submit_mulligan', 'in_game', 0, { hand: [a, b, d] }),
        frame('end_turn', 'in_game', 1, { hand: [a, b, d, e] }),
        frame('move_card', 'in_game', 1, { hand: [b, d, e], base: [a] }),
        frame('chain_add', 'in_game', 2, { hand: [d, e], base: [a] }, [{ id: 'entry', card: b, sourceCardId: 'b' }]),
        frame('move_cards_to_trash_batch', 'in_game', 2, { hand: [e], base: [a], trash: [b, d] }),
        frame('move_card', 'in_game', 3, { hand: [e, a], trash: [b, d] }),
      ],
    };

    expect(cardTimeline(replay)).toEqual([
      { cardCode: 'A', dealt: true, mulliganed: false, inHandFrom: 0, playedOn: 1 },
      { cardCode: 'B', dealt: true, mulliganed: false, inHandFrom: 0, playedOn: 2 },
      { cardCode: 'C', dealt: true, mulliganed: true, inHandFrom: null, playedOn: null },
      { cardCode: 'D', dealt: false, mulliganed: false, inHandFrom: 0, playedOn: null },
      { cardCode: 'E', dealt: false, mulliganed: false, inHandFrom: 1, playedOn: null },
    ]);
  });
});

const replays = storedReplays();

describe.skipIf(replays.length === 0)('cardTimeline on a stored replay', () => {
  const cards = cardTimeline(replays.find(({ name }) => name.includes('-QC6YM-'))!.replay);
  const codes = (keep: (card: (typeof cards)[number]) => boolean) => cards.filter(keep).map(({ cardCode }) => cardCode).sort();

  it('reads the opening hand and mulligan', () => {
    expect(codes((card) => card.dealt)).toEqual(['OGN-169', 'OGN-172', 'RAD-119', 'VEN-109']);
    expect(codes((card) => card.mulliganed)).toEqual(['OGN-172']);
    expect(codes((card) => card.inHandFrom === 0)).toEqual(['OGN-169', 'OGN-173', 'RAD-119', 'VEN-109']);
  });

  it('times draws and plays by own turn, and a discard is not a play', () => {
    expect(codes((card) => card.inHandFrom === 1)).toEqual(['RAD-119']);
    expect(cards.find((card) => card.cardCode === 'VEN-109' && card.dealt)!.playedOn).toBe(3);
    expect(cards.find((card) => card.cardCode === 'OGN-198')).toMatchObject({ inHandFrom: 6, playedOn: 6 });
    expect(cards.find((card) => card.cardCode === 'OGN-169')!.playedOn).toBeNull();
  });
});
