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
  type Period,
} from '@/src/core/stats/filters';
import { defaultListNames } from '@/src/core/stats/lists';
import { matchupMatrix, tallyBy, type WinRateBy } from '@/src/core/stats/matchups';
import { groupSessions } from '@/src/core/stats/sessions';
import { ME, pickedPlayers, playerOptions } from '@/src/core/sharing/players';
import { replayViewerUrl } from '@/src/shell/riftatlas/replay-viewer';
import { db } from '@/src/shell/storage/db';
import { useCardCatalog } from '@/src/shell/ui/use-card-catalog';
import { CardPerformance } from './card-table';
import { CardArt, shortName, type CardName } from './cards';
import { useDashboardData, useDeckLabels, useLabels } from './hooks';
import { LabelPicker } from './labels';
import { MatchupTable, percent, record, type Matchup, type RowsBy } from './matchups';
import { NotesPanel } from './notes';
import { Sideboarding } from './sideboarding';
import { NoteList, RESULT_UNITS, Session, sessionSpan } from './sessions';
import { FriendsDrawer } from './sharing';

const DEMO = new URLSearchParams(location.search).has('demo');

// The registered deck of each list's latest game, as versions given the same name share it.
function latestDeckOf(records: GameRecord[], listName: (record: GameRecord) => string) {
  const decks = new Map<string, GameRecord['me']['registeredDeck']>();
  for (const record of [...records].sort((a, b) => a.startedAt - b.startedAt)) decks.set(listName(record), record.me.registeredDeck);
  return decks;
}

