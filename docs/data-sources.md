# Data sources

These findings come from the recorder session `samples/recordings/2026-12-22T14-35-08-293Z`: one ranked Bo1, battlefield pick to concession, plus the replay download. Field names are verbatim.

## Decision: browser extension

Every game socket is opened by the page itself (`initiator: play.riftatlas.com/_next/static/chunks/…`), not by a worker. A `world: "MAIN"` script at `document_start` can wrap `WebSocket` and `fetch` and see all of it, so Electron is not needed.

## Live game state (Track B)

Socket: `wss://realtime.riftatlas-workers.com/parties/match/<roomCode>`. All frames are JSON text, with `type` as the discriminator.

| Received `type` | Use |
|---|---|
| `authoritative_snapshot` | the full state as this player sees it: `{ snapshot, gameplayLog, actionClock, sequence }` |
| `authoritative_patch_commit` | the incremental update: `{ baseSequence, sequence, action: { type }, patch: { operations[] } }` |
| `room_shell_sync` | room metadata: `sessionDoc.{ matchFormat, phase, selfPlayer, publicPlayers }` |

Patch `op` values: `zone_move`, `zone_insert`, `zone_remove`, `patch_card_fields`, `unset_card_fields`, `set_board_fields`, `set_player_fields`, `set_room_fields`, `unset_room_fields`, `chain_insert`, `chain_replace`, `chain_remove`, `log_insert`, `log_remove`.

- A `zone_move` carries `{ cardId, from: { playerId, zone }, to: { playerId, zone, index }, card }`.
- `log_insert` entries carry `{ at, text, authorPlayerId, actionType, actionKind, turnNumber, turnPlayerId }`.

**Visibility.** The server already filters to known information:
- The opponent's `hand` and `deck`, and your own `deck`, are placeholders: `{ id: "__hidden_zone__:<playerId>:<zone>:<i>", isPlaceholder: true }`. Only the counts are usable.
- The opponent's decklist is not sent.
- Your own player has `decklistRaw` and `deck.sections`, so the deck tracker can load your list automatically.
- **Sideboarding** (probe P6, a ranked Bo1 with a pre-game swap): the client sends `action_intent` `submit_sideboard` with the full post-board `champion`, `mainDeck` and `sideboard`. The server answers with `set_player_fields` replacing that player's `deck` and `decklistRaw`. `registeredDeck` and `submittedDeck` (each `{ raw, sections, totals, warnings, errors }`) keep the registered list.
  - Every game, game 1 included, has a `sideboarding` phase unless both players agree to skip it (`request_sideboard_skip`, `respond_sideboard_skip`).
  - The opponent's new deck is never sent, but the log says whether they changed it: an entry by them (`authorPlayerId`) reads "<name> locked in sideboarding." after a change and "<name> skipped sideboarding." otherwise. Skip requests log "requested that all players skip sideboarding." and "accepted the request to skip sideboarding.".
- `selectedBattlefield` / `selectedBattlefieldCardCode` exist per player.

**Phases** (`state.phase`, also `data-room-phase` in the DOM): `battlefield_pick`, `first_player_choice`, `sideboarding`, `mulligan`, `in_game`. The turn number is `state.turnNumber` (`data-turn-number` in the DOM). `matchFormat` is `bo1` or `bo3`. The game number within a match is in the replay key and in the history `gameNumber`.

The DOM snapshots in `snapshots/` are a fallback only. The socket is the primary live source.

## Replay (Track A)

**Fetch.** `GET https://realtime.riftatlas-workers.com/api/replays/<gameKey>` with `Accept: application/vnd.riftatlas.replay+json;version=2` returns the compact encoding described below.
- Without that exact Accept value, including `;version=2`, the server returns the expanded form `{ replayId, players, ..., frames }`, about 16 times larger: 19.9 MB vs 1.27 MB for one game.
- `gameKey` = `<roomCode>:<roomCreatedAt>:<gameNumber>:<gameStartedAt>`, e.g. `N5CNV:1797950113141:1:1797950142846`. Percent-encode the `:` in URLs.
- `…/<gameKey>/metadata` returns `{ status: pending|ready, expiresAt, canExtend, fullInformation, gameId }`.
- The download button builds a blob from this response, so there is no separate file endpoint.

**Availability.** `expiresAt` is completion time + 6 h. `canExtend: true`.

