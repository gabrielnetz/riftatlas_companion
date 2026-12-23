import { useEffect, useState } from 'react';
import type { Card } from '@/src/core/cards/catalog';
import { db } from '@/src/shell/storage/db';

export function useCardCatalog(): Map<string, Card> {
  const [cards, setCards] = useState(new Map<string, Card>());
  useEffect(() => {
    db.cardCatalog.toArray().then(([catalog]) => setCards(new Map(catalog?.cards.map((card) => [card.id, card]))));
  }, []);
  return cards;
}
