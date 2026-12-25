import type { ReactNode } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameNote } from '@/src/core/notes/note';
import type { GameRecord } from '@/src/core/replay/game-record';
import { matchOf, tallyBy, type WinRateBy } from '@/src/core/stats/matchups';
import { CardLabel, type CardName } from './cards';
import { DeckHover } from './deck-view';
import type { LabelStore } from './hooks';
import { LabelChips } from './labels';
import { percent, record } from './matchups';
import { PlayerName, type Player } from './players';
import { SwapsHover } from './sideboarding';

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export const RESULT_UNITS: Record<WinRateBy, [string, string]> = { match: ['match', 'matches'], game: ['game', 'games'] };

// When the games ran, such as "Mon, 21 Dec, 18:00 to 20:30".
export function sessionSpan(games: GameRecord[]): string {
  const startedAt = games[0]!.startedAt;
  return `${dayFormat.format(startedAt)}, ${timeFormat.format(startedAt)} to ${timeFormat.format(games.at(-1)!.endedAt)}`;
}

export function Results({ games, winRateBy }: { games: GameRecord[]; winRateBy: WinRateBy }) {
  const results = tallyBy(winRateBy, games);
  const [unit, units] = RESULT_UNITS[winRateBy];
  return (
    <span className="muted">
      {results.games} {results.games === 1 ? unit : units}, {record(results)}
      {results.games > 0 && ` (${percent(results)})`}
    </span>
  );
}

// Labels of the opponent's deck in each match, and of the match itself.
interface MatchLabelStores {
  opponentLabels: LabelStore;
  matchLabels: LabelStore;
}

// Opens a game's replay; absent when the games have no stored replay.
export type OnReplay = ((gameKey: string) => void) | undefined;

interface ReplayButtonProps {
  game: GameRecord;
  onReplay: OnReplay;
  cardName: CardName;
  catalog: Map<string, Card>;
}

// Hovering it shows the game's swaps when it was sideboarded.
export function ReplayButton({ game, onReplay, cardName, catalog }: ReplayButtonProps) {
  return (
    <SwapsHover game={game} cardName={cardName} catalog={catalog}>
      <button
        type="button"
        className="replay-button"
        disabled={!onReplay}
        title={onReplay ? "Open in RiftAtlas's replay viewer" : 'Demo games have no replay'}
        onClick={() => onReplay?.(game.gameKey)}
      >
        Replay
      </button>
    </SwapsHover>
  );
}

// Deletes the user's games by game key, after asking; absent for demo games.
export type OnDelete = ((gameKeys: string[]) => void) | undefined;

// Deletes every game of a match: a Bo3's results are read across its games.
function DeleteButton({ games, onDelete }: { games: GameRecord[]; onDelete: (gameKeys: string[]) => void }) {
  const question = games.length > 1 ? `Delete this match's ${games.length} games?` : 'Delete this game?';
  const deleteGames = () => {
    if (confirm(`${question} Replays are removed from the companion and your groups; notes stay.`)) {
      onDelete(games.map((game) => game.gameKey));
    }
  };
  return (
    <button type="button" className="delete-button" onClick={deleteGames}>
      Delete
    </button>
  );
}

interface SessionProps extends MatchLabelStores {
  games: GameRecord[];
  winRateBy: WinRateBy;
  notesByGame: Map<string, GameNote[]>;
  cardName: CardName;
  catalog: Map<string, Card>;
  onReplay: OnReplay;
  onDelete: OnDelete;
  // Who played each game; absent when only the user's games show.
  playerOf: ((game: GameRecord) => Player) | undefined;
}

