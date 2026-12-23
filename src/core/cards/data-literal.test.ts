import { describe, expect, it } from 'vitest';
import { readDataLiteral } from './data-literal';

describe('readDataLiteral', () => {
  it('reads nested objects and arrays with bare and quoted keys', () => {
    const source = `[{id:"OGN-172",'two words':[1,-2.5,.5],flags:{alt:!0,banned:!1,none:null}}]`;
    expect(readDataLiteral(source, 0).value).toEqual([
      { id: 'OGN-172', 'two words': [1, -2.5, 0.5], flags: { alt: true, banned: false, none: null } },
    ]);
  });

  it('decodes escapes in single and double quoted strings and keeps raw tabs', () => {
    const source = String.raw`["a\n\"b\"", 'it\'s \u00e9\x41', "tab	here"]`;
    expect(readDataLiteral(source, 0).value).toEqual(['a\n"b"', "it's \u00e9A", 'tab\there']);
  });

  it('ends right after the literal, leaving the following code unread', () => {
    const source = 'let s=[{id:"A"}].map(e=>e)';
    const start = source.indexOf('[');
    expect(source.slice(readDataLiteral(source, start).end)).toBe('.map(e=>e)');
  });

  it('rejects anything that would need executing', () => {
    expect(() => readDataLiteral('[{id:f()}]', 0)).toThrow('Expected a data value');
    expect(() => readDataLiteral('[someVariable]', 0)).toThrow('Expected a data value');
    expect(() => readDataLiteral('[`template`]', 0)).toThrow('Expected a data value');
    expect(() => readDataLiteral('[{...rest}]', 0)).toThrow('Expected a key');
  });

  it('rejects a __proto__ key', () => {
    expect(() => readDataLiteral('{__proto__:{}}', 0)).toThrow('__proto__');
  });

  it('rejects an unterminated string', () => {
    expect(() => readDataLiteral('["open', 0)).toThrow('Expected closing "');
  });
});