// A local day as a date input shows it, such as "2026-12-01".
function localDay(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const LABEL_FILTER_TITLES: Record<LabelKind, string> = { list: 'List labels', opponent: 'Opponent labels', match: 'Match labels' };

// A selected matchup compares, in it, every version of the selected row's
// group: the row itself when it is a label, else its games' group.
function selectedGroup({ row }: Matchup, rowGames: GameRecord[], groupsOf: (record: GameRecord) => string[]): string {
  const groups = groupsOf(rowGames[0]!);
  return groups.includes(row) ? row : groups[0]!;
}

export function App() {
  const { data, reload } = useDashboardData(DEMO);
  const catalog = useCardCatalog();
  const listNames = useDeckLabels(db.listNames, DEMO);
  const labelStores = {
    list: useLabels(db.listLabels, DEMO),
    opponent: useLabels(db.opponentLabels, DEMO),
    match: useLabels(db.matchLabels, DEMO),
  };
  const [filters, setFilters] = useState<GameFilters>(ALL_GAMES);
  const [playerPicks, setPlayerPicks] = useState<ReadonlySet<string>>(new Set([ME]));
  const [labelPicks, setLabelPicks] = useState<LabelPicks>(NO_LABEL_PICKS);
  const [rowsBy, setRowsBy] = useState<RowsBy>('list');
  const [winRateBy, setWinRateBy] = useState<WinRateBy>('match');
  const [selected, setSelected] = useState<Matchup | null>(null);

  if (!data) return <p className="page muted">Reading replays...</p>;

  const cardName: CardName = (cardCode) => (cardCode ? (catalog.get(cardCode)?.name ?? cardCode) : 'Unknown');
  // Each player's versions are numbered on their own.
  const defaultNames = new Map(
    [...Map.groupBy(data.records, (record) => record.player).values()].flatMap((records) => [
      ...defaultListNames(records, (cardCode) => shortName(cardName(cardCode))),
    ]),
  );
  const playerName = (record: GameRecord) => (record.player ? (data.players.mates.get(record.player) ?? 'Unnamed') : null);
  // A group-mate's lists show under their name, with their names and labels for them.
  const listName = (record: GameRecord) => {
    const names = record.player ? data.mates.listNames : listNames.labels;
    const name = names.get(record.me.deckKey) ?? defaultNames.get(record.me.deckKey)!;
    return record.player ? `${playerName(record)}: ${name}` : name;
  };
  const labelsOf = (record: GameRecord, kind: LabelKind) =>
    (record.player ? data.mates.labels[kind] : labelStores[kind].labels).get(kind === 'list' ? record.me.deckKey : record.matchKey) ?? [];
  const shownPlayers = pickedPlayers(playerPicks, data.players);
  const playerGames =
    shownPlayers === 'all' ? data.records : data.records.filter((record) => shownPlayers.has(record.player ?? null));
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

  const games = filterByLabels(filterGames(playerGames, filters, Date.now()), labelPicks, labelsOf);
  const matrix = matchupMatrix(games, rowsOf, columnOf);
  const shownGames = selected ? matrix.games(selected.row, selected.column) : games;
  const focus = selected && { column: selected.column, group: selectedGroup(selected, shownGames, groupsOf) };
  const versionGames = focus
    ? games.filter((record) => columnOf(record) === focus.column && groupsOf(record).includes(focus.group))
    : games;
  const versionGroupsOf = focus ? () => [focus.group] : groupsOf;
  const sessions = groupSessions(shownGames).reverse();
  const { byGame, unlinked } = linkNotes(data.records, data.notes);

  // Only the user's own lists can be renamed or labelled.
  const deckKeysOf = (row: string) => [
    ...new Set(data.records.filter((record) => !record.player && listName(record) === row).map((record) => record.me.deckKey)),
  ];
  // Group-mates' match labels show beside the user's; only the user's can be changed.
  const sessionLabels = {
    opponent: { ...labelStores.opponent, labels: new Map([...labelStores.opponent.labels, ...data.mates.labels.opponent]) },
    match: { ...labelStores.match, labels: new Map([...labelStores.match.labels, ...data.mates.labels.match]) },
  };
  const openReplay = DEMO ? undefined : (gameKey: string) => browser.tabs.create({ url: replayViewerUrl(gameKey) });
  const changeView = (change: () => void) => {
    change();
    setSelected(null);
  };

  return (
    <main className="page">
      <PageHeader games={games} winRateBy={winRateBy} />
      <Filters
        filters={filters}
        sessions={groupSessions(playerGames)}
        playerOptions={playerOptions(data.players)}
        playerPicks={playerPicks}
        rowsBy={rowsBy}
        winRateBy={winRateBy}
        labelPicks={labelPicks}
        labelOptions={{ list: labelStores.list.inUse, opponent: labelStores.opponent.inUse, match: labelStores.match.inUse }}
        onFilters={(next) => changeView(() => setFilters(next))}
        onPlayerPicks={(next) => changeView(() => setPlayerPicks(next))}
        onRowsBy={(next) => changeView(() => setRowsBy(next))}
        onWinRateBy={setWinRateBy}
        onLabelPicks={(next) => changeView(() => setLabelPicks(next))}
      />
      {data.records.length === 0 && <p className="muted">No games yet. Replays sync while a RiftAtlas tab is open.</p>}
      {data.records.length > 0 && games.length === 0 && <p className="muted">No games match these filters.</p>}
      {games.length > 0 && (
        <MatchupTable
          matrix={matrix}
          rowsBy={rowsBy}
          winRateBy={winRateBy}
          rowLegend={new Map(games.flatMap((record) => rowsOf(record).map((row) => [row, record.me.legend])))}
          columnLegend={new Map(games.map((record) => [columnOf(record), record.opponent.legend]))}
          rowLabels={new Map(games.map((record) => [listName(record), labelsOf(record, 'list')]))}
          rowDeck={latestDeckOf(games, listName)}
          ownLists={new Set(games.filter((record) => !record.player).map(listName))}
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
          winRateBy={winRateBy}
          notesByGame={byGame}
          cardName={cardName}
          catalog={catalog}
          playerName={playerName}
          opponentLabels={sessionLabels.opponent}
          matchLabels={sessionLabels.match}
          onReplay={openReplay}
        />
      ))}
      {unlinked.length > 0 && (
        <section className="panel">
          <h2>Notes without a game</h2>
          <NoteList notes={unlinked} />
        </section>
      )}
      {!DEMO && <FriendsDrawer onChange={reload} />}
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
function PageHeader({ games, winRateBy }: { games: GameRecord[]; winRateBy: WinRateBy }) {
  const legend = mostPlayedLegend(games);
  const total = tallyBy(winRateBy, games);
  const [unit, units] = RESULT_UNITS[winRateBy];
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
          <Kpi value={String(total.games)} label={total.games === 1 ? unit : units} />
          <Kpi value={record(total)} label="Record" />
          <Kpi value={total.games ? percent(total) : 'Tied'} label="Win rate" />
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
  // Every session, oldest first.
  sessions: GameRecord[][];
  // The user, group-mates and groups whose games can show.
  playerOptions: string[];
  playerPicks: ReadonlySet<string>;
  rowsBy: RowsBy;
  winRateBy: WinRateBy;
  labelPicks: LabelPicks;
  // The labels in use of each kind.
  labelOptions: Record<LabelKind, string[]>;
  onFilters: (filters: GameFilters) => void;
  onPlayerPicks: (picks: ReadonlySet<string>) => void;
  onRowsBy: (rowsBy: RowsBy) => void;
  onWinRateBy: (winRateBy: WinRateBy) => void;
  onLabelPicks: (labelPicks: LabelPicks) => void;
}

function Filters(props: FiltersProps) {
  const { filters, sessions, playerOptions, playerPicks, rowsBy, winRateBy, labelPicks, labelOptions } = props;
  const { onFilters, onPlayerPicks, onRowsBy, onWinRateBy, onLabelPicks } = props;
  return (
    <div className="filters">
      {playerOptions.length > 1 && <LabelPicker title="Players" options={playerOptions} picked={playerPicks} onPick={onPlayerPicks} />}
      <PeriodFilter period={filters.period} sessions={sessions} onPeriod={(period) => onFilters({ ...filters, period })} />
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
      <Select
        label="Win rate"
        value={winRateBy}
        options={[
          ['match', 'By match'],
          ['game', 'By game'],
        ]}
        onChange={onWinRateBy}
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

interface PeriodFilterProps {
  period: Period;
  // Every session, oldest first.
  sessions: GameRecord[][];
  onPeriod: (period: Period) => void;
}

// A picked session starts as the latest one, and a date range as the last 7 days.
function PeriodFilter({ period, sessions, onPeriod }: PeriodFilterProps) {
  const periodOf = (kind: Period['kind']): Period => {
    if (kind === 'session') return { kind, startedAt: sessions.at(-1)?.[0]?.startedAt ?? 0 };
    if (kind === 'range') return { kind, from: localDay(6), to: localDay(0) };
    return { kind };
  };
  return (
    <>
      <Select
        label="Period"
        value={period.kind}
        options={[
          ['all', 'All time'],
          ['latest-session', 'Latest session'],
          ['session', 'A session'],
          ['week', 'Last 7 days'],
          ['month', 'Last 30 days'],
          ['range', 'Date range'],
        ]}
        onChange={(kind) => onPeriod(periodOf(kind))}
      />
      {period.kind === 'session' && (
        <Select
          label="Session"
          value={String(period.startedAt)}
          options={[...sessions]
            .reverse()
            .map((games): [string, string] => [String(games[0]!.startedAt), `${sessionSpan(games)} (${games.length})`])}
          onChange={(startedAt) => onPeriod({ kind: 'session', startedAt: Number(startedAt) })}
        />
      )}
      {period.kind === 'range' && (
        <>
          <DateInput label="From" value={period.from} max={period.to} onChange={(from) => onPeriod({ ...period, from })} />
          <DateInput label="To" value={period.to} min={period.from} onChange={(to) => onPeriod({ ...period, to })} />
        </>
      )}
    </>
  );
}

interface DateInputProps {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (day: string) => void;
}

// Clearing the input keeps the last day.
function DateInput({ label, value, min, max, onChange }: DateInputProps) {
  return (
    <label className="filter">
      <span className="muted">{label}</span>
      <input type="date" value={value} min={min} max={max} onChange={(event) => event.target.value && onChange(event.target.value)} />
    </label>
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
