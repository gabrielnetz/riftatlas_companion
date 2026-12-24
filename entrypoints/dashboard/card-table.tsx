import { Fragment, useState, type ReactNode } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameRecord } from '@/src/core/replay/game-record';
import { cardStats, mulliganTallies, TURN_BUCKETS, type CardStats } from '@/src/core/stats/cards';
import { wilsonInterval, type Tally } from '@/src/core/stats/matchups';
import { CardArt, CardLabel, CostBadge, type CardName } from './cards';
import { percent, record } from './matchups';

const winRate = ({ wins, games }: Tally) => (games ? wins / games : null);
const oneDecimal = (value: number | null) => (value === null ? '' : value.toFixed(1));
const mulliganRate = ({ dealt, mulliganed }: CardStats) => (dealt ? mulliganed.games / dealt : null);

// In-hand win rate minus not-seen win rate.
function improvement(stats: CardStats): number | null {
  const [inHand, notSeen] = [winRate(stats.inHand), winRate(stats.notSeen)];
  return inHand === null || notSeen === null ? null : inHand - notSeen;
}
const turnLabel = (bucket: number) => (bucket + 1 === TURN_BUCKETS ? `T${TURN_BUCKETS}+` : `T${bucket + 1}`);

// Win rate, then the games and the 95% interval.
function WinRateCell({ tally }: { tally: Tally }) {
  if (!tally.games) return <td />;
  const [low, high] = wilsonInterval(tally);
  return (
    <td className="rate-cell">
      <strong>{percent(tally)}</strong>
      <span className="muted">
        {tally.games} · {Math.round(low * 100)}-{Math.round(high * 100)}
      </span>
    </td>
  );
}

// In points.
function ImprovementCell({ stats }: { stats: CardStats }) {
  const value = improvement(stats);
  if (value === null) return <td />;
  const points = Math.round(value * 100);
  return <td className="number-cell">{points > 0 ? `+${points}` : points}</td>;
}

function TurnPlayedBars({ byTurnPlayed }: { byTurnPlayed: Tally[] }) {
  return (
    <td>
      <span className="turn-bars">
        {byTurnPlayed.map((turnTally, bucket) => (
          <span
            key={bucket}
            className="turn-bar"
            title={`${turnLabel(bucket)}: ${turnTally.games ? `${percent(turnTally)} (${record(turnTally)})` : 'not played'}`}
          >
            {turnTally.games > 0 && <span style={{ height: `${Math.max(winRate(turnTally)! * 100, 4)}%` }} />}
          </span>
        ))}
      </span>
    </td>
  );
}

