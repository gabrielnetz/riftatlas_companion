import { pickDecks, tournamentList, type RiftToolsCard, type RiftToolsDeck, type TournamentList } from '@/src/core/decks/riftools';
import { db } from '@/src/shell/storage/db';

// RiftTools' owner allows the companion to read its analytics API. It is asked
// only for a legend with no stored lists or on request.
export const RIFTOOLS_URL = 'https://www.riftools.app';
const API_URL = `${RIFTOOLS_URL}/api/v3/analytics/`;
// The largest page the deck search returns.
const DECK_PAGE_SIZE = '50';

async function apiData<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const url = new URL(endpoint, API_URL);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`RiftTools ${endpoint} answered ${response.status}`);
  return ((await response.json()) as { data: T }).data;
}

// Newest event first, unless another sort is given.
async function searchDecks(params: Record<string, string>): Promise<RiftToolsDeck[]> {
  return (await apiData<{ items: RiftToolsDeck[] }>('decks.csv', { ...params, page_size: DECK_PAGE_SIZE })).items;
}

// Picked from the window's newest and best-placed decks.
async function fetchWindowLists(legend: string, setWindow: string, newest: RiftToolsDeck[]): Promise<TournamentList[]> {
  const bestPlaced = await searchDecks({ set: setWindow, legend, sort: 'standing_score', direction: 'desc' });
  const candidates = new Map(
    [...newest.filter((deck) => deck.set_window === setWindow), ...bestPlaced].map((deck) => [deck.public_path, deck]),
  );
  return Promise.all(
    pickDecks([...candidates.values()], Date.now()).map(async (deck) => {
      const { cards } = await apiData<{ cards: RiftToolsCard[] }>('deck-route', { path: deck.public_path });
      return tournamentList(deck, cards);
    }),
  );
}

// The legend's picked lists from the newest set window it was played in.
export async function fetchTournamentLists(legend: string): Promise<void> {
  const newest = await searchDecks({ set: 'all', legend });
  const setWindow = newest[0]?.set_window ?? null;
  const lists = setWindow ? await fetchWindowLists(legend, setWindow, newest) : [];
  await db.tournamentLists.put({ legend, fetchedAt: Date.now(), setWindow, lists });
}
