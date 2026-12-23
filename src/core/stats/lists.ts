import type { GameRecord } from '../replay/game-record';

// Names for list versions the player has not named: "<legend> list <n>",
// numbered per legend in the order the versions were first played.
export function defaultListNames(records: GameRecord[], legendName: (cardCode: string | null) => string) {
  const names = new Map<string, string>();
  const versionsByLegend = new Map<string, number>();
  for (const record of [...records].sort((a, b) => a.startedAt - b.startedAt)) {
    if (names.has(record.me.deckKey)) continue;
    const legend = legendName(record.me.legend);
    const version = (versionsByLegend.get(legend) ?? 0) + 1;
    versionsByLegend.set(legend, version);
    names.set(record.me.deckKey, `${legend} list ${version}`);
  }
  return names;
}
