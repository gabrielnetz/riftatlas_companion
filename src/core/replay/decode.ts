// RiftAtlas replay v2 is a node graph with structural sharing: frames reuse
// unchanged subtrees, so decoded objects are shared and must not be mutated.
type NodeRef = { r: number };
type ArrayNode = ['a', unknown[]];
type ObjectNode = ['o', [string, unknown][]];

export interface EncodedReplay {
  format: string;
  version: number;
  nodes: (ArrayNode | ObjectNode)[];
  root: unknown;
}

function isNodeRef(value: unknown): value is NodeRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as NodeRef).r === 'number'
  );
}

export function decodeReplay(encoded: EncodedReplay): unknown {
  if (encoded.format !== 'riftatlas-replay' || encoded.version !== 2) {
    throw new Error(`Unsupported replay format: ${encoded.format} v${encoded.version}`);
  }
  const decodedNodes = new Map<number, unknown>();

  const resolve = (value: unknown): unknown => (isNodeRef(value) ? decodeNode(value.r) : value);

  const decodeNode = (index: number): unknown => {
    if (decodedNodes.has(index)) return decodedNodes.get(index);
    const node = encoded.nodes[index];
    if (!node) throw new Error(`Replay references missing node ${index}`);

    if (node[0] === 'a') {
      const array: unknown[] = [];
      decodedNodes.set(index, array);
      for (const item of node[1]) array.push(resolve(item));
      return array;
    }
    const object: Record<string, unknown> = {};
    decodedNodes.set(index, object);
    for (const [key, value] of node[1]) object[key] = resolve(value);
    return object;
  };

  return resolve(encoded.root);
}
