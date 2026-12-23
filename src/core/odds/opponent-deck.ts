import type { TournamentList } from '../decks/riftools';
import { zoneCards, type DecklistEntry, type LiveSnapshot } from '../live/game-state';
import { chanceOfMissing } from './hypergeometric';

// What the player can see of the opponent's main deck cards.
export interface OpponentSight {
  // Face-down cards: in hand, in the deck or hidden on a battlefield.
  unseen: number;
  unseenInHand: number;
  // Hidden cards set face down on a battlefield.
  faceDownOnBoard: number;
  // Face-up cards by name: on the board, in the trash, banished or on the chain.
  revealed: Record<string, number>;
  // Ready runes plus floating energy.
  openEnergy: number;
}

// Before the opponent joins.
const NOTHING_SEEN: OpponentSight = { unseen: 0, unseenInHand: 0, faceDownOnBoard: 0, revealed: {}, openEnergy: 0 };

export function opponentSight(snapshot: LiveSnapshot, playerId: string): OpponentSight {
  const opponent = snapshot.players.find((player) => player.id !== playerId);
  if (!opponent) return NOTHING_SEEN;

  const faceUp = new Map<string, string>();
  let unseen = 0;
  let faceDownOnBoard = 0;
  for (const zone of Object.keys(opponent.board)) {
    for (const card of zoneCards(opponent, zone)) {
      if (card.source !== 'mainDeck') continue;
      if (!card.isPlaceholder) faceUp.set(card.id, card.name);
      else {
        unseen++;
        if (zone !== 'hand' && zone !== 'deck') faceDownOnBoard++;
      }
    }
  }
  // A unit whose ability is on the chain also stays on the board, so chain
  // cards are keyed by their source card.
  for (const { card, sourceCardId } of snapshot.chainEntries) {
    if (card && card.ownerPlayerId === opponent.id && card.source === 'mainDeck' && !card.isPlaceholder) {
      faceUp.set(sourceCardId ?? card.id, card.name);
    }
  }

  const revealed: Record<string, number> = {};
  for (const name of faceUp.values()) revealed[name] = (revealed[name] ?? 0) + 1;
  const readyRunes = zoneCards(opponent, 'runeArea').filter((rune) => !rune.exhausted).length;
  const floatingEnergy = opponent.board.floatingEnergy;
  return {
    unseen,
    unseenInHand: zoneCards(opponent, 'hand').filter((card) => card.isPlaceholder).length,
    faceDownOnBoard,
    revealed,
    openEnergy: readyRunes + (typeof floatingEnergy === 'number' ? floatingEnergy : 0),
  };
}

export interface CardOdds {
  cardCode: string;
  name: string;
  // Copies not revealed yet.
  copies: number;
  // Chance the opponent holds at least one.
  chanceInHand: number;
}

export interface ListOdds {
  mainDeck: CardOdds[];
  // As if every copy were boarded in.
  sideboard: CardOdds[];
}

// Each card's odds, the mean over the lists, a list without it counting as 0.
// Revealed copies are taken off the main deck first, then the sideboard. Cards
// are told apart by name, so an alt art counts as its card.
export function listOdds(lists: TournamentList[], sight: OpponentSight): ListOdds {
  const mainDeck = new Map<string, CardOdds>();
  const sideboard = new Map<string, CardOdds>();
  for (const list of lists) {
    const unaccounted = { ...sight.revealed };
    const addCard = (cards: Map<string, CardOdds>, { cardCode, name, count }: DecklistEntry) => {
      const seen = Math.min(count, unaccounted[name] ?? 0);
      unaccounted[name] = (unaccounted[name] ?? 0) - seen;
      const copies = count - seen;
      const card = cards.get(name) ?? { cardCode, name, copies: 0, chanceInHand: 0 };
      card.copies += copies / lists.length;
      card.chanceInHand += (1 - chanceOfMissing(sight.unseen, copies, sight.unseenInHand)) / lists.length;
      cards.set(name, card);
    };
    for (const entry of list.sections.mainDeck ?? []) addCard(mainDeck, entry);
    for (const entry of list.sections.sideboard ?? []) addCard(sideboard, entry);
  }
  return { mainDeck: [...mainDeck.values()], sideboard: [...sideboard.values()] };
}

export interface CardShare {
  cardCode: string;
  name: string;
  share: number;
}

const byShare = (cards: Map<string, CardShare>) => [...cards.values()].sort((a, b) => b.share - a.share);

// The share of the lists that run each battlefield, the most run first.
export function battlefieldShares(lists: TournamentList[]): CardShare[] {
  const battlefields = new Map<string, CardShare>();
  for (const list of lists) {
    for (const { cardCode, name } of list.sections.battlefields ?? []) {
      const battlefield = battlefields.get(name) ?? { cardCode, name, share: 0 };
      battlefield.share += 1 / lists.length;
      battlefields.set(name, battlefield);
    }
  }
  return byShare(battlefields);
}

interface FaceDownCandidates {
  isHidden: (card: CardOdds) => boolean;
  withSideboard: boolean;
}

// For a face-down card: the chance it is each card `isHidden` picks, in
// proportion to its unrevealed copies. The mean over the lists that run any,
// the most likely first.
export function faceDownOdds(
  lists: TournamentList[],
  sight: OpponentSight,
  { isHidden, withSideboard }: FaceDownCandidates,
): CardShare[] {
  const perList = lists
    .map((list) => {
      const { mainDeck, sideboard } = listOdds([list], sight);
      return [...mainDeck, ...(withSideboard ? sideboard : [])].filter((card) => card.copies > 0 && isHidden(card));
    })
    .filter((candidates) => candidates.length > 0);

  const cards = new Map<string, CardShare>();
  for (const candidates of perList) {
    const copies = candidates.reduce((sum, card) => sum + card.copies, 0);
    for (const { cardCode, name, copies: cardCopies } of candidates) {
      const card = cards.get(name) ?? { cardCode, name, share: 0 };
      card.share += cardCopies / copies / perList.length;
      cards.set(name, card);
    }
  }
  return byShare(cards);
}
