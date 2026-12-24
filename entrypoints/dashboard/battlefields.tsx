import type { GameRecord } from '@/src/core/replay/game-record';
import { matchupMatrix, tally } from '@/src/core/stats/matchups';
import { CardArt, CardLabel, shortName, type CardName } from './cards';
import { WinRate, winRateTint } from './matchups';

interface BattlefieldTableProps {
  games: GameRecord[];
  cardName: CardName;
}

// The win rate of each battlefield the player picked, against each opponent
// legend. A battlefield is picked per game, so this counts games, not matches.
export function BattlefieldTable({ games, cardName }: BattlefieldTableProps) {
  const picked = games.filter((game) => game.me.battlefield);
  if (picked.length === 0) return null;
  const opponentOf = (game: GameRecord) => cardName(game.opponent.legend);
  const legendOf = new Map(picked.map((game) => [opponentOf(game), game.opponent.legend]));
  const matrix = matchupMatrix(picked, (game) => [game.me.battlefield!], opponentOf);
  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Battlefields</h2>
        <span className="muted">The battlefield you picked against each legend, by game</span>
      </div>
      <div className="matrix-scroll">
        <table className="matrix">
          <thead>
            <tr>
              <th>Battlefield</th>
              <th>Total</th>
              {matrix.columns.map((column) => (
                <th key={column} className="column-legend" title={column}>
                  <CardArt cardCode={legendOf.get(column)} kind="legend" />
                  <span>{shortName(column)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((battlefield) => (
              <tr key={battlefield}>
                <th className="row-header">
                  <CardLabel cardCode={battlefield} name={cardName(battlefield)} kind="battlefield" />
                </th>
                <td className="cell total">
                  <WinRate results={tally(matrix.columns.flatMap((column) => matrix.games(battlefield, column)))} />
                </td>
                {matrix.columns.map((column) => {
                  const results = tally(matrix.games(battlefield, column));
                  return (
                    <td key={column} className="cell" style={{ background: winRateTint(results) }}>
                      {results.games > 0 && <WinRate results={results} />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
