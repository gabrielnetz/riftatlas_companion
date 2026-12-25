# Chrome Web Store listing

The fields of the Chrome Web Store developer dashboard, in its order. Name and summary come from the manifest
(`wxt.config.ts`). Upload `npm run zip`'s `.output/riftbound-companion-<version>-chrome.zip`.

## Store listing

**Category:** Games

**Language:** English

**Store icon:** `public/icon/128.png`

**Screenshots:** `store/screenshots/*.png` (1280x800)

**Small promo tile:** `store/promo-tile.png` (440x280)

**Description:**

```
RiftAtlas Companion helps you test Riftbound decks on RiftAtlas (play.riftatlas.com).

During a game, the side panel shows:
- your remaining library, with the odds of drawing any card or group of cards in the next one or two draws
- likely opponent lists from recent tournament results, next to the cards your opponent has shown

After each game, the extension keeps the official RiftAtlas replay, so you can review your testing:
- win rates by matchup, list and battlefield, by game or by match
- card win rates: in the opening hand, drawn, not seen, mulliganed, and by the turn played
- sideboarding: which cards came in and out, and how those games went
- sessions, with the notes you take during play (Alt+Shift+N)

Sharing is optional: sign in with Discord or an email address, create or join a group with an invite code, and see each other's games and notes, filtered by player or group.

Your games stay in your browser unless you sign in to share. Replays are also saved as JSON files in your Downloads folder.

Opponent lists come from RiftTools (riftools.app).

RiftAtlas Companion was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. RiftAtlas Companion is not affiliated with Riot Games.
```

## Privacy

**Single purpose:**

```
Helps Riftbound players test decks on RiftAtlas: draw odds and likely opponent lists during a game, and win-rate analysis of their replays afterwards, optionally shared with a group of friends.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| downloads | Saves each captured RiftAtlas replay as a JSON file in Downloads/riftbound-companion, so the user keeps the raw game files. |
| identity | Signs the user in with Discord through launchWebAuthFlow, for the optional sharing with friends. |
| offscreen | A service worker cannot create blob URLs; an offscreen document turns each replay into a blob URL for the download. |
| sidePanel | The live game view (draw odds, opponent lists) is shown in the side panel beside the RiftAtlas tab. |
| storage | Keeps the sign-in session for the optional sharing, read by both the dashboard and the background. |
| unlimitedStorage | Replays are kept in IndexedDB for analysis; a few hundred games pass the default quota. |
| Host: play.riftatlas.com | Content scripts follow the live game on the RiftAtlas page and request the player's own recent replays from RiftAtlas. The background reads the card catalog from RiftAtlas's script files as data. |
| Host: www.riftools.app | Downloads public tournament decklists, used as the likely opponent lists. |

**Remote code:** No. The card catalog is parsed from RiftAtlas's script files as data and never executed.

**Data usage:** tick these, and all three certifications.

| Data type | What and when |
|---|---|
| Personally identifiable information | The email address, and Discord username when signing in with Discord. Only when the user signs in to share. |
| Authentication information | The password, sent to Supabase Auth when signing in with an email address. |
| Website content | RiftAtlas replays (with both players' display names), opponent decklists and notes, uploaded when signed in and shown to the user's groups. |

**Privacy policy URL:** host `store/privacy-policy.md` at a public address and give that address.

## Distribution

**Visibility:** Private (trusted testers only) or Unlisted (anyone with the link) for the test group; Public once ready.
