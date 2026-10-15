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

test('detectInvisibleCharacters counts BOM and zero-width characters with bounded offsets', () => {
  const text = 'A\uFEFFB\u200BC\u200BD\u2060E\u180EF';
  const result = detectInvisibleCharacters(Buffer.from(text, 'utf8'), { maxPositions: 2 });
  assert.equal(result.hasBom, false);
  assert.equal(result.hasZeroWidth, true);
  assert.equal(result.totalInvisible, 5);
  assert.deepEqual(result.counts, {
    FEFF: 1,
    '200B': 1,
    '200C': 1,
    '2060': 1,
    '180E': 1
  });
  assert.equal(result.labels['200B'], 'ZERO WIDTH SPACE');
  assert.deepEqual(result.positions.FEFF, [1]);
});

test('detectInvisibleCharacters distinguishes leading BOM bytes from interior FEFF', () => {
  const bytes = Buffer.concat([UTF8_BOM, Buffer.from('快\uFEFF3', 'utf8')]);
  const result = detectInvisibleCharacters(bytes);
  assert.equal(result.hasBom, true);
  assert.equal(result.counts.FEFF, 2);
});

test('detectInvisibleCharacters caps position list length', () => {
  const bytes = Buffer.from('\u200B'.repeat(40), 'utf8');
  const result = detectInvisibleCharacters(bytes, { maxPositions: 5 });
  assert.equal(result.counts['200B'], 40);
  assert.equal(result.positions['200B'].length, 5);
});

test('detectLineEndings identifies dominant line endings', () => {
  assert.deepEqual(detectLineEndings('a\r\nb\r\nc\n'), {
    crlf: 2,
    lfOnly: 1,
    crOnly: 0,
    dominant: 'CRLF'
  });
  assert.equal(detectLineEndings('a\nb\nc').dominant, 'LF');
  assert.equal(detectLineEndings('a\rb\rc').dominant, 'CR');
});

test('sha256Hex returns known digest of exact bytes', () => {
  assert.equal(
    sha256Hex(Buffer.from('abc', 'utf8')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});
