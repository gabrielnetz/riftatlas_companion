import {
  applyCommit,
  gameFromSnapshot,
  opponentChangedDeck,
  opponentLegendName,
  type LiveGame,
  type PatchCommitMessage,
  type SnapshotMessage,
} from '@/src/core/live/game-state';
import { opponentSight } from '@/src/core/odds/opponent-deck';
import {
  deckView,
  livePlayerId,
  observeOwnDeck,
  startOwnDeck,
  type OwnDeck,
} from '@/src/core/odds/own-deck';
import { MATCH_STATE_MESSAGE, type MatchStateMessage } from '@/src/shell/messages';
import { NO_LIVE_VIEW, type LiveView } from './live-view-port';

// Keeps the current match state from the messages the page script relays.
// Must start at document_start so it sees the snapshot sent when the page joins.
// After a missed or unexpected commit the game is dropped until the server's
// next snapshot, which it sends when the page (re)joins the match. Each
// snapshot restarts the own deck, forgetting which cards the mulligan recycled.
export function trackLiveGame(publishLiveView: (view: LiveView) => void): void {
  let game: LiveGame | null = null;
  let playerId: string | undefined;
  let deck: OwnDeck | null = null;
  // Kept once seen: the log drops the sideboarding entries during the game.
  let opponentSideboarded = false;

  window.addEventListener('message', (event: MessageEvent<MatchStateMessage>) => {
    if (event.source !== window || event.data?.type !== MATCH_STATE_MESSAGE) return;
    const message = JSON.parse(event.data.data) as SnapshotMessage | PatchCommitMessage;

    if (message.type === 'authoritative_snapshot') {
      game = gameFromSnapshot(message);
      playerId = livePlayerId(game.snapshot);
      deck = playerId ? startOwnDeck(game.snapshot, playerId) : null;
      opponentSideboarded = false;
      console.info(`[rb-companion] live game: snapshot at sequence ${message.sequence}`);
    } else {
      if (!game) return;
      try {
        applyCommit(game, message);
      } catch (error) {
        console.warn('[rb-companion] live game out of sync until the page reloads', error);
        game = null;
        deck = null;
        publishLiveView(NO_LIVE_VIEW);
        return;
      }
      if (deck) observeOwnDeck(deck, game.snapshot);
    }
    if (playerId) opponentSideboarded = opponentChangedDeck(game.gameplayLog, playerId) ?? opponentSideboarded;
    publishLiveView({
      deck: deck ? deckView(game.snapshot, deck) : null,
      opponentLegend: playerId ? opponentLegendName(game.snapshot, playerId) : null,
      opponentSideboarded,
      opponentSight: playerId ? opponentSight(game.snapshot, playerId) : null,
      pickingBattlefields: game.snapshot.phase === 'battlefield_pick',
    });
  });
}
