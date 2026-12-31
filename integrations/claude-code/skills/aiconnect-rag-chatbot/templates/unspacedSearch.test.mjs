// The words of the site index: Chinese, Japanese and Thai, written without spaces, are cut into words and found
// by a search for one of them, and English and accented Latin words come out as they did before.

import assert from 'node:assert/strict';
import test from 'node:test';

import { buildIndex, searchIndex, tokenize } from './siteIndex.mjs';

// Whether a search for `query` finds a one-page site whose page says `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/a', title: 'Info', text }], '2026-12-23T00:00:00.000Z');
  return searchIndex(index, query).length > 0;
}

test('a Chinese word written without spaces is a word of the index and is found', () => {
  assert.ok(tokenize('我们提供免费送货服务').includes('送货'));
  assert.equal(finds('我们提供免费送货服务，三天内到达。', '送货'), true);
});

test('a Japanese word written without spaces is a word of the index and is found', () => {
  assert.ok(tokenize('返品は30日以内に受け付けます。').includes('返品'));
  assert.equal(finds('返品は30日以内に受け付けます。', '返品'), true);
});

test('a Thai word written without spaces keeps its vowel signs and is found', () => {
  assert.deepEqual(tokenize('จัดส่ง'), ['จัด', 'ส่ง']);
  assert.equal(finds('เรามีบริการจัดส่งฟรี', 'จัดส่ง'), true);
});

test('a brand, a name or a product the segmenter does not know is found, alone or inside a sentence', () => {
  for (const word of ['T恤', '抖音', '鞋垫', '喜茶', '蔚来', '小鹏', '王伟']) {
    assert.equal(finds(`${word}, 袜子`, word), true, word);
    assert.equal(finds(`欢迎了解${word}和更多内容`, word), true, word);
  }
});

test('a page that shares only a particle with the query is not found', () => {
  assert.equal(finds('電話の受付は平日の九時からです。', '返品はできますか'), false);
  assert.equal(finds('我们的店在上海', '退款的政策是'), false);
  assert.equal(finds('寿司 すし', 'すし'), true);
});

test('English and accented Latin words are lower case, without accents or a final plural s, as before', () => {
  assert.deepEqual(
    tokenize('The Cafés deliver Crème brûlée to our clients, naïve façade 2026'),
    ['cafe', 'deliver', 'creme', 'brulee', 'our', 'client', 'naive', 'facade', '2026'],
  );
});
