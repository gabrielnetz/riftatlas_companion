import { describe, expect, it } from 'vitest';
import {
  applyCommit,
  gameFromSnapshot,
  opponentChangedDeck,
  opponentLegendName,
  zoneCards,
  type LiveCard,
  type PatchCommitMessage,
  type PatchOperation,
  type SnapshotMessage,
} from './game-state';
import { recordedMatchMessages } from '../test-samples';

const card = (id: string, cardCode: string): LiveCard => ({ id, cardCode, name: cardCode, isPlaceholder: false });
const placeholder = (id: string): LiveCard => ({ id, name: '', isPlaceholder: true });

function snapshot(): SnapshotMessage {
  return {
    type: 'authoritative_snapshot',
    sequence: 4,
    snapshot: {
      phase: 'in_game',
      chainEntries: [],
      players: [
        {
          id: 'me',
          board: { deck: [placeholder('deck:0'), placeholder('deck:1')], hand: [card('a', 'OGN-001')], base: [] },
        },
      ],
    },
    gameplayLog: [],
  };
}

function commit(sequence: number, ...operations: PatchOperation[]): PatchCommitMessage {
  return { type: 'authoritative_patch_commit', baseSequence: sequence - 1, sequence, action: { type: 'test' }, patch: { operations } };
}

describe('applyCommit', () => {
  it('draws: removes a deck placeholder and inserts the real card in hand', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(
        5,
        { op: 'zone_remove', playerId: 'me', zone: 'deck', cardIds: ['deck:1'] },
        { op: 'zone_insert', playerId: 'me', zone: 'hand', index: 1, cards: [card('b', 'OGN-002')] },
      ),
    );
    const me = game.snapshot.players[0]!;
    expect(zoneCards(me, 'deck').map((c) => c.id)).toEqual(['deck:0']);
    expect(zoneCards(me, 'hand').map((c) => c.id)).toEqual(['a', 'b']);
    expect(game.sequence).toBe(5);
  });

  it('moves a card, taking the updated card from the operation when given', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(5, {
        op: 'zone_move',
        cardId: 'a',
        from: { playerId: 'me', zone: 'hand' },
        to: { playerId: 'me', zone: 'base', index: 0 },
        card: { ...card('a', 'OGN-001'), exhausted: true },
      }),
    );
    const me = game.snapshot.players[0]!;
    expect(zoneCards(me, 'hand')).toEqual([]);
    expect(zoneCards(me, 'base')).toEqual([{ ...card('a', 'OGN-001'), exhausted: true }]);
  });

  it('patches and unsets card, board, player and room fields', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(
        5,
        { op: 'patch_card_fields', playerId: 'me', zone: 'hand', cardId: 'a', fields: { exhausted: true, label: 'x' } },
        { op: 'unset_card_fields', playerId: 'me', zone: 'hand', cardId: 'a', fields: ['label'] },
        { op: 'set_board_fields', playerId: 'me', fields: { recycledDeckBottomCount: 2 } },
        { op: 'set_player_fields', playerId: 'me', fields: { selectedBattlefieldCardCode: 'OGN-298' } },
        { op: 'set_room_fields', fields: { turnNumber: 3 } },
        { op: 'unset_room_fields', fields: ['phase'] },
      ),
    );
    const me = game.snapshot.players[0]!;
    expect(zoneCards(me, 'hand')[0]).toEqual({ ...card('a', 'OGN-001'), exhausted: true });
    expect(me.board.recycledDeckBottomCount).toBe(2);
    expect(me.selectedBattlefieldCardCode).toBe('OGN-298');
    expect(game.snapshot.turnNumber).toBe(3);
    expect(game.snapshot).not.toHaveProperty('phase');
  });

  it('reorders and replaces zones', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(
        5,
        { op: 'zone_reorder', playerId: 'me', zone: 'deck', cardIds: ['deck:1', 'deck:0'] },
        { op: 'zone_replace', playerId: 'me', zone: 'base', cards: [card('b', 'OGN-002')] },
      ),
    );
    const me = game.snapshot.players[0]!;
    expect(zoneCards(me, 'deck').map((c) => c.id)).toEqual(['deck:1', 'deck:0']);
    expect(zoneCards(me, 'base')).toEqual([card('b', 'OGN-002')]);
  });

  it('rejects a reorder that leaves out cards of the zone', () => {
    const game = gameFromSnapshot(snapshot());
    const reorder: PatchOperation = { op: 'zone_reorder', playerId: 'me', zone: 'deck', cardIds: ['deck:1'] };
    expect(() => applyCommit(game, commit(5, reorder))).toThrow('gives 1 of its 2 cards');
  });

  it('unsets player and board fields, replaces the log and skips the session and action clock', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(
        5,
        { op: 'set_player_fields', playerId: 'me', fields: { selectedBattlefieldCardCode: 'OGN-298' } },
        { op: 'unset_player_fields', playerId: 'me', fields: ['selectedBattlefieldCardCode'] },
        { op: 'unset_board_fields', playerId: 'me', fields: ['base'] },
        { op: 'log_insert', index: 0, entries: [{ id: 'l1' }] },
        { op: 'log_replace', entries: [{ id: 'l2' }] },
        { op: 'set_session_fields' },
        { op: 'set_action_clock' },
      ),
    );
    const me = game.snapshot.players[0]!;
    expect(me).not.toHaveProperty('selectedBattlefieldCardCode');
    expect(me.board).not.toHaveProperty('base');
    expect(game.gameplayLog).toEqual([{ id: 'l2' }]);
    expect(game.sequence).toBe(5);
  });

  it('keeps the chain and the log', () => {
    const game = gameFromSnapshot(snapshot());
    applyCommit(
      game,
      commit(
        5,
        { op: 'chain_insert', index: 0, entries: [{ id: 'c1' }, { id: 'c2' }] },
        { op: 'chain_remove', entryIds: ['c1'] },
        { op: 'log_insert', index: 0, entries: [{ id: 'l1' }, { id: 'l2' }] },
        { op: 'log_remove', entryIds: ['l2'] },
      ),
    );
    expect(game.snapshot.chainEntries).toEqual([{ id: 'c2' }]);
    expect(game.gameplayLog).toEqual([{ id: 'l1' }]);
    applyCommit(game, commit(6, { op: 'chain_replace', entries: [{ id: 'c3' }] }));
    expect(game.snapshot.chainEntries).toEqual([{ id: 'c3' }]);
  });

  it('rejects a commit that does not follow the current sequence', () => {
    const game = gameFromSnapshot(snapshot());
    expect(() => applyCommit(game, commit(7))).toThrow('builds on 6, but the state is at 4');
  });

  it('rejects a patch for a card that is not there', () => {
    const game = gameFromSnapshot(snapshot());
    const patch: PatchOperation = { op: 'patch_card_fields', playerId: 'me', zone: 'hand', cardId: 'zz', fields: {} };
    expect(() => applyCommit(game, commit(5, patch))).toThrow('Card zz is not in me hand');
  });
});

