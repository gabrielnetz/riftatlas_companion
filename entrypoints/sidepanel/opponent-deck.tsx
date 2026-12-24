import { Fragment, useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import type { TournamentList } from '@/src/core/decks/riftools';
import {
  battlefieldShares,
  faceDownOdds,
  listOdds,
  type CardOdds,
  type CardShare,
  type OpponentSight,
} from '@/src/core/odds/opponent-deck';
import { cardArtUrl } from '@/src/shell/ui/card-art';
import { RIFTOOLS_URL } from '@/src/shell/riftools/tournament-lists';
import type { StoredTournamentLists } from '@/src/shell/storage/db';
import { CardStrip, sortByEnergyCost } from './card-strip';
import { useTournamentLists, type FetchStatus } from './hooks';

const AVERAGED_LISTS = 5;
// What the opponent can play on your turn: Reactions at any time, Actions in showdowns.
const REACTION_KEYWORDS = ['Reaction', 'Action'];
const CARD_TYPES = [
  ['Unit', 'Units'],
  ['Spell', 'Spells'],
  ['Gear', 'Gear'],
] as const;

interface OpponentDeckProps {
  legend: string;
  reactionsOnly: boolean;
  // Once the opponent changed their deck in sideboarding, their sideboard cards show too.
  showSideboard: boolean;
  sight: OpponentSight;
  pickingBattlefields: boolean;
  catalog: Map<string, Card>;
}

// The deck the opponent may be on: the average of their legend's top
// tournament lists, or the list picked.
export function OpponentDeck({
  legend,
  reactionsOnly,
  showSideboard,
  sight,
  pickingBattlefields,
  catalog,
}: OpponentDeckProps) {
  const { stored, status, refresh } = useTournamentLists(legend);
  const [pickedPath, setPickedPath] = useState<string | null>(null);
  // Card names the player took out of the shown deck.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const lists = stored?.lists ?? [];
  const picked = lists.find((list) => list.path === pickedPath);
  const averaged = lists.slice(0, AVERAGED_LISTS);
  const shownLists = picked ? [picked] : averaged;
  const odds = listOdds(shownLists, sight);
  const kept = (cards: CardOdds[]) => cards.filter((card) => !removed.has(card.name));
  const mainDeck = kept(odds.mainDeck);
  const sideboard = showSideboard ? kept(odds.sideboard) : [];
  const remove = (name: string) => setRemoved((current) => new Set(current).add(name));
  const removedCards = <RemovedCards names={removed} onRestore={() => setRemoved(new Set())} />;
  const shownAs = picked
    ? `#${picked.rank} of ${picked.players}, ${picked.eventName}`
    : `Average of the top ${averaged.length} lists`;

  return (
    <>
      <div className="opponent-deck">
        {lists.length === 0 ? (
          <p className="empty muted">{stored ? `No tournament lists for ${legend}.` : 'Waiting for lists.'}</p>
        ) : reactionsOnly ? (
          <>
            <p className="shown-deck muted">{shownAs}</p>
            <OpponentStatus sight={sight} />
            {removedCards}
            {sight.faceDownOnBoard > 0 && (
              <section>
                <h2 className="keyword-heading">Face down ({sight.faceDownOnBoard})</h2>
                <ShareList
                  cards={faceDownOdds(shownLists, sight, {
                    isHidden: (card) =>
                      !removed.has(card.name) && !!catalog.get(card.cardCode)?.keywords.includes('Hidden'),
                    withSideboard: showSideboard,
                  })}
                  emptyText="No Hidden cards in these lists."
                />
              </section>
            )}
            <Reactions
              mainDeck={mainDeck}
              sideboard={sideboard}
              catalog={catalog}
              onRemove={remove}
              openEnergy={sight.openEnergy}
            />
          </>
        ) : (
          <>
            <ListPicker lists={lists} pickedPath={pickedPath} onPick={setPickedPath} summary={shownAs} />
            <OpponentStatus sight={sight} />
            {removedCards}
            {pickingBattlefields && (
              <section>
                <h2 className="keyword-heading">Battlefields</h2>
                <ShareList cards={battlefieldShares(shownLists)} emptyText="No battlefields in these lists." />
              </section>
            )}
            <DeckCards mainDeck={mainDeck} sideboard={sideboard} catalog={catalog} onRemove={remove} />
          </>
        )}
      </div>
      <ListSource stored={stored} status={status} onRefresh={refresh} />
    </>
  );
}

interface ListPickerProps {
  lists: TournamentList[];
  pickedPath: string | null;
  onPick: (path: string | null) => void;
  summary: string;
}

// Collapsed at first. Picking a list shows it alone; picking it again goes
// back to the average.
function ListPicker({ lists, pickedPath, onPick, summary }: ListPickerProps) {
  return (
    <details className="list-picker">
      <summary>{summary}</summary>
      <ul>
        {lists.map((list) => (
          <li key={list.path}>
            <button
              type="button"
              className="list-row"
              aria-pressed={list.path === pickedPath}
              onClick={() => onPick(list.path === pickedPath ? null : list.path)}
            >
              <span>
                #{list.rank} of {list.players}
              </span>
              <span className="muted">{list.eventDate}</span>
              <span className="event-name">{list.eventName}</span>
            </button>
            <a href={RIFTOOLS_URL + list.path} target="_blank" rel="noreferrer" title="Open on RiftTools">
              ↗
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function OpponentStatus({ sight }: { sight: OpponentSight }) {
  return (
    <p className="opponent-status muted">
      Hand {sight.unseenInHand} · {sight.openEnergy} open energy
    </p>
  );
}

// Cards with a percentage each, without a cost: battlefields have none, and a
// face-down card costs nothing to reveal.
function ShareList({ cards, emptyText }: { cards: CardShare[]; emptyText: string }) {
  if (cards.length === 0) return <p className="empty muted">{emptyText}</p>;
  return (
    <ul className="deck-list">
      {cards.map(({ cardCode, name, share }) => (
        <li key={name}>
          <div className="card-row">
            <span className="art" style={{ backgroundImage: `url(${cardArtUrl(cardCode)})` }} />
            <span className="name">{name}</span>
            <span className="chance">{Math.round(share * 100)}%</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function formatCount(count: number): string {
  return Number.isInteger(count) ? String(count) : count.toFixed(1);
}

function RemovedCards({ names, onRestore }: { names: ReadonlySet<string>; onRestore: () => void }) {
  if (names.size === 0) return null;
  return (
    <p className="removed-cards muted">
      Removed: {[...names].join(', ')}.{' '}
      <button type="button" className="link" onClick={onRestore}>
        Restore
      </button>
    </p>
  );
}

interface CardListProps {
  cards: CardOdds[];
  catalog: Map<string, Card>;
  onRemove: (name: string) => void;
  // Dims the cards that cost more.
  openEnergy?: number;
}

function CardList({ cards, catalog, onRemove, openEnergy }: CardListProps) {
  if (cards.length === 0) return <p className="empty muted">None</p>;
  const rowClass = ({ cardCode, copies }: CardOdds) => {
    if (copies === 0) return 'card-row out';
    const energyCost = catalog.get(cardCode)?.energyCost ?? 0;
    return openEnergy !== undefined && energyCost > openEnergy ? 'card-row unaffordable' : 'card-row';
  };
  return (
    <ul className="deck-list">
      {cards.map((card) => (
        <li key={card.name}>
          <div className={rowClass(card)}>
            <CardStrip cardCode={card.cardCode} name={card.name} count={formatCount(card.copies)} catalog={catalog} />
            <span className="chance" title="Chance it is in their hand">
              {Math.round(card.chanceInHand * 100)}%
            </span>
            <button
              type="button"
              className="remove-card"
              title={`Remove ${card.name}`}
              onClick={() => onRemove(card.name)}
            >
              ×
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface ShownCardsProps {
  mainDeck: CardOdds[];
  sideboard: CardOdds[];
  catalog: Map<string, Card>;
  onRemove: (name: string) => void;
}

// Units, spells, then gear, each with the most expected copies first; cards of
// another type or missing from the catalog come last.
function DeckCards({ mainDeck, sideboard, catalog, onRemove }: ShownCardsProps) {
  const byType = (cards: CardOdds[]) => {
    // Ties keep the energy cost order.
    const byCopies = sortByEnergyCost(cards, catalog).sort((a, b) => b.copies - a.copies);
    const typeOf = (card: CardOdds) => catalog.get(card.cardCode)?.type;
    const groups = CARD_TYPES.map(([type, title]) => ({ title, cards: byCopies.filter((card) => typeOf(card) === type) }));
    const other = byCopies.filter((card) => !CARD_TYPES.some(([type]) => typeOf(card) === type));
    return [...groups, { title: 'Other', cards: other }].filter(({ cards }) => cards.length > 0);
  };
  const sideboardGroups = byType(sideboard);
  return (
    <>
      {byType(mainDeck).map(({ title, cards }) => (
        <section key={title}>
          <h2 className="keyword-heading">{title}</h2>
          <CardList cards={cards} catalog={catalog} onRemove={onRemove} />
        </section>
      ))}
      {sideboardGroups.length > 0 && (
        <section>
          <h2 className="keyword-heading">Sideboard</h2>
          {sideboardGroups.map(({ title, cards }) => (
            <Fragment key={title}>
              <h3 className="sideboard-heading">{title}</h3>
              <CardList cards={cards} catalog={catalog} onRemove={onRemove} />
            </Fragment>
          ))}
        </section>
      )}
    </>
  );
}

// The main deck's cards by keyword, then the sideboard's.
function Reactions({ mainDeck, sideboard, catalog, onRemove, openEnergy }: ShownCardsProps & { openEnergy: number }) {
  const withKeyword = (cards: CardOdds[], keyword: string) =>
    sortByEnergyCost(
      cards.filter((card) => catalog.get(card.cardCode)?.keywords.includes(keyword)),
      catalog,
    );
  const sideboardGroups = REACTION_KEYWORDS.map((keyword) => ({ keyword, cards: withKeyword(sideboard, keyword) })).filter(
    ({ cards }) => cards.length > 0,
  );
  return (
    <>
      {REACTION_KEYWORDS.map((keyword) => (
        <section key={keyword}>
          <h2 className="keyword-heading">{keyword}</h2>
          <CardList
            cards={withKeyword(mainDeck, keyword)}
            catalog={catalog}
            onRemove={onRemove}
            openEnergy={openEnergy}
          />
        </section>
      ))}
      {sideboardGroups.length > 0 && (
        <section>
          <h2 className="keyword-heading">Sideboard</h2>
          {sideboardGroups.map(({ keyword, cards }) => (
            <Fragment key={keyword}>
              <h3 className="sideboard-heading">{keyword}</h3>
              <CardList cards={cards} catalog={catalog} onRemove={onRemove} openEnergy={openEnergy} />
            </Fragment>
          ))}
        </section>
      )}
    </>
  );
}

interface ListSourceProps {
  stored: StoredTournamentLists | undefined;
  status: FetchStatus;
  onRefresh: () => void;
}

function ListSource({ stored, status, onRefresh }: ListSourceProps) {
  return (
    <footer className="list-source muted">
      From{' '}
      <a href={RIFTOOLS_URL} target="_blank" rel="noreferrer">
        RiftTools
      </a>
      {stored && `, ${stored.setWindow ?? 'no events'}, fetched ${new Date(stored.fetchedAt).toLocaleDateString()}`}.{' '}
      {status === 'fetching' ? (
        'Fetching...'
      ) : (
        <>
          {status === 'failed' && 'Fetching failed. '}
          <button type="button" className="link" onClick={onRefresh}>
            Refresh
          </button>
        </>
      )}
    </footer>
  );
}
