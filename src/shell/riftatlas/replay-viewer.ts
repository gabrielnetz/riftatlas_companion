import {
  GET_OPENED_REPLAY,
  GET_STORED_REPLAY,
  type GetOpenedReplayMessage,
  type GetStoredReplayMessage,
} from '@/src/shell/messages';

// RiftAtlas shows a replay file picker at this address. The hash names the stored
// replay to hand it, so games open in RiftAtlas's viewer even after their replay expired there.
const REPLAY_FILE_URL = 'https://play.riftatlas.com/?replayFile=1';
const GAME_KEY_PARAM = 'rb-companion-replay';
// Where RiftAtlas shows a replay loaded from a file.
const LOCAL_REPLAY_PATH = '/replays/local';

let openedGameKey: string | null = null;

export function replayViewerUrl(gameKey: string): string {
  return `${REPLAY_FILE_URL}#${GAME_KEY_PARAM}=${encodeURIComponent(gameKey)}`;
}

// The picker's dialog renders some time after the page loads.
function replayFileInput(): Promise<HTMLInputElement> {
  const find = () => document.querySelector<HTMLInputElement>('input[type="file"][accept*="json"]');
  return new Promise((resolve) => {
    const input = find();
    if (input) return resolve(input);
    const observer = new MutationObserver(() => {
      const added = find();
      if (!added) return;
      observer.disconnect();
      resolve(added);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

// Picks the stored replay named in the address, as if the user had chosen its file.
export async function openRequestedReplay(): Promise<void> {
  const gameKey = new URLSearchParams(location.hash.slice(1)).get(GAME_KEY_PARAM);
  if (!gameKey) return;
  const message: GetStoredReplayMessage = { type: GET_STORED_REPLAY, gameKey };
  const replay: unknown = await browser.runtime.sendMessage(message);
  const files = new DataTransfer();
  files.items.add(new File([JSON.stringify(replay)], 'replay.json', { type: 'application/json' }));
  const input = await replayFileInput();
  openedGameKey = gameKey;
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

// Tells the side panel which stored game this tab shows, while it shows it.
export function serveOpenedReplay(): void {
  browser.runtime.onMessage.addListener((message: GetOpenedReplayMessage, _sender, sendResponse) => {
    if (message.type !== GET_OPENED_REPLAY) return;
    sendResponse(location.pathname === LOCAL_REPLAY_PATH ? openedGameKey : null);
  });
}
