import { extractCardCatalog } from '@/src/core/cards/catalog';
import { db } from './db';

const RIFTATLAS_CHUNK = /^https:\/\/play\.riftatlas\.com\/_next\/static\/chunks\/[\w.-]+\.js$/;

// Chunk names change on every RiftAtlas deploy, so the catalog is re-read only
// when the page no longer loads the chunk it came from. Chunks are tried in the
// order given. A chunk that fails to parse throws and leaves the stored catalog
// in place.
export async function refreshCardCatalog(pageScriptUrls: string[]): Promise<void> {
  const startedAt = performance.now();
  const chunkUrls = pageScriptUrls.filter((url) => RIFTATLAS_CHUNK.test(url));
  const stored = await db.cardCatalog.toCollection().first();
  if (stored && chunkUrls.includes(stored.sourceUrl)) return;

  for (const [index, url] of chunkUrls.entries()) {
    const response = await fetch(url);
    if (!response.ok) continue;
    const cards = extractCardCatalog(await response.text());
    if (!cards) continue;
    await db.transaction('rw', db.cardCatalog, async () => {
      await db.cardCatalog.clear();
      await db.cardCatalog.add({ sourceUrl: url, loadedAt: Date.now(), cards });
    });
    const elapsedMs = Math.round(performance.now() - startedAt);
    console.info(
      `[rb-companion] card catalog: ${cards.length} cards from ${url}, ${index + 1} of ${chunkUrls.length} chunks checked, ${elapsedMs} ms`,
    );
    return;
  }
}
