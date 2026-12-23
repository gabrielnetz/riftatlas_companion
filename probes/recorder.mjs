// Opens Chrome on RiftAtlas with a dedicated profile and records while you play:
// - every WebSocket frame and Fetch/XHR request, from the page and from its workers, tagged with the
//   target type (page vs worker), which decides extension vs Electron
// - Fetch/XHR response bodies, and any file you download (e.g. the replay)
// - scripts that embed 50+ distinct card codes (a likely card catalog)
// - a page snapshot whenever the room phase or turn changes, or when you type a label + Enter here
// Terminal commands besides a snapshot label: `go <url or path>`, `click <css selector>`, `clicktext <text>`.
// Header values and cookie values are never recorded: only header and cookie names, the Authorization
// scheme word, and the values of Accept and Content-Type. Auth requests and responses are reduced to key names and value types (JWTs to claim names
// and lifetime). URL query values and token-like JSON fields are redacted.
// Usage: node probes/recorder.mjs   (stop with Ctrl+C or by closing Chrome)
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const GAME_URL = 'https://play.riftatlas.com/';
const GAME_HOST = 'play.riftatlas.com';
const CHROME_PATH = process.env.CHROME_PATH ?? 'google-chrome';
const PROFILE_DIR = join(homedir(), '.cache', 'rb-companion', 'probe-profile');
const SESSION_NAME = new Date().toISOString().replace(/[:.]/g, '-');
const RECORDING_DIR = fileURLToPath(new URL(`../samples/recordings/${SESSION_NAME}/`, import.meta.url));
const SNAPSHOT_FUNCTION = readFileSync(new URL('./dom-snapshot.js', import.meta.url), 'utf8');
const STATE_POLL_MS = 1000;
const PORT_FILE_POLL_MS = 200;
const PORT_FILE_ATTEMPTS = 75;
const MAX_BODY_BYTES = 5_000_000;
const RECORDED_REQUEST_TYPES = new Set(['XHR', 'Fetch']);
const CARD_CODE = /\b[A-Z]{3}-\d{3}\b/g;
// Headers whose values carry no credentials, recorded in full.
const RECORDED_HEADER_VALUES = new Set(['accept', 'content-type']);
const MIN_CARD_CODES_IN_SCRIPT = 50;
const SENSITIVE_URL = /auth|login|token|session|oauth|password/i;
const SENSITIVE_JSON_FIELD =
  /"(token|authToken|accessToken|refreshToken|idToken|authorization|password|secret|jwt|cookie)"\s*:\s*"[^"]*"/gi;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const OPCODE_TEXT = 1;
// Embedded frames are skipped: Cloudflare's human check runs in one and fails when a debugger is attached.
const AUTO_ATTACH = {
  autoAttach: true,
  waitForDebuggerOnStart: true,
  flatten: true,
  filter: [{ type: 'iframe', exclude: true }, { type: 'browser', exclude: true }, { type: 'tab', exclude: true }, {}],
};

const redactJson = (text) =>
  text.replace(SENSITIVE_JSON_FIELD, '"$1":"[redacted]"').replace(JWT, '[redacted-jwt]');

// A JWT's claim names and lifetime, never its values.
function jwtShape(token) {
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return { jwtClaims: Object.keys(claims), lifetimeSeconds: claims.exp - claims.iat };
}

// Key names and value types only, for auth traffic whose values are secrets.
function valueShape(value) {
  if (Array.isArray(value)) return value.length ? [valueShape(value[0])] : [];
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, valueShape(item)]));
  }
  if (typeof value === 'string' && value.startsWith('eyJ')) return jwtShape(value);
  return value === null ? 'null' : typeof value;
}

function jsonTextShape(text) {
  try {
    return valueShape(JSON.parse(text));
  } catch {
    return `non-json (${text.length} chars)`;
  }
}

function authScheme(headers) {
  const value = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1];
  if (!value) return undefined;
  return value.includes(' ') ? value.split(' ')[0] : 'bare-token';
}

function safeUrl(rawUrl) {
  if (!/^(https?|wss?):/.test(rawUrl)) return rawUrl.slice(0, 80);
  const url = new URL(rawUrl);
  for (const key of [...url.searchParams.keys()]) url.searchParams.set(key, 'x');
  url.hash = '';
  return url.toString();
}

