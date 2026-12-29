// The direction of the answer's lists: that of the text above them, or of their own first letter, and the same
// at every piece of a streaming answer once the list has a letter.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerBlocks } from './answerMarkdown.ts';
import { readAnswer } from './answerReading.ts';
import type { AnswerReading } from './answerReading.ts';
import { firstStrongDirection, questionDirection } from './textDirection.ts';

// The direction of the first list of the answer, as the module draws it at each length of the streaming text.
function listDirections(answer: string): ('rtl' | 'ltr' | undefined)[] {
  const directions: ('rtl' | 'ltr' | undefined)[] = [];
  for (let end = 1; end <= answer.length; end += 1) {
    const list = answerBlocks(answer.slice(0, end), true).find((block) => block.kind === 'list');
    if (list?.kind === 'list') {
      directions.push(list.dir);
    }
  }
  return directions;
}

test('a list under Hebrew text is right to left from its first piece, even when its items start in Latin', () => {
  const directions = listDirections('ספרים שקטים:\n\n1. Piranesi\n2. פירנזי\n3. Gilead');
  assert.ok(directions.length > 20);
  assert.deepEqual(new Set(directions), new Set(['rtl']));
});

test('a list under English text in a Hebrew answer stays left to right when a Hebrew item arrives', () => {
  const directions = listDirections('Three calm reads:\n\n1. Piranesi\n2. פירנזי\n3. גלעד');
  assert.deepEqual(new Set(directions), new Set(['ltr']));
});

test('a list with no text above takes its first letter, and keeps it as the next items arrive', () => {
  const directions = listDirections('1. 2024\n2. Piranesi\n3. פירנזי');
  // `1. 2024` has no letter yet, so the module's own direction holds until `P` arrives.
  const first = directions.findIndex((dir) => dir !== undefined);
  assert.deepEqual(new Set(directions.slice(0, first)), new Set([undefined]));
  assert.deepEqual(new Set(directions.slice(first)), new Set(['ltr']));
});

test('a list takes the direction of the list above it, and a quotation reads its own lines', () => {
  const [, second] = answerBlocks('ספרים:\n1. Piranesi\n- Gilead').filter((block) => block.kind === 'list');
  assert.equal(second.kind === 'list' && second.dir, 'rtl');
  const [, quote] = answerBlocks('Notes:\n\n> - פריט\n> - עוד');
  assert.equal(quote.kind === 'quote' && quote.blocks[0].kind === 'list' && quote.blocks[0].dir, 'rtl');
});

test('a right to left script above U+FFFF reads right to left, and a left to right one there stays so', () => {
  // Adlam (Fula), Mende Kikakui, Hanifi Rohingya and Yezidi, each a pair of UTF-16 code units per letter.
  const rightToLeft = ['\u{1E900}\u{1E922}\u{1E924}', '\u{1E800}\u{1E801}', '\u{10D00}\u{10D01}', '\u{10E80}\u{10E81}'];
  for (const text of rightToLeft) {
    assert.equal(firstStrongDirection(`12 ${text}`), 'rtl', text);
  }
  // Gothic, a mathematical bold letter and a CJK ideograph of plane 2.
  for (const text of ['\u{10330}', '\u{1D400}', '\u{20000}']) {
    assert.equal(firstStrongDirection(text), 'ltr', text);
  }
});

test('a list and a table under Adlam text are right to left, as the paragraph above them is', () => {
  const directions = listDirections('\u{1E900}\u{1E922}\u{1E924}:\n\n1. Piranesi\n2. Gilead');
  assert.ok(directions.length > 10);
  assert.deepEqual(new Set(directions), new Set(['rtl']));
  const [table] = answerBlocks('| \u{1E900}\u{1E922} | 12 |\n| --- | --- |\n| Piranesi | 9 |');
  assert.equal(table.kind === 'table' && table.dir, 'rtl');
});

// The direction each paragraph and heading of the answer names, or undefined where its first letter gives it.
const namedDirections = (answer: string) => answerBlocks(answer)
  .flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading' ? [block.dir] : []));

test('an Arabic or Hebrew sentence that opens with a Latin name reads right to left', () => {
  assert.deepEqual(namedDirections('Piranesi رواية قصيرة وهادئة.'), ['rtl']);
  assert.deepEqual(namedDirections('## Piranesi הוא הספר המתאים'), ['rtl']);
});

