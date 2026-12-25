// The search index of the RAG chatbot skill reads an Arabic word with and without its article. Arabic writes "the",
// and the words "and", "with", "as" and "for" before it, joined to the noun, so without this a search for "شحن"
// missed the page that says "الشحن".

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex, searchIndex } from './siteIndex.mjs';

// Whether a search for `query` finds a page that holds only `text`.
function finds(text, query) {
  const index = buildIndex([{ url: '/page', title: '', text }], '2026-01-01T00:00:00.000Z');
  return searchIndex(index, query).length === 1;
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
    const forms = [noun, `ال${noun}`, `ل${noun}`];
    for (const written of forms) {
      for (const query of forms) {
        assert.ok(finds(`${written} 2026`, query), `the page says ${written}, the visitor asks ${query}`);
      }
    }
  }
});

test('a search with لل reads the noun the way more passages of the site hold it', () => {
  const page = (url, text) => ({ url, title: '', text });
  const index = buildIndex([page('/prices', 'أسعار الشحن'), page('/times', 'مواعيد الشحن'), page('/battery', 'كابل لشحن الهاتف')]);
  assert.deepEqual(searchIndex(index, 'للشحن').map(({ url }) => url).sort(), ['/prices', '/times']);
});

test('an Arabic word whose own first letters look like a joined word stays whole', () => {
  assert.ok(!finds('طاقة', 'بطاقة'), 'a card is not energy');
  assert.ok(finds('بطاقة', 'بطاقة'));
});

test('two different Arabic words stay apart', () => {
  assert.ok(!finds('الشحن مجاني', 'الضمان'));
});
