import {
  GET_STORED_REPLAY,
  MISSING_OPPONENT_DECKS,
  MISSING_REPLAYS,
  OPEN_NOTE,
  OPPONENT_DECK_CAPTURED,
  PAGE_SCRIPTS_LOADED,
  REPLAY_CAPTURED,
  SAVE_NOTE,
  type GetStoredReplayMessage,
  type MissingOpponentDecksMessage,
  type MissingReplaysMessage,
  type OpenNoteMessage,
  type OpponentDeckCapturedMessage,
  type PageScriptsLoadedMessage,
  type ReplayCapturedMessage,
  type SaveNoteMessage,
} from '@/src/shell/messages';
import { refreshCardCatalog } from '@/src/shell/storage/card-catalog';
import { db } from '@/src/shell/storage/db';
import { missingGameKeys, missingOpponentDecks, saveReplay } from '@/src/shell/storage/replays';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (
      message:
        | ReplayCapturedMessage
        | MissingReplaysMessage
        | MissingOpponentDecksMessage
        | OpponentDeckCapturedMessage
        | SaveNoteMessage
        | PageScriptsLoadedMessage
        | GetStoredReplayMessage,
      _sender,
      sendResponse,
    ) => {
      if (message.type === MISSING_REPLAYS) {
        missingGameKeys(message.gameKeys).then(sendResponse);
        return true;
      }
      if (message.type === REPLAY_CAPTURED) {
        // Responding only once saved makes the sender save replays one at a time.
        saveReplay(message.gameKey, message.replay)
          .catch((error) => console.error('[rb-companion] saving replay failed', error))
          .then(() => sendResponse());
        return true;
      }
      if (message.type === MISSING_OPPONENT_DECKS) {
        missingOpponentDecks(message.gameKeys).then(sendResponse);
        return true;
      }
      if (message.type === OPPONENT_DECK_CAPTURED) {
        db.opponentDecks
          .put({ gameKey: message.gameKey, decklist: message.decklist })
          .catch((error) => console.error('[rb-companion] saving the opponent deck failed', error))
          .then(() => sendResponse());
        return true;
      }
      if (message.type === SAVE_NOTE) {
        db.notes.add(message.note).then(
          () => sendResponse(true),
          (error) => {
            console.error('[rb-companion] saving note failed', error);
            sendResponse(false);
          },
        );
        return true;
      }
      if (message.type === GET_STORED_REPLAY) {
        db.replays.get(message.gameKey).then((stored) => sendResponse(stored?.replay));
        return true;
      }
      if (message.type === PAGE_SCRIPTS_LOADED) {
        refreshCardCatalog(message.scriptUrls)
          .catch((error) => console.error('[rb-companion] reading the card catalog failed', error))
          .then(() => sendResponse());
        return true;
      }
    },
  );

  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('[rb-companion] the toolbar icon cannot open the side panel', error));

  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== 'add-note' || tab?.id === undefined) return;
    const message: OpenNoteMessage = { type: OPEN_NOTE };
    browser.tabs
      .sendMessage(tab.id, message)
      .catch(() => console.warn('[rb-companion] notes only open on a RiftAtlas tab'));
  });
});
