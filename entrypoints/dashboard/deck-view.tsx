import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { DecklistEntry } from '@/src/core/live/game-state';
import { CardArt, CardLabel, CostBadge } from './cards';

type Deck = Record<string, DecklistEntry[]>;
type Catalog = Map<string, Card>;

const total = (entries: DecklistEntry[] = []) => entries.reduce((sum, { count }) => sum + count, 0);

function CardRows({ entries, catalog }: { entries: DecklistEntry[]; catalog: Catalog }) {
  const cost = (cardCode: string) => catalog.get(cardCode)?.energyCost ?? Number.MAX_SAFE_INTEGER;
  const byCost = [...entries].sort((a, b) => cost(a.cardCode) - cost(b.cardCode) || a.name.localeCompare(b.name));
  return (
    <ul className="deck-cards">
      {byCost.map(({ cardCode, name, count }) => (
        <li key={cardCode}>
          <span className="muted">{count}</span>
          <CostBadge card={catalog.get(cardCode)} />
          <CardArt cardCode={cardCode} kind="card" />
          <span>{name}</span>
        </li>
      ))}
    </ul>
  );
}

function Decklist({ deck, catalog }: { deck: Deck; catalog: Catalog }) {
  const [legend, champion] = [deck.legend?.[0], deck.champion?.[0]];
  return (
    <div className="decklist">
      <div className="deck-heroes">
        {legend && <CardLabel cardCode={legend.cardCode} name={legend.name} kind="legend" />}
        {champion && <CardLabel cardCode={champion.cardCode} name={champion.name} kind="card" />}
      </div>
      {deck.battlefields?.length ? (
        <div className="deck-battlefields">
          {deck.battlefields.map(({ cardCode, name }) => (
            <CardLabel key={cardCode} cardCode={cardCode} name={name} kind="battlefield" />
          ))}
        </div>
      ) : null}
      <h4>Main deck ({total(deck.mainDeck)})</h4>
      <CardRows entries={deck.mainDeck ?? []} catalog={catalog} />
      {deck.runes?.length ? (
        <p className="muted">Runes: {deck.runes.map(({ name, count }) => `${count} ${name}`).join(', ')}</p>
      ) : null}
      {deck.sideboard?.length ? (
        <>
          <h4>Sideboard ({total(deck.sideboard)})</h4>
          <CardRows entries={deck.sideboard} catalog={catalog} />
        </>
      ) : null}
    </div>
  );
}

// A list name that shows its deck on hover; a click pins the deck open until a
// click outside it or Escape.
export function DeckHover({ deck, catalog, children }: { deck: Deck; catalog: Catalog; children: ReactNode }) {
  const anchorName = `--deck-${useId().replace(/[^\w-]/g, '')}`;
  const [shown, setShown] = useState<'hover' | 'pinned' | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const popover = popoverRef.current!;
    if (shown) popover.showPopover();
    else if (popover.matches(':popover-open')) popover.hidePopover();
  }, [shown]);

  useEffect(() => {
    if (shown !== 'pinned') return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current!.contains(target) && !popoverRef.current!.contains(target)) setShown(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShown(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [shown]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="deck-trigger"
        style={{ anchorName }}
        onMouseEnter={() => setShown((current) => current ?? 'hover')}
        onMouseLeave={() => setShown((current) => (current === 'hover' ? null : current))}
        onClick={() => setShown((current) => (current === 'pinned' ? null : 'pinned'))}
      >
        {children}
      </button>
      <div ref={popoverRef} popover="manual" className="deck-popover" style={{ positionAnchor: anchorName }}>
        <Decklist deck={deck} catalog={catalog} />
      </div>
    </>
  );
}
