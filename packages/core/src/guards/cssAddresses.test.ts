// The addresses a piece of CSS fetches, read whatever escapes, comments and quotes surround them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cssAddresses } from './cssAddresses.ts';

// The addresses that leave the page. Each quote is also read as one that opens a string, so the text between a
// closing quote and the next one is read too, and resolves as a path of the page.
const values = (css: string, withStrings = true) => cssAddresses(css, withStrings).map((item) => item.value)
  .filter((value) => new URL(value, 'https://page.invalid').host !== 'page.invalid').sort();

test('reads url(), quoted or not, and the strings @import and image-set() load', () => {
  assert.deepEqual(values('background:url(//evil.example/a)'), ['//evil.example/a']);
  assert.deepEqual(values('background: URL( "//evil.example/a" )'), ['//evil.example/a']);
  assert.deepEqual(values('@import \'https://evil.example/a.css\';'), ['https://evil.example/a.css']);
  assert.deepEqual(values('background:image-set("/a.png" 1x, "//evil.example/b.png" 2x)'), ['//evil.example/b.png']);
});

test('decodes CSS escapes in the function name and in the address', () => {
  assert.deepEqual(values('background:u\\72 l(\\2f\\2f evil.example/a)'), ['//evil.example/a']);
  assert.deepEqual(values('background:url("\\2f\\2f evil.example\\/a")'), ['//evil.example/a']);
  assert.deepEqual(values('@import "//evil.\\\nexample/a"'), ['//evil.example/a']);
});

test('reads a url() or a string inside a comment or another string too', () => {
  assert.deepEqual(values('/* "x */ background:url(//evil.example/a)'), ['//evil.example/a']);
  assert.deepEqual(values('content:"\\"";background:url("//evil.example/a")'), ['//evil.example/a']);
});

test('gives only what the browser fetches over the network', () => {
  // A bad url, a string cut by a line break and a data: address load nothing from a server.
  assert.deepEqual(values('background:url(//evil.example/a"b)'), []);
  assert.deepEqual(values('@import "//evil.example/a\n";'), []);
  assert.deepEqual(values('background:url(data:image/png;base64,AAAA)'), []);
  assert.deepEqual(values('content:"Note: a"'), []);
  assert.deepEqual(cssAddresses('font-family:"Helvetica Neue";').map((item) => item.value), ['Helvetica Neue', ';']);
});

test('an attribute other than style gives the url() of its value alone', () => {
  assert.deepEqual(values('url(\'//evil.example/a#g\') "//evil.example/b"', false), ['//evil.example/a#g']);
});

test('an address the CSS has not closed yet ends at the CSS\'s end', () => {
  assert.deepEqual(cssAddresses('background:url(//evil.example/a'), [{ value: '//evil.example/a', end: 31 }]);
  assert.deepEqual(cssAddresses('background:url(//evil.example/a)'), [{ value: '//evil.example/a', end: 31 }]);
});
