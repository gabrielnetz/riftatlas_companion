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
import { ME, shownPlayerNames, type ShownPlayers } from '@/src/core/sharing/players';
import { UPLOAD_CHANGES, type UploadChangesMessage } from '@/src/shell/messages';
import { replayViewerUrl } from '@/src/shell/riftatlas/replay-viewer';
import { db } from '@/src/shell/storage/db';
import { deleteReplays } from '@/src/shell/storage/replays';
import { useCardCatalog } from '@/src/shell/ui/use-card-catalog';
import { BattlefieldTable } from './battlefields';
import { CardPerformance } from './card-table';
import { CardArt, shortName, type CardName } from './cards';
import { HelpButton } from './help';
import { useDashboardData, useDeckLabels, useLabels } from './hooks';
import { LabelPicker } from './labels';
import { MatchupTable, percent, record, type Matchup, type RowsBy } from './matchups';
import { NotesPanel } from './notes';
import { PlayerChecklist, playerColours } from './players';
import { Sideboarding } from './sideboarding';
import { NoteList, RESULT_UNITS, Session, sessionSpan, type OnDelete } from './sessions';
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

const LABEL_FILTER_TITLES: Record<LabelKind, string> = { list: 'List', opponent: 'Opponent', match: 'Match' };

const PERIOD_OPTIONS: [Period['kind'], string][] = [
  ['all', 'All time'],
  ['latest-session', 'Latest session'],
  ['session', 'A session'],
  ['week', 'Last 7 days'],
  ['month', 'Last 30 days'],
  ['range', 'Date range'],
];
const FORMAT_OPTIONS: [GameFilters['format'], string][] = [
  ['all', 'Bo1 and Bo3'],
  ['bo1', 'Bo1'],
  ['bo3', 'Bo3'],
];
const GAME_OPTIONS: [GameFilters['game'], string][] = [
  ['all', 'All games'],
  ['first', 'Game 1'],
  ['post-board', 'Post-board'],
];
const TURN_ORDER_OPTIONS: [GameFilters['turnOrder'], string][] = [
  ['all', 'Play and draw'],
  ['play', 'On the play'],
  ['draw', 'On the draw'],
];

const optionText = <Value extends string>(options: [Value, string][], value: Value) => options.find(([option]) => option === value)![1];

function periodName(period: Period, sessions: GameRecord[][]): string {
  if (period.kind === 'range') return `${period.from} to ${period.to}`;
  if (period.kind === 'session') {
    const session = sessions.find((games) => games[0]!.startedAt === period.startedAt);
    if (session) return sessionSpan(session);
  }
  return optionText(PERIOD_OPTIONS, period.kind);
}

// The filters that leave games out, by name.
function activeFilterNames({ period, format, game, turnOrder }: GameFilters, labelPicks: LabelPicks, sessions: GameRecord[][]): string[] {
  const labelNames = (Object.keys(LABEL_FILTER_TITLES) as LabelKind[])
    .filter((kind) => labelPicks[kind].size > 0)
    .map((kind) => `${LABEL_FILTER_TITLES[kind]} labels: ${[...labelPicks[kind]].join(', ')}`);
  return [
    ...(period.kind === 'all' ? [] : [periodName(period, sessions)]),
    ...(format === 'all' ? [] : [optionText(FORMAT_OPTIONS, format)]),
    ...(game === 'all' ? [] : [optionText(GAME_OPTIONS, game)]),
    ...(turnOrder === 'all' ? [] : [optionText(TURN_ORDER_OPTIONS, turnOrder)]),
    ...labelNames,
  ];
}

