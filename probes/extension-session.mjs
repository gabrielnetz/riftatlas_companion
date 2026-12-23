// Opens Chrome on the probe profile with the built extension (run `npm run build` first), opens RiftAtlas,
// and prints [rb-companion] console output and errors from the extension and the RiftAtlas page.
// Chrome 137+ ignores --load-extension, so the extension is loaded over a DevTools pipe (Extensions.loadUnpacked).
// Downloads go to samples/extension-session/downloads instead of ~/Downloads.
// Terminal commands: `go <url or path>` navigates the RiftAtlas tab, `db` summarizes the extension's IndexedDB,
// `sw <expression>`, `page <expression>` and `panel <expression>` evaluate an expression (awaiting promises, as if
// from a user gesture) in the extension's service worker, the RiftAtlas tab or the side panel, and
// `shot <page or panel> <name>` saves a screenshot of the RiftAtlas tab or the side panel to
// samples/extension-session/<name>.png.
// Usage: node probes/extension-session.mjs   (stop with Ctrl+C or by closing Chrome)
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const GAME_URL = 'https://play.riftatlas.com/';
const CHROME_PATH = process.env.CHROME_PATH ?? 'google-chrome';
const PROFILE_DIR = join(homedir(), '.cache', 'rb-companion', 'probe-profile');
const EXTENSION_DIR = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));
const SESSION_DIR = fileURLToPath(new URL('../samples/extension-session', import.meta.url));
const DOWNLOAD_DIR = join(SESSION_DIR, 'downloads');
const LOG_PREFIX = '[rb-companion]';
const AUTO_ATTACH = {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
  filter: [{ type: 'iframe', exclude: true }, { type: 'browser', exclude: true }, { type: 'tab', exclude: true }, {}],
};

const DB_SUMMARY_EXPRESSION = `new Promise((resolve, reject) => {
  const request = indexedDB.open('riftbound-companion');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const database = request.result;
    const names = [...database.objectStoreNames];
    if (names.length === 0) return resolve('empty');
    const transaction = database.transaction(names);
    Promise.all(names.map((name) => new Promise((done) => {
      const rows = transaction.objectStore(name).getAll();
      rows.onsuccess = () => done(name === 'cardCatalog'
        ? name + ': ' + JSON.stringify(rows.result.map(({ sourceUrl, loadedAt, cards }) => ({ sourceUrl, loadedAt, cards: cards.length })))
        : name + ': ' + rows.result.length + ' rows');
    }))).then((lines) => resolve(lines.join('\\n')));
  };
})`;

const startedAt = Date.now();
const log = (text) => console.log(`+${((Date.now() - startedAt) / 1000).toFixed(1)}s ${text}`);

// Chrome DevTools Protocol over --remote-debugging-pipe: NUL-terminated JSON on fds 3 (to Chrome) and 4 (from Chrome).
function connectPipe(chrome) {
  const pending = new Map();
  const handlersByMethod = new Map();
  let nextId = 1;
  let buffer = '';
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    for (let end = buffer.indexOf('\0'); end !== -1; end = buffer.indexOf('\0')) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else {
        for (const handler of handlersByMethod.get(message.method) ?? []) handler(message.params, message.sessionId);
      }
    }
  });
  return {
    send: (method, params = {}, sessionId) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      }),
    on: (method, handler) => handlersByMethod.set(method, [...(handlersByMethod.get(method) ?? []), handler]),
  };
}

