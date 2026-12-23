import type { DecklistEntry } from '../live/game-state';

// Tournament decklists from RiftTools (riftools.app), as its public analytics
// API returns them. Only the fields the companion reads are typed.

// A deck in the `decks.csv` search, without its cards.
export interface RiftToolsDeck {
  public_path: string;
  tournament_name: string;
  event_date: string;
  player_count: number;
  rank: number;
  // The placement as a percentile of the event: 100 for the winner.
  standing_score: number;
  // The set and ban window the event was played in, such as set5_postban.
  set_window: string;
}

// A card of a deck, from `deck-route`.
export interface RiftToolsCard {
  card_name: string;
  // legend, champion, main, battlefield, rune or sideboard.
  zone: string;
  copies: number;
  // Such as "UNL-022a/219", where RiftAtlas has "UNL-022A".
  public_code: string;
}

export interface TournamentList {
  // The deck's page on riftools.app.
  path: string;
  eventName: string;
  eventDate: string;
  players: number;
  rank: number;
  // Keyed like a RiftAtlas deck's sections, such as mainDeck.
  sections: Record<string, DecklistEntry[]>;
}

export type EventTier = 'continental' | 'regional' | 'other';

// A deck comes without its event's type, so it is read from the event's name.
// Regional Championships are the continental ones, such as North America's.
export function eventTier(eventName: string): EventTier {
  if (/continental|regional championship/i.test(eventName)) return 'continental';
  if (/regional|\bRQ\b/i.test(eventName)) return 'regional';
  return 'other';
}

const TIER_WEIGHT: Record<EventTier, number> = { continental: 3, regional: 2, other: 1 };
const RATING_HALF_LIFE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// Higher for a higher tier, a larger event, a newer event and a better placement.
export function deckRating(deck: RiftToolsDeck, now: number): number {
  const ageInDays = Math.max(0, now - Date.parse(deck.event_date)) / DAY_MS;
  return (
    TIER_WEIGHT[eventTier(deck.tournament_name)] *
    Math.log2(deck.player_count) *
    0.5 ** (ageInDays / RATING_HALF_LIFE_DAYS) *
    (deck.standing_score / 100)
  );
}

const MIN_STANDING_SCORE = 75;
const LIST_COUNT = 10;

// The best-rated top-quarter finishes, best first.
export function pickDecks(decks: RiftToolsDeck[], now: number): RiftToolsDeck[] {
  return decks
    .filter((deck) => deck.standing_score >= MIN_STANDING_SCORE)
    .map((deck) => ({ deck, rating: deckRating(deck, now) }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, LIST_COUNT)
    .map(({ deck }) => deck);
}

const SECTION_OF_ZONE: Record<string, string> = { main: 'mainDeck', battlefield: 'battlefields', rune: 'runes' };

function cardCode(publicCode: string): string {
  return publicCode.split('/')[0]!.toUpperCase();
}

export function tournamentList(deck: RiftToolsDeck, cards: RiftToolsCard[]): TournamentList {
  const sections: Record<string, DecklistEntry[]> = {};
  for (const card of cards) {
    const section = SECTION_OF_ZONE[card.zone] ?? card.zone;
    (sections[section] ??= []).push({ cardCode: cardCode(card.public_code), name: card.card_name, count: card.copies });
  }
  return {
    path: deck.public_path,
    eventName: deck.tournament_name,
    eventDate: deck.event_date,
    players: deck.player_count,
    rank: deck.rank,
    sections,
  };
}
