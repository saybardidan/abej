import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTitle, parseDocumentFilename, titleKey, findDuplicates } from '../src/titles.mjs';

test('normalizeTitle removes zero-width characters and collapses whitespace', () => {
  assert.equal(normalizeTitle('  快\uFEFF3\u200B 稳赚  '), '快3 稳赚');
  assert.equal(titleKey('快\uFEFF3 稳赚'), titleKey('快3稳赚'.replace('快3', '快3 ')));
});

test('parseDocumentFilename extracts headline, prefix, and source', () => {
  const parsed = parseDocumentFilename('2026 抖音趋势展望快\uFEFF3稳赚回血计划攻略--信息人财经.md');
  assert.equal(parsed.source, '信息人财经');
  assert.equal(parsed.sectionPrefix, '2026 抖音趋势展望快\uFEFF3稳赚回血计划攻略');
  assert.equal(parsed.headline, parsed.sectionPrefix);
  assert.equal(parsed.normalizedHeadline, '2026 抖音趋势展望快3稳赚回血计划攻略');

  const colon = parseDocumentFilename('2026第一解码：快\uFEFF3玩的最厉害的导师--万象财经.md');
  assert.equal(colon.sectionPrefix, '2026第一解码');
  assert.equal(colon.headline, '快\uFEFF3玩的最厉害的导师');
  assert.equal(colon.headlineKey, '快3玩的最厉害的导师');
  assert.equal(colon.source, '万象财经');

  assert.equal(parseDocumentFilename('notes.txt'), null);
});

test('findDuplicates groups by exact bytes, normalized headline, and normalized stem', () => {
  const records = [
    {
      filename: '2026第一解码：快\uFEFF3计划--甲财经.md',
      sha256: 'aaa',
      title: { headlineKey: '快3计划', stemKey: '2026第一解码：快3计划--甲财经' }
    },
    {
      filename: '2026第一解码：快3计划--乙财经.md',
      sha256: 'aaa',
      title: { headlineKey: '快3计划', stemKey: '2026第一解码：快3计划--乙财经' }
    },
    {
      filename: '2027科普盘点：快\uFEFF3计划--丙财经.md',
      sha256: 'bbb',
      title: { headlineKey: '快3计划', stemKey: '2027科普盘点：快3计划--丙财经' }
    }
  ];

  const result = findDuplicates(records);
  assert.equal(result.identicalContent.length, 1);
  assert.deepEqual(result.identicalContent[0].filenames, [
    '2026第一解码：快\uFEFF3计划--甲财经.md',
    '2026第一解码：快3计划--乙财经.md'
  ]);
  assert.equal(result.duplicateHeadlines.length, 1);
  assert.equal(result.duplicateHeadlines[0].filenames.length, 3);
  assert.equal(result.duplicateStems.length, 0);
});

test('findDuplicates rejects records lacking parsed title', () => {
  assert.throws(
    () => findDuplicates([{ filename: 'a.md', sha256: 'x' }]),
    /Missing parsed title/
  );
});
