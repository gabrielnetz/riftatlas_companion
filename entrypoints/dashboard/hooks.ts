import type { EntityTable } from 'dexie';
import { useEffect, useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameNote } from '@/src/core/notes/note';
import type { GameRecord } from '@/src/core/replay/game-record';
import { groupMateData, memberRecord, type GroupMateData } from '@/src/core/sharing/group-mates';
import type { Players } from '@/src/core/sharing/players';
import { downloadGroupData } from '@/src/shell/sharing/download';
import { supabase } from '@/src/shell/sharing/supabase';
import { db, type DeckLabel, type Labels } from '@/src/shell/storage/db';
import { loadGameRecords, loadMemberRecords } from '@/src/shell/storage/game-records';
import { demoData } from './demo-data';

export interface DashboardData {
  // The user's games and notes, then their group-mates'.
  records: GameRecord[];
  notes: GameNote[];
  players: Players;
  // Group-mates' list names and labels, keyed as their games.
  mates: Pick<GroupMateData, 'listNames' | 'labels'>;
}

async function loadDashboardData(): Promise<DashboardData> {
  const [records, notes, mates, groups, { data }] = await Promise.all([
    loadGameRecords(),
    db.notes.toArray(),
    db.groupMates.toArray(),
    db.groups.toArray(),
    supabase.auth.getSession(),
  ]);
  const mateData = groupMateData(mates);
  return {
    records: [...records, ...(await loadMemberRecords(mates))],
    notes: [...notes, ...mateData.notes],
    players: { myUserId: data.session?.user.id ?? null, mates: new Map(mates.map(({ userId, name }) => [userId, name])), groups },
    mates: mateData,
  };
}

const DEMO_SEED = 20261222;
const DEMO_FRIENDS = [
  { userId: 'demo-alice', name: 'Alice', seed: 1 },
  { userId: 'demo-bob', name: 'Bob', seed: 2 },
];

// Demo games for the user and two friends in a group with them.
function demoDashboard(now: number, catalog: Card[]): DashboardData {
  const mine = demoData(now, catalog, DEMO_SEED);
  const friendGames = DEMO_FRIENDS.flatMap(({ userId, seed }) =>
    demoData(now, catalog, seed).records.map((record) => memberRecord(userId, record)),
  );
  return {
    records: [...mine.records, ...friendGames],
    notes: mine.notes,
    players: {
      myUserId: 'demo-me',
      mates: new Map(DEMO_FRIENDS.map(({ userId, name }) => [userId, name])),
      groups: [{ id: 'demo-group', name: 'Testers', memberIds: ['demo-me', ...DEMO_FRIENDS.map(({ userId }) => userId)] }],
    },
    mates: groupMateData([]),
  };
}

// Shows what is stored, then downloads what the user's groups share and shows that
// too. Reloading downloads again, as after joining a group.
export function useDashboardData(demo: boolean) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    if (demo) {
      db.cardCatalog.toArray().then(([catalog]) => setData(demoDashboard(Date.now(), catalog?.cards ?? [])));
      return;
    }
    loadDashboardData().then(setData);
    downloadGroupData()
      .then(loadDashboardData)
      .then(setData, (error) => console.error('[rb-companion] downloading group data failed', error));
  }, [demo, loads]);
  return { data, reload: () => setLoads((count) => count + 1) };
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
