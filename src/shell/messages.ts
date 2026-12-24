import type { GameNote } from '@/src/core/notes/note';
import type { EncodedReplay } from '@/src/core/replay/decode';

export const REPLAY_CAPTURED = 'rb-companion:replay-captured';
export const CREATE_BLOB_URL = 'rb-companion:create-blob-url';
export const MISSING_REPLAYS = 'rb-companion:missing-replays';
export const MISSING_OPPONENT_DECKS = 'rb-companion:missing-opponent-decks';
export const OPPONENT_DECK_CAPTURED = 'rb-companion:opponent-deck-captured';
export const SYNC_REPLAYS = 'rb-companion:sync-replays';
export const GET_STORED_REPLAY = 'rb-companion:get-stored-replay';
export const GET_OPENED_REPLAY = 'rb-companion:get-opened-replay';
export const OPEN_NOTE = 'rb-companion:open-note';
export const SAVE_NOTE = 'rb-companion:save-note';
export const PAGE_SCRIPTS_LOADED = 'rb-companion:page-scripts-loaded';
export const MATCH_STATE_MESSAGE = 'rb-companion:match-state-message';
export const UPLOAD_CHANGES = 'rb-companion:upload-changes';

// A raw match socket message, posted from the page script to the content script.
export interface MatchStateMessage {
  type: typeof MATCH_STATE_MESSAGE;
  data: string;
}

// Asks the background to send the signed-in user's groups what they lack.
export interface UploadChangesMessage {
  type: typeof UPLOAD_CHANGES;
}

export interface PageScriptsLoadedMessage {
  type: typeof PAGE_SCRIPTS_LOADED;
  scriptUrls: string[];
}

export interface OpenNoteMessage {
  type: typeof OPEN_NOTE;
}

export interface SaveNoteMessage {
  type: typeof SAVE_NOTE;
  note: GameNote;
}

export interface ReplayCapturedMessage {
  type: typeof REPLAY_CAPTURED;
  gameKey: string;
  replay: EncodedReplay;
}

export interface MissingReplaysMessage {
  type: typeof MISSING_REPLAYS;
  gameKeys: string[];
}

export interface MissingOpponentDecksMessage {
  type: typeof MISSING_OPPONENT_DECKS;
  gameKeys: string[];
}

export interface OpponentDeckCapturedMessage {
  type: typeof OPPONENT_DECK_CAPTURED;
  gameKey: string;
  // Null when the opponent keeps their deck private.
  decklist: string | null;
}

export interface SyncReplaysMessage {
  type: typeof SYNC_REPLAYS;
}

export interface GetStoredReplayMessage {
  type: typeof GET_STORED_REPLAY;
  gameKey: string;
}

// Answered with the game key of the stored replay the tab shows, or null.
export interface GetOpenedReplayMessage {
  type: typeof GET_OPENED_REPLAY;
}

export interface CreateBlobUrlMessage {
  type: typeof CREATE_BLOB_URL;
  json: string;
}
