import { readDataLiteral } from './data-literal';

export interface Card {
  id: string;
  // The printed card an alt art belongs to; its own id for base cards.
  baseCardId: string;
  name: string;
  type: string;
  domains: string[];
  energyCost: number | null;
  powerCost: number | null;
  might: number | null;
  keywords: string[];
  subtypes: string[];
  text: string;
  set: string;
}

// RiftAtlas bundles its catalog as `let s=[{id:"ARC-001",name:"...",...},...]`.
const CATALOG_START = /\[\{id:"[A-Z]+-\d+[^"]*",name:"/;

const optionalNumber = (value: unknown) => (typeof value === 'number' ? value : null);
const stringOr = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const stringArray = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function toCard(entry: unknown): Card {
  const raw = (entry ?? {}) as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || typeof raw.type !== 'string') {
    throw new Error(`Unexpected card catalog entry: ${JSON.stringify(entry).slice(0, 200)}`);
  }
  return {
    id: raw.id,
    baseCardId: stringOr(raw.baseCardId, raw.id),
    name: raw.name,
    type: raw.type,
    domains: stringArray(raw.domains),
    energyCost: optionalNumber(raw.energyCost),
    powerCost: optionalNumber(raw.powerCost),
    might: optionalNumber(raw.might),
    keywords: stringArray(raw.keywords),
    subtypes: stringArray(raw.subtypes),
    text: stringOr(raw.text, ''),
    set: stringOr(raw.set, ''),
  };
}

// Returns null when the script is not RiftAtlas's card catalog chunk, and
// throws when it is but its format has changed.
export function extractCardCatalog(script: string): Card[] | null {
  const start = script.search(CATALOG_START);
  if (start === -1) return null;
  return (readDataLiteral(script, start).value as unknown[]).map(toCard);
}
