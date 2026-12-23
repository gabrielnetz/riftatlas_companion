import { describe, expect, it } from 'vitest';
import { decodeReplay, type EncodedReplay } from './decode';

const card = { cardCode: 'OGN-185', name: 'Traveling Merchant' };

function encoded(overrides: Partial<EncodedReplay> = {}): EncodedReplay {
  return {
    format: 'riftatlas-replay',
    version: 2,
    nodes: [
      ['o', [['cardCode', 'OGN-185'], ['name', 'Traveling Merchant']]],
      ['a', [{ r: 0 }, { r: 0 }, 3, null]],
      ['o', [['hand', { r: 1 }], ['turnNumber', 2]]],
    ],
    root: { r: 2 },
    ...overrides,
  };
}

describe('decodeReplay', () => {
  it('resolves references into nested objects and arrays', () => {
    expect(decodeReplay(encoded())).toEqual({ hand: [card, card, 3, null], turnNumber: 2 });
  });

  it('decodes a node referenced twice into one shared object', () => {
    const { hand } = decodeReplay(encoded()) as { hand: unknown[] };
    expect(hand[0]).toBe(hand[1]);
  });

  it('rejects other formats and versions', () => {
    expect(() => decodeReplay(encoded({ version: 3 }))).toThrow('Unsupported replay format');
    expect(() => decodeReplay(encoded({ format: 'other' }))).toThrow('Unsupported replay format');
  });

  it('rejects a reference to a missing node', () => {
    expect(() => decodeReplay(encoded({ root: { r: 9 } }))).toThrow('missing node 9');
  });
});
