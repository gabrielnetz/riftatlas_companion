// Riftbound's domain colors, dark enough for white text on top.
const DOMAIN_COLORS: Record<string, string> = {
  Fury: '#c0392b',
  Calm: '#2e8b57',
  Mind: '#2f6fc0',
  Body: '#c0661c',
  Chaos: '#7d3fb8',
  Order: '#a88414',
};
const NO_DOMAIN = '#4a505c';

// A CSS background in the card's domain color; a two-domain card splits it diagonally.
export function domainBackground(domains: string[] = []): string {
  const colors = domains.flatMap((domain) => DOMAIN_COLORS[domain] ?? []);
  if (colors.length < 2) return colors[0] ?? NO_DOMAIN;
  return `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)`;
}
