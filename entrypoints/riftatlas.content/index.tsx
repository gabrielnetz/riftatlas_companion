import ReactDOM from 'react-dom/client';
import type { ContentScriptContext } from '#imports';
import {
  PAGE_SCRIPTS_LOADED,
  SYNC_REPLAYS,
  type PageScriptsLoadedMessage,
  type SyncReplaysMessage,
} from '@/src/shell/messages';
import { trackLiveGame } from '@/src/shell/live/live-game';
import { serveLiveView } from '@/src/shell/live/live-view-port';
import { syncReplays } from '@/src/shell/riftatlas/replay-sync';
import { openRequestedReplay, serveOpenedReplay } from '@/src/shell/riftatlas/replay-viewer';
import { NoteOverlay } from './NoteOverlay';
import './style.css';

const SYNC_INTERVAL_MS = 10 * 60 * 1000;

function startReplaySync(ctx: ContentScriptContext) {
  const sync = () => syncReplays().catch((error) => console.warn('[rb-companion] replay sync failed', error));
  sync();
  ctx.setInterval(sync, SYNC_INTERVAL_MS);
  browser.runtime.onMessage.addListener((message: SyncReplaysMessage, _sender, sendResponse) => {
    if (message.type !== SYNC_REPLAYS) return;
    sync().then(() => sendResponse());
    return true;
  });
}

// The background reads the card catalog from one of these scripts. They are sent
// largest first: the catalog is among the biggest, so one of the first fetches finds it.
function reportPageScripts() {
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const message: PageScriptsLoadedMessage = {
    type: PAGE_SCRIPTS_LOADED,
    scriptUrls: resources.sort((a, b) => b.decodedBodySize - a.decodedBodySize).map((entry) => entry.name),
  };
  browser.runtime.sendMessage(message).catch((error) => console.warn('[rb-companion] card catalog check failed', error));
}

function pageLoaded(): Promise<void> {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
}

async function mountOverlay(ctx: ContentScriptContext) {
  const ui = await createShadowRootUi(ctx, {
    name: 'rb-companion-overlay',
    position: 'inline',
    anchor: 'body',
    // Keeps typing in a note from triggering the game's keyboard shortcuts.
    isolateEvents: true,
    onMount(container) {
      const root = ReactDOM.createRoot(container);
      root.render(<NoteOverlay />);
      return root;
    },
    onRemove(root) {
      root?.unmount();
    },
  });
  ui.mount();
}

export default defineContentScript({
  matches: ['https://play.riftatlas.com/*'],
  // Early, so the live game tracker hears the match snapshot; page work waits for load.
  runAt: 'document_start',
  cssInjectionMode: 'ui',
  async main(ctx) {
    trackLiveGame(serveLiveView());
    startReplaySync(ctx);
    serveOpenedReplay();
    await pageLoaded();
    reportPageScripts();
    openRequestedReplay().catch((error) => console.warn('[rb-companion] opening the replay failed', error));
    await mountOverlay(ctx);
  },
});