test('the Latin names of an Arabic sentence do not turn it, however many it holds', () => {
  assert.deepEqual(namedDirections('Piranesi رواية قصيرة للكاتبة Susanna Clarke'), ['rtl']);
  assert.deepEqual(namedDirections('وجدت رواية.\n\nPiranesi للكاتبة Susanna Clarke متوفرة.'), [undefined, 'rtl']);
  assert.deepEqual(namedDirections('`npm run build` يبني الحزم.'), ['rtl']);
});

test('an English sentence that quotes an Arabic word stays left to right under Arabic text too', () => {
  assert.deepEqual(namedDirections('هذه ترجمة الكلمة:\n\nThe word كتاب means book.'), [undefined, 'ltr']);
});

test('an English title that quotes an Arabic word stays left to right, though its words start with a capital', () => {
  assert.deepEqual(namedDirections('## What Does كتاب Mean?'), ['ltr']);
  assert.deepEqual(namedDirections('Here are two words.\n\n## What Is كتاب?'), [undefined, 'ltr']);
});

test('with as many words of each, a sentence takes the direction of the text above it', () => {
  const answer = 'وجدت لك رواية.\n\nThe Left Hand of Darkness متوفرة.\n\nThe Left Hand of Darkness';
  // A text in Latin letters alone keeps the direction of its first letter.
  assert.deepEqual(namedDirections(answer), [undefined, 'rtl', undefined]);
});

test('an English sentence that quotes an Arabic word stays left to right, and so does the one after it', () => {
  const answer = 'The word كتاب means book.\n\nThe word قلم means pen.';
  assert.deepEqual(namedDirections(answer), ['ltr', 'ltr']);
});

test('a number in Arabic digits does not turn an English heading or the list under it', () => {
  const [, heading, list] = answerBlocks('مرحبا.\n\n## Chapter ١٢\n\n1. Introduction\n2. Notes');
  assert.equal(heading.kind === 'heading' && heading.dir, undefined);
  assert.equal(list.kind === 'list' && list.dir, 'ltr');
});

test('a paragraph whose lines read in different directions names none, so each line keeps its own', () => {
  const answer = 'Read this first.\nمرحبا بك.\n\nHello!\nمرحبا بك في المكتبة.\n\nPiranesi رواية قصيرة.\nRead it first.';
  assert.deepEqual(namedDirections(answer), [undefined, undefined, undefined]);
});

test('a paragraph whose lines all read right to left names it, when one opens with a Latin name', () => {
  assert.deepEqual(namedDirections('Piranesi رواية قصيرة.\nGilead رواية هادئة.'), ['rtl']);
  assert.deepEqual(namedDirections('وجدت لك روايتين.\nPiranesi رواية قصيرة.'), ['rtl']);
});

test('a list under an Arabic heading that opens with a Latin name is right to left', () => {
  const directions = answerBlocks('## Piranesi هي الأنسب لك\n1. Gilead\n2. Piranesi')
    .flatMap((block) => (block.kind === 'list' ? [block.dir] : []));
  assert.deepEqual(directions, ['rtl']);
});

test('a streaming answer names the same directions as the whole answer', () => {
  const answer = 'مرحبا.\n\nPiranesi رواية.\n\nGilead by Marilynne Robinson متوفرة.\n\n'
    + '1. Piranesi جيدة.\n\nPiranesi هنا.\n\nPiranesi رواية.\nRead it first.\n\nHello!\nمرحبا بك.';
  let reading: AnswerReading | undefined;
  for (let end = 1; end <= answer.length; end += 1) {
    reading = readAnswer(answer.slice(0, end), true, reading);
    assert.deepEqual(reading.blocks, answerBlocks(answer.slice(0, end), true));
  }
});

test('a Persian, Arabic or Hebrew question that opens with a Latin name reads right to left', () => {
  assert.equal(questionDirection('AI Connect چیه و چطور روی سایتم نصبش کنم؟'), 'rtl');
  assert.equal(questionDirection('AI Wallet ما هو وكيف أثبته؟'), 'rtl');
  assert.equal(questionDirection('AI Wallet זה מה ואיך מתקינים אותו?'), 'rtl');
});

test('an English question that quotes a Persian word stays left to right, and any other keeps its first letter', () => {
  assert.equal(questionDirection('How do I add it to my site?'), 'auto');
  assert.equal(questionDirection('قیمت پلن TensorPass چنده؟'), 'auto');
  assert.equal(questionDirection('What does سلام mean?'), 'ltr');
});