const chrome = spawn(
  CHROME_PATH,
  [
    `--user-data-dir=${PROFILE_DIR}`,
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
);
const cdp = connectPipe(chrome);
const sessions = new Map();

cdp.on('Target.attachedToTarget', async ({ sessionId, targetInfo }) => {
  sessions.set(sessionId, targetInfo);
  await cdp.send('Runtime.enable', {}, sessionId).catch(() => {});
});
cdp.on('Target.detachedFromTarget', ({ sessionId }) => sessions.delete(sessionId));
cdp.on('Runtime.consoleAPICalled', ({ type, args }, sessionId) => {
  const text = args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
  if (text.includes(LOG_PREFIX)) log(`${sessions.get(sessionId)?.type} ${type}: ${text}`);
});
cdp.on('Runtime.exceptionThrown', ({ exceptionDetails }, sessionId) => {
  const target = sessions.get(sessionId);
  if (target?.url.startsWith('chrome-extension://')) {
    log(`${target.type} exception: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  }
});

await cdp.send('Target.setAutoAttach', AUTO_ATTACH);
mkdirSync(DOWNLOAD_DIR, { recursive: true });
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOAD_DIR });
const { id: extensionId } = await cdp.send('Extensions.loadUnpacked', { path: EXTENSION_DIR });
log(`loaded extension ${extensionId} from ${EXTENSION_DIR}`);
const { targetId: gameTargetId } = await cdp.send('Target.createTarget', { url: GAME_URL });
log(`opened ${GAME_URL}`);

// Auto-attach misses some targets, such as the side panel, so those are attached on first use.
async function sessionOf(isTarget) {
  const attached = [...sessions].find(([, target]) => isTarget(target))?.[0];
  if (attached) return attached;
  const { targetInfos } = await cdp.send('Target.getTargets');
  const target = targetInfos.find(isTarget);
  if (!target) return undefined;
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  sessions.set(sessionId, target);
  return sessionId;
}

async function evaluateIn(isTarget, expression) {
  const sessionId = await sessionOf(isTarget);
  if (!sessionId) return 'target is not running';
  const { result, exceptionDetails } = await cdp.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true, userGesture: true },
    sessionId,
  );
  return exceptionDetails ? `failed: ${exceptionDetails.exception?.description ?? exceptionDetails.text}` : result.value;
}

async function runTerminalCommand(line) {
  const [command, ...words] = line.trim().split(' ');
  if (command === 'go') {
    const sessionId = await sessionOf((target) => target.targetId === gameTargetId);
    await cdp.send('Page.navigate', { url: new URL(words.join(' '), GAME_URL).href }, sessionId);
    return log(`navigated to ${words.join(' ')}`);
  }
  const isServiceWorker = (target) => target.type === 'service_worker' && target.url.includes(extensionId);
  const isGamePage = (target) => target.targetId === gameTargetId;
  const isSidePanel = (target) => target.url.startsWith(`chrome-extension://${extensionId}/sidepanel.html`);
  if (command === 'db') return log(`db\n${await evaluateIn(isServiceWorker, DB_SUMMARY_EXPRESSION)}`);
  if (command === 'sw') return log(`sw ${JSON.stringify(await evaluateIn(isServiceWorker, words.join(' ')))}`);
  if (command === 'page') return log(`page ${JSON.stringify(await evaluateIn(isGamePage, words.join(' ')))}`);
  if (command === 'panel') return log(`panel ${JSON.stringify(await evaluateIn(isSidePanel, words.join(' ')))}`);
  if (command === 'shot') {
    const [target, name] = words;
    const sessionId = await sessionOf(target === 'panel' ? isSidePanel : isGamePage);
    const { data } = await cdp.send('Page.captureScreenshot', { captureBeyondViewport: true }, sessionId);
    const path = join(SESSION_DIR, `${name}.png`);
    writeFileSync(path, Buffer.from(data, 'base64'));
    return log(`saved ${path}`);
  }
  log(`unknown command: ${line}`);
}

const stop = () => {
  chrome.kill();
  process.exit(0);
};
chrome.on('exit', () => process.exit(0));
process.on('SIGINT', stop);
const terminal = createInterface({ input: process.stdin });
terminal.on('SIGINT', stop);
terminal.on('line', (line) => runTerminalCommand(line).catch((error) => log(`command failed: ${error.message}`)));
