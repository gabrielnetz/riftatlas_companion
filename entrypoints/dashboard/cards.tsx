import type { CSSProperties } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import { cardArtUrl } from '@/src/shell/ui/card-art';
import { domainBackground } from '@/src/shell/ui/domain-colors';

export type CardName = (cardCode: string | null) => string;
type ArtKind = 'legend' | 'battlefield' | 'card' | 'backdrop';

// "Kennen, Heart of the Tempest" becomes "Kennen": enough next to the art.
export function shortName(name: string): string {
  return name.split(',')[0]!;
}

// Zoomed into the card's art, past its frame.
export function CardArt({ cardCode, kind }: { cardCode: string | null | undefined; kind: ArtKind }) {
  const style = cardCode ? { backgroundImage: `url(${cardArtUrl(cardCode)})` } : undefined;
  return <span className={`art ${kind}`} style={style} />;
}

export function CardLabel({ cardCode, name, kind }: { cardCode: string | null; name: string; kind: ArtKind }) {
  return (
    <span className="card-label" title={name}>
      <CardArt cardCode={cardCode} kind={kind} />
      {kind === 'legend' ? shortName(name) : name}
    </span>
  );
}

// The card's energy cost on a gem in its domain color.
export function CostBadge({ card }: { card: Card | undefined }) {
  return (
    <span className="cost-badge" style={{ '--gem': domainBackground(card?.domains) } as CSSProperties}>
      {card?.energyCost}
    </span>
  );
}
