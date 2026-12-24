import type { Card } from '@/src/core/cards/catalog';
import type { DecklistEntry } from '@/src/core/live/game-state';
import type { GameNote } from '@/src/core/notes/note';
import type { CardInGame } from '@/src/core/replay/card-timeline';
import { deckKey, type GameRecord } from '@/src/core/replay/game-record';

// Made-up games for trying the dashboard without real replays (dashboard.html?demo).
// Seeded, so every load shows the same games: six weeks of evening sessions with
// two legends, list versions that improve some matchups, and an edge on the play.
// Lists are built from the card catalog, and every card has a hidden strength
// that shifts the win chance of the games it is drawn in.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const DAYS = 42;
const PLAY_EDGE = 0.06;
const COPIES = 3;
const CARDS_PER_LIST = 13;
const SWAPS_PER_VERSION = 2;
const DECK_CARD_TYPES = new Set(['Unit', 'Spell', 'Gear']);
const OPENING_HAND = 4;
const MULLIGANED_FROM_COST = 5;
const MAX_MULLIGANED = 2;
// Win chance lost per mulliganed card.
const MULLIGAN_COST = 0.04;
// Opponent decks come from their own random sequence, so the games stay the same.
const OPPONENT_DECK_SEED = 20261223;
const PRIVATE_DECK_SHARE = 0.25;
const BATTLEFIELDS_PER_DECK = 3;
const SIDING_SEED = 20261224;
const SIDEBOARD_CARDS = 4;
const SIDEBOARD_COPIES = 2;
// Shares of games played with a swap: a match's first game, and later ones.
const FIRST_GAME_SIDING = 0.3;
const LATER_GAME_SIDING = 0.8;

const KENNEN = 'VEN-155';
const VEX = 'UNL-193';
const MASTER_YI = 'OGS-019';
const RENEKTON = 'VEN-141';
const JINX = 'OGN-251';
const VIKTOR = 'OGN-265';
const DRAVEN = 'SFD-185';
const IRELIA = 'SFD-195';
const AHRI = 'OGN-255';
const SETT = 'OGN-269';
const KAISA = 'OGN-247';

// How often each legend shows up across the table.
const OPPONENT_SHARES: [string, number][] = [
  [MASTER_YI, 0.2],
  [RENEKTON, 0.15],
  [JINX, 0.12],
  [VIKTOR, 0.1],
  [DRAVEN, 0.1],
  [IRELIA, 0.1],
  [AHRI, 0.08],
  [SETT, 0.08],
  [KAISA, 0.07],
];

const BASE_WIN_RATE: Record<string, Record<string, number>> = {
  [KENNEN]: { [MASTER_YI]: 0.42, [RENEKTON]: 0.58, [JINX]: 0.54, [VIKTOR]: 0.48, [DRAVEN]: 0.55, [IRELIA]: 0.5, [AHRI]: 0.6, [SETT]: 0.46, [KAISA]: 0.52 },
  [VEX]: { [MASTER_YI]: 0.56, [RENEKTON]: 0.4, [JINX]: 0.47, [VIKTOR]: 0.58, [DRAVEN]: 0.44, [IRELIA]: 0.57, [AHRI]: 0.5, [SETT]: 0.52, [KAISA]: 0.49 },
};

const OPPONENT_BATTLEFIELDS = ['VEN-162', 'OGN-287', 'SFD-214', 'UNL-215', 'OGN-289', 'VEN-160', 'RAD-160', 'SFD-217', 'OGN-284'];

const NOTE_TEXTS: [label: string | null, text: string][] = [
  ['misplay', 'Attacked into open Reaction mana and lost the battlefield'],
  ['misplay', 'Kept a hand with no early unit on the draw'],
  [null, 'They run more removal than the lists I tested against'],
  ['misplay', 'Forgot the legend ability on my turn 4'],
  [null, 'Their Hidden card was a combat trick, not removal'],
  ['sideboard', 'Board out the expensive units here, too slow'],
  [null, 'Mulligan hard for early units in this matchup'],
  ['misplay', 'Held up a Reaction for too long and fell behind on board'],
];

interface DemoList {
  legend: string;
  version: number;
  battlefields: string[];
  // The days of the six weeks the list was played.
  firstDay: number;
  lastDay: number;
  // Win rate added to every matchup, and to single matchups.
  edge: number;
  matchupEdges: Record<string, number>;
}

