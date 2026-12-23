import { useEffect, useState, type KeyboardEvent } from 'react';
import type { GameMoment } from '@/src/core/notes/note';
import { OPEN_NOTE, SAVE_NOTE, type OpenNoteMessage, type SaveNoteMessage } from '@/src/shell/messages';
import { readGameMoment } from '@/src/shell/riftatlas/game-moment';

const SAVED_CONFIRMATION_MS = 1500;

// The moment is read when the note opens, so time spent typing doesn't shift it.
interface Draft {
  moment: GameMoment;
  createdAt: number;
}

function describeMoment({ roomCode, phase, turnNumber }: GameMoment): string {
  if (!roomCode) return 'Not in a game';
  return `Room ${roomCode}, ${turnNumber === null ? phase : `turn ${turnNumber}`}`;
}

export function NoteOverlay() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [label, setLabel] = useState('');
  const [text, setText] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  function open() {
    setDraft((current) => current ?? { moment: readGameMoment(), createdAt: Date.now() });
  }

  function close() {
    setDraft(null);
    setLabel('');
    setText('');
    setSaveFailed(false);
  }

  async function save() {
    if (!draft) return;
    const message: SaveNoteMessage = {
      type: SAVE_NOTE,
      note: { ...draft.moment, label: label.trim() || null, text: text.trim(), createdAt: draft.createdAt },
    };
    const saved: boolean = await browser.runtime.sendMessage(message).catch(() => false);
    if (!saved) {
      setSaveFailed(true);
      return;
    }
    close();
    setJustSaved(true);
  }

  function onTextKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void save();
    }
  }

  useEffect(() => {
    const listener = (message: OpenNoteMessage, _sender: unknown, sendResponse: () => void) => {
      if (message.type !== OPEN_NOTE) return;
      open();
      sendResponse();
    };
    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), SAVED_CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [justSaved]);

  if (!draft) {
    return (
      <button type="button" className="note-button" onClick={open}>
        {justSaved ? 'Saved' : 'Note'}
      </button>
    );
  }

  return (
    <form
      className="note-panel"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <div className="note-header">
        <input
          className="note-label"
          value={label}
          placeholder="Label (optional)"
          onChange={(event) => setLabel(event.target.value)}
        />
        <span className="note-moment">{describeMoment(draft.moment)}</span>
      </div>
      <textarea
        autoFocus
        rows={3}
        value={text}
        placeholder="Enter saves, Shift+Enter adds a line, Esc cancels"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onTextKeyDown}
      />
      {saveFailed && <p className="note-error">Save failed. The service worker console has the error.</p>}
      <div className="note-actions">
        <button type="submit">Save</button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