function record(event) {
  appendFileSync(join(RECORDING_DIR, 'events.jsonl'), `${JSON.stringify({ time: Date.now(), ...event })}\n`);
}

let fileCount = 0;
function saveFile(subdir, label, extension, content) {
  const file = `${subdir}/${String(++fileCount).padStart(4, '0')}-${label.replace(/[^\w-]+/g, '_')}.${extension}`;
  writeFileSync(join(RECORDING_DIR, file), content);
  return file;
}

async function launchChrome() {
  mkdirSync(PROFILE_DIR, { recursive: true });
  const portFile = join(PROFILE_DIR, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const chrome = spawn(
    CHROME_PATH,
    [`--user-data-dir=${PROFILE_DIR}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', 'about:blank'],
    { stdio: 'ignore' },
  );
  for (let attempt = 0; attempt < PORT_FILE_ATTEMPTS; attempt++) {
    if (existsSync(portFile)) {
      const [port, browserPath] = readFileSync(portFile, 'utf8').split('\n');
      if (browserPath) return { chrome, browserWsUrl: `ws://127.0.0.1:${port}${browserPath}` };
    }
    await sleep(PORT_FILE_POLL_MS);
  }
  chrome.kill();
  throw new Error(`Chrome did not open a debugging port. Is another Chrome already using ${PROFILE_DIR}?`);
}

// Minimal Chrome DevTools Protocol client over one browser-level socket, using flattened target sessions.
function connectCdp(browserWsUrl) {
  const socket = new WebSocket(browserWsUrl);
  const pending = new Map();
  const handlersByMethod = new Map();
  let nextId = 1;

  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
      return;
    }
    for (const handler of handlersByMethod.get(message.method) ?? []) handler(message.params, message.sessionId);
  });

  const client = {
    send: (method, params = {}, sessionId) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      }),
    on: (method, handler) => handlersByMethod.set(method, [...(handlersByMethod.get(method) ?? []), handler]),
    onClose: (handler) => socket.addEventListener('close', handler),
  };
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve(client));
    socket.addEventListener('error', reject);
  });
}

function recordNetwork(cdp, sessions) {
  const targetTypeOf = (sessionId) => sessions.get(sessionId)?.type ?? 'unknown';
  const bodiesToSave = new Map();
  const scriptsToScan = new Map();

  cdp.on('Network.webSocketCreated', ({ requestId, url, initiator }, sessionId) =>
    record({
      kind: 'ws-created',
      sessionId,
      requestId,
      targetType: targetTypeOf(sessionId),
      url: safeUrl(url),
      initiatorType: initiator?.type,
      initiatorScript: safeUrl(initiator?.stack?.callFrames?.[0]?.url ?? initiator?.url ?? ''),
    }),
  );
  for (const [method, direction] of [
    ['Network.webSocketFrameSent', 'sent'],
    ['Network.webSocketFrameReceived', 'received'],
  ]) {
    cdp.on(method, ({ requestId, response }, sessionId) =>
      record({
        kind: 'ws-frame',
        sessionId,
        requestId,
        direction,
        opcode: response.opcode,
        data: response.opcode === OPCODE_TEXT ? redactJson(response.payloadData) : response.payloadData,
      }),
    );
  }

  cdp.on('Network.requestWillBeSent', ({ requestId, request, type }, sessionId) => {
    if (!RECORDED_REQUEST_TYPES.has(type)) return;
    const sensitive = SENSITIVE_URL.test(request.url);
    record({
      kind: 'http-request',
      sessionId,
      requestId,
      targetType: targetTypeOf(sessionId),
      resourceType: type,
      method: request.method,
      url: safeUrl(request.url),
      headerNames: Object.keys(request.headers),
      headerValues: Object.fromEntries(
        Object.entries(request.headers).filter(([name]) => RECORDED_HEADER_VALUES.has(name.toLowerCase())),
      ),
      authScheme: authScheme(request.headers),
      postData: request.postData && (sensitive ? jsonTextShape(request.postData) : redactJson(request.postData)),
    });
  });
  cdp.on('Network.requestWillBeSentExtraInfo', ({ requestId, associatedCookies }, sessionId) => {
    const cookieNames = associatedCookies.filter((c) => c.blockedReasons.length === 0).map((c) => c.cookie.name);
    if (cookieNames.length) record({ kind: 'http-request-cookies', sessionId, requestId, cookieNames });
  });
  cdp.on('Network.responseReceived', ({ requestId, type, response }, sessionId) => {
    if (type === 'Script') scriptsToScan.set(`${sessionId}:${requestId}`, response.url);
    if (!RECORDED_REQUEST_TYPES.has(type)) return;
    record({ kind: 'http-response', sessionId, requestId, status: response.status, mimeType: response.mimeType });
    bodiesToSave.set(`${sessionId}:${requestId}`, {
      mimeType: response.mimeType,
      sensitive: SENSITIVE_URL.test(response.url),
    });
  });
  cdp.on('Network.loadingFinished', async ({ requestId, encodedDataLength }, sessionId) => {
    const key = `${sessionId}:${requestId}`;
    const scriptUrl = scriptsToScan.get(key);
    if (scriptUrl !== undefined) {
      scriptsToScan.delete(key);
      return saveScriptIfItHasCards(cdp, sessionId, requestId, scriptUrl);
    }
    const pendingBody = bodiesToSave.get(key);
    if (pendingBody === undefined) return;
    bodiesToSave.delete(key);
    const { mimeType, sensitive } = pendingBody;
    if (encodedDataLength > MAX_BODY_BYTES) return record({ kind: 'http-body-skipped', sessionId, requestId });
    try {
      const { body, base64Encoded } = await cdp.send('Network.getResponseBody', { requestId }, sessionId);
      if (sensitive) {
        const shape = base64Encoded ? 'binary' : jsonTextShape(body);
        return record({ kind: 'http-body-shape', sessionId, requestId, shape });
      }
      const file = base64Encoded
        ? saveFile('bodies', requestId, 'bin', Buffer.from(body, 'base64'))
        : saveFile('bodies', requestId, mimeType.includes('json') ? 'json' : 'txt', redactJson(body));
      record({ kind: 'http-body', sessionId, requestId, file });
    } catch (error) {
      record({ kind: 'http-body-skipped', sessionId, requestId, reason: error.message });
    }
  });
}

