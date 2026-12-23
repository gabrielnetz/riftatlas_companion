// Fetches recent finished Riftbound Constructed events from the TopDeck.gg API
// and saves the raw responses to samples/topdeck/, so the deck format and the
// fields usable for ranking events can be inspected.
// Usage: TOPDECK_API_KEY=<key> node probes/topdeck-fetch.mjs [daysBack=60] [participantMin=16]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API_BASE = 'https://topdeck.gg/api/v2';
const OUTPUT_DIR = fileURLToPath(new URL('../samples/topdeck/', import.meta.url));
const STANDING_COLUMNS = ['name', 'decklist', 'wins', 'losses', 'draws', 'winRate'];

const apiKey = process.env.TOPDECK_API_KEY;
if (!apiKey) {
  console.error('Set TOPDECK_API_KEY (free key from https://topdeck.gg/developers).');
  process.exit(1);
}
const [daysBack = '60', participantMin = '16'] = process.argv.slice(2);

async function callApi(path, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${response.status} ${await response.text()}`);
  return response.json();
}

function save(name, data) {
  writeFileSync(`${OUTPUT_DIR}${name}`, JSON.stringify(data, null, 2));
  console.log(`Saved samples/topdeck/${name}`);
}

mkdirSync(OUTPUT_DIR, { recursive: true });

const tournaments = await callApi('/tournaments', {
  method: 'POST',
  body: JSON.stringify({
    game: 'Riftbound',
    format: 'Constructed',
    last: Number(daysBack),
    participantMin: Number(participantMin),
    columns: STANDING_COLUMNS,
  }),
});
save('tournaments.json', tournaments);

console.log(`\n${tournaments.length} tournaments (last ${daysBack} days, >= ${participantMin} players):`);
for (const tournament of tournaments) {
  const standings = tournament.standings ?? [];
  const withDecks = standings.filter((row) => row.decklist || row.deckObj).length;
  const date = new Date(tournament.startDate * 1000).toISOString().slice(0, 10);
  console.log(
    `  ${date}  ${standings.length} players, topCut ${tournament.topCut}, ` +
      `${withDecks} decks  ${tournament.TID}  ${tournament.tournamentName}`,
  );
}

const largest = [...tournaments].sort((a, b) => (b.standings?.length ?? 0) - (a.standings?.length ?? 0))[0];
if (largest) {
  save('largest-standings.json', await callApi(`/tournaments/${largest.TID}/standings`));
  const exampleRow = (largest.standings ?? []).find((row) => row.deckObj || row.decklist);
  console.log('\nExample standings row from the largest event:');
  console.log(JSON.stringify(exampleRow, null, 2)?.slice(0, 3000));
}
