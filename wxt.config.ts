import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Riftbound Companion',
    permissions: ['downloads', 'identity', 'offscreen', 'storage', 'unlimitedStorage'],
    // RiftAtlas: the background fetches its script chunks to read the card catalog.
    // RiftTools: the side panel fetches tournament lists.
    host_permissions: ['https://play.riftatlas.com/*', 'https://www.riftools.app/*'],
    action: { default_title: 'Open Riftbound Companion' },
    commands: {
      'add-note': {
        suggested_key: { default: 'Alt+Shift+N' },
        description: 'Add a note at the current game moment',
      },
    },
  },
});
