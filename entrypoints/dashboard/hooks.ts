import type { EntityTable } from 'dexie';
import { useEffect, useState } from 'react';
import type { GameNote } from '@/src/core/notes/note';
import type { GameRecord } from '@/src/core/replay/game-record';
import { db, type DeckLabel, type Labels } from '@/src/shell/storage/db';
import { loadGameRecords } from '@/src/shell/storage/game-records';
import { demoData } from './demo-data';

export function useGamesAndNotes(demo: boolean) {
  const [data, setData] = useState<{ records: GameRecord[]; notes: GameNote[] } | null>(null);
  useEffect(() => {
    if (demo) db.cardCatalog.toArray().then(([catalog]) => setData(demoData(Date.now(), catalog?.cards ?? [])));
    else Promise.all([loadGameRecords(), db.notes.toArray()]).then(([records, notes]) => setData({ records, notes }));
  }, [demo]);
  return data;
}

// Names the player gave list versions, by deck key. Demo names are not saved.
export function useDeckLabels(table: EntityTable<DeckLabel, 'deckKey'>, demo: boolean) {
  const [labels, setLabels] = useState(new Map<string, string>());
  useEffect(() => {
    if (demo) return;
    table.toArray().then((rows) => setLabels(new Map(rows.map(({ deckKey, name }) => [deckKey, name]))));
  }, [table, demo]);

  // An empty label removes the saved one.
  const save = (deckKeys: string[], label: string) => {
    const trimmed = label.trim();
    if (!demo) {
      const saved: Promise<unknown> = trimmed
        ? table.bulkPut(deckKeys.map((deckKey) => ({ deckKey, name: trimmed })))
        : table.bulkDelete(deckKeys);
      saved.catch((error) => console.error('[rb-companion] saving the list name failed', error));
    }
    setLabels((current) => {
      const next = new Map(current);
      for (const deckKey of deckKeys) {
        if (trimmed) next.set(deckKey, trimmed);
        else next.delete(deckKey);
      }
      return next;
    });
  };

  return { labels, save };
}

export type LabelStore = ReturnType<typeof useLabels>;

// Labels by list deck key or match key, with every label in use. Demo labels are not saved.
export function useLabels(table: EntityTable<Labels, 'key'>, demo: boolean) {
  const [labels, setLabels] = useState(new Map<string, string[]>());
  useEffect(() => {
    if (demo) return;
    table.toArray().then((rows) => setLabels(new Map(rows.map((row) => [row.key, row.labels]))));
  }, [table, demo]);

  // No labels removes the saved row.
  const save = (keys: string[], keyLabels: string[]) => {
    if (!demo) {
      const saved: Promise<unknown> = keyLabels.length
        ? table.bulkPut(keys.map((key) => ({ key, labels: keyLabels })))
        : table.bulkDelete(keys);
      saved.catch((error) => console.error('[rb-companion] saving labels failed', error));
    }
    setLabels((current) => {
      const next = new Map(current);
      for (const key of keys) {
        if (keyLabels.length) next.set(key, keyLabels);
        else next.delete(key);
      }
      return next;
    });
  };

  const inUse = [...new Set([...labels.values()].flat())].sort();
  return { labels, inUse, save };
}
