import { describe, expect, it } from 'vitest';
import { parseDecklistText } from './decklist-text';

describe('parseDecklistText', () => {
  it('reads each section into replay-style deck sections', () => {
    const text =
      'Legend:\n1 Kennen, Heart of the Tempest [VEN-155]\n\nMainDeck:\n3 Baron Nashor [UNL-147]\n2 An Offer You Can\'t Refuse [RAD-101]\n\n' +
      'Battlefields:\n1 Zaun Warrens [OGN-298]\n\nRunes:\n12 Chaos Rune [OGN-166]';

    expect(parseDecklistText(text)).toEqual({
      legend: [{ cardCode: 'VEN-155', name: 'Kennen, Heart of the Tempest', count: 1 }],
      mainDeck: [
        { cardCode: 'UNL-147', name: 'Baron Nashor', count: 3 },
        { cardCode: 'RAD-101', name: "An Offer You Can't Refuse", count: 2 },
      ],
      battlefields: [{ cardCode: 'OGN-298', name: 'Zaun Warrens', count: 1 }],
      runes: [{ cardCode: 'OGN-166', name: 'Chaos Rune', count: 12 }],
    });
  });

  it('throws on a line it cannot read', () => {
    expect(() => parseDecklistText('MainDeck:\nBaron Nashor')).toThrow('Unexpected decklist line: Baron Nashor');
  });
});