// Scripts are saved only when they look like they embed a card catalog.
async function saveScriptIfItHasCards(cdp, sessionId, requestId, url) {
  try {
    const { body, base64Encoded } = await cdp.send('Network.getResponseBody', { requestId }, sessionId);
    if (base64Encoded) return;
    const cardCodeCount = new Set(body.match(CARD_CODE)).size;
    if (cardCodeCount < MIN_CARD_CODES_IN_SCRIPT) return;
    const file = saveFile('scripts', requestId, 'js', body);
    record({ kind: 'script-with-cards', sessionId, requestId, url: safeUrl(url), cardCodeCount, file });
  } catch (error) {
    record({ kind: 'script-skipped', sessionId, requestId, reason: error.message });
  }
}

async function takeSnapshot(cdp, sessionId, label, trigger) {
  const { result, exceptionDetails } = await cdp.send(
    'Runtime.evaluate',
    { expression: `(${SNAPSHOT_FUNCTION})(${JSON.stringify(label)})`, returnByValue: true },
    sessionId,
  );
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  const summaryFile = saveFile('snapshots', label, 'json', redactJson(JSON.stringify(result.value.summary, null, 2)));
  const htmlFile = summaryFile.replace(/\.json$/, '.html');
  writeFileSync(join(RECORDING_DIR, htmlFile), redactJson(result.value.html));
  record({ kind: 'snapshot', label, trigger, file: summaryFile });
  console.log(`snapshot ${summaryFile} (${trigger})`);
}

// Clicks the first element matching a CSS selector, or the first button or link whose text contains `text`.
function clickExpression({ selector, text }) {
  const find = selector
    ? `document.querySelector(${JSON.stringify(selector)})`
    : `[...document.querySelectorAll('button, a, [role="button"], [role="tab"]')]
        .find((element) => element.textContent.includes(${JSON.stringify(text)}))`;
  return `(() => { const element = ${find}; element?.click(); return element ? element.outerHTML.slice(0, 120) : null; })()`;
}

