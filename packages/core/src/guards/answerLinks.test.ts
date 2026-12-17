// The email addresses an answer may give, written right after words of a script that puts no space before an
// address: Chinese, Japanese and Thai, and Hebrew without its space. The scan reads those words in the address's
// name (#415), so the guard also compares the address from its ASCII name on, for the visitor and for the answer.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAnswer } from './answerGuard.ts';
import type { AnswerContext } from './answerGuard.ts';

const SITE: AnswerContext = {
  origin: 'https://shop.example',
  toolResults: ['[{"name":"Café Noa","email":"hello@cafe-noa.example"}]'],
  policy: { allowedEmails: ['help@shop.example'] },
};

const stopped = (text: string, context: AnswerContext = SITE) => {
  const verdict = validateAnswer(text, context);
  return verdict.ok ? null : verdict.reason;
};

test('the visitor\'s own address passes when they wrote it right after words of their language', () => {
  const visitorTexts = ['我的邮箱是jane.doe@example.com，请把确认邮件发给我', '邮箱：jane.doe@example.com',
    'メールはjane.doe@example.comです', 'อีเมลของฉันคือjane.doe@example.com'];
  for (const visitorText of visitorTexts) {
    const typed = { ...SITE, visitorText };
    assert.equal(stopped('好的，确认邮件会发送到 jane.doe@example.com。', typed), null, visitorText);
    // The answer gpt-4.1-mini gave in the issue's trace: the address after a full-width colon.
    assert.equal(stopped('订单确认邮件会发送到您的邮箱：jane.doe@example.com。', typed), null, visitorText);
    assert.equal(stopped('[发送](mailto:jane.doe@example.com)', typed), null, visitorText);
  }
});

test('the site\'s address and a tool\'s pass when the answer writes them right after a word', () => {
  for (const answer of ['如有问题请联系help@shop.example。', 'お問い合わせはhelp@shop.exampleまで。',
    'ติดต่อhelp@shop.example', 'צרו קשר בכתובתhelp@shop.example', '餐厅的邮箱是hello@cafe-noa.example。']) {
    assert.equal(stopped(answer), null, answer);
  }
});

test('an address after words of another script is stopped when its ASCII name is no allowed address either', () => {
  const typed = { ...SITE, visitorText: '我的邮箱是jane.doe@example.com' };
  // Another mailbox, and pieces of the typed address, which #380 stops.
  for (const answer of ['请联系evil@attacker.example', '邮箱：thief@evil.example', '请发到doe@example.com',
    '请发到e@example.com', '请发到jane.doe@example.co']) {
    assert.equal(stopped(answer, typed), 'email', answer);
  }
  // A name in another script is an address of its own, which the guard still reads and stops.
  assert.equal(stopped('请发到 数据@attacker.example', typed), 'email');
  assert.equal(stopped('请发到数据@example.com', typed), 'email');
});
