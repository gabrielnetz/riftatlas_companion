export interface MirrorChanges<Row> {
  // Rows the server lacks or holds with other values.
  upserts: Row[];
  // Server rows with no local row of their key.
  deletions: Row[];
}

// What makes the server's copy of a table match the local one. Rows compare by
// their JSON, so both sides must list their fields in the same order.
export function mirrorChanges<Row>(local: Row[], server: Row[], keyOf: (row: Row) => string): MirrorChanges<Row> {
  const serverJson = new Map(server.map((row) => [keyOf(row), JSON.stringify(row)]));
  const localKeys = new Set(local.map(keyOf));
  return {
    upserts: local.filter((row) => serverJson.get(keyOf(row)) !== JSON.stringify(row)),
    deletions: server.filter((row) => !localKeys.has(keyOf(row))),
  };
}
