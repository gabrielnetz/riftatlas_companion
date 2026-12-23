import { describe, expect, it } from 'vitest';
import { chanceOfMissing } from './hypergeometric';

describe('chanceOfMissing', () => {
  it('matches hand-computed values', () => {
    expect(chanceOfMissing(40, 3, 1)).toBeCloseTo(37 / 40);
    expect(chanceOfMissing(40, 3, 2)).toBeCloseTo((37 * 36) / (40 * 39));
    expect(chanceOfMissing(40, 0, 2)).toBe(1);
  });

  it('is zero when there are more draws than misses', () => {
    expect(chanceOfMissing(3, 2, 2)).toBe(0);
  });
});
