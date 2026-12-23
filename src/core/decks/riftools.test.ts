import { describe, expect, it } from 'vitest';
import { deckRating, eventTier, pickDecks, tournamentList, type RiftToolsCard, type RiftToolsDeck } from './riftools';

const sampleRoutes = import.meta.glob<{ data: { deck: RiftToolsDeck; cards: RiftToolsCard[] } }>(
  '../../../samples/riftools/deck-route-*.json',
  { import: 'default', eager: true },
);

function deck(fields: Partial<RiftToolsDeck>): RiftToolsDeck {
  return {
    public_path: '/decklists/event/1',
    tournament_name: 'Event',
    event_date: '2026-12-01',
    player_count: 100,
    rank: 1,
    standing_score: 100,
    set_window: 'set5_postban',
    ...fields,
  };
}

const NOW = Date.parse('2026-12-15');

describe('eventTier', () => {
  it.each([
    ['Riftbound Regional Championship: North America 2026', 'continental'],
    ['Riftbound Continental Dallas', 'continental'],
    ['S5 China Regional Open 2026-12-05 - 224985', 'regional'],
    ['RQ Los Angeles 2026', 'regional'],
    ['Riftbound Showdown São Paulo 2026', 'other'],
    ['S5 Chongqing City Challenge 2026-12-20 - 233423', 'other'],
  ])('rates %s as %s', (name, tier) => {
    expect(eventTier(name)).toBe(tier);
  });
});

describe('deckRating', () => {
  const rating = (fields: Partial<RiftToolsDeck>) => deckRating(deck({ event_date: '2026-12-15', ...fields }), NOW);

  it('weighs continental events three times and regional ones twice as much as others', () => {
    expect(rating({ tournament_name: 'Regional Championship' })).toBeCloseTo(3 * rating({}));
    expect(rating({ tournament_name: 'Regional Qualifier' })).toBeCloseTo(2 * rating({}));
  });

  it('grows with the log of the event size', () => {
    expect(rating({ player_count: 1024 })).toBeCloseTo(2 * rating({ player_count: 32 }));
  });

  it('halves every two weeks', () => {
    expect(rating({ event_date: '2026-12-01' })).toBeCloseTo(rating({}) / 2);
  });

  it('scales with the placement', () => {
    expect(rating({ standing_score: 80 })).toBeCloseTo(0.8 * rating({}));
  });
});

describe('pickDecks', () => {
  it('leaves out finishes below the top quarter', () => {
    const decks = [deck({ public_path: 'low', standing_score: 74.9 }), deck({ public_path: 'kept', standing_score: 75 })];
    expect(pickDecks(decks, NOW).map((picked) => picked.public_path)).toEqual(['kept']);
  });

  it('keeps the ten best rated, best first', () => {
    const decks = Array.from({ length: 12 }, (_, index) =>
      deck({ public_path: `${index + 1} players`, player_count: index + 1 }),
    );
    expect(pickDecks(decks, NOW).map((picked) => picked.public_path)).toEqual(
      Array.from({ length: 10 }, (_, index) => `${12 - index} players`),
    );
  });
});

describe('tournamentList', () => {
  it('keys cards like a RiftAtlas deck, with RiftAtlas card codes', () => {
    const cards: RiftToolsCard[] = [
      { card_name: 'Rengar, Pridestalker', zone: 'legend', copies: 1, public_code: 'UNL-183' },
      { card_name: 'Jhin, Murderous Artist', zone: 'main', copies: 3, public_code: 'UNL-022a/219' },
      { card_name: 'Body Rune', zone: 'rune', copies: 8, public_code: 'RAD-R04' },
      { card_name: 'Fiora, Worthy', zone: 'sideboard', copies: 1, public_code: 'SFD-180/221' },
    ];
    expect(tournamentList(deck({}), cards).sections).toEqual({
      legend: [{ cardCode: 'UNL-183', name: 'Rengar, Pridestalker', count: 1 }],
      mainDeck: [{ cardCode: 'UNL-022A', name: 'Jhin, Murderous Artist', count: 3 }],
      runes: [{ cardCode: 'RAD-R04', name: 'Body Rune', count: 8 }],
      sideboard: [{ cardCode: 'SFD-180', name: 'Fiora, Worthy', count: 1 }],
    });
  });
});

describe.skipIf(Object.keys(sampleRoutes).length === 0)('tournamentList on downloaded decks', () => {
  const total = (entries: { count: number }[] = []) => entries.reduce((sum, entry) => sum + entry.count, 0);

  it.each(Object.entries(sampleRoutes))('reads a legal deck from %s', (_path, route) => {
    const { sections } = tournamentList(route.data.deck, route.data.cards);
    expect(total(sections.mainDeck) + total(sections.champion)).toBe(40);
    expect(total(sections.runes)).toBe(12);
    expect(total(sections.battlefields)).toBe(3);
    expect(total(sections.legend)).toBe(1);
  });
});
