// The names of the site's pages in an answer that writes a page's path alone: the path becomes a link with the page's
// title when a tool or the site's instructions gave it, or with general words. What is no page's path stays text.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerBlocks } from './answerMarkdown.ts';
import type { AnswerBlock } from './answerMarkdown.ts';
import type { InlineRun } from './answerInline.ts';
import { namePages, pageTitles, withoutPartialPath } from './pageNames.ts';

Object.assign(globalThis, { location: { origin: 'https://shop.test' } });

const SYSTEM = 'Selling a home: [Sell with us](/sell). Rentals are on /rentals.';
const RESULTS = [
  JSON.stringify({
    projects: [{ title: 'New projects', url: '/projects/new' }, { name: 'Villa Azur', href: '/p/42' }],
  }),
  'See [Our team](https://shop.test/team) for the agents.',
];
const names = { titles: pageTitles(SYSTEM, RESULTS), openPage: 'this page' };

function written(runs: InlineRun[]): string {
  return runs.map((run) => {
    if (run.kind === 'link') {
      return `[${written(run.runs)}](${run.href})`;
    }
    return run.kind === 'text' || run.kind === 'code' ? run.text : 'runs' in run ? written(run.runs) : '';
  }).join('');
}

function shown(text: string, known = names): string {
  const [block] = answerBlocks(text, false).map((item: AnswerBlock) => namePages(item, known));
  return block.kind === 'paragraph' ? written(block.runs) : JSON.stringify(block);
}

test('a path the site gave reads as its page\'s title, linked', () => {
  assert.equal(shown('Look at /projects/new.'), 'Look at [New projects](/projects/new).');
  assert.equal(shown('Look at `/projects/new` today'), 'Look at [New projects](/projects/new) today');
  assert.equal(shown('Look at **/p/42**, by the sea'), 'Look at [Villa Azur](/p/42), by the sea');
  assert.equal(shown('Open [/projects/new](/projects/new)'), 'Open [New projects](/projects/new)');
  assert.equal(shown('Start on /sell/ now'), 'Start on [Sell with us](/sell) now');
});

test('a page known by its path alone, or already named in the sentence, gets general words', () => {
  assert.equal(shown('Rentals: /rentals'), 'Rentals: [this page](/rentals)');
  assert.equal(shown('Our New projects are here: /projects/new'),
    'Our New projects are here: [this page](/projects/new)');
});

test('a page the site never named becomes a link too, in a sentence, in code and as its own address', () => {
  assert.equal(shown('To add a home, open /homes/new.'), 'To add a home, open [this page](/homes/new).');
  assert.equal(shown('Open `/homes/new` first'), 'Open [this page](/homes/new) first');
  assert.equal(shown('Open [/homes/new](/homes/new)'), 'Open [this page](/homes/new)');
  assert.equal(shown('The price is 20 €. Pay on /pay'), 'The price is 20 €. Pay on [this page](/pay)');
});

test('a whole address of the site reads as its page, and one of another site stays as it is', () => {
  assert.equal(shown('Meet https://shop.test/team today'), 'Meet [Our team](https://shop.test/team) today');
  assert.equal(shown('Open https://shop.test/homes/new'), 'Open [this page](https://shop.test/homes/new)');
  assert.equal(shown('Read https://other.test/homes'), 'Read [other.test/homes](https://other.test/homes)');
  assert.equal(shown('Read //other.test/homes'), 'Read //other.test/homes');
});

// The names a site's tool gives with these pages, each by its address and its title.
const given = (pages: Record<string, string | undefined>) => ({
  titles: pageTitles('', [JSON.stringify(Object.entries(pages).map(([url, title]) => ({ title, url })))]),
  openPage: 'this page',
});

test('pages told apart by the query or the fragment of their address each read as their own title', () => {
  const books = given({
    '/product.php?id=12': 'The Hobbit', 'https://shop.test/product.php?id=15': 'Dune', '/product.php?id=18': undefined,
  });
  const at = 'https://shop.test/product.php?id=';
  assert.equal(shown(`Open ${at}15`, books), `Open [Dune](${at}15)`);
  assert.equal(shown(`Open ${at}12`, books), `Open [The Hobbit](${at}12)`);
  assert.equal(shown('Open [/product.php?id=15](/product.php?id=15)', books), 'Open [Dune](/product.php?id=15)');
  // An item with no title, one the site never gave, and the path the items share take the name of none of them.
  assert.equal(shown(`Open ${at}18`, books), `Open [this page](${at}18)`);
  assert.equal(shown(`Open ${at}21`, books), `Open [this page](${at}21)`);
  assert.equal(shown('Open /product.php', books), 'Open [this page](/product.php)');
  const guide = given({ '/guide#install': 'Set up', '/guide#prices': 'What it costs' });
  assert.equal(shown('Read https://shop.test/guide#prices', guide),
    'Read [What it costs](https://shop.test/guide#prices)');
});

