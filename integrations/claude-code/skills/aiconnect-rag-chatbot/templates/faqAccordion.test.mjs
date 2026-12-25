// The rag-chatbot template on an FAQ accordion, where each question is a button that opens its answer. The question
// stays with its answer in the index, and a button that acts on the page or opens a menu stays out.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { htmlToText } from './collectPages.mjs';
import { buildIndex, searchIndex } from './siteIndex.mjs';

const QUESTION = 'Do you ship to Canada?';
const ANSWER = 'Orders arrive in 5 to 8 days.';
const button = (inner) => `<button type="button" aria-expanded="false" aria-controls="a1">${inner}</button>`;

test('a question written as a button that opens its answer stays above it, and a search finds it', () => {
  const items = {
    // Bootstrap, shadcn/ui and the W3C's accordion pattern.
    'a button in a heading': [`<h2>${button(QUESTION)}</h2>`, `## ${QUESTION}`],
    'a heading in a button': [button(`<h3>${QUESTION}</h3>`), `### ${QUESTION}`],
    'a button alone': [`<div>${button(`<span>${QUESTION}</span>`)}</div>`, QUESTION],
  };
  for (const [name, [question, line]] of Object.entries(items)) {
    const text = htmlToText(`<main><h1>Help</h1>${question}<div id="a1"><p>${ANSWER}</p></div></main>`);
    assert.equal(text, `# Help\n\n${line}\n\n${ANSWER}`, name);
    const [hit] = searchIndex(buildIndex([{ url: '/faq', title: 'Help', text }]), 'ship to Canada');
    assert.ok(hit?.text.includes(ANSWER), name);
  }
});

test('a button that acts on the page, opens a menu or is hidden stays out', () => {
  const buttons = [
    '<button>Add to cart</button>',
    '<h2><button>Add to cart</button></h2>',
    '<button aria-expanded="false" aria-haspopup="menu">Sort by</button>',
    '<button aria-expanded="false" hidden>Old question</button>',
    '<nav><button aria-expanded="false">Products</button></nav>',
  ];
  for (const html of buttons) {
    assert.equal(htmlToText(`<main><p>Open daily.</p>${html}</main>`), 'Open daily.', html);
  }
});