**Viewer.** `https://play.riftatlas.com/replays/<gameKey>`, while the replay is live. Any time, `https://play.riftatlas.com/?replayFile=1` shows an "Open downloaded replay" dialog whose file input (`accept=".json,application/json"`) takes the compact v2 file, then moves to `/replays/local`. Setting that input's `files` from a `DataTransfer` and dispatching `change` loads a stored replay without the picker (`src/shell/riftatlas/replay-viewer.ts`). RiftAtlas doesn't boot in a background tab: it stays on "Opening RiftAtlas…" until the tab is shown.

**Encoding** (`format: "riftatlas-replay"`, `version: 2`). It is a node graph with structural sharing:
- `nodes[i]` is `["a", items]` (an array) or `["o", [[key, value], …]]` (an object).
- Any value `{ "r": i }` is a reference to `nodes[i]`.
- `root` references the top object.

Decode with memoised references, so shared state stays shared.

**Top level.** `{ replayId, createdAt, completedAt, expiresAt, viewerPlayerId, players: [{ id, name, seat }], frames[] }`.

**Frame.** `{ index, sequence, elapsedMs, actionType, actorPlayerId?, activePlayerId?, turnNumber?, state }`. The `state` is the **full-information** game state after that action, with both hands and deck order visible.

**`state` fields used:**

| Field | Contents |
|---|---|
| `players[]` | `{ id, name, seat, decklistRaw, deck: { sections: { legend, champion, mainDeck, battlefields, runes, sideboard }: [{ cardCode, name, count }], totals }, registeredDeck, submittedDeck, board, selectedBattlefield, selectedBattlefieldCardCode }`. `deck` is the list after sideboarding; `registeredDeck` the list as registered. |
| `board` | `hand`, `deck`, `trash`, `banished`, `base`, `battlefieldA/B/C`, `battlefieldToken`, `champion`, `legend`, `runeDeck`, `runeArea`, `score`, `floatingEnergy`, `floatingPower`, `recycledDeckBottomCount` |
| card | `{ id (unique per physical card), cardCode, name, type, keywords?, source, ownerPlayerId, exhausted, hidden?, revealedToOpponent?, isPlaceholder }` |
| `firstPlayerId` | who took the first turn |
| `mulliganPlaybackByPlayerId[pid]` | `{ redrawCount, draws: [{ cardId, kind: "refill", handCountBeforeDraw }], hiddenRefillCardIds }` |
| `gameOutcome` | `{ winnerPlayerIds[], reason (e.g. "concession"), decidedAtTurnNumber }` |
| `playerTurnCounts`, `turnNumber`, `log[]` | turn counts, turn number, and log entries with the same fields as the live `log_insert` |

`actionType` values seen: `game_start`, `select_battlefield`, `roll_initiative`, `choose_first_player`, `request_sideboard_skip`, `respond_sideboard_skip`, `submit_mulligan`, `draw_cards`, `move_card`, `chain_add`, `chain_resolve`, `payment_batch`, `rune_batch`, `end_turn`, `set_card_hidden`, `peek_deck_top`, `take_card_from_deck`, `create_token`, `set_score`, `concession`, and others.

The per-card timeline (opening hand, mulliganed, drawn turn, played turn, turns in hand) comes from diffing each card `id`'s zone across frames.

## Game history (backfill for Track A)

These are POST endpoints at `https://data.riftatlas-workers.com/rpc/<name>`:

| Endpoint | Returns |
|---|---|
| `gameHistory:list` | `{ page: [{ id, startedAt, endedAt, status, winnerPlayerIds, gameNumber, matchFormat, players: [{ playerId, name, score, isYou, legend: { name, cardCode } }], replay: { gameKey, status, expiresAt, fullInformation } }], isDone, continueCursor }` |
| `gameHistory:decks` | `[{ playerId, name, private, decklist }]` for a game |
| `gameHistory:results` | `{ win, loss, draw }` |

Results and legends survive after a replay expires, so matchup WR can include games whose replay was missed. Card-level stats need the replay.

