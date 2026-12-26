// The conversation as a Markdown file: each question and answer as written, attachments by name
// only, and a turn that is not finished marked as such.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transcriptFileName, transcriptMarkdown } from './transcriptMarkdown.ts';

test('each turn keeps the question and the answer as they were written', () => {
  const file = transcriptMarkdown({
    title: 'Bookshop chat',
    turns: [
      { question: 'Which books about deserts?', answer: '**Dune** by Frank Herbert.\n\n- Dune\n- Dune Messiah' },
      { question: 'And in French?', answer: '```\nDune (1965)\n```' },
    ],
  });
  assert.equal(file, [
    '# Bookshop chat',
    '',
    '## You',
    '',
    'Which books about deserts?',
    '',
    '## Assistant',
    '',
    '**Dune** by Frank Herbert.',
    '',
    '- Dune',
    '- Dune Messiah',
    '',
    '## You',
    '',
    'And in French?',
    '',
    '## Assistant',
    '',
    '```',
    'Dune (1965)',
    '```',
    '',
  ].join('\n'));
});

test('an attachment is listed by its name alone, even a name Markdown would read as marks', () => {
  const file = transcriptMarkdown({
    title: 'Bookshop chat',
    turns: [{
      question: 'What does this order say?',
      attachments: [{ name: 'order [final] *v2*.pdf' }, { name: 'a `quoted` name.txt' }],
      answer: 'It says two books.',
    }, {
      question: '',
      attachments: [{ name: 'photo.png' }],
      answer: 'A shelf of books.',
    }],
  });
  assert.ok(file.includes('- Attached file: `order [final] *v2*.pdf`\n- Attached file: ``a `quoted` name.txt``'));
  assert.ok(file.includes('## You\n\n- Attached file: `photo.png`\n\n## Assistant'));
});

test('a turn with no finished answer says so instead of reading as complete', () => {
  const file = transcriptMarkdown({
    title: 'Bookshop chat',
    turns: [
      { question: 'One?', answer: '', failed: true },
      { question: 'Two?', answer: 'Half an ans', stopped: true },
      { question: 'Three?', answer: '' },
    ],
  });
  assert.ok(file.includes('## Assistant\n\n_(No answer — the answer failed.)_'));
  assert.ok(file.includes('Half an ans\n\n_(Answer stopped.)_'));
  assert.ok(file.includes('## Assistant\n\n_(No answer yet.)_'));

  const answering = transcriptMarkdown({
    title: 'Bookshop chat',
    turns: [{ question: 'One?', answer: 'So far' }],
    answering: true,
  });
  assert.ok(answering.includes('So far\n\n_(Still answering — this is the answer so far.)_'));

  const pending = transcriptMarkdown({
    title: 'Bookshop chat',
    turns: [],
    pendingQuestion: { text: 'Are you open on Sunday?', attachments: [{ name: 'hours.pdf' }] },
  });
  assert.ok(pending.includes('Are you open on Sunday?\n\n- Attached file: `hours.pdf`'));
  assert.ok(pending.includes('## Assistant\n\n_(Not sent yet.)_'));
});

test('special characters in a question and an answer pass through untouched', () => {
  const question = 'Is 3 < 5 & "quoted" — café ☕ שלום?';
  const answer = '| Plan | Price |\n| --- | --- |\n| A | $5 \\| $6 |\n\n'
    + '# Not a title of the file\n\n`code` and <b>html</b>';
  const file = transcriptMarkdown({ title: 'Chat\nwith a line break', turns: [{ question, answer }] });
  assert.ok(file.startsWith('# Chat with a line break\n'));
  assert.ok(file.includes(question));
  assert.ok(file.includes(answer));
  assert.ok(transcriptMarkdown({ title: '  ', turns: [] }).startsWith('# AI Connect chat\n'));
});

test('the file name carries the day it was exported', () => {
  assert.equal(transcriptFileName(new Date(2026, 0, 5)), 'aiconnect-chat-2026-01-05.md');
  assert.equal(transcriptFileName(new Date(2026, 11, 26)), 'aiconnect-chat-2026-12-26.md');
});