// Such as "Vex list 1; Kennen list 3 vs Ahri".
const selectionName = (selected: Matchup[]) =>
  selected.map(({ row, column }) => (column ? `${row} vs ${shortName(column)}` : row)).join('; ');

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
  const [shownPlayers, setShownPlayers] = useState<ShownPlayers>(new Set([null]));
  const [labelPicks, setLabelPicks] = useState<LabelPicks>(NO_LABEL_PICKS);
  const [rowsBy, setRowsBy] = useState<RowsBy>('list');
  const [winRateBy, setWinRateBy] = useState<WinRateBy>('match');
  const [selected, setSelected] = useState<Matchup[]>([]);

  if (!data) return <p className="page muted">Reading replays...</p>;

  const cardName: CardName = (cardCode) => (cardCode ? (catalog.get(cardCode)?.name ?? cardCode) : 'Unknown');
  // Each player's versions are numbered on their own.
  const defaultNames = new Map(
    [...Map.groupBy(data.records, (record) => record.player).values()].flatMap((records) => [
      ...defaultListNames(records, (cardCode) => shortName(cardName(cardCode))),
    ]),
  );
  const playerName = (record: GameRecord) => (record.player ? (data.players.mates.get(record.player) ?? 'Unnamed') : null);
  const playerColour = playerColours(data.players);
  const showsOnlyMine = shownPlayers.size === 1 && shownPlayers.has(null);
  const playerOf = showsOnlyMine
    ? undefined
    : (record: GameRecord) => ({ name: playerName(record) ?? ME, colour: playerColour(record.player ?? null) });
  // A group-mate's lists show under their name, with their names and labels for them.
  const listName = (record: GameRecord) => {
    const names = record.player ? data.mates.listNames : listNames.labels;
    const name = names.get(record.me.deckKey) ?? defaultNames.get(record.me.deckKey)!;
    return record.player ? `${playerName(record)}: ${name}` : name;
  };
  const labelsOf = (record: GameRecord, kind: LabelKind) =>
    (record.player ? data.mates.labels[kind] : labelStores[kind].labels).get(kind === 'list' ? record.me.deckKey : record.matchKey) ?? [];
  const playerGames = data.records.filter((record) => shownPlayers.has(record.player ?? null));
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
  // Post-board games are a match's later games only, so they count one by one.
  const countBy: WinRateBy = filters.game === 'post-board' ? 'game' : winRateBy;
  const matrix = matchupMatrix(games, rowsOf, columnOf);
  // A selected row has no column: it is against every opponent.
  const inSelection = (record: GameRecord, { row, column }: Matchup) =>
    rowsOf(record).includes(row) && (column === null || columnOf(record) === column);
  const shownGames = selected.length ? games.filter((record) => selected.some((matchup) => inSelection(record, matchup))) : games;
  // With a selection, cards are compared per selected row, in its selected games.
  const selectedRowsOf = (record: GameRecord) => [
    ...new Set(selected.filter((matchup) => inSelection(record, matchup)).map(({ row }) => row)),
  ];
  // The opponents a selected row is limited to, none when the whole row is selected.
  const selectedOpponents = (row: string) => {
    const rowSelections = selected.filter((matchup) => matchup.row === row);
    return rowSelections.some(({ column }) => column === null) ? [] : rowSelections.map(({ column }) => shortName(column!));
  };
  const sessions = groupSessions(shownGames).reverse();
  const playerSessions = groupSessions(playerGames);
  const hasMates = data.players.mates.size > 0;
  // With group-mates, whose games show is a filter too.
  const playersFilterName = hasMates ? [`Players: ${shownPlayerNames(shownPlayers, data.players).join(', ') || 'none'}`] : [];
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
  const deleteGames: OnDelete = DEMO
    ? undefined
    : (gameKeys) =>
        deleteReplays(gameKeys).then(
          () => {
            const message: UploadChangesMessage = { type: UPLOAD_CHANGES };
            browser.runtime.sendMessage(message);
            reload();
          },
          (error) => console.error('[rb-companion] deleting replays failed', error),
        );
  const changeView = (change: () => void) => {
    change();
    setSelected([]);
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <h1>RiftAtlas Companion</h1>
        <HelpButton />
        {DEMO && <span className="label">Demo data</span>}
        {data.records.length > 0 && (
          <Showing
            recorded={data.records.length}
            filtered={games.length}
            filterNames={[...playersFilterName, ...activeFilterNames(filters, labelPicks, playerSessions)]}
            selection={selected.length ? { games: shownGames.length, name: selectionName(selected) } : null}
          />
        )}
        {hasMates && (
          <div className="filters">
            <p className="caption">Data</p>
            <PlayerChecklist players={data.players} shown={shownPlayers} onShown={(next) => changeView(() => setShownPlayers(next))} />
          </div>
        )}
        <Filters
          filters={filters}
          sessions={playerSessions}
          rowsBy={rowsBy}
          winRateBy={countBy}
          labelPicks={labelPicks}
          labelOptions={{ list: labelStores.list.inUse, opponent: labelStores.opponent.inUse, match: labelStores.match.inUse }}
          onFilters={(next) => changeView(() => setFilters(next))}
          onRowsBy={(next) => changeView(() => setRowsBy(next))}
          onWinRateBy={setWinRateBy}
          onLabelPicks={(next) => changeView(() => setLabelPicks(next))}
        />
        <p className="muted">Not affiliated with Riot Games.</p>
      </aside>
      <main className="page">
        {games.length > 0 && <Totals games={games} winRateBy={countBy} cardName={cardName} />}
        {data.records.length === 0 && <p className="muted">No games yet. Replays sync while a RiftAtlas tab is open.</p>}
        {data.records.length > 0 && games.length === 0 && <p className="muted">No games match these filters.</p>}
        {games.length > 0 && (
          <MatchupTable
            matrix={matrix}
            rowsBy={rowsBy}
            winRateBy={countBy}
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
        {selected.length > 0 && (
          <p className="selection">
            Games of {selectionName(selected)}{' '}
            <button type="button" className="link" onClick={() => setSelected([])}>
              Show all games
            </button>
          </p>
        )}
        {games.length > 0 && (
          <CardPerformance
            games={shownGames}
            groupsOf={selected.length ? selectedRowsOf : groupsOf}
            cardName={cardName}
            catalog={catalog}
            opponentsOf={selectedOpponents}
          />
        )}
        <BattlefieldTable games={shownGames} cardName={cardName} />
        <Sideboarding games={shownGames} cardName={cardName} catalog={catalog} />
        <NotesPanel games={shownGames} notesByGame={byGame} cardName={cardName} catalog={catalog} onReplay={openReplay} />
        {sessions.map((sessionGames) => (
          <Session
            key={sessionGames[0]!.gameKey}
            games={sessionGames}
            winRateBy={countBy}
            notesByGame={byGame}
            cardName={cardName}
            catalog={catalog}
            playerOf={playerOf}
            opponentLabels={sessionLabels.opponent}
            matchLabels={sessionLabels.match}
            onReplay={openReplay}
            onDelete={deleteGames}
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
    </div>
  );
}

// The legend played in most of the games, by card code.
function mostPlayedLegend(games: GameRecord[]): string | null {
  const counts = new Map<string | null, number>();
  for (const game of games) counts.set(game.me.legend, (counts.get(game.me.legend) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The shown games' totals, led by their most played legend.
function Totals({ games, winRateBy, cardName }: { games: GameRecord[]; winRateBy: WinRateBy; cardName: CardName }) {
  const legend = mostPlayedLegend(games);
  const total = tallyBy(winRateBy, games);
  const [unit, units] = RESULT_UNITS[winRateBy];
  return (
    <div className="totals">
      <div className="kpi lead">
        <CardArt cardCode={legend} kind="backdrop" />
        <CardArt cardCode={legend} kind="legend" />
        <div>
          <strong>{shortName(cardName(legend))}</strong>
          <span>Most played</span>
        </div>
      </div>
      <Kpi value={String(total.games)} label={total.games === 1 ? unit : units} />
      <Kpi value={record(total)} label="Record" />
      <Kpi value={total.games ? percent(total) : 'Tied'} label="Win rate" />
    </div>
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

interface ShowingProps {
  recorded: number;
  // The games the filters keep.
  filtered: number;
  filterNames: string[];
  // The games selected in the matrix and what is selected, null without a selection.
  selection: { games: number; name: string } | null;
}

// What the dashboard shows: a bar of the games kept out of every recorded one,
// then the filters and the matrix selection that keep them.
function Showing({ recorded, filtered, filterNames, selection }: ShowingProps) {
  const share = (games: number) => `${(games / recorded) * 100}%`;
  const gamesUnit = (games: number) => (games === 1 ? 'game' : 'games');
  return (
    <div className="showing">
      <p className="caption">Showing</p>
      <div className="showing-bar">
        <span style={{ width: share(filtered) }} />
        {selection && <span className="selected" style={{ width: share(selection.games) }} />}
      </div>
      <p>
        <span className="swatch" />
        {filtered} of {recorded} {gamesUnit(recorded)}
      </p>
      <ul className="showing-filters">
        {filterNames.length ? filterNames.map((name) => <li key={name}>{name}</li>) : <li className="muted">No filters</li>}
      </ul>
      {selection && (
        <p>
          <span className="swatch selected" />
          {selection.games} {gamesUnit(selection.games)} selected: {selection.name}
        </p>
      )}
    </div>
  );
}

interface FiltersProps {
  filters: GameFilters;
  // Every session, oldest first.
  sessions: GameRecord[][];
  rowsBy: RowsBy;
  winRateBy: WinRateBy;
  labelPicks: LabelPicks;
  // The labels in use of each kind.
  labelOptions: Record<LabelKind, string[]>;
  onFilters: (filters: GameFilters) => void;
  onRowsBy: (rowsBy: RowsBy) => void;
  onWinRateBy: (winRateBy: WinRateBy) => void;
  onLabelPicks: (labelPicks: LabelPicks) => void;
}

function Filters(props: FiltersProps) {
  const { filters, sessions, rowsBy, winRateBy, labelPicks, labelOptions } = props;
  const { onFilters, onRowsBy, onWinRateBy, onLabelPicks } = props;
  const labelKinds = (Object.keys(LABEL_FILTER_TITLES) as LabelKind[]).filter(
    (kind) => labelOptions[kind].length > 0 || labelPicks[kind].size > 0,
  );
  return (
    <div className="filters">
      <p className="caption">Filters</p>
      <PeriodFilter period={filters.period} sessions={sessions} onPeriod={(period) => onFilters({ ...filters, period })} />
      <Select label="Format" value={filters.format} options={FORMAT_OPTIONS} onChange={(format) => onFilters({ ...filters, format })} />
      <Select label="Games" value={filters.game} options={GAME_OPTIONS} onChange={(game) => onFilters({ ...filters, game })} />
      <Select
        label="Turn order"
        value={filters.turnOrder}
        options={TURN_ORDER_OPTIONS}
        onChange={(turnOrder) => onFilters({ ...filters, turnOrder })}
      />
      {labelKinds.length > 0 && (
        <div className="label-pickers">
          {labelKinds.map((kind) => (
            <LabelPicker
              key={kind}
              title={LABEL_FILTER_TITLES[kind]}
              options={labelOptions[kind]}
              picked={labelPicks[kind]}
              onPick={(picked) => onLabelPicks({ ...labelPicks, [kind]: picked })}
            />
          ))}
        </div>
      )}
      <p className="caption">View</p>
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
        disabled={filters.game === 'post-board'}
        onChange={onWinRateBy}
      />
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
      <Select label="Period" value={period.kind} options={PERIOD_OPTIONS} onChange={(kind) => onPeriod(periodOf(kind))} />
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
  disabled?: boolean;
  onChange: (value: Value) => void;
}

function Select<Value extends string>({ label, value, options, disabled = false, onChange }: SelectProps<Value>) {
  return (
    <label className="filter">
      <span className="muted">{label}</span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as Value)}>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
