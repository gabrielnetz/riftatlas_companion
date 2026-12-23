import { MATCH_STATE_MESSAGE, type MatchStateMessage } from '@/src/shell/messages';

const MATCH_SOCKET_URL = /^wss:\/\/realtime\.riftatlas-workers\.com\/parties\/match\//;
// The server puts `type` first; other match traffic (presence, chat, pings) is skipped unparsed.
const STATE_MESSAGE_PREFIX = '{"type":"authoritative_';

// Runs in the page (MAIN world) at document_start, before RiftAtlas opens its
// sockets. Wraps the WebSocket constructor to listen to the match socket and
// passes its state messages, unchanged, to the isolated content script.
export function relayMatchSocket(): void {
  window.WebSocket = new Proxy(window.WebSocket, {
    construct(PageWebSocket, args: ConstructorParameters<typeof WebSocket>) {
      const socket = Reflect.construct(PageWebSocket, args) as WebSocket;
      if (MATCH_SOCKET_URL.test(String(args[0]))) {
        socket.addEventListener('message', ({ data }) => {
          if (typeof data !== 'string' || !data.startsWith(STATE_MESSAGE_PREFIX)) return;
          const message: MatchStateMessage = { type: MATCH_STATE_MESSAGE, data };
          window.postMessage(message, window.location.origin);
        });
      }
      return socket;
    },
  });
}
