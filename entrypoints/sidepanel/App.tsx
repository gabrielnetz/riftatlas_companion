import { useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameNote } from '@/src/core/notes/note';
import { chanceToDraw, type DeckView } from '@/src/core/odds/own-deck';
import { SYNC_REPLAYS, type SyncReplaysMessage } from '@/src/shell/messages';
import { cardArtUrl } from '@/src/shell/ui/card-art';
import { useCardCatalog } from '@/src/shell/ui/use-card-catalog';
import { CardStrip, sortByEnergyCost } from './card-strip';
import { useLiveView, useReplayNotes } from './hooks';
import { OpponentDeck } from './opponent-deck';

const TABS = [
  ['mine', 'My deck'],
  ['theirs', 'Their deck'],
  ['reactions', 'Reactions'],
] as const;
type Tab = (typeof TABS)[number][0];

export function App() {
  const { tabId, view } = useLiveView();
  const { deck, opponentLegend } = view;
  const replayNotes = useReplayNotes(tabId);
  const catalog = useCardCatalog();
  const [group, setGroup] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<Tab>('mine');
  const shownTab: Tab = opponentLegend ? tab : 'mine';

  const toggle = (cardCode: string) =>
    setGroup((current) => {
      const next = new Set(current);
      if (!next.delete(cardCode)) next.add(cardCode);
      return next;
    });

  return (
    <div className="panel">
      <header className="panel-header">
        {opponentLegend && <Opponent legend={opponentLegend} catalog={catalog} />}
        <span className="header-actions">
          <SyncButton tabId={tabId} />
          <button
            type="button"
            className="header-button"
            onClick={() => browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') })}
          >
            Dashboard
          </button>
        </span>
      </header>
      {deck ? (
        <>
          <nav className="tabs">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={shownTab === id}
                disabled={id !== 'mine' && !opponentLegend}
                onClick={() => setTab(id)}
              >
                {label}
                {id === 'mine' && <span className="muted"> {deck.order.length}</span>}
              </button>
            ))}
          </nav>
          {shownTab === 'mine' && (
            <>
              <BottomCards view={deck} />
              <DeckList view={deck} catalog={catalog} group={group} onToggle={toggle} />
              <GroupOdds view={deck} group={group} onClear={() => setGroup(new Set())} />
            </>
          )}
          {/* Hidden rather than unmounted, so the picked list and removed cards stay. */}
          {opponentLegend && view.opponentSight && (
            <div className="opponent-view" hidden={shownTab === 'mine'}>
              <OpponentDeck
                key={opponentLegend}
                legend={opponentLegend}
                reactionsOnly={shownTab === 'reactions'}
                showSideboard={view.opponentSideboarded}
                sight={view.opponentSight}
                pickingBattlefields={view.pickingBattlefields}
                catalog={catalog}
              />
            </div>
          )}
        </>
      ) : replayNotes ? (
        <ReplayNotes notes={replayNotes} />
      ) : (
        <p className="empty muted">{tabId === null ? 'Open a RiftAtlas tab to track your deck.' : 'Waiting for a game.'}</p>
      )}
    </div>
  );
}

// The game names the opponent's legend, so its art is that of the first legend card with the name.
function Opponent({ legend, catalog }: { legend: string; catalog: Map<string, Card> }) {
  const card = [...catalog.values()].find(({ type, name }) => type === 'Legend' && name === legend);
  const artStyle = card ? { backgroundImage: `url(${cardArtUrl(card.id)})` } : undefined;
  return (
    <>
      <span className="backdrop" style={artStyle} />
      <span className="medallion" style={artStyle} />
      <span className="opponent">
        <small>Opponent</small>
        <strong title={legend}>{legend}</strong>
      </span>
    </>
  );
}

