import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'RiftAtlas Companion',
    description:
      'Testing companion for Riftbound on RiftAtlas: draw odds, opponent lists, replays and win rates. Not affiliated with Riot Games.',
    permissions: ['downloads', 'identity', 'offscreen', 'storage', 'unlimitedStorage'],
    // RiftAtlas: the background fetches its script chunks to read the card catalog.
    // RiftTools: the side panel fetches tournament lists.
    host_permissions: ['https://play.riftatlas.com/*', 'https://www.riftools.app/*'],
    action: { default_title: 'Open RiftAtlas Companion' },
    commands: {
      'add-note': {
        suggested_key: { default: 'Alt+Shift+N' },
        description: 'Add a note at the current game moment',
      },
    },
  },
});
