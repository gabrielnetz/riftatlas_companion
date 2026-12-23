import { useState } from 'react';
import { linkNotes } from '@/src/core/notes/link-notes';
import type { GameRecord } from '@/src/core/replay/game-record';
import {
  ALL_GAMES,
  filterByLabels,
  filterGames,
  NO_LABEL_PICKS,
  type GameFilters,
  type LabelKind,
  type LabelPicks,
} from '@/src/core/stats/filters';
import { defaultListNames } from '@/src/core/stats/lists';
import { matchupMatrix, tally } from '@/src/core/stats/matchups';
import { groupSessions } from '@/src/core/stats/sessions';
import { replayViewerUrl } from '@/src/shell/riftatlas/replay-viewer';
import { db } from '@/src/shell/storage/db';
import { useCardCatalog } from '@/src/shell/ui/use-card-catalog';
import { CardPerformance } from './card-table';
import { CardArt, shortName, type CardName } from './cards';
import { useDeckLabels, useGamesAndNotes, useLabels } from './hooks';
import { LabelPicker } from './labels';
import { MatchupTable, percent, record, type Matchup, type RowsBy } from './matchups';
import { NotesPanel } from './notes';
import { Sideboarding } from './sideboarding';
import { NoteList, Session } from './sessions';

const DEMO = new URLSearchParams(location.search).has('demo');

// The registered deck of each list's latest game, as versions given the same name share it.
function latestDeckOf(records: GameRecord[], listName: (record: GameRecord) => string) {
  const decks = new Map<string, GameRecord['me']['registeredDeck']>();
  for (const record of [...records].sort((a, b) => a.startedAt - b.startedAt)) decks.set(listName(record), record.me.registeredDeck);
  return decks;
}

const LABEL_FILTER_TITLES: Record<LabelKind, string> = { list: 'List labels', opponent: 'Opponent labels', match: 'Match labels' };

// A selected matchup compares, in it, every version of the selected row's
// group: the row itself when it is a label, else its games' group.
function selectedGroup({ row }: Matchup, rowGames: GameRecord[], groupsOf: (record: GameRecord) => string[]): string {
  const groups = groupsOf(rowGames[0]!);
  return groups.includes(row) ? row : groups[0]!;
}

