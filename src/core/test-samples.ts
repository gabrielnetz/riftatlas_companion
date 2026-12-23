import type { PatchCommitMessage, SnapshotMessage } from './live/game-state';
import { decodeReplay } from './replay/decode';
import type { Replay } from './replay/game-record';

// Real games for tests, kept out of the repo in samples/ because they name the
// players. Tests built on them are skipped when the files are absent.

const recordings = import.meta.glob<string>('../../samples/recordings/2026-12-22T14-35-08-293Z/events.jsonl', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const replayFiles = import.meta.glob<string>('../../samples/replays/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

interface RecordedEvent {
  kind: string;
  requestId: string;
  url?: string;
  direction?: string;
  data?: string;
}

// The match socket's state messages from a recorded ranked game, from joining to the concession.
export function recordedMatchMessages(): (SnapshotMessage | PatchCommitMessage)[] | null {
  const [recording] = Object.values(recordings);
  if (!recording) return null;
  const events = recording
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RecordedEvent);
  const matchSockets = new Set(
    events.filter((e) => e.kind === 'ws-created' && e.url?.includes('/parties/match/')).map((e) => e.requestId),
  );
  return events
    .filter((e) => e.kind === 'ws-frame' && e.direction === 'received' && matchSockets.has(e.requestId))
    .map((e) => JSON.parse(e.data!))
    .filter((message) => message.type.startsWith('authoritative_'));
}

export function storedReplays(): { name: string; replay: Replay }[] {
  return Object.entries(replayFiles).map(([path, json]) => ({
    name: path.slice(path.lastIndexOf('/') + 1),
    replay: decodeReplay(JSON.parse(json)) as Replay,
  }));
}