describe('opponentLegendName', () => {
  const players = (opponentLegend: LiveCard[]) => [
    { id: 'me', board: { legend: [card('mine', 'VEN-155')] } },
    { id: 'them', board: { legend: opponentLegend } },
  ];

  it("names the other player's legend", () => {
    const legend = { ...card('theirs', 'UNL-193'), name: 'Vex, Gloomist' };
    expect(opponentLegendName({ chainEntries: [], players: players([legend]) }, 'me')).toBe('Vex, Gloomist');
  });

  it('is null while the legend is hidden', () => {
    expect(opponentLegendName({ chainEntries: [], players: players([placeholder('theirs')]) }, 'me')).toBeNull();
  });
});

describe('opponentChangedDeck', () => {
  const entry = (authorPlayerId: string | undefined, text: string) => ({ id: text, authorPlayerId, text });

  it('is true once the opponent locked in sideboarding', () => {
    expect(opponentChangedDeck([entry('them', 'Them locked in sideboarding.')], 'me')).toBe(true);
  });

  it('is false when the opponent skipped it, asked to skip it or accepted that', () => {
    for (const text of [
      'Them skipped sideboarding.',
      'Them requested that all players skip sideboarding.',
      'Them accepted the request to skip sideboarding.',
    ]) {
      expect(opponentChangedDeck([entry('them', text)], 'me')).toBe(false);
    }
  });

  it("reads the opponent's newest choice and ignores the player's own", () => {
    const log = [
      entry('me', 'Me locked in sideboarding.'),
      entry('them', 'Them skipped sideboarding.'),
      entry('them', 'Them locked in sideboarding.'),
    ];
    expect(opponentChangedDeck(log, 'me')).toBe(false);
  });

  it('is null when the log shows no choice', () => {
    expect(opponentChangedDeck([entry(undefined, 'Both sideboards are locked. Mulligan up to 2 cards.')], 'me')).toBeNull();
  });
});

const recordedMessages = recordedMatchMessages();

describe.skipIf(!recordedMessages)('applyCommit on a recorded game', () => {
  it('rebuilds every board, the chain and the log of the final server snapshot', () => {
    const messages = recordedMessages!;
    const snapshots = messages.filter((m): m is SnapshotMessage => m.type === 'authoritative_snapshot');
    const final = snapshots.at(-1)!;
    const game = gameFromSnapshot(structuredClone(snapshots[0]!));
    for (const message of messages) {
      if (message.type === 'authoritative_patch_commit' && message.sequence < final.sequence) applyCommit(game, message);
    }

    // The final snapshot replaces the concession commit, which only ends the game: boards are unchanged
    // and it adds one log entry. The server keeps the newest 100 log entries.
    expect(game.snapshot.players.map((p) => p.board)).toEqual(final.snapshot.players.map((p) => p.board));
    expect(game.snapshot.chainEntries).toEqual(final.snapshot.chainEntries);
    expect(game.gameplayLog.slice(0, final.gameplayLog.length - 1)).toEqual(final.gameplayLog.slice(1));
  });
});
