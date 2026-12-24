import { useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameNote } from '@/src/core/notes/note';
import type { GameRecord } from '@/src/core/replay/game-record';
import { CardLabel, type CardName } from './cards';
import { LabelPicker } from './labels';
import { ReplayButton, type OnReplay } from './sessions';

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

interface NotesPanelProps {
  games: GameRecord[];
  notesByGame: Map<string, GameNote[]>;
  cardName: CardName;
  catalog: Map<string, Card>;
  onReplay: OnReplay;
}

// The notes of the shown games, newest first, narrowed to the picked note labels.
export function NotesPanel({ games, notesByGame, cardName, catalog, onReplay }: NotesPanelProps) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const gameNotes = games.flatMap((game) => (notesByGame.get(game.gameKey) ?? []).map((note) => ({ game, note })));
  if (gameNotes.length === 0) return null;

  const labels = [...new Set(gameNotes.flatMap(({ note }) => (note.label ? [note.label] : [])))].sort();
  const shown = gameNotes
    .filter(({ note }) => picked.size === 0 || (note.label !== null && picked.has(note.label)))
    .sort((a, b) => b.note.createdAt - a.note.createdAt);
  const legend = (cardCode: string | null) => <CardLabel cardCode={cardCode} name={cardName(cardCode)} kind="legend" />;

  return (
    <section className="panel">
      <div className="panel-header">
        <h2>Notes</h2>
        <span className="muted">{shown.length}</span>
        {labels.length > 0 && <LabelPicker title="Labels" options={labels} picked={picked} onPick={setPicked} />}
      </div>
      <table className="games">
        <thead>
          <tr>
            <th>Date</th>
            <th>You</th>
            <th>Opponent</th>
            <th>Turn</th>
            <th>Label</th>
            <th>Note</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map(({ game, note }) => (
            <tr key={`${note.roomCode}:${note.createdAt}`}>
              <td>{dateFormat.format(note.createdAt)}</td>
              <td>{legend(game.me.legend)}</td>
              <td>{legend(game.opponent.legend)}</td>
              <td>{note.turnNumber ?? note.phase}</td>
              <td>{note.label && <span className="label">{note.label}</span>}</td>
              <td>{note.text}</td>
              <td>
                <ReplayButton game={game} onReplay={onReplay} cardName={cardName} catalog={catalog} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