test('one page keeps its title where only the site or only the answer writes a query or a fragment', () => {
  const tracked = given({ '/books/12?utm_source=chat': 'The Hobbit' });
  assert.equal(shown('Open /books/12', tracked), 'Open [The Hobbit](/books/12)');
  const plain = given({ '/books/12': 'The Hobbit', '/product.php?id=15': 'Dune' });
  for (const address of ['https://shop.test/books/12?ref=chat', 'https://shop.test/books/12#reviews']) {
    assert.equal(shown(`Open ${address}`, plain), `Open [The Hobbit](${address})`);
  }
  assert.equal(shown('Open https://shop.test/product.php?id=15#reviews', plain),
    'Open [Dune](https://shop.test/product.php?id=15#reviews)');
});

test('a price by month, a date, a file, an address of an API and a link with words stay as written', () => {
  const kept = [
    '1 200 €/month', '1 200 € /month', '$20 /mo', 'On 24/12/2026', 'and/or', 'km/h', '90 km/h', 'Edit /etc/hosts',
    'See /src/app.ts', 'Call POST /homes/new', 'Call /api/homes', 'Call /v1/books', 'Available in (US)/EU regions',
    'Choose "Yes"/No',
  ];
  for (const text of kept) {
    assert.equal(shown(text), text);
  }
  assert.equal(shown('Read [our new homes](/projects/new)'), 'Read [our new homes](/projects/new)');
  assert.equal(shown('Write on [contact](/contact)'), 'Write on [contact](/contact)');
  assert.deepEqual([...pageTitles('Send POST /orders/new or GET /v1/books. The guide is on /guide.', []).keys()],
    ['/guide']);
});

test('a slash after bold, code or closing punctuation stays text, while a path after opening punctuation links', () => {
  assert.equal(shown('The Pro plan costs **20 €**/month.'), 'The Pro plan costs 20 €/month.');
  assert.equal(shown('Works with **ChatGPT**/Claude.'), 'Works with ChatGPT/Claude.');
  assert.equal(shown('Send **POST** /orders to create one.'), 'Send POST /orders to create one.');
  assert.equal(shown('Send `POST` `/orders` now.'), 'Send POST /orders now.');
  assert.equal(shown('Born **24**/12/2026.'), 'Born 24/12/2026.');
  assert.equal(shown('Open (/projects/new) today.'), 'Open ([New projects](/projects/new)) today.');
  assert.equal(shown('Visit "/sell" now.'), 'Visit "[Sell with us](/sell)" now.');
  assert.equal(shown('In 2026 on /projects/new.'), 'In 2026 on [New projects](/projects/new).');
});

test('a path after a number and a word still links, as in See 2 FAQ /projects/new', () => {
  assert.equal(shown('See 2 FAQ /projects/new'), 'See 2 FAQ [New projects](/projects/new)');
  assert.equal(shown('Our 3 kg /rentals offer'), 'Our 3 kg [this page](/rentals) offer');
});

test('a list, a table and a quotation name their pages too', () => {
  const [list] = answerBlocks('- /projects/new', false).map((block) => namePages(block, names));
  assert.equal(list.kind === 'list' && written(list.items[0].runs), '[New projects](/projects/new)');
  const [quote] = answerBlocks('> /p/42', false).map((block) => namePages(block, names));
  assert.match(JSON.stringify(quote), /Villa Azur/);
});

test('while an answer streams, a path waits until it is whole', () => {
  assert.equal(withoutPartialPath('Look at /proj'), 'Look at ');
  assert.equal(withoutPartialPath('Look at /'), 'Look at ');
  assert.equal(withoutPartialPath('Look at **/proj'), 'Look at **');
  assert.equal(withoutPartialPath('Look at /projects/new now'), 'Look at /projects/new now');
  assert.equal(withoutPartialPath('It costs 20 €/mon'), 'It costs 20 €/mon');
  assert.equal(withoutPartialPath('It costs **20 €**/mon'), 'It costs **20 €**/mon');
  assert.equal(withoutPartialPath('Works with **ChatGPT**/Cla'), 'Works with **ChatGPT**/Cla');
  assert.equal(withoutPartialPath('Available in (US)/E'), 'Available in (US)/E');
  assert.equal(withoutPartialPath('See 2 FAQ /proj'), 'See 2 FAQ ');
});
