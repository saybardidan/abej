import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  UTF8_BOM,
  assertValidUtf8,
  detectInvisibleCharacters,
  detectLineEndings,
  hasUtf8Bom,
  sha256Hex,
  stripUtf8Bom
} from '../src/encoding.mjs';

test('assertValidUtf8 accepts Buffer and rejects non-Buffer and malformed UTF-8', () => {
  assert.equal(assertValidUtf8(Buffer.from('hello')), true);
  assert.throws(() => assertValidUtf8('hello'), TypeError);
  assert.throws(() => assertValidUtf8(Buffer.from([0xff, 0xfe])), /Invalid UTF-8/);
});

test('BOM detection and stripping only touch the leading three bytes', () => {
  const body = Buffer.from('正文', 'utf8');
  const withBom = Buffer.concat([UTF8_BOM, body]);
  assert.equal(hasUtf8Bom(withBom), true);
  assert.equal(hasUtf8Bom(body), false);
  assert.equal(hasUtf8Bom(Buffer.from([0xef, 0xbb])), false);
  assert.deepEqual(stripUtf8Bom(withBom), body);
  assert.deepEqual(stripUtf8Bom(body), body);
});
