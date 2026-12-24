import { describe, expect, it } from 'vitest';
import type { EncodedReplay } from '../replay/decode';
import { packReplay, unpackReplay } from './replay-transfer';

describe('packReplay', () => {
  it('gzips a replay into hex that unpacks to the same replay', async () => {
    const node: ['o', [string, unknown][]] = ['o', [['turnNumber', 3]]];
    const replay: EncodedReplay = { format: 'riftatlas-replay', version: 2, nodes: Array(200).fill(node), root: { r: 0 } };
    const packed = await packReplay(replay);
    expect(packed).toMatch(/^\\x1f8b[0-9a-f]+$/);
    expect(packed.length).toBeLessThan(JSON.stringify(replay).length);
    expect(await unpackReplay(packed)).toEqual(replay);
  });
});
