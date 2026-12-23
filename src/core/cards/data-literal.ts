const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' };
const HEX = /^[0-9a-f]+$/i;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const KEYWORD_VALUES: [string, unknown][] = [
  ['!0', true],
  ['!1', false],
  ['true', true],
  ['false', false],
  ['null', null],
];

// Reads a JavaScript data literal starting at `start` without executing it:
// objects with bare or quoted keys, arrays, strings, numbers, and the
// minifier's !0/!1 booleans. Anything else, such as a call, a variable or a
// template literal, throws. `end` is the index just after the literal.
export function readDataLiteral(source: string, start: number): { value: unknown; end: number } {
  let position = start;

  const fail = (expected: string): never => {
    throw new Error(`Expected ${expected} at ${position}: ${JSON.stringify(source.slice(position, position + 40))}`);
  };

  const skipWhitespace = () => {
    while (/\s/.test(source[position] ?? '')) position++;
  };

  const matchPattern = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = position;
    const found = pattern.exec(source)?.[0];
    if (found) position += found.length;
    return found;
  };

  const expectSeparator = (closing: string) => {
    skipWhitespace();
    if (source[position] === ',') position++;
    else if (source[position] !== closing) fail(`"," or "${closing}"`);
  };

  function readString(): string {
    const quote = source[position++];
    let text = '';
    while (source[position] !== quote) {
      const char = source[position] ?? fail(`closing ${quote}`);
      if (char !== '\\') {
        text += char;
        position++;
        continue;
      }
      const escape = source[position + 1] ?? fail('an escape');
      if (escape === 'u' || escape === 'x') {
        const hex = source.slice(position + 2, position + (escape === 'u' ? 6 : 4));
        if (!HEX.test(hex)) fail('a hex escape');
        text += String.fromCharCode(parseInt(hex, 16));
        position += 2 + hex.length;
      } else {
        text += ESCAPES[escape] ?? escape;
        position += 2;
      }
    }
    position++;
    return text;
  }

  function readArray(): unknown[] {
    position++;
    const items: unknown[] = [];
    for (;;) {
      skipWhitespace();
      if (source[position] === ']') {
        position++;
        return items;
      }
      items.push(readValue());
      expectSeparator(']');
    }
  }

  function readObject(): Record<string, unknown> {
    position++;
    const object: Record<string, unknown> = {};
    for (;;) {
      skipWhitespace();
      if (source[position] === '}') {
        position++;
        return object;
      }
      const quoted = source[position] === '"' || source[position] === "'";
      const key = quoted ? readString() : (matchPattern(IDENTIFIER) ?? fail('a key'));
      if (key === '__proto__') fail('a key other than __proto__');
      skipWhitespace();
      if (source[position] !== ':') fail('":"');
      position++;
      object[key] = readValue();
      expectSeparator('}');
    }
  }

  function readValue(): unknown {
    skipWhitespace();
    const char = source[position];
    if (char === '[') return readArray();
    if (char === '{') return readObject();
    if (char === '"' || char === "'") return readString();
    for (const [token, value] of KEYWORD_VALUES) {
      if (source.startsWith(token, position)) {
        position += token.length;
        return value;
      }
    }
    const number = matchPattern(NUMBER);
    return number === undefined ? fail('a data value') : Number(number);
  }

  const value = readValue();
  return { value, end: position };
}
