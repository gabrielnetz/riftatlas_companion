import { describe, expect, it } from 'vitest';
import { mirrorChanges } from './mirror';

describe('mirrorChanges', () => {
  const keyOf = (row: { key: string }) => row.key;

  it('sends new and changed rows, and deletes rows removed locally', () => {
    const local = [
      { key: 'same', labels: ['aggro'] },
      { key: 'changed', labels: ['control'] },
      { key: 'new', labels: ['combo'] },
    ];
    const server = [
      { key: 'same', labels: ['aggro'] },
      { key: 'changed', labels: ['midrange'] },
      { key: 'removed', labels: ['tempo'] },
    ];
    expect(mirrorChanges(local, server, keyOf)).toEqual({
      upserts: [local[1], local[2]],
      deletions: [server[2]],
    });
  });

  it('changes nothing when both sides match', () => {
    const rows = [{ key: 'a', labels: ['aggro'] }];
    expect(mirrorChanges(rows, structuredClone(rows), keyOf)).toEqual({ upserts: [], deletions: [] });
  });
});
