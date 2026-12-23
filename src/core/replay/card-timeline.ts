import { zoneCards } from '../live/game-state';
import { isOwnMainDeckCard } from '../odds/own-deck';
import type { Replay, ReplayState } from './game-record';

// Zones a card leaves the hand to when it is played.
const PLAY_ZONES = new Set(['base', 'battlefieldA', 'battlefieldB', 'battlefieldC', 'chain']);

// One of the viewer's main deck cards that reached their hand. Turns are the
// viewer's own turns: 1 is their first turn, 0 is before it.
export interface CardInGame {
  cardCode: string;
  // In the first cards dealt; mulliganed ones went back to the deck.
  dealt: boolean;
  mulliganed: boolean;
  // 0 for the kept opening hand, mulligan replacements included, else the turn
  // it was drawn on. Null for a mulliganed card that was not drawn again.
  inHandFrom: number | null;
  // The turn it was first played on, null if it never was.
  playedOn: number | null;
}

// The zone of each of the player's main deck cards in sight, by card id. A unit
// whose ability is on the chain stays on the board, so boards win over the chain.
function ownCardZones(state: ReplayState, playerId: string): Map<string, string> {
  const zones = new Map<string, string>();
  for (const { card, sourceCardId } of state.chainEntries) {
    if (isOwnMainDeckCard(card, playerId)) zones.set(sourceCardId ?? card.id, 'chain');
  }
  for (const player of state.players) {
    for (const zone of Object.keys(player.board)) {
      for (const card of zoneCards(player, zone)) {
        if (isOwnMainDeckCard(card, playerId)) zones.set(card.id, zone);
      }
    }
  }
  return zones;
}

export function cardTimeline(replay: Replay): CardInGame[] {
  const playerId = replay.viewerPlayerId;
  const cards = new Map<string, CardInGame>();
  let handBefore = new Map<string, string>();

  for (const { actionType, state } of replay.frames) {
    const player = state.players.find((candidate) => candidate.id === playerId)!;
    const hand = new Map<string, string>();
    for (const card of zoneCards(player, 'hand')) {
      if (isOwnMainDeckCard(card, playerId)) hand.set(card.id, card.cardCode);
    }
    const zones = ownCardZones(state, playerId);
    const mulligan = actionType === 'submit_mulligan';
    const dealing = !mulligan && state.phase !== 'in_game';
    const turn = state.playerTurnCounts?.[playerId] ?? 0;

    for (const [id, cardCode] of hand) {
      if (handBefore.has(id)) continue;
      const card = cards.get(id);
      if (!card) cards.set(id, { cardCode, dealt: dealing, mulliganed: false, inHandFrom: dealing || mulligan ? 0 : turn, playedOn: null });
      else if (card.inHandFrom === null) card.inHandFrom = turn;
    }
    for (const id of handBefore.keys()) {
      if (hand.has(id)) continue;
      const card = cards.get(id)!;
      if (mulligan) {
        card.mulliganed = true;
        card.inHandFrom = null;
      } else if (card.playedOn === null && PLAY_ZONES.has(zones.get(id) ?? '')) {
        card.playedOn = turn;
      }
    }
    handBefore = hand;
  }
  return [...cards.values()];
}
