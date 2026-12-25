import { describe, expect, it } from 'vitest';
import type { GameRecord } from '../replay/game-record';
import { matchTally } from '../stats/matchups';
import { groupMateData, memberRecord, splitMemberGameKey } from './group-mates';
import { colourOrder, groupMateIds, ME, shownPlayerNames } from './players';

function game(won: boolean, gameNumber: number): GameRecord {
  return {
    gameKey: `ROOM1:100:${gameNumber}:${gameNumber}00`,
    matchKey: 'ROOM1:100',
    roomCode: 'ROOM1',
    matchFormat: 'bo3',
    gameNumber,
    won,
    me: { deckKey: 'mainDeck:3xOGN-001' },
  } as GameRecord;
}

describe('memberRecord', () => {
  it('keys a game apart from the same game seen by another player', () => {
    const mine = game(true, 1);
    const theirs = memberRecord('alice', game(false, 1));
    expect(theirs).toMatchObject({
      player: 'alice',
      gameKey: `alice/${mine.gameKey}`,
      matchKey: 'alice/ROOM1:100',
      roomCode: 'alice/ROOM1',
      me: { deckKey: 'alice/mainDeck:3xOGN-001' },
    });
    expect(splitMemberGameKey(theirs.gameKey)).toEqual({ userId: 'alice', gameKey: mine.gameKey });
    expect(splitMemberGameKey(mine.gameKey)).toBeNull();
  });

  it('keeps each side of a match the two played against each other', () => {
    const mine = [game(true, 1), game(false, 2), game(true, 3)];
    const theirs = [game(false, 1), game(true, 2), game(false, 3)].map((record) => memberRecord('alice', record));
    expect(matchTally([...mine, ...theirs])).toEqual({ wins: 1, games: 2 });
  });
});

describe('groupMateData', () => {
  it('keys notes, list names and labels as their games, leaving out notes taken outside a game', () => {
    const note = { roomCode: 'ROOM1', phase: null, turnNumber: 3, sequence: null, label: null, text: 'Misplay', createdAt: 1 };
    const data = groupMateData([
      {
        userId: 'alice',
        name: 'Alice',
        notes: [note, { ...note, roomCode: null, createdAt: 2 }],
        opponentDecks: [],
        listNames: [{ deckKey: 'deck', name: 'Kennen aggro' }],
        labels: [{ kind: 'match', key: 'ROOM1:100', labels: ['testing'] }],
      },
    ]);
    expect(data.notes).toEqual([{ ...note, roomCode: 'alice/ROOM1' }]);
    expect(data.listNames).toEqual(new Map([['alice/deck', 'Kennen aggro']]));
    expect(data.labels.match).toEqual(new Map([['alice/ROOM1:100', ['testing']]]));
  });
});

describe('players', () => {
  const players = {
    myUserId: 'me',
    mates: new Map([
      ['alice', 'Alice'],
      ['bob', 'Bob'],
    ]),
    groups: [{ id: 'g', name: 'Testers', memberIds: ['me', 'bob', 'alice'] }],
  };

  it("lists a group's members other than the user", () => {
    expect(groupMateIds(players.groups[0]!, 'me')).toEqual(['bob', 'alice']);
  });

  it('names the shown players, the user first', () => {
    expect(shownPlayerNames(new Set(['bob', null, 'alice']), players)).toEqual([ME, 'Alice', 'Bob']);
    expect(shownPlayerNames(new Set(['bob']), players)).toEqual(['Bob']);
  });

  it('orders players for colours, the user first, then group-mates by name', () => {
    expect(colourOrder({ ...players, mates: new Map([['bob', 'Bob'], ['alice', 'Alice']]) })).toEqual([null, 'alice', 'bob']);
  });
});