const LISTS: DemoList[] = [
  { legend: KENNEN, version: 1, battlefields: ['OGN-298', 'RAD-157', 'SFD-212'], firstDay: 0, lastDay: 15, edge: 0, matchupEdges: {} },
  { legend: KENNEN, version: 2, battlefields: ['OGN-298', 'RAD-157', 'SFD-212'], firstDay: 13, lastDay: 28, edge: 0, matchupEdges: { [MASTER_YI]: 0.18, [JINX]: -0.08 } },
  { legend: KENNEN, version: 3, battlefields: ['OGN-298', 'RAD-157', 'UNL-207'], firstDay: 27, lastDay: DAYS - 1, edge: 0.06, matchupEdges: { [MASTER_YI]: 0.15 } },
  { legend: VEX, version: 1, battlefields: ['UNL-207', 'RAD-166', 'UNL-211'], firstDay: 0, lastDay: 20, edge: 0, matchupEdges: {} },
  { legend: VEX, version: 2, battlefields: ['UNL-207', 'RAD-166', 'UNL-211'], firstDay: 18, lastDay: DAYS - 1, edge: 0.03, matchupEdges: { [RENEKTON]: 0.18 } },
];

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoCard {
  cardCode: string;
  name: string;
  cost: number;
  // Win chance added when the card is played, half of it when it only sits in hand.
  strength: number;
}

interface DemoListCards {
  main: DemoCard[];
  sideboard: DemoCard[];
}

// One copy each of some sideboard cards in, for as many main deck cards out.
interface Swap {
  in: DemoCard[];
  out: DemoCard[];
}

