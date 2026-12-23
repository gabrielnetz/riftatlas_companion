import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { GameRecord } from '@/src/core/replay/game-record';
import { sideboardChanges, type SideboardChange } from '@/src/core/stats/sideboarding';
import { CardLabel, CostBadge, type CardName } from './cards';
import { percent, record } from './matchups';

type Catalog = Map<string, Card>;

function SwapCount({ copies }: { copies: number }) {
  return <span className={copies > 0 ? 'swap-count in' : 'swap-count out'}>{copies > 0 ? `+${copies}` : `−${-copies}`}</span>;
}

function SwapCard({ cardCode, cardName, catalog }: { cardCode: string; cardName: CardName; catalog: Catalog }) {
  return (
    <span className="card-label">
      <CostBadge card={catalog.get(cardCode)} />
      <CardLabel cardCode={cardCode} name={cardName(cardCode)} kind="card" />
    </span>
  );
}

const ins = (changes: SideboardChange[]) => changes.filter(({ copies }) => copies > 0);
const outs = (changes: SideboardChange[]) => changes.filter(({ copies }) => copies < 0);

interface SwapTableProps {
  title: string;
  changes: SideboardChange[];
  // Games in the matchup, to tell how often each swap was made.
  matchupGames: number;
  cardName: CardName;
  catalog: Catalog;
}

function SwapTable({ title, changes, matchupGames, cardName, catalog }: SwapTableProps) {
  return (
    <div>
      <h3>{title}</h3>
      {changes.length === 0 ? (
        <p className="muted">None</p>
      ) : (
        <table className="games">
          <thead>
            <tr>
              <th />
              <th>Card</th>
              <th>Sided</th>
              <th>Win rate</th>
            </tr>
          </thead>
          <tbody>
            {changes.map(({ cardCode, copies, games }) => (
              <tr key={`${cardCode} ${copies}`}>
                <td>
                  <SwapCount copies={copies} />
                </td>
                <td>
                  <SwapCard cardCode={cardCode} cardName={cardName} catalog={catalog} />
                </td>
                <td>
                  <strong>{Math.round((games.games / matchupGames) * 100)}%</strong>{' '}
                  <span className="muted">
                    {games.games} of {matchupGames}
                  </span>
                </td>
                <td>
                  {percent(games)} <span className="muted">{record(games)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

interface SideboardingProps {
  // The selected matchup's games, or every shown game as if one matchup.
  games: GameRecord[];
  cardName: CardName;
  catalog: Catalog;
}

// The cards swapped into and out of the registered lists, how often, and how
// those games went. Hidden while no game was sideboarded.
export function Sideboarding({ games, cardName, catalog }: SideboardingProps) {
  const changes = sideboardChanges(games);
  if (changes.length === 0) return null;

  const table = (title: string, shown: SideboardChange[]) => (
    <SwapTable title={title} changes={shown} matchupGames={games.length} cardName={cardName} catalog={catalog} />
  );
  return (
    <section className="panel">
      <h2>Sideboarding</h2>
      <div className="swap-tables">
        {table('In', ins(changes))}
        {table('Out', outs(changes))}
      </div>
    </section>
  );
}

function SwapList({ title, changes, cardName, catalog }: { title: string; changes: SideboardChange[]; cardName: CardName; catalog: Catalog }) {
  if (changes.length === 0) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul className="swap-list">
        {changes.map(({ cardCode, copies }) => (
          <li key={cardCode}>
            <SwapCount copies={copies} />
            <SwapCard cardCode={cardCode} cardName={cardName} catalog={catalog} />
          </li>
        ))}
      </ul>
    </>
  );
}

interface SwapsHoverProps {
  game: GameRecord;
  cardName: CardName;
  catalog: Catalog;
  children: ReactNode;
}

// Shows a sideboarded game's swaps while the pointer is over its children.
export function SwapsHover({ game, cardName, catalog, children }: SwapsHoverProps) {
  const anchorName = `--swaps-${useId().replace(/[^\w-]/g, '')}`;
  const [shown, setShown] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const changes = sideboardChanges([game]);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    if (shown) popover.showPopover();
    else if (popover.matches(':popover-open')) popover.hidePopover();
  }, [shown]);

  if (changes.length === 0) return children;
  return (
    <>
      <span style={{ anchorName }} onMouseEnter={() => setShown(true)} onMouseLeave={() => setShown(false)}>
        {children}
      </span>
      <div ref={popoverRef} popover="manual" className="deck-popover swaps-popover" style={{ positionAnchor: anchorName }}>
        <SwapList title="Sided in" changes={ins(changes)} cardName={cardName} catalog={catalog} />
        <SwapList title="Sided out" changes={outs(changes)} cardName={cardName} catalog={catalog} />
      </div>
    </>
  );
}
