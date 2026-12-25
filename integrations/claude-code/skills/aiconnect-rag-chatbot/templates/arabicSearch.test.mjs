// The search index of the RAG chatbot skill reads an Arabic word with and without its article. Arabic writes "the",
// and the words "and", "with", "as" and "for" before it, joined to the noun, so without this a search for "شحن"
// missed the page that says "الشحن".

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex, tokenize } from './siteIndex.mjs';

// Whether a search for `query` finds a page that holds only `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/page', title: '', text }], '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).length === 1;
}

// The places in `texts` of the pages a search for `query` finds, each page holding one text.
function foundAmong(texts, query) {
  const index = buildIndex(texts.map((text, place) => ({ url: `/${place}`, title: '', text })), '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).map(({ url }) => Number(url.slice(1))).sort();
}

test('an Arabic word finds its page with the article, without it, and with a word joined before it', () => {
  for (const forms of [
    ['شحن', 'الشحن', 'والشحن', 'بالشحن', 'للشحن', 'وللشحن'],
    ['ضمان', 'الضمان', 'فالضمان', 'كالضمان', 'وبالضمان'],
    ['إرجاع', 'الإرجاع', 'الارجاع', 'للإرجاع'],
    ['حج', 'الحج', 'للحج'],
    ['إلغاء', 'الإلغاء', 'للإلغاء'],
  ]) {
    for (const written of forms) {
      for (const query of forms) {
        assert.ok(finds(`${written} 2026`, query), `the page says ${written}, the visitor asks ${query}`);
      }
    }
  }
});

test('an Arabic noun that starts with ل finds its page, where للغة holds one ل of its own', () => {
  for (const noun of ['لغة', 'لعبة', 'لحم', 'لون', 'لوحة', 'ليلة', 'لابتوب', 'لقاء', 'لجنة', 'لاعب']) {
    const forms = [noun, `ال${noun}`, `ل${noun}`, `ول${noun}`];
    for (const written of forms) {
      for (const query of forms) {
        assert.ok(finds(`${written} 2026`, query), `the page says ${written}, the visitor asks ${query}`);
      }
    }
  }
});

test('a search with لل reads the noun the way the site writes it after ال', () => {
  assert.deepEqual(foundAmong(['أسعار الشحن', 'مواعيد الشحن', 'كابل لشحن الهاتف'], 'للشحن'), [0, 1]);
  assert.deepEqual(foundAmong(['اللون الأحمر', 'بالون كبير', 'بالون صغير'], 'للون'), [0]);
});

test('a search with لل keeps both readings when the site writes both after ال, or neither', () => {
  assert.deepEqual(foundAmong(['اجتماع اللجنة', 'وصف الجنة', 'وصف الجنة'], 'للجنة'), [0, 1, 2]);
  assert.ok(foundAmong(['لغة الموقع', 'أهمية بالغة', 'عناية بالغة'], 'للغة').includes(0));
});

test('a search with لل keeps a noun the site writes without ال, beside another word it writes with it', () => {
  assert.ok(foundAmong(['زيت لحية طبيعي', 'بلسم لحية', 'الدردشة الحية'], 'للحية').includes(0));
  assert.ok(foundAmong(['لبن زبادي', 'البن اليمني'], 'للبن').includes(0));
});

test('الآن, التي, الذي, الذين and الله are not cut into other common words', () => {
  for (const [text, query] of [['يمكنك أن تختار', 'الآن'], ['المنتجات التي نبيعها', 'تي شيرت'], ['الذي', 'ذي'],
    ['للذين', 'ذين'], ['نشكر له ثقته', 'عبد الله'], ['والتي', 'تي']]) {
    assert.ok(!finds(text, query), `the page says ${text}, the visitor asks ${query}`);
  }
  assert.ok(finds('التوصيل متاح الآن', 'الآن'));
});

test('a word is not cut down to one letter', () => {
  assert.deepEqual(tokenize('إلى والد'), ['الى', 'والد']);
});

test('a word the visitor typed is always searched, whatever the reading of the word beside it', () => {
  const pages = ['نترجم كل لغة إلى أخرى', 'للخصوصية أهمية بالغة لدينا', 'نختار المنتجات بعناية بالغة'];
  assert.ok(foundAmong(pages, 'ترجمة من لغة للغة').includes(0));
  assert.ok(foundAmong(['شحن سريع', 'مواعيد اللشحن'], 'شحن للشحن').includes(0));
});

test('an Arabic word whose own first letters look like a joined word stays whole', () => {
  assert.ok(!finds('طاقة', 'بطاقة'), 'a card is not energy');
  assert.ok(finds('بطاقة', 'بطاقة'));
});

test('two different Arabic words stay apart', () => {
  assert.ok(!finds('الشحن مجاني', 'الضمان'));
});