async function runTerminalCommand(cdp, sessionId, line) {
  const [command, ...words] = line.trim().split(' ');
  const argument = words.join(' ');
  if (command === 'go') {
    await cdp.send('Page.navigate', { url: new URL(argument, GAME_URL).href }, sessionId);
    return console.log(`navigated to ${argument}`);
  }
  if (command === 'click' || command === 'clicktext') {
    const target = command === 'click' ? { selector: argument } : { text: argument };
    const { result } = await cdp.send(
      'Runtime.evaluate',
      { expression: clickExpression(target), returnByValue: true },
      sessionId,
    );
    return console.log(result.value ? `clicked ${result.value}` : `nothing matches ${argument}`);
  }
  await takeSnapshot(cdp, sessionId, line.trim() || 'manual', 'manual');
}

const GAME_STATE_EXPRESSION = `location.host === ${JSON.stringify(GAME_HOST)}
  ? JSON.stringify({
      phase: document.querySelector('[data-room-phase]')?.dataset.roomPhase ?? null,
      turn: document.querySelector('[data-turn-number]')?.dataset.turnNumber ?? null,
    })
  : null`;

async function snapshotOnStateChange(cdp, sessions, gamePage) {
  const lastStateBySession = new Map();
  for (;;) {
    for (const [sessionId, { type }] of sessions) {
      if (type !== 'page') continue;
      const evaluation = await cdp
        .send('Runtime.evaluate', { expression: GAME_STATE_EXPRESSION, returnByValue: true }, sessionId)
        .catch(() => undefined);
      const state = evaluation?.result.value;
      if (!state) continue;
      gamePage.sessionId = sessionId;
      if (lastStateBySession.get(sessionId) === state) continue;
      lastStateBySession.set(sessionId, state);
      const { phase, turn } = JSON.parse(state);
      if (!phase && !turn) continue;
      await takeSnapshot(cdp, sessionId, `${phase ?? 'nophase'}-t${turn ?? 0}`, 'state-change').catch((error) =>
        console.log(`snapshot failed: ${error.message}`),
      );
    }
    await sleep(STATE_POLL_MS);
  }
}

for (const subdir of ['bodies', 'scripts', 'snapshots', 'downloads']) mkdirSync(join(RECORDING_DIR, subdir), { recursive: true });
const { chrome, browserWsUrl } = await launchChrome();
const cdp = await connectCdp(browserWsUrl);
const sessions = new Map();
const gamePage = { sessionId: undefined };

cdp.on('Target.attachedToTarget', async ({ sessionId, targetInfo }) => {
  sessions.set(sessionId, { type: targetInfo.type });
  record({ kind: 'target', sessionId, targetType: targetInfo.type, url: safeUrl(targetInfo.url) });
  await Promise.allSettled([
    cdp.send('Network.enable', {}, sessionId),
    cdp.send('Target.setAutoAttach', AUTO_ATTACH, sessionId),
  ]);
  await cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
});
cdp.on('Target.detachedFromTarget', ({ sessionId }) => sessions.delete(sessionId));
cdp.on('Browser.downloadWillBegin', ({ url, suggestedFilename }) =>
  record({ kind: 'download', url: safeUrl(url), suggestedFilename }),
);
recordNetwork(cdp, sessions);

await cdp.send('Browser.setDownloadBehavior', {
  behavior: 'allow',
  downloadPath: join(RECORDING_DIR, 'downloads'),
  eventsEnabled: true,
});
await cdp.send('Target.setAutoAttach', AUTO_ATTACH);
// Opened only after auto-attach is on, so the game's first socket and requests are recorded too.
await cdp.send('Target.createTarget', { url: GAME_URL });

const stop = () => {
  console.log(`\nStopped. Summarize with: node probes/summarize-recording.mjs samples/recordings/${SESSION_NAME}`);
  chrome.kill();
  process.exit(0);
};
cdp.onClose(stop);
process.on('SIGINT', stop);

const terminal = createInterface({ input: process.stdin });
terminal.on('SIGINT', stop);
terminal.on('line', (line) => {
  if (!gamePage.sessionId) return console.log('No RiftAtlas tab found yet.');
  runTerminalCommand(cdp, gamePage.sessionId, line).catch((error) => console.log(`command failed: ${error.message}`));
});

console.log(`Recording to samples/recordings/${SESSION_NAME}`);
console.log('Log into RiftAtlas in the Chrome window and play. Type a label + Enter to snapshot the page now.');
console.log('Stop with Ctrl+C or by closing Chrome.');
snapshotOnStateChange(cdp, sessions, gamePage);
