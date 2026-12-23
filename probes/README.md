# Phase 0 probes

These are read-only checks that show where the game data lives before the extension is built. Every output goes under `samples/`, which is gitignored because it contains player names. When you are done, tell me, and I will read the files and write `docs/data-sources.md`.

| Probe | Answers | How |
|---|---|---|
| P1 | Replay file format and how it is downloaded | recorder |
| P2 | Whether the game socket carries structured state, and whether it lives in a worker (this decides extension vs Electron) | recorder |
| P3 | Which page elements expose hand, runes, counts, phases and game number | recorder |
| P4 | TopDeck deck format, sideboard and battlefields, and fields for ranking events | `topdeck-fetch.mjs` |
| P5 | How `?replayFile=1` loads a file | recorder |

## Recorder (P1, P2, P3, P5)

The recorder uses its own Chrome profile, kept in `~/.cache/rb-companion/probe-profile`. Log into that profile once **without** the recorder, because Cloudflare's human check fails while a debugger is attached:

```
google-chrome --user-data-dir="$HOME/.cache/rb-companion/probe-profile" https://play.riftatlas.com/
```

Close that window, then start recording:

```
node probes/recorder.mjs
```

1. Your login is already saved in the profile, so you shouldn't need to sign in again.
2. Play a Bo3 if you can, or at least one game. Include a mulligan and some draws, and ideally a face-down card.
3. After the game, click RiftAtlas's replay download. The file lands in the recording's `downloads/`.
4. For P5, open `https://play.riftatlas.com/?replayFile=1` in the same window. In the terminal, type `replay-loader` and press Enter.
5. Stop with Ctrl+C, or by closing Chrome.

While it runs:
- It snapshots the page automatically whenever the phase or turn changes.
- If something interesting is on screen that it might miss, such as battlefield selection or sideboarding, type a label in the terminal (e.g. `sideboard`) and press Enter.
- `go <url or path>`, `click <css selector>` and `clicktext <text>` in the terminal navigate the tab and click elements. That lets the recorder be driven without touching the window, e.g. by piping commands in: `tail -f commands.txt | node probes/recorder.mjs`.

Everything goes to `samples/recordings/<time>/`:

| Path | Contents |
|---|---|
| `events.jsonl` | sockets, frames, requests, downloads |
| `bodies/` | Fetch/XHR responses |
| `scripts/` | scripts that embed 50+ card codes (the card catalog chunk) |
| `snapshots/` | page summaries plus HTML |
| `downloads/` | files you download |

Cookie and header values are never recorded: only their names, plus the Authorization scheme word. Auth requests and responses are reduced to key names and value types. URL query values and token-like JSON fields are redacted.

Then summarize it:

```
node probes/summarize-recording.mjs samples/recordings/<time> > samples/recordings/<time>/summary.txt
```

Set `CHROME_PATH` if Chrome is not on your PATH as `google-chrome` (e.g. on Windows).

## Extension session

`node probes/extension-session.mjs` (after `npm run build`) opens Chrome on the probe profile with the built extension loaded and opens RiftAtlas. It prints `[rb-companion]` console output and extension errors. Downloads go to `samples/extension-session/downloads/`.
- Chrome 137+ ignores `--load-extension`, so the extension is loaded over a DevTools pipe.
- Terminal commands: `go <url or path>`, `db` (summary of the extension's IndexedDB), `sw`, `page` and `panel <expression>` (evaluate in the extension's service worker, the RiftAtlas page or the side panel), `shot <page or panel> <name>` (screenshot of the RiftAtlas tab or the side panel).

## P4: TopDeck decklists

1. Get a free API key at https://topdeck.gg/developers.
2. Run:
   ```
   TOPDECK_API_KEY=<your key> node probes/topdeck-fetch.mjs 60 16
   ```
   The arguments are days back and minimum player count.

It saves `samples/topdeck/tournaments.json` and `largest-standings.json`, and prints a summary.
