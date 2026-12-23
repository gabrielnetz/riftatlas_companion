import { useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { DecklistEntry } from '@/src/core/live/game-state';
import type { GameRecord } from '@/src/core/replay/game-record';
import { tally, type MatchupMatrix, type Tally } from '@/src/core/stats/matchups';
import { CardArt, shortName } from './cards';
import { DeckHover } from './deck-view';
import { LabelChips, LabelInput } from './labels';

export type RowsBy = 'list' | 'label' | 'legend';

const ROWS_HEADER: Record<RowsBy, string> = { list: 'List', label: 'Label', legend: 'Legend' };

export interface Matchup {
  row: string;
  column: string;
}

interface MatchupTableProps {
  matrix: MatchupMatrix;
  rowsBy: RowsBy;
  // The legend card shown for each row and column.
  rowLegend: Map<string, string | null>;
  columnLegend: Map<string, string | null>;
  // The labels and latest deck of each list row, and every list label in use.
  rowLabels: Map<string, string[]>;
  rowDeck: Map<string, Record<string, DecklistEntry[]>>;
  labelsInUse: string[];
  catalog: Map<string, Card>;
  selected: Matchup | null;
  onSelect: (matchup: Matchup) => void;
  onRename: (row: string, name: string) => void;
  onLabel: (row: string, labels: string[]) => void;
}

export const record = ({ wins, games }: Tally) => `${wins}-${games - wins}`;
export const percent = ({ wins, games }: Tally) => `${Math.round((wins / games) * 100)}%`;

// Green above 50%, red below, stronger the further from even; even stays the empty cell color.
function winRateTint({ wins, games }: Tally): string {
  const rate = wins / games;
  const strength = Math.round(Math.abs(rate - 0.5) * 170);
  return `color-mix(in oklab, ${rate >= 0.5 ? 'var(--win-fill)' : 'var(--loss-fill)'} ${strength}%, var(--cell))`;
}

export function MatchupTable(props: MatchupTableProps) {
  const { matrix, rowsBy, rowLegend, columnLegend, rowLabels, rowDeck, labelsInUse, catalog, selected, onSelect, onRename, onLabel } = props;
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
              const total = tally(matrix.columns.flatMap((column) => matrix.games(row, column)));
              return (
                <tr key={row}>
                  <th className="row-header">
                    <CardArt cardCode={rowLegend.get(row)} kind="legend" />
                    {rowsBy === 'list' ? (
                      <>
                        <ListName name={row} deck={rowDeck.get(row)!} catalog={catalog} onRename={(name) => onRename(row, name)} />
                        <LabelChips labels={rowLabels.get(row) ?? []} inUse={labelsInUse} onSave={(labels) => onLabel(row, labels)} />
                      </>
                    ) : (
                      row
                    )}
                  </th>
                  <td className="cell total">
                    <strong>{percent(total)}</strong> <span className="muted">{record(total)}</span>
                  </td>
                  {matrix.columns.map((column) => (
                    <MatchupCell
                      key={column}
                      games={matrix.games(row, column)}
                      selected={selected?.row === row && selected.column === column}
                      onSelect={() => onSelect({ row, column })}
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

function MatchupCell({ games, selected, onSelect }: { games: GameRecord[]; selected: boolean; onSelect: () => void }) {
  if (games.length === 0) return <td className="cell" />;
  const all = tally(games);
  const onPlay = tally(games.filter((game) => game.wentFirst));
  const onDraw = tally(games.filter((game) => !game.wentFirst));
  return (
    <td
      className={selected ? 'cell selected' : 'cell'}
      style={{ background: winRateTint(all) }}
      title={`On the play: ${record(onPlay)}\nOn the draw: ${record(onDraw)}`}
    >
      <button type="button" onClick={onSelect}>
        <strong>{percent(all)}</strong> <span className="muted">{record(all)}</span>
      </button>
    </td>
  );
}

// The deck shows on hover; an empty name goes back to the default one, and
// versions given the same name share a row.
function ListName({ name, deck, catalog, onRename }: { name: string; deck: Record<string, DecklistEntry[]>; catalog: Map<string, Card>; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <LabelInput value={name} onSave={onRename} onClose={() => setEditing(false)} />;
  return (
    <>
      <DeckHover deck={deck} catalog={catalog}>
        {name}
      </DeckHover>
      <button type="button" className="icon-button" title="Rename" aria-label="Rename" onClick={() => setEditing(true)}>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M11.5 1.5l3 3L5 14H2v-3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </button>
    </>
  );
}
