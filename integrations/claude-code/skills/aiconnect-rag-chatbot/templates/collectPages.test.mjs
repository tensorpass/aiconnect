// The page text the rag-chatbot template indexes: numeric character references read as the browser reads them.

import assert from 'node:assert/strict';
import test from 'node:test';
import { htmlToText, pageTitle } from './collectPages.mjs';

test('a numeric reference past Unicode reads as the replacement character instead of stopping the build', () => {
  assert.equal(htmlToText('<main><p>Open daily &#x110000; and &#99999999; on Sunday.</p></main>'),
    'Open daily \uFFFD and \uFFFD on Sunday.');
});

test('a numeric reference to zero or to a surrogate reads as the replacement character', () => {
  assert.equal(htmlToText('<main><p>a&#0;b&#xD800;c&#57343;d</p></main>'), 'a\uFFFDb\uFFFDc\uFFFDd');
});

test('a valid numeric reference still reads as its character, in the text and in the title', () => {
  assert.equal(htmlToText('<main><p>Caf&#233; &#x1F600; &#x2014; &amp;</p></main>'), 'Caf\u00E9 \u{1F600} \u2014 &');
  assert.equal(pageTitle('<title>Tom &#x26; Jerry &#x110000;</title>'), 'Tom & Jerry \uFFFD');
});
