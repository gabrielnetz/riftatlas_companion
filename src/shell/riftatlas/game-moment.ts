import type { GameMoment } from '@/src/core/notes/note';

function numberAttribute(element: Element | null, name: string): number | null {
  const raw = element?.getAttribute(name);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function readGameMoment(): GameMoment {
  const gameState = document.querySelector('[data-testid="game-state"]');
  return {
    roomCode: document.querySelector('[data-testid="room-code"]')?.getAttribute('data-room-code') ?? null,
    phase: gameState?.getAttribute('data-room-phase') ?? null,
    turnNumber: numberAttribute(gameState, 'data-turn-number'),
    sequence: numberAttribute(gameState, 'data-authoritative-sequence'),
  };
}
