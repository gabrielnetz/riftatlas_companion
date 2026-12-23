import type { OpponentSight } from '@/src/core/odds/opponent-deck';
import type { DeckView } from '@/src/core/odds/own-deck';

// The side panel connects to a RiftAtlas tab's content script over this port,
// gets the current live view, then every change to it.
const LIVE_VIEW_PORT = 'live-view';

export interface LiveView {
  deck: DeckView | null;
  opponentLegend: string | null;
  // Whether the opponent changed their deck in this game's sideboarding.
  opponentSideboarded: boolean;
  opponentSight: OpponentSight | null;
  pickingBattlefields: boolean;
}

export const NO_LIVE_VIEW: LiveView = {
  deck: null,
  opponentLegend: null,
  opponentSideboarded: false,
  opponentSight: null,
  pickingBattlefields: false,
};

// In the content script: returns the function that publishes each new view.
export function serveLiveView(): (view: LiveView) => void {
  const ports = new Set<Browser.runtime.Port>();
  let latest = NO_LIVE_VIEW;
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== LIVE_VIEW_PORT) return;
    ports.add(port);
    port.onDisconnect.addListener(() => ports.delete(port));
    port.postMessage(latest);
  });
  return (view) => {
    latest = view;
    for (const port of ports) port.postMessage(latest);
  };
}

// In the side panel: returns the function that disconnects.
export function connectLiveView(tabId: number, onView: (view: LiveView) => void): () => void {
  const port = browser.tabs.connect(tabId, { name: LIVE_VIEW_PORT });
  port.onMessage.addListener(onView);
  port.onDisconnect.addListener(() => onView(NO_LIVE_VIEW));
  return () => port.disconnect();
}
