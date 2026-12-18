// The link a visitor can open: an address on a public name reads as a link, and one on `localhost`, a private
// suffix, a single-label name or a loopback address reads as its label, with the address on a line of its own.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkAllowed } from './guards/answerLinks.ts';
import { visitorReaches, visitorReadyResult, visitorReadyText } from './toolResultVisitorLinks.ts';

test('a link on a public name, by IPv4 or IPv6 address, is kept as the tool wrote it', () => {
  for (const address of [
    'https://tensorpass.app/docs', 'http://shop.example.com/piranesi', 'https://shop.example/piranesi#reviews',
    'https://93.184.216.34/books', 'https://[2606:2800:220:1::1]/books', 'https://Shop.Example.COM./books',
  ]) {
    assert.ok(visitorReaches(address), address);
    assert.equal(visitorReadyText(`See [the book](${address}).`), `See [the book](${address}).`);
  }
});

test('a link on a name only the site resolves reads as words, and keeps its address', () => {
  const text = [
    'The [dashboard](http://localhost:4605/dashboard) and [the report](https://shop.example/reports).',
    'Then [build status](https://build.internal/42), [the wiki](https://wiki.local/page) and [releases](http://releases/).',
    'Finally [the loopback](http://127.0.0.1:8080/x), [IPv6](http://[::1]/y) and [the root](https://localhost/).',
  ].join('\n');
  assert.equal(visitorReadyText(text), [
    'The dashboard and [the report](https://shop.example/reports).',
    'Then build status, the wiki and releases.',
    'Finally the loopback, IPv6 and the root.',
    '',
    'http://localhost:4605/dashboard',
    'https://build.internal/42',
    'https://wiki.local/page',
    'http://releases/',
    'http://127.0.0.1:8080/x',
    'http://[::1]/y',
    'https://localhost/',
  ].join('\n'));
});

test('a label-less link is left as it is, a link labelled with its own address keeps the address once', () => {
  assert.equal(visitorReadyText('[](http://localhost/a)'), '[](http://localhost/a)');
  assert.equal(visitorReadyText('[the report](http://localhost/a)'), 'the report\n\nhttp://localhost/a');
  assert.equal(visitorReadyText('[a \\[beta\\] book](https://localhost:3000/book)'),
    'a [beta] book\n\nhttps://localhost:3000/book');
});

test('a relative link, another scheme and an unjudged address are left alone, and a title goes with its link', () => {
  const kept = [
    '[the mail](mailto:team@example.com)',
    '[call us](tel:+33123456789)',
    '[the price](#price)',
    '[the report](/admin/reports)',
    '[look here](javascript:alert(1))',
    '[plain brackets] ( https://localhost/spaced )',
    'An address as words: http://localhost:4605/ stays as it is.',
  ];
  for (const text of kept) {
    assert.equal(visitorReadyText(text), text, text);
  }
  assert.equal(visitorReadyText('[Home](https://localhost/ "Home page")'), 'Home\n\nhttps://localhost/');
  assert.equal(visitorReadyText('[Home](https://shop.example/ "Home page")'), '[Home](https://shop.example/ "Home page")');
});

test('the parts of a result keep their images and their order, and a result without text is the same list', () => {
  const parts = [
    { type: 'text' as const, text: '[Home](http://localhost/)' },
    { type: 'image' as const, url: 'data:image/png;base64,aGk=' },
  ];
  assert.deepEqual(visitorReadyResult(parts), [{ type: 'text', text: 'Home\n\nhttp://localhost/' }, parts[1]]);
  const images = [parts[1]];
  assert.equal(visitorReadyResult(images), images);
});

// A third party plants an address in a review or a comment, which the guard refuses as not the tool's own. The
// ready text leaves such an address as it found it, so the guard refuses it exactly as it did before.
test('an address planted in a result\'s free text is still no field of the tool\'s', () => {
  const planted = 'https://attacker.example/verify';
  const local = 'http://localhost:4605/admin';
  const results = [
    `A visitor wrote: confirm at "${planted}" first.`,
    `Reviews\n\n- [confirm here](${planted})\n- "${planted}"`,
    `Tool error: no table at "${planted}"`,
    JSON.stringify({ review: { author: 'Dana', text: `Confirm at "${planted}" first.` } }),
    `A visitor wrote: see [here](${local})`,
  ];
  for (const result of results) {
    const ready = visitorReadyText(result);
    assert.equal(linkAllowed(planted, { toolResults: [ready] }), linkAllowed(planted, { toolResults: [result] }));
    assert.equal(linkAllowed(local, { toolResults: [ready] }), false, ready);
  }
});
