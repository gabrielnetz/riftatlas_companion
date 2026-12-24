import type { CSSProperties } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import { cardArtUrl } from '@/src/shell/ui/card-art';
import { domainBackground } from '@/src/shell/ui/domain-colors';

export function sortByEnergyCost<T extends { cardCode: string; name: string }>(cards: T[], catalog: Map<string, Card>): T[] {
  const energyCost = (cardCode: string) => catalog.get(cardCode)?.energyCost ?? Number.MAX_SAFE_INTEGER;
  return [...cards].sort((a, b) => energyCost(a.cardCode) - energyCost(b.cardCode) || a.name.localeCompare(b.name));
}

interface CardStripProps {
  cardCode: string;
  name: string;
  count: string | number;
  catalog: Map<string, Card>;
}

// The inside of a deck list row: art, energy cost, name and count.
export function CardStrip({ cardCode, name, count, catalog }: CardStripProps) {
  const card = catalog.get(cardCode);
  return (
    <>
      <span className="art" style={{ backgroundImage: `url(${cardArtUrl(cardCode)})` }} />
      <span className="cost" style={{ '--gem': domainBackground(card?.domains) } as CSSProperties}>
        {card?.energyCost}
      </span>
      <span className="name">{name}</span>
      <span className="count">{count}</span>
    </>
  );
}
