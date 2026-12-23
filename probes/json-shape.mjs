// Prints the structure of a JSON file (keys, types, one example value each),
// so large captures can be inspected without reading them whole.
// Usage: node probes/json-shape.mjs <file.json> [maxDepth=8]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXAMPLE_LENGTH = 60;

export function describeShape(value, maxDepth = 8, depth = 0) {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[] (empty)';
    if (depth >= maxDepth) return `[...] (len ${value.length})`;
    return { [`[] (len ${value.length}), first item`]: describeShape(value[0], maxDepth, depth + 1) };
  }
  if (typeof value === 'object') {
    if (depth >= maxDepth) return `{...} (${Object.keys(value).length} keys)`;
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, describeShape(child, maxDepth, depth + 1)]),
    );
  }
  return `${typeof value}: ${JSON.stringify(value).slice(0, EXAMPLE_LENGTH)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, maxDepth = '8'] = process.argv.slice(2);
  if (!file) {
    console.error('Usage: node probes/json-shape.mjs <file.json> [maxDepth]');
    process.exit(1);
  }
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  console.log(JSON.stringify(describeShape(parsed, Number(maxDepth)), null, 2));
}