export function Session({
  games,
  winRateBy,
  notesByGame,
  cardName,
  catalog,
  onReplay,
  onDelete,
  playerOf,
  ...labelStores
}: SessionProps) {
  const columnCount = playerOf ? 11 : 10;
  // By name: a legend can have several printings, with different card codes.
  const gamesByOpponent = new Map<string, GameRecord[]>();
  for (const game of games) {
    const legend = cardName(game.opponent.legend);
    gamesByOpponent.set(legend, [...(gamesByOpponent.get(legend) ?? []), game]);
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>{sessionSpan(games)}</h2>
        <Results games={games} winRateBy={winRateBy} />
      </div>
      <ul className="matchups">
        {[...gamesByOpponent].map(([legend, matchupGames]) => (
          <li key={legend}>
            <span className="muted">vs</span>{' '}
            <CardLabel cardCode={matchupGames[0]!.opponent.legend} name={legend} kind="legend" />{' '}
            <Results games={matchupGames} winRateBy={winRateBy} />
          </li>
        ))}
      </ul>
      <table className="games">
        <thead>
          <tr>
            <th rowSpan={2}>Result</th>
            <th rowSpan={2}>Turn order</th>
            <th rowSpan={2}>Score</th>
            <th colSpan={playerOf ? 3 : 2}>Player</th>
            <th colSpan={2} className="opponent-start">Opponent</th>
            <th colSpan={2}>Labels</th>
            <th rowSpan={2} />
          </tr>
          <tr>
            {playerOf && <th>Name</th>}
            <th>Legend</th>
            <th>Battlefield</th>
            <th className="opponent-start">Legend</th>
            <th>Battlefield</th>
            <th>Opponent deck</th>
            <th>Match</th>
          </tr>
        </thead>
        {[...Map.groupBy(games, matchOf).values()].reverse().map((matchGames) => {
          const isSeries = matchGames.length > 1;
          const deleteButton = onDelete && !matchGames[0]!.player && <DeleteButton games={matchGames} onDelete={onDelete} />;
          return (
            <tbody key={matchGames[0]!.gameKey} className={isSeries ? 'match' : undefined}>
              {isSeries && <MatchRow games={matchGames} columnCount={columnCount} deleteButton={deleteButton} />}
              {matchGames.map((game) => (
                <GameRows
                  key={game.gameKey}
                  game={game}
                  notes={notesByGame.get(game.gameKey) ?? []}
                  player={playerOf?.(game)}
                  columnCount={columnCount}
                  cardName={cardName}
                  catalog={catalog}
                  onReplay={onReplay}
                  deleteButton={isSeries ? undefined : deleteButton}
                  {...labelStores}
                />
              ))}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}

// Heads the games of a Bo3 with the match's result.
function MatchRow({ games, columnCount, deleteButton }: { games: GameRecord[]; columnCount: number; deleteButton: ReactNode }) {
  const wins = games.filter((game) => game.won).length;
  const losses = games.length - wins;
  const [result, resultClass] = wins === losses ? ['Unfinished', 'muted'] : wins > losses ? ['Won', 'win'] : ['Lost', 'loss'];
  return (
    <tr className="match-row">
      <td colSpan={columnCount - 1}>
        Match <span className={resultClass}>{result}</span> {wins}-{losses}
      </td>
      <td>{deleteButton}</td>
    </tr>
  );
}

interface GameRowsProps extends MatchLabelStores {
  game: GameRecord;
  player: Player | undefined;
  columnCount: number;
  notes: GameNote[];
  cardName: CardName;
  catalog: Map<string, Card>;
  onReplay: OnReplay;
  deleteButton: ReactNode;
}

function GameRows({
  game,
  player,
  columnCount,
  notes,
  cardName,
  catalog,
  onReplay,
  deleteButton,
  opponentLabels,
  matchLabels,
}: GameRowsProps) {
  const labelCell = ({ labels, inUse, save }: LabelStore) => (
    <td>
      <LabelChips
        labels={labels.get(game.matchKey) ?? []}
        inUse={inUse}
        onSave={game.player ? undefined : (next) => save([game.matchKey], next)}
      />
    </td>
  );
  // Shows the opponent's deck on hover when RiftAtlas has it.
  const opponentLegend = <CardLabel cardCode={game.opponent.legend} name={cardName(game.opponent.legend)} kind="legend" />;
  return (
    <>
      <tr className={game.won ? 'won' : 'lost'}>
        <td>
          <span className={game.won ? 'win' : 'loss'}>{game.won ? 'Win' : 'Loss'}</span>
          {game.matchFormat === 'bo1' ? '' : <span className="muted"> G{game.gameNumber}</span>}
        </td>
        <td>{game.wentFirst ? 'Play' : 'Draw'}</td>
        <td>
          {game.me.score}-{game.opponent.score}
          {game.endReason === 'score' ? '' : <span className="muted"> ({game.endReason})</span>}
        </td>
        {player && (
          <td>
            <PlayerName {...player} />
          </td>
        )}
        <td>
          <CardLabel cardCode={game.me.legend} name={cardName(game.me.legend)} kind="legend" />
        </td>
        <td>
          <CardLabel cardCode={game.me.battlefield} name={cardName(game.me.battlefield)} kind="battlefield" />
        </td>
        <td className="opponent-start">
          {game.opponent.deck ? (
            <DeckHover deck={game.opponent.deck} catalog={catalog}>
              {opponentLegend}
            </DeckHover>
          ) : (
            opponentLegend
          )}
        </td>
        <td>
          <CardLabel cardCode={game.opponent.battlefield} name={cardName(game.opponent.battlefield)} kind="battlefield" />
        </td>
        {labelCell(opponentLabels)}
        {labelCell(matchLabels)}
        <td>
          <ReplayButton game={game} onReplay={onReplay} cardName={cardName} catalog={catalog} />
          {deleteButton}
        </td>
      </tr>
      {notes.length > 0 && (
        <tr className="notes-row">
          <td colSpan={columnCount}>
            <NoteList notes={notes} />
          </td>
        </tr>
      )}
    </>
  );
}

export function NoteList({ notes }: { notes: GameNote[] }) {
  return (
    <ul className="notes">
      {notes.map((note) => (
        <li key={`${note.roomCode}:${note.createdAt}`}>
          {note.turnNumber !== null && <span className="muted">Turn {note.turnNumber}</span>}
          {note.label && <span className="label">{note.label}</span>}
          <span>{note.text}</span>
        </li>
      ))}
    </ul>
  );
}
