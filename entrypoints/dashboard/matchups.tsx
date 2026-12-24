import { useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { DecklistEntry } from '@/src/core/live/game-state';
import type { GameRecord } from '@/src/core/replay/game-record';
import { tallyBy, type MatchupMatrix, type Tally, type WinRateBy } from '@/src/core/stats/matchups';
import { CardArt, shortName } from './cards';
import { DeckHover } from './deck-view';
import { LabelChips, LabelInput } from './labels';

export type RowsBy = 'list' | 'label' | 'legend';

const ROWS_HEADER: Record<RowsBy, string> = { list: 'List', label: 'Label', legend: 'Legend' };

export interface Matchup {
  row: string;
  // Null for the row against every opponent.
  column: string | null;
}

interface MatchupTableProps {
  matrix: MatchupMatrix;
  rowsBy: RowsBy;
  winRateBy: WinRateBy;
  // The legend card shown for each row and column.
  rowLegend: Map<string, string | null>;
  columnLegend: Map<string, string | null>;
  // The labels and latest deck of each list row, and every list label in use.
  rowLabels: Map<string, string[]>;
  rowDeck: Map<string, Record<string, DecklistEntry[]>>;
  // The user's own list rows, the only ones they can rename or label.
  ownLists: Set<string>;
  labelsInUse: string[];
  catalog: Map<string, Card>;
  selected: Matchup[];
  onSelect: (selected: Matchup[]) => void;
  onRename: (row: string, name: string) => void;
  onLabel: (row: string, labels: string[]) => void;
}

const sameMatchup = (a: Matchup, b: Matchup) => a.row === b.row && a.column === b.column;

export const record = ({ wins, games }: Tally) => `${wins}-${games - wins}`;
export const percent = ({ wins, games }: Tally) => `${Math.round((wins / games) * 100)}%`;

// Green above 50%, red below, stronger the further from even; even stays the empty cell color.
export function winRateTint({ wins, games }: Tally): string | undefined {
  if (games === 0) return undefined;
  const rate = wins / games;
  const strength = Math.round(Math.abs(rate - 0.5) * 170);
  return `color-mix(in oklab, ${rate >= 0.5 ? 'var(--win-fill)' : 'var(--loss-fill)'} ${strength}%, var(--cell))`;
}

// Matches can all be tied, when unfinished or split by the filters.
export function WinRate({ results }: { results: Tally }) {
  if (results.games === 0) return <span className="muted">Tied</span>;
  return (
    <>
      <strong>{percent(results)}</strong> <span className="muted">{record(results)}</span>
    </>
  );
}

export function MatchupTable(props: MatchupTableProps) {
  const { matrix, rowsBy, winRateBy, rowLegend, columnLegend, rowLabels, rowDeck, ownLists, labelsInUse, catalog, selected, onSelect, onRename, onLabel } = props;
  const isSelected = (matchup: Matchup) => selected.some((other) => sameMatchup(other, matchup));
  // A click adds a row or cell to the selection, or takes it out when already in.
  // Adding a cell takes the selected rows out, so cells are picked on their own.
  const toggle = (matchup: Matchup) => {
    if (isSelected(matchup)) return onSelect(selected.filter((other) => !sameMatchup(other, matchup)));
    const kept = matchup.column === null ? selected : selected.filter(({ column }) => column !== null);
    onSelect([...kept, matchup]);
  };
  return (
    <section className="panel">
      <h2>Matchups</h2>
      <div className="matrix-scroll">
        <table className="matrix">
          <thead>
            <tr>
              <th>{ROWS_HEADER[rowsBy]}</th>
              <th>Total</th>
              {matrix.columns.map((column) => (
                <th key={column} className="column-legend" title={column}>
                  <CardArt cardCode={columnLegend.get(column)} kind="legend" />
                  <span>{shortName(column)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => {
              const total = tallyBy(winRateBy, matrix.columns.flatMap((column) => matrix.games(row, column)));
              return (
                <tr key={row}>
                  <th className="row-header">
                    <button type="button" className="row-select" title={`Select the games of ${row}`} onClick={() => toggle({ row, column: null })}>
                      <CardArt cardCode={rowLegend.get(row)} kind="legend" />
                      {rowsBy !== 'list' && row}
                    </button>
                    {rowsBy === 'list' && (
                      <>
                        <ListName
                          name={row}
                          deck={rowDeck.get(row)!}
                          catalog={catalog}
                          onRename={ownLists.has(row) ? (name) => onRename(row, name) : undefined}
                        />
                        <LabelChips
                          labels={rowLabels.get(row) ?? []}
                          inUse={labelsInUse}
                          onSave={ownLists.has(row) ? (labels) => onLabel(row, labels) : undefined}
                        />
                      </>
                    )}
                  </th>
                  <td className={isSelected({ row, column: null }) ? 'cell total selected' : 'cell total'}>
                    <button type="button" onClick={() => toggle({ row, column: null })}>
                      <WinRate results={total} />
                    </button>
                  </td>
                  {matrix.columns.map((column) => (
                    <MatchupCell
                      key={column}
                      games={matrix.games(row, column)}
                      winRateBy={winRateBy}
                      selected={isSelected({ row, column })}
                      onSelect={() => toggle({ row, column })}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface MatchupCellProps {
  games: GameRecord[];
  winRateBy: WinRateBy;
  selected: boolean;
  onSelect: () => void;
}

// Turn order is per game, so its split on hover counts games.
function MatchupCell({ games, winRateBy, selected, onSelect }: MatchupCellProps) {
  if (games.length === 0) return <td className="cell" />;
  const all = tallyBy(winRateBy, games);
  const onPlay = tallyBy('game', games.filter((game) => game.wentFirst));
  const onDraw = tallyBy('game', games.filter((game) => !game.wentFirst));
  return (
    <td
      className={selected ? 'cell selected' : 'cell'}
      style={{ background: winRateTint(all) }}
      title={`Games on the play: ${record(onPlay)}\nGames on the draw: ${record(onDraw)}`}
    >
      <button type="button" onClick={onSelect}>
        <WinRate results={all} />
      </button>
    </td>
  );
}

interface ListNameProps {
  name: string;
  deck: Record<string, DecklistEntry[]>;
  catalog: Map<string, Card>;
  // Absent for a group-mate's list.
  onRename?: (name: string) => void;
}

// The deck shows on hover; an empty name goes back to the default one, and
// versions given the same name share a row.
function ListName({ name, deck, catalog, onRename }: ListNameProps) {
  const [editing, setEditing] = useState(false);
  if (editing && onRename) return <LabelInput value={name} onSave={onRename} onClose={() => setEditing(false)} />;
  return (
    <>
      <DeckHover deck={deck} catalog={catalog}>
        {name}
      </DeckHover>
      {onRename && (
        <button type="button" className="icon-button" title="Rename" aria-label="Rename" onClick={() => setEditing(true)}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M11.5 1.5l3 3L5 14H2v-3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </>
  );
}
