// The search over a site in Uzbek: "oʻ" and "gʻ" find their page whichever apostrophe the page and the visitor use.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildIndex, searchIndex, tokenize } from './siteIndex.mjs';

const MARKS = ['ʻ', '\'', '‘', '’', '`', '´', 'ʼ'];
const QUERIES = [['toʻlov', '/payment'], ['TOʻLOV', '/payment'], ['gʻisht', '/visit'], ['bogʻ', '/visit']];
const spell = (text, mark) => text.replaceAll('ʻ', mark);

function urlsFor(mark, query) {
  const index = buildIndex([
    { url: '/payment', title: 'Toʻlov shartlari', text: 'Buyurtma uchun toʻlov Click yoki Payme orqali.' },
    { url: '/visit', title: 'Bogʻ', text: 'Bogʻ har kuni ochiq. Gʻisht yoʻlak orqali kiring.' },
    { url: '/contact', title: 'Aloqa', text: 'Toshkent shahri, Chilonzor.' },
  ].map((page) => ({ ...page, title: spell(page.title, mark), text: spell(page.text, mark) })));
  return searchIndex(index, query).map((hit) => hit.url);
}

test('an Uzbek word with "oʻ" or "gʻ" finds its page with any apostrophe, or with none', () => {
  for (const onPage of MARKS) {
    for (const typed of [...MARKS, '']) {
      for (const [query, url] of QUERIES) {
        const asked = spell(query, typed);
        assert.deepEqual(urlsFor(onPage, asked), [url], `the page writes ${onPage}, the visitor asks ${asked}`);
      }
    }
  }
});

test('the Uzbek "maʼlumot" finds its page with the apostrophe a keyboard types', () => {
  const index = buildIndex([{ url: '/info', title: 'Maʼlumot', text: 'Qoʻshimcha maʼlumot.' }]);
  assert.deepEqual(searchIndex(index, 'ma\'lumot').map((hit) => hit.url), ['/info']);
});

test('an English possessive still finds its word', () => {
  assert.deepEqual(tokenize('the dog\'s blog’s'), ['dog', 'blog']);
});