export function App() {
  const data = useGamesAndNotes(DEMO);
  const catalog = useCardCatalog();
  const listNames = useDeckLabels(db.listNames, DEMO);
  const labelStores = {
    list: useLabels(db.listLabels, DEMO),
    opponent: useLabels(db.opponentLabels, DEMO),
    match: useLabels(db.matchLabels, DEMO),
  };
  const [filters, setFilters] = useState<GameFilters>(ALL_GAMES);
  const [labelPicks, setLabelPicks] = useState<LabelPicks>(NO_LABEL_PICKS);
  const [rowsBy, setRowsBy] = useState<RowsBy>('list');
  const [selected, setSelected] = useState<Matchup | null>(null);

  if (!data) return <p className="page muted">Reading replays...</p>;

  const cardName: CardName = (cardCode) => (cardCode ? (catalog.get(cardCode)?.name ?? cardCode) : 'Unknown');
  const defaultNames = defaultListNames(data.records, (cardCode) => shortName(cardName(cardCode)));
  const listName = (record: GameRecord) => listNames.labels.get(record.me.deckKey) ?? defaultNames.get(record.me.deckKey)!;
  const labelsOf = (record: GameRecord, kind: LabelKind) =>
    labelStores[kind].labels.get(kind === 'list' ? record.me.deckKey : record.matchKey) ?? [];
  // Legends by name: a legend can have several printings, with different card codes.
  const legendName = (record: GameRecord) => cardName(record.me.legend);
  // The list's labels, only the picked ones when some are, or the fallback when it has none.
  const listLabelsOr = (record: GameRecord, fallback: string) => {
    const labels = labelsOf(record, 'list').filter((label) => labelPicks.list.size === 0 || labelPicks.list.has(label));
    return labels.length ? labels : [fallback];
  };
  // Unlabelled versions keep a row of their own.
  const rowsOf = {
    list: (record: GameRecord) => [listName(record)],
    label: (record: GameRecord) => listLabelsOr(record, listName(record)),
    legend: (record: GameRecord) => [legendName(record)],
  }[rowsBy];
  const columnOf = (record: GameRecord) => cardName(record.opponent.legend);
  // Versions are compared within their legend, or within their labels when rows are by label.
  const groupsOf =
    rowsBy === 'label'
      ? (record: GameRecord) => listLabelsOr(record, legendName(record))
      : (record: GameRecord) => [legendName(record)];

  const games = filterByLabels(filterGames(data.records, filters, Date.now()), labelPicks, labelsOf);
  const matrix = matchupMatrix(games, rowsOf, columnOf);
  const shownGames = selected ? matrix.games(selected.row, selected.column) : games;
  const focus = selected && { column: selected.column, group: selectedGroup(selected, shownGames, groupsOf) };
  const versionGames = focus
    ? games.filter((record) => columnOf(record) === focus.column && groupsOf(record).includes(focus.group))
    : games;
  const versionGroupsOf = focus ? () => [focus.group] : groupsOf;
  const sessions = groupSessions(shownGames).reverse();
  const { byGame, unlinked } = linkNotes(data.records, data.notes);

  const deckKeysOf = (row: string) => [
    ...new Set(data.records.filter((record) => listName(record) === row).map((record) => record.me.deckKey)),
  ];
  const openReplay = DEMO ? undefined : (gameKey: string) => browser.tabs.create({ url: replayViewerUrl(gameKey) });
  const changeView = (change: () => void) => {
    change();
    setSelected(null);
  };

  return (
    <main className="page">
      <PageHeader games={games} />
      <Filters
        filters={filters}
        rowsBy={rowsBy}
        labelPicks={labelPicks}
        labelOptions={{ list: labelStores.list.inUse, opponent: labelStores.opponent.inUse, match: labelStores.match.inUse }}
        onFilters={(next) => changeView(() => setFilters(next))}
        onRowsBy={(next) => changeView(() => setRowsBy(next))}
        onLabelPicks={(next) => changeView(() => setLabelPicks(next))}
      />
      {data.records.length === 0 && <p className="muted">No games yet. Replays sync while a RiftAtlas tab is open.</p>}
      {data.records.length > 0 && games.length === 0 && <p className="muted">No games match these filters.</p>}
      {games.length > 0 && (
        <MatchupTable
          matrix={matrix}
          rowsBy={rowsBy}
          rowLegend={new Map(games.flatMap((record) => rowsOf(record).map((row) => [row, record.me.legend])))}
          columnLegend={new Map(games.map((record) => [columnOf(record), record.opponent.legend]))}
          rowLabels={new Map(games.map((record) => [listName(record), labelsOf(record, 'list')]))}
          rowDeck={latestDeckOf(games, listName)}
          labelsInUse={labelStores.list.inUse}
          catalog={catalog}
          selected={selected}
          onSelect={setSelected}
          onRename={(row, name) => changeView(() => listNames.save(deckKeysOf(row), name))}
          onLabel={(row, labels) => changeView(() => labelStores.list.save(deckKeysOf(row), labels))}
        />
      )}
      {selected && (
        <p className="selection">
          Games of {selected.row} vs {selected.column}{' '}
          <button type="button" className="link" onClick={() => setSelected(null)}>
            Show all games
          </button>
        </p>
      )}
      {games.length > 0 && (
        <CardPerformance
          games={versionGames}
          groupsOf={versionGroupsOf}
          cardName={cardName}
          catalog={catalog}
          opponent={selected?.column ?? null}
        />
      )}
      <Sideboarding games={shownGames} cardName={cardName} catalog={catalog} />
      <NotesPanel games={shownGames} notesByGame={byGame} cardName={cardName} catalog={catalog} onReplay={openReplay} />
      {sessions.map((sessionGames) => (
        <Session
          key={sessionGames[0]!.gameKey}
          games={sessionGames}
          notesByGame={byGame}
          cardName={cardName}
          catalog={catalog}
          opponentLabels={labelStores.opponent}
          matchLabels={labelStores.match}
          onReplay={openReplay}
        />
      ))}
      {unlinked.length > 0 && (
        <section className="panel">
          <h2>Notes without a game</h2>
          <NoteList notes={unlinked} />
        </section>
      )}
    </main>
  );
}

