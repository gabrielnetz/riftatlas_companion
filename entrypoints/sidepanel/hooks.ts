import { liveQuery } from 'dexie';
import { useCallback, useEffect, useState } from 'react';
import type { GameNote } from '@/src/core/notes/note';
import { connectLiveView, NO_LIVE_VIEW, type LiveView } from '@/src/shell/live/live-view-port';
import { GET_OPENED_REPLAY, type GetOpenedReplayMessage } from '@/src/shell/messages';
import { fetchTournamentLists } from '@/src/shell/riftools/tournament-lists';
import { db, type StoredTournamentLists } from '@/src/shell/storage/db';
import { gameNotes } from '@/src/shell/storage/game-records';

const RIFTATLAS_URL = 'https://play.riftatlas.com/';

async function activeRiftAtlasTabId(): Promise<number | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab?.id !== undefined && tab.url?.startsWith(RIFTATLAS_URL) ? tab.id : null;
}

// The live view from the active RiftAtlas tab. It reconnects when the active
// tab changes and after a page load, which ends the old connection.
export function useLiveView(): { tabId: number | null; view: LiveView } {
  const [tab, setTab] = useState<{ id: number | null }>({ id: null });
  const [view, setView] = useState(NO_LIVE_VIEW);

  useEffect(() => {
    const refresh = () => activeRiftAtlasTabId().then((id) => setTab({ id }));
    const onUpdated = (_tabId: number, change: { status?: string }) => {
      if (change.status === 'complete') refresh();
    };
    refresh();
    browser.tabs.onActivated.addListener(refresh);
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => {
      browser.tabs.onActivated.removeListener(refresh);
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);

  useEffect(() => {
    setView(NO_LIVE_VIEW);
    if (tab.id === null) return;
    return connectLiveView(tab.id, setView);
  }, [tab]);

  return { tabId: tab.id, view };
}

export type FetchStatus = 'idle' | 'fetching' | 'failed';

// The legend's stored tournament lists, fetched from RiftTools when there are
// none yet or on refresh.
export function useTournamentLists(legend: string): {
  stored: StoredTournamentLists | undefined;
  status: FetchStatus;
  refresh: () => void;
} {
  const [stored, setStored] = useState<StoredTournamentLists>();
  const [status, setStatus] = useState<FetchStatus>('idle');

  const fetchLists = useCallback(() => {
    setStatus('fetching');
    fetchTournamentLists(legend).then(
      () => setStatus('idle'),
      (error) => {
        console.warn('[rb-companion] fetching tournament lists failed', error);
        setStatus('failed');
      },
    );
  }, [legend]);

  useEffect(() => {
    setStored(undefined);
    let fetched = false;
    const subscription = liveQuery(() => db.tournamentLists.get(legend)).subscribe((found) => {
      setStored(found);
      if (!found && !fetched) {
        fetched = true;
        fetchLists();
      }
    });
    return () => subscription.unsubscribe();
  }, [legend, fetchLists]);

  return { stored, status, refresh: fetchLists };
}

// The notes of the stored game whose replay the tab shows, or null when it shows
// none. Asked again when the tab's address changes, as it does once RiftAtlas
// opens the replay.
export function useReplayNotes(tabId: number | null): GameNote[] | null {
  const [notes, setNotes] = useState<GameNote[] | null>(null);

  useEffect(() => {
    setNotes(null);
    if (tabId === null) return;
    let current = true;
    const refresh = async () => {
      const message: GetOpenedReplayMessage = { type: GET_OPENED_REPLAY };
      // Rejects while the tab has no content script yet.
      const gameKey: string | null = await browser.tabs.sendMessage(tabId, message).catch(() => null);
      const found = gameKey ? await gameNotes(gameKey) : null;
      if (current) setNotes(found);
    };
    const onUpdated = (updatedTabId: number, change: { url?: string }) => {
      if (updatedTabId === tabId && change.url) refresh();
    };
    refresh();
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => {
      current = false;
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [tabId]);

  return notes;
}
