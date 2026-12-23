import { relayMatchSocket } from '@/src/shell/riftatlas/match-socket';

export default defineContentScript({
  matches: ['https://play.riftatlas.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main: relayMatchSocket,
});