// The notes of the game whose replay the tab shows, by the turn they were written on.
function ReplayNotes({ notes }: { notes: GameNote[] }) {
  if (notes.length === 0) return <p className="empty muted">No notes for this replay.</p>;
  return (
    <section className="replay-notes">
      <h2>Replay notes</h2>
      <ul>
        {notes.map((note) => (
          <li key={note.id}>
            <span className="muted">{note.turnNumber === null ? note.phase : `Turn ${note.turnNumber}`}</span>
            {note.label && <span className="note-label">{note.label}</span>}
            <span>{note.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SyncButton({ tabId }: { tabId: number | null }) {
  const [status, setStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');

  const sync = () => {
    if (tabId === null) return;
    setStatus('syncing');
    const message: SyncReplaysMessage = { type: SYNC_REPLAYS };
    browser.tabs.sendMessage(tabId, message).then(
      () => {
        setStatus('synced');
        setTimeout(() => setStatus('idle'), 2000);
      },
      (error) => {
        console.warn('[rb-companion] replay sync failed', error);
        setStatus('idle');
      },
    );
  };

  const label = { idle: 'Sync replays', syncing: 'Syncing...', synced: 'Synced' }[status];
  return (
    <button type="button" className="header-button" disabled={tabId === null || status === 'syncing'} onClick={sync}>
      {label}
    </button>
  );
}

// The mulligan's recycled cards, which the next draws leave out.
function BottomCards({ view }: { view: DeckView }) {
  const names = view.cards.flatMap(({ cardCode, name }) => Array<string>(view.pools.recycled[cardCode] ?? 0).fill(name));
  if (names.length === 0) return null;
  return <p className="bottom-cards muted">On the bottom: {names.join(', ')}</p>;
}

interface DeckListProps {
  view: DeckView;
  catalog: Map<string, Card>;
  group: ReadonlySet<string>;
  onToggle: (cardCode: string) => void;
}

function DeckList({ view, catalog, group, onToggle }: DeckListProps) {
  return (
    <ul className="deck-list">
      {sortByEnergyCost(view.cards, catalog).map(({ cardCode, name, inDeck }) => (
        <li key={cardCode}>
          <button
            type="button"
            className={inDeck === 0 ? 'card-row out' : 'card-row'}
            aria-pressed={group.has(cardCode)}
            onClick={() => onToggle(cardCode)}
          >
            <CardStrip cardCode={cardCode} name={name} count={inDeck} catalog={catalog} />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface GroupOddsProps {
  view: DeckView;
  group: ReadonlySet<string>;
  onClear: () => void;
}

function GroupOdds({ view, group, onClear }: GroupOddsProps) {
  const [draws, setDraws] = useState(1);
  if (group.size === 0) return <footer className="odds muted">Click cards to build a group.</footer>;

  const copies = view.cards.reduce((sum, card) => sum + (group.has(card.cardCode) ? card.inDeck : 0), 0);
  const maxDraws = Math.max(1, view.order.length);
  const shownDraws = Math.min(draws, maxDraws);
  const chance = chanceToDraw(view, group, shownDraws);
  return (
    <footer className="odds">
      <div className="odds-group">
        <span className="muted">
          {copies} of {view.order.length} cards
        </span>
        <button type="button" className="link" onClick={onClear}>
          Clear
        </button>
      </div>
      <div className="odds-chance">
        <span className="chance-value">{Math.round(chance * 1000) / 10}%</span>
        <span className="muted">in the next</span>
        <span className="stepper">
          <button
            type="button"
            aria-label="Fewer draws"
            disabled={shownDraws <= 1}
            onClick={() => setDraws(shownDraws - 1)}
          >
            -
          </button>
          <span>{shownDraws}</span>
          <button
            type="button"
            aria-label="More draws"
            disabled={shownDraws >= maxDraws}
            onClick={() => setDraws(shownDraws + 1)}
          >
            +
          </button>
        </span>
        <span className="muted">{shownDraws === 1 ? 'draw' : 'draws'}</span>
      </div>
    </footer>
  );
}
