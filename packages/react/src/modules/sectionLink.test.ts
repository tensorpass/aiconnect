import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionOf } from './sectionLink.ts';

const PAGE = 'https://cafe.example/menu?lang=en';

test('a link to a section of the page names the section', () => {
  assert.equal(sectionOf(`${PAGE}#prices`, PAGE), 'prices');
  assert.equal(sectionOf(`${PAGE}#prices`, `${PAGE}#hours`), 'prices');
  assert.equal(sectionOf(`${PAGE}#%D7%9E%D7%97%D7%99%D7%A8`, PAGE), 'מחיר');
  assert.equal(sectionOf(`${PAGE}#100%`, PAGE), '100%');
});

test('a link to anywhere else names no section', () => {
  assert.equal(sectionOf(PAGE, PAGE), null);
  assert.equal(sectionOf(`${PAGE}#`, PAGE), null);
  assert.equal(sectionOf('https://cafe.example/menu#prices', PAGE), null);
  assert.equal(sectionOf('https://cafe.example/book?lang=en#prices', PAGE), null);
  assert.equal(sectionOf('https://other.example/menu?lang=en#prices', PAGE), null);
});