function MulliganTiles({ games }: { games: GameRecord[] }) {
  const labels = ['Kept all', 'Mulliganed 1', 'Mulliganed 2'];
  return (
    <div className="tiles">
      {mulliganTallies(games).map((mulliganTally, count) => (
        <div key={count} className="tile">
          <span className="muted">{labels[count]}</span>
          <strong>{mulliganTally.games ? percent(mulliganTally) : 'No games'}</strong>
          <span className="muted">
            {mulliganTally.games ? `${record(mulliganTally)}, ${mulliganTally.games} ${mulliganTally.games === 1 ? 'game' : 'games'}` : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

interface Column {
  title: string;
  hint: string;
  // Columns without one do not sort.
  sortValue?: (stats: CardStats) => number | null;
  cell: (stats: CardStats) => ReactNode;
}

function columns(cardName: CardName, catalog: Map<string, Card>): Column[] {
  const winRateColumn = (title: string, hint: string, tallyOf: (stats: CardStats) => Tally): Column => ({
    title,
    hint,
    sortValue: (stats) => winRate(tallyOf(stats)),
    cell: (stats) => <WinRateCell tally={tallyOf(stats)} />,
  });
  const numberColumn = (title: string, hint: string, valueOf: (stats: CardStats) => number | null, format: (value: number) => string): Column => ({
    title,
    hint,
    sortValue: valueOf,
    cell: (stats) => {
      const value = valueOf(stats);
      return <td className="number-cell">{value === null ? '' : format(value)}</td>;
    },
  });
  const wholePercent = (value: number) => `${Math.round(value * 100)}%`;

  return [
    {
      title: 'Card',
      hint: 'Energy cost, then name',
      sortValue: (stats) => catalog.get(stats.cardCode)?.energyCost ?? null,
      cell: (stats) => (
        <th>
          <span className="card-label">
            <CostBadge card={catalog.get(stats.cardCode)} />
            <CardLabel cardCode={stats.cardCode} name={cardName(stats.cardCode)} kind="card" />
          </span>
        </th>
      ),
    },
    numberColumn('Games', 'Games whose list had the card', (stats) => stats.games, String),
    winRateColumn('In hand', 'In hand at any point: opening hand or drawn', (stats) => stats.inHand),
    winRateColumn('Not seen', 'Never dealt or drawn', (stats) => stats.notSeen),
    { title: 'IIH', hint: 'In-hand win rate minus not-seen win rate, in points', sortValue: improvement, cell: (stats) => <ImprovementCell stats={stats} /> },
    winRateColumn('Opening hand', 'In the kept opening hand', (stats) => stats.openingHand),
    winRateColumn('Drawn', 'Drawn after the mulligan', (stats) => stats.drawn),
    {
      title: 'Mulligan rate',
      hint: 'Mulliganed, of the games it was dealt',
      sortValue: mulliganRate,
      cell: (stats) => (
        <td className="number-cell">
          {stats.dealt > 0 && (
            <>
              {wholePercent(mulliganRate(stats)!)}
              <span className="muted"> of {stats.dealt}</span>
            </>
          )}
        </td>
      ),
    },
    winRateColumn('Mulliganed', 'Win rate when mulliganed', (stats) => stats.mulliganed),
    winRateColumn('2+ in hand', 'Two or more copies in hand', (stats) => stats.twoOrMoreInHand),
    numberColumn('Turn played', 'Average own turn a copy was played', (stats) => stats.averageTurnPlayed, oneDecimal),
    numberColumn('Turns held', 'Average turns a copy waited in hand before it was played', (stats) => stats.averageTurnsHeld, oneDecimal),
    numberColumn('Unplayed', 'Copies that reached the hand and were never played', (stats) => stats.unplayedShare, wholePercent),
    {
      title: 'By turn played',
      hint: `Win rate by the turn it was first played, T1 to T${TURN_BUCKETS}+`,
      cell: (stats) => <TurnPlayedBars byTurnPlayed={stats.byTurnPlayed} />,
    },
  ];
}

// Empty values sort last in either direction.
function compareBy(sortValue: NonNullable<Column['sortValue']>, descending: boolean) {
  return (a: CardStats, b: CardStats) => {
    const [first, second] = [sortValue(a), sortValue(b)];
    if (first === null || second === null) return (first === null ? 1 : 0) - (second === null ? 1 : 0);
    return descending ? second - first : first - second;
  };
}

// A first click sorts cards cheapest first, and the other columns high to low.
const CARD_COLUMN = 0;
const IN_HAND_COLUMN = 2;

function CardTable({ games, cardName, catalog }: { games: GameRecord[]; cardName: CardName; catalog: Map<string, Card> }) {
  const [sort, setSort] = useState({ column: IN_HAND_COLUMN, descending: true });
  const tableColumns = columns(cardName, catalog);
  const sortValue = tableColumns[sort.column]!.sortValue!;
  // Sorting is stable, so cards sorted by name first keep that order within ties.
  const rows = cardStats(games)
    .sort((a, b) => cardName(a.cardCode).localeCompare(cardName(b.cardCode)))
    .sort(compareBy(sortValue, sort.descending));

  const sortBy = (index: number) =>
    setSort((current) =>
      current.column === index ? { column: index, descending: !current.descending } : { column: index, descending: index !== CARD_COLUMN },
    );

  return (
    <div className="matrix-scroll">
      <table className="card-table">
        <thead>
          <tr>
            {tableColumns.map((column, index) => {
              const active = sort.column === index;
              return (
                <th key={column.title} title={column.hint} aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}>
                  {column.sortValue ? (
                    <button type="button" className="sort-button" onClick={() => sortBy(index)}>
                      {column.title}
                      {active && (sort.descending ? ' ↓' : ' ↑')}
                    </button>
                  ) : (
                    column.title
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((stats) => (
            <tr key={stats.cardCode}>
              {tableColumns.map((column) => (
                <Fragment key={column.title}>{column.cell(stats)}</Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface CardPerformanceProps {
  games: GameRecord[];
  // Cards are compared within a group, such as a legend or a label; a game can be in several.
  groupsOf: (record: GameRecord) => string[];
  cardName: CardName;
  catalog: Map<string, Card>;
  // The opponent legends a group's games are limited to, none for every matchup.
  opponentsOf: (group: string) => string[];
}

export function CardPerformance({ games, groupsOf, cardName, catalog, opponentsOf }: CardPerformanceProps) {
  const gamesByGroup = new Map<string, GameRecord[]>();
  for (const game of games) {
    for (const group of groupsOf(game)) gamesByGroup.set(group, [...(gamesByGroup.get(group) ?? []), game]);
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Cards and mulligans</h2>
        <span className="muted">Each win rate with its games and 95% interval</span>
      </div>
      {[...gamesByGroup].map(([group, groupGames]) => (
        <div key={group} className="version-group">
          <h3 className="card-label">
            <CardArt cardCode={groupGames[0]!.me.legend} kind="legend" />
            {group}
            {opponentsOf(group).length > 0 && <span className="muted">vs {opponentsOf(group).join(', ')}</span>}
          </h3>
          <MulliganTiles games={groupGames} />
          <CardTable games={groupGames} cardName={cardName} catalog={catalog} />
        </div>
      ))}
    </section>
  );
}
