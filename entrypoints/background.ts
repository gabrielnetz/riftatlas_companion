import type { EncodedReplay } from '@/src/core/replay/decode';
import { splitMemberGameKey } from '@/src/core/sharing/group-mates';
import {
  GET_STORED_REPLAY,
  MISSING_OPPONENT_DECKS,
  MISSING_REPLAYS,
  OPEN_NOTE,
  OPPONENT_DECK_CAPTURED,
  PAGE_SCRIPTS_LOADED,
  REPLAY_CAPTURED,
  SAVE_NOTE,
  UPLOAD_CHANGES,
  type GetStoredReplayMessage,
  type MissingOpponentDecksMessage,
  type MissingReplaysMessage,
  type OpenNoteMessage,
  type OpponentDeckCapturedMessage,
  type PageScriptsLoadedMessage,
  type ReplayCapturedMessage,
  type SaveNoteMessage,
  type UploadChangesMessage,
} from '@/src/shell/messages';
import { uploadChanges } from '@/src/shell/sharing/upload';
import { refreshCardCatalog } from '@/src/shell/storage/card-catalog';
import { db } from '@/src/shell/storage/db';
import { missingGameKeys, missingOpponentDecks, saveReplay } from '@/src/shell/storage/replays';

// The user's own replay of a game, or a group-mate's by the key memberRecord gave it.
async function storedReplay(gameKey: string): Promise<EncodedReplay | undefined> {
  const member = splitMemberGameKey(gameKey);
  if (member) return (await db.memberReplays.get([member.userId, member.gameKey]))?.replay;
  return (await db.replays.get(gameKey))?.replay;
}

// Shares new data with the signed-in user's groups; does nothing when signed out.
function shareChanges(): void {
  uploadChanges().catch((error) => console.error('[rb-companion] uploading to the groups failed', error));
}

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
        | GetStoredReplayMessage
        | UploadChangesMessage,
      _sender,
      sendResponse,
    ) => {
      if (message.type === MISSING_REPLAYS) {
        // Replays are checked every 10 minutes, which also uploads labels changed since.
        shareChanges();
        missingGameKeys(message.gameKeys).then(sendResponse);
        return true;
      }
      if (message.type === REPLAY_CAPTURED) {
        // Responding only once saved makes the sender save replays one at a time.
        saveReplay(message.gameKey, message.replay)
          .then(shareChanges, (error) => console.error('[rb-companion] saving replay failed', error))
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
          .then(shareChanges, (error) => console.error('[rb-companion] saving the opponent deck failed', error))
          .then(() => sendResponse());
        return true;
      }
      if (message.type === SAVE_NOTE) {
        db.notes.add(message.note).then(
          () => {
            shareChanges();
            sendResponse(true);
          },
          (error) => {
            console.error('[rb-companion] saving note failed', error);
            sendResponse(false);
          },
        );
        return true;
      }
      if (message.type === GET_STORED_REPLAY) {
        storedReplay(message.gameKey).then(sendResponse);
        return true;
      }
      if (message.type === UPLOAD_CHANGES) {
        shareChanges();
        return;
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
