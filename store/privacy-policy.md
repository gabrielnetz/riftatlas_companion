# RiftAtlas Companion privacy policy

Effective 24 December 2026.

RiftAtlas Companion is a Chrome extension for testing Riftbound decks on RiftAtlas. This policy says what data it
handles, where that data goes, and how to have it deleted.

## Data kept in your browser

- Replays of your RiftAtlas games, including both players' RiftAtlas display names and every game action.
- Your opponents' decklists, when RiftAtlas shows them.
- The notes, list names and labels you add.
- The RiftAtlas card catalog and public tournament decklists from RiftTools.

This data stays in your browser's extension storage. Each replay is also saved as a JSON file in your
Downloads folder, under `riftbound-companion`. Removing the extension deletes its browser storage; the files in
Downloads stay until you delete them.

## Data the extension reads from websites

- **RiftAtlas (play.riftatlas.com):** the extension follows the game shown in your RiftAtlas tab and requests
  replays of your own recent games. It uses your existing RiftAtlas login for that request and never reads or
  stores your RiftAtlas password or login tokens.
- **RiftTools (riftools.app):** the extension downloads public tournament decklists. It sends nothing about you.

## Data shared when you sign in

Signing in is optional, and only needed to share your games with friends. If you sign in, the extension uses
[Supabase](https://supabase.com) to run the account and store shared data:

- Your account: your email address, and your password (held by Supabase Auth). If you sign in with Discord,
  Discord gives Supabase your email address and Discord username instead.
- The name you choose to show to your groups.
- The data listed under "Data kept in your browser", except the card catalog and tournament decklists.

What you upload is visible only to you and to the members of groups you create or join. Their shared data is
downloaded to your browser in the same way.

## What the extension does not do

- No analytics, tracking or advertising.
- Your data is not sold, and is not used for anything other than the features described here.

## Deleting your data

Remove the extension to delete what is in your browser. To have your account and everything you
uploaded deleted from the server, email [contact email].

## Changes

Changes to this policy are published at this address, with a new effective date.

RiftAtlas Companion is not affiliated with Riot Games.