`gameHistory:decks` takes `{ gameId }` (the history entry's `id`) and returns both players' decks. Its `playerId`s match the history's, where `isYou` marks the viewer. A private deck has `private: true` and a null `decklist`. Otherwise `decklist` is text: a header per section (`Legend:`, `Champion:`, `MainDeck:`, `Battlefields:`, `Runes:`, `Sideboard:`), then lines like `3 Baron Nashor [UNL-147]`. The sync stores the opponent's (`src/core/decks/decklist-text.ts` parses it).

The RPC request body is `{ args, token }`. For `gameHistory:list`, `args` is `{ paginationOpts: { numItems, cursor } }`, with `cursor: null` for the first page. The only header is `content-type`; no cookies are sent.

## Auth

This comes from recording `2026-12-22T20-53-27-395Z`, made while opening the history page and a replay. All of the calls below use `fetch` from the page.
- **Token.** `POST https://auth.riftatlas.com/api/auth/token`, with no body, authenticated by the `__Secure-better-auth.session_token` cookie. It returns `{ token }`, a JWT that lives 600 s. Get a fresh one per use and never store it.
- **RPC** (`data.riftatlas-workers.com`). The token goes in the JSON body.
- **Replay** (`realtime.riftatlas-workers.com/api/replays/...`). The token goes in `Authorization: Bearer <token>`.

The replay viewer fetches the replay without calling `/metadata` first, so a hook on `/metadata` misses replays opened that way.

## Cards

**Per card instance** (live state and replay):
- Fields: `{ id, cardCode, name, type, keywords?, source, ownerPlayerId, exhausted, hasWhenYouPlayMe, isPlaceholder, hidden?, ... }`.
- `keywords` is RiftAtlas's own list, e.g. `["Action"]`, `["Hidden","Action"]`, `["Deathknell","Deflect"]`.
- Energy cost, power cost, domain and might are **not** sent.

**Art.** `https://assets.riftatlas-workers.com/riftbound/cards/small-v2/<cardCode>.webp`; `.../cards/original/<cardCode>.webp` is the full size.

**Catalog** (recording `2026-12-22T21-20-11-113Z`). There is no data endpoint. The full catalog is bundled into a Next.js chunk that the lobby loads: `play.riftatlas.com/_next/static/chunks/<hash>.js`, about 600 KB, with a file name that changes on deploy.
- The card browser at `riftatlas.com/cards` bundles the same catalog in its own chunk.
- It is a plain data literal, `let s=[{...},...].map(e=>({...e,imageUrl:...}))`, of 1547 entries: 1271 base cards plus alt arts.
- A literal parser that accepts only objects, arrays, strings, numbers and `!0`/`!1` reads the whole array, so no RiftAtlas code has to be executed.
- Entry fields: `{ id, name, energyCost, powerCost, type, domains[], text, might, imageUrl, rarity, set, keywords[], subtypes[], isAltArt?, baseCardId?, signatureType?, isBanned?, bannedIn[]? }`.
- `type` is one of: Unit, Legend, Gear, Unit Gear, Spell, Rune, Battlefield, Card.
- `keywords` include Action, Reaction, Hidden, Accelerate, Ambush, Assault, Deathknell, Deflect, Ganking, Legion, Shield, Tank, Vision and others.

Another chunk holds the precon starter decks.

**Decks.** `communityDecks:listPublishedDeckPage` (RPC) returns published community decklists, a possible second list source next to RiftTools.

## Tournament lists (RiftTools)

RiftTools (`www.riftools.app`) collects decklists from playriftbound.com and the official event locator. Its owner allowed the companion to use its API. robots.txt disallows `/api/` but allows `/api/v3/analytics/`. Responses are JSON, despite the `.csv` names: `{ ok, data_version, query, data }`. Samples are in `samples/riftools/`.

- **`decks.csv?set=&legend=&page_size=`**: decks without cards, newest event first.
  - `set` is a set and ban window, such as `set5_postban`. It defaults to `set4`; `all` searches every window.
  - `legend` is the legend's card name, as RiftAtlas names it, e.g. `Rengar, Pridestalker`.
  - `page_size` is capped at 50. `sort=standing_score&direction=desc` sorts by placement (`sort=player_count` is ignored).
  - Item fields: `public_path, tournament_name, event_date, player_count, rank, record, standing_score` (placement percentile, 100 for the winner), `set_window, legend_name, deck_name, region, parse_status`, and others.
- **`deck-route?path=<public_path>`**: `{ deck, cards: [{ card_name, zone, copies, public_code }], decklist_status }`.
  - Zones: legend, champion, main, battlefield, rune, sideboard. Main plus champion make 40.
  - `public_code` is RiftAtlas's card id with the set size added and alt arts in lower case: `UNL-022a/219` is `UNL-022A`.
- **`live-decklists.csv`**: recent premier events with full cards, by event.

The companion asks for the 50 newest decks in `set=all`, whose first one names the legend's current window, then the 50 best-placed decks in that window, then the cards of the 10 best-rated lists at once.

Decks carry no event type, though RiftTools' major events catalog has one (continental, championship, regional, showdown, side-event, other). The type is read from the event name: "Regional Championship" or "Continental" is continental; "Regional" or "RQ" is regional; the rest, Showdowns included, are other.