// The legend played in most of the games, by card code.
function mostPlayedLegend(games: GameRecord[]): string | null {
  const counts = new Map<string | null, number>();
  for (const game of games) counts.set(game.me.legend, (counts.get(game.me.legend) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The shown games' totals over the art of their most played legend.
function PageHeader({ games }: { games: GameRecord[] }) {
  const legend = mostPlayedLegend(games);
  const total = tally(games);
  return (
    <header className="hero">
      <CardArt cardCode={legend} kind="backdrop" />
      <CardArt cardCode={legend} kind="legend" />
      <div className="hero-title">
        <h1>Riftbound Companion</h1>
        {DEMO && <span className="label">Demo data</span>}
      </div>
      {games.length > 0 && (
        <div className="kpis">
          <Kpi value={String(games.length)} label={games.length === 1 ? 'Game' : 'Games'} />
          <Kpi value={record(total)} label="Record" />
          <Kpi value={percent(total)} label="Win rate" />
        </div>
      )}
    </header>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div className="kpi">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

interface FiltersProps {
  filters: GameFilters;
  rowsBy: RowsBy;
  labelPicks: LabelPicks;
  // The labels in use of each kind.
  labelOptions: Record<LabelKind, string[]>;
  onFilters: (filters: GameFilters) => void;
  onRowsBy: (rowsBy: RowsBy) => void;
  onLabelPicks: (labelPicks: LabelPicks) => void;
}

function Filters({ filters, rowsBy, labelPicks, labelOptions, onFilters, onRowsBy, onLabelPicks }: FiltersProps) {
  return (
    <div className="filters">
      <Select
        label="Period"
        value={filters.period}
        options={[
          ['all', 'All time'],
          ['latest-session', 'Latest session'],
          ['week', 'Last 7 days'],
          ['month', 'Last 30 days'],
        ]}
        onChange={(period) => onFilters({ ...filters, period })}
      />
      <Select
        label="Games"
        value={filters.game}
        options={[
          ['all', 'All games'],
          ['first', 'Game 1'],
          ['post-board', 'Post-board'],
        ]}
        onChange={(game) => onFilters({ ...filters, game })}
      />
      <Select
        label="Turn order"
        value={filters.turnOrder}
        options={[
          ['all', 'Play and draw'],
          ['play', 'On the play'],
          ['draw', 'On the draw'],
        ]}
        onChange={(turnOrder) => onFilters({ ...filters, turnOrder })}
      />
      <Select
        label="Rows"
        value={rowsBy}
        options={[
          ['list', 'By list'],
          ['label', 'By label'],
          ['legend', 'By legend'],
        ]}
        onChange={onRowsBy}
      />
      {(Object.keys(LABEL_FILTER_TITLES) as LabelKind[])
        .filter((kind) => labelOptions[kind].length > 0 || labelPicks[kind].size > 0)
        .map((kind) => (
          <LabelPicker
            key={kind}
            title={LABEL_FILTER_TITLES[kind]}
            options={labelOptions[kind]}
            picked={labelPicks[kind]}
            onPick={(picked) => onLabelPicks({ ...labelPicks, [kind]: picked })}
          />
        ))}
    </div>
  );
}

interface SelectProps<Value extends string> {
  label: string;
  value: Value;
  options: [Value, string][];
  onChange: (value: Value) => void;
}

function Select<Value extends string>({ label, value, options, onChange }: SelectProps<Value>) {
  return (
    <label className="filter">
      <span className="muted">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Value)}>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