function shuffled<Item>(items: Item[], random: () => number): Item[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

// Base printings of deck cards in the legend's domains.
function legendCards(catalog: Card[], legend: string): Card[] {
  const domains = catalog.find((card) => card.id === legend)?.domains ?? [];
  return catalog.filter(
    (card) =>
      card.id === card.baseCardId &&
      DECK_CARD_TYPES.has(card.type) &&
      card.energyCost !== null &&
      card.domains.length > 0 &&
      card.domains.every((domain) => domains.includes(domain)),
  );
}

// The cards of each list: cards of its legend, a few of them swapped in each
// new version, and a sideboard shared by the versions. None without a catalog.
function listCards(catalog: Card[], random: () => number): Map<DemoList, DemoListCards> {
  const cardsOf = new Map<DemoList, DemoListCards>();
  for (const legend of [KENNEN, VEX]) {
    const pool = shuffled(legendCards(catalog, legend), random).map((card) => ({
      cardCode: card.id,
      name: card.name,
      cost: card.energyCost!,
      strength: random() * 0.06 - 0.032,
    }));
    const versions = LISTS.filter((list) => list.legend === legend);
    if (pool.length < CARDS_PER_LIST + versions.length * SWAPS_PER_VERSION) continue;
    const sideboardFrom = CARDS_PER_LIST + versions.length * SWAPS_PER_VERSION;
    const sideboard = pool.slice(sideboardFrom, sideboardFrom + SIDEBOARD_CARDS);
    versions.forEach((list, index) => {
      const swapped = index * SWAPS_PER_VERSION;
      const main = [...pool.slice(swapped, CARDS_PER_LIST), ...pool.slice(CARDS_PER_LIST, CARDS_PER_LIST + swapped)];
      cardsOf.set(list, { main, sideboard });
    });
  }
  return cardsOf;
}

// One list per opponent legend. None without a catalog.
function opponentDecks(catalog: Card[], random: () => number, nameOf: (cardCode: string) => string) {
  const decks = new Map<string, Record<string, DecklistEntry[]>>();
  for (const [legend] of OPPONENT_SHARES) {
    const cards = shuffled(legendCards(catalog, legend), random).slice(0, CARDS_PER_LIST);
    if (cards.length < CARDS_PER_LIST) continue;
    decks.set(legend, {
      legend: [{ cardCode: legend, name: nameOf(legend), count: 1 }],
      battlefields: shuffled(OPPONENT_BATTLEFIELDS, random)
        .slice(0, BATTLEFIELDS_PER_DECK)
        .map((cardCode) => ({ cardCode, name: nameOf(cardCode), count: 1 })),
      mainDeck: cards.map((card) => ({ cardCode: card.id, name: card.name, count: COPIES })),
    });
  }
  return decks;
}

function listDeck({ legend, version, battlefields }: DemoList, { main, sideboard }: DemoListCards, nameOf: (cardCode: string) => string) {
  return {
    legend: [{ cardCode: legend, name: nameOf(legend), count: 1 }],
    battlefields: battlefields.map((cardCode) => ({ cardCode, name: nameOf(cardCode), count: 1 })),
    mainDeck: main.length
      ? main.map(({ cardCode, name }) => ({ cardCode, name, count: COPIES }))
      : [{ cardCode: `demo-${legend}-${version}`, name: `Demo list ${version}`, count: CARDS_PER_LIST * COPIES }],
    sideboard: sideboard.map(({ cardCode, name }) => ({ cardCode, name, count: SIDEBOARD_COPIES })),
  };
}

function swapAgainstOpponent({ main, sideboard }: DemoListCards, random: () => number): Swap {
  const swaps = Math.min(sideboard.length, 1 + Math.floor(random() * 2));
  return { in: shuffled(sideboard, random).slice(0, swaps), out: shuffled(main, random).slice(0, swaps) };
}

// The main deck a game was played with, by card.
function playedCards(main: DemoCard[], swap: Swap | null): { card: DemoCard; count: number }[] {
  const out = new Set(swap?.out);
  return [
    ...main.map((card) => ({ card, count: out.has(card) ? COPIES - 1 : COPIES })),
    ...(swap?.in ?? []).map((card) => ({ card, count: 1 })),
  ];
}

// Deals and mulligans expensive cards, then draws a card each turn and plays
// what the turn's energy allows. Returns the cards that reached the hand and the
// win chance their strength adds.
function playCards(deck: { card: DemoCard; count: number }[], ownTurns: number, random: () => number) {
  const copies = shuffled(
    deck.flatMap(({ card, count }) =>
      Array.from({ length: count }, () => ({
        card,
        inGame: { cardCode: card.cardCode, dealt: false, mulliganed: false, inHandFrom: null, playedOn: null } as CardInGame,
      })),
    ),
    random,
  );
  const library = [...copies];
  const hand = library.splice(0, OPENING_HAND);
  for (const { inGame } of hand) Object.assign(inGame, { dealt: true, inHandFrom: 0 });
  for (const copy of hand.filter(({ card }) => card.cost >= MULLIGANED_FROM_COST).slice(0, MAX_MULLIGANED)) {
    Object.assign(copy.inGame, { mulliganed: true, inHandFrom: null });
    hand.splice(hand.indexOf(copy), 1);
    library.push(copy);
    const replacement = library.shift()!;
    replacement.inGame.inHandFrom = 0;
    hand.push(replacement);
  }
  for (let turn = 1; turn <= ownTurns; turn++) {
    // A list has no cards without a catalog.
    const drawn = library.shift();
    if (drawn) {
      drawn.inGame.inHandFrom ??= turn;
      hand.push(drawn);
    }
    let energy = turn + 1;
    for (const copy of [...hand].sort((a, b) => b.card.cost - a.card.cost)) {
      if (copy.card.cost > energy || random() < 0.2) continue;
      energy -= copy.card.cost;
      copy.inGame.playedOn = turn;
      hand.splice(hand.indexOf(copy), 1);
    }
  }
  const seen = copies.filter(({ inGame }) => inGame.dealt || inGame.inHandFrom !== null);
  const held = seen.filter(({ inGame }) => inGame.inHandFrom !== null);
  const mulliganed = seen.filter(({ inGame }) => inGame.mulliganed).length;
  const edge =
    held.reduce((sum, { card, inGame }) => sum + (inGame.playedOn === null ? card.strength / 2 : card.strength), 0) -
    mulliganed * MULLIGAN_COST;
  return { timeline: seen.map(({ inGame }) => inGame), edge };
}

export function demoData(now: number, catalog: Card[], seed: number): { records: GameRecord[]; notes: GameNote[] } {
  const random = seededRandom(seed);
  const cardsOf = listCards(catalog, random);
  const nameOf = (cardCode: string) => catalog.find((card) => card.id === cardCode)?.name ?? cardCode;
  const deckRandom = seededRandom(OPPONENT_DECK_SEED);
  const decksOfOpponents = opponentDecks(catalog, deckRandom, nameOf);
  const sidingRandom = seededRandom(SIDING_SEED);
  const swaps = new Map<string, Swap>();
  const between = (low: number, high: number) => low + random() * (high - low);
  const wholeBetween = (low: number, high: number) => Math.floor(between(low, high + 1));
  const pick = <Item>(items: Item[]) => items[Math.floor(random() * items.length)]!;
  const pickOpponent = () => {
    let roll = random();
    for (const [legend, share] of OPPONENT_SHARES) {
      roll -= share;
      if (roll < 0) return legend;
    }
    return OPPONENT_SHARES[0]![0];
  };
  const roomCode = () => Array.from({ length: 5 }, () => pick([...'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'])).join('');

  const records: GameRecord[] = [];
  const today = new Date(now).setHours(0, 0, 0, 0);
  let sessions = 0;
  for (let day = 0; day < DAYS; day++) {
    if (random() < 0.4) continue;
    // Sessions take turns between the two legends.
    const legend = sessions++ % 2 ? VEX : KENNEN;
    const list = pick(LISTS.filter((list) => list.legend === legend && list.firstDay <= day && day <= list.lastDay));
    const cards = cardsOf.get(list) ?? { main: [], sideboard: [] };
    const registeredDeck = listDeck(list, cards, nameOf);
    let time = today - (DAYS - day) * DAY_MS + between(18, 20) * HOUR_MS;

    for (let match = wholeBetween(4, 7); match > 0; match--) {
      const opponent = pickOpponent();
      const opponentDeck = decksOfOpponents.get(opponent);
      const deckShown = deckRandom() >= PRIVATE_DECK_SHARE;
      const winChance = BASE_WIN_RATE[list.legend]![opponent]! + list.edge + (list.matchupEdges[opponent] ?? 0);
      const bestOf = random() < 0.25 ? 3 : 1;
      const code = roomCode();
      const matchKey = `${code}:${time - wholeBetween(1, 3) * MINUTE_MS}`;
      let wentFirst = random() < 0.5;
      let [wins, losses] = [0, 0];

      for (let gameNumber = 1; wins * 2 <= bestOf && losses * 2 <= bestOf; gameNumber++) {
        const turns = wholeBetween(9, 18);
        const swapKey = `${list.legend} ${list.version} ${opponent}`;
        if (!swaps.has(swapKey)) swaps.set(swapKey, swapAgainstOpponent(cards, sidingRandom));
        const sided = cards.sideboard.length > 0 && sidingRandom() < (gameNumber > 1 ? LATER_GAME_SIDING : FIRST_GAME_SIDING);
        const played = playedCards(cards.main, sided ? swaps.get(swapKey)! : null);
        const deck = sided
          ? { ...registeredDeck, mainDeck: played.map(({ card, count }) => ({ cardCode: card.cardCode, name: card.name, count })) }
          : registeredDeck;
        const { timeline, edge } = playCards(played, Math.round(turns / 2), random);
        const won = random() < winChance + edge + (wentFirst ? PLAY_EDGE : -PLAY_EDGE);
        const conceded = random() < 0.1;
        const winnerScore = conceded ? wholeBetween(3, 7) : 8;
        const loserScore = conceded ? wholeBetween(1, winnerScore - 1) : wholeBetween(3, 7);
        const endedAt = time + between(18, 34) * MINUTE_MS;
        records.push({
          gameKey: `${matchKey}:${gameNumber}:${time}`,
          matchKey,
          roomCode: code,
          gameNumber,
          matchFormat: `bo${bestOf}`,
          startedAt: time,
          endedAt,
          turns,
          wentFirst,
          won,
          endReason: conceded ? 'concession' : 'score',
          me: { playerId: 'demo-me', legend: list.legend, battlefield: pick(list.battlefields), score: won ? winnerScore : loserScore, registeredDeck, deck, deckKey: deckKey(registeredDeck), cards: timeline },
          opponent: {
            playerId: 'demo-opponent',
            legend: opponent,
            battlefield: pick(opponentDeck?.battlefields?.map(({ cardCode }) => cardCode) ?? OPPONENT_BATTLEFIELDS),
            score: won ? loserScore : winnerScore,
            ...(deckShown && opponentDeck && { deck: opponentDeck }),
          },
        });
        if (won) wins++;
        else losses++;
        // The loser of a game goes first in the next one.
        wentFirst = !won;
        time = endedAt + between(2, 5) * MINUTE_MS;
      }
    }
  }

  const notes = NOTE_TEXTS.map(([label, text], index): GameNote => {
    const game = records[Math.floor(((index + 0.5) / NOTE_TEXTS.length) * records.length)]!;
    return {
      id: index + 1,
      roomCode: game.roomCode,
      phase: 'main',
      turnNumber: wholeBetween(2, game.turns),
      sequence: null,
      label,
      text,
      createdAt: game.startedAt + (game.endedAt - game.startedAt) / 2,
    };
  });
  return { records, notes };
}
