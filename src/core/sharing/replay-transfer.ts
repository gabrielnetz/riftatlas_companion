import type { EncodedReplay } from '../replay/decode';

// Replays travel and are stored gzipped, written in Postgres's hex form for bytea.
export async function packReplay(replay: EncodedReplay): Promise<string> {
  const compressed = new Blob([JSON.stringify(replay)]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return `\\x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export async function unpackReplay(packed: string): Promise<EncodedReplay> {
  const bytes = Uint8Array.from(packed.slice(2).match(/../g) ?? [], (pair) => parseInt(pair, 16));
  const decompressed = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(decompressed).text());
}
