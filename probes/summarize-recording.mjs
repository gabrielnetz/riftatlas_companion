// Summarizes a recorder.mjs session: the targets seen, each WebSocket (and whether a page or a worker
// opened it) with the shape of every distinct message type, the Fetch/XHR endpoints, downloads and snapshots.
// Usage: node probes/summarize-recording.mjs samples/recordings/<session>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeShape } from './json-shape.mjs';

const OPCODE_TEXT = 1;
const DISCRIMINATOR_KEYS = ['type', 't', 'event', 'op', 'kind', 'action', 'name'];
const ID_LIKE_SEGMENT = /^(\d+|[\w-]{16,})$/;

// Socket.IO frames look like `42["event",{...}]`: strip the numeric prefix.
function parseTextFrame(data) {
  try {
    return JSON.parse(data.replace(/^\d+/, ''));
  } catch {
    return undefined;
  }
}

function messageTypeOf(payload) {
  if (Array.isArray(payload) && typeof payload[0] === 'string') return payload[0];
  if (payload && typeof payload === 'object') {
    const key = DISCRIMINATOR_KEYS.find((candidate) => typeof payload[candidate] === 'string');
    return key ? `${key}=${payload[key]}` : `keys:${Object.keys(payload).slice(0, 4).join(',')}`;
  }
  return typeof payload;
}

function endpointOf(method, rawUrl) {
  const url = new URL(rawUrl);
  const path = url.pathname
    .split('/')
    .map((segment) => (ID_LIKE_SEGMENT.test(segment) ? ':id' : segment))
    .join('/');
  return `${method} ${url.origin}${path}`;
}

const countBy = (items, keyOf) =>
  items.reduce((counts, item) => counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1), new Map());

const [recordingDir] = process.argv.slice(2);
if (!recordingDir) {
  console.error('Usage: node probes/summarize-recording.mjs samples/recordings/<session>');
  process.exit(1);
}
const events = readFileSync(join(recordingDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
const ofKind = (kind) => events.filter((event) => event.kind === kind);
const requestKey = (event) => `${event.sessionId}:${event.requestId}`;

console.log('## Targets (type: count)');
for (const [type, count] of countBy(ofKind('target'), (target) => target.targetType)) console.log(`  ${type}: ${count}`);

console.log('\n## WebSockets');
const frames = ofKind('ws-frame');
for (const socket of ofKind('ws-created')) {
  const socketFrames = frames.filter((frame) => requestKey(frame) === requestKey(socket));
  const binaryCount = socketFrames.filter((frame) => frame.opcode !== OPCODE_TEXT).length;
  console.log(`\n=== ${socket.url}`);
  console.log(`  opened by: ${socket.targetType} (initiator ${socket.initiatorType}, ${socket.initiatorScript})`);
  console.log(`  frames: ${socketFrames.length} (text ${socketFrames.length - binaryCount}, binary ${binaryCount})`);

  const firstPayloadByType = new Map();
  const countByType = new Map();
  for (const frame of socketFrames.filter((candidate) => candidate.opcode === OPCODE_TEXT)) {
    const payload = parseTextFrame(frame.data);
    const type = `${frame.direction} ${payload === undefined ? 'non-JSON' : messageTypeOf(payload)}`;
    countByType.set(type, (countByType.get(type) ?? 0) + 1);
    if (!firstPayloadByType.has(type)) firstPayloadByType.set(type, payload);
  }
  for (const [type, payload] of firstPayloadByType) {
    console.log(`\n  --- ${type} (x${countByType.get(type)})`);
    if (payload !== undefined) console.log(JSON.stringify(describeShape(payload, 6), null, 2).replace(/^/gm, '  '));
  }
}

console.log('\n## Fetch/XHR endpoints');
const responses = new Map(ofKind('http-response').map((response) => [requestKey(response), response]));
const bodies = new Map(ofKind('http-body').map((body) => [requestKey(body), body.file]));
const requestsByEndpoint = new Map();
for (const request of ofKind('http-request')) {
  const endpoint = endpointOf(request.method, request.url);
  requestsByEndpoint.set(endpoint, [...(requestsByEndpoint.get(endpoint) ?? []), request]);
}
for (const [endpoint, requests] of requestsByEndpoint) {
  const first = requests[0];
  const response = responses.get(requestKey(first));
  const bodyFile = requests.map((request) => bodies.get(requestKey(request))).find(Boolean);
  console.log(
    `  ${endpoint}  x${requests.length}  from ${first.targetType}  ` +
      `${response?.status ?? '-'} ${response?.mimeType ?? ''}${bodyFile ? `  body: ${bodyFile}` : ''}`,
  );
}

console.log('\n## Downloads');
for (const download of ofKind('download')) console.log(`  ${download.suggestedFilename}  from ${download.url}`);

console.log('\n## Snapshots');
for (const snapshot of ofKind('snapshot')) console.log(`  ${snapshot.file}  (${snapshot.trigger})`);
