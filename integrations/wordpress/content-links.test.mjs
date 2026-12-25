// Runs the WordPress content-links PHP unit tests (WordPress functions stubbed) from npm test, and checks that a
// get_post result's links shape unlocks the booking URL and email for the answer guard, so a visitor-facing answer
// may give them as a clickable Markdown link and a bare address. tel: stays in links for the model; the guard does
// not accept it as a clickable link (answerLinks.ts), and this PR does not change the guards.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { linkAllowed, validateAnswer } from '@tensorpass/aiconnect/guards';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'scripts/test-content-links.php');

const BOOKING = 'https://calendly.com/smile-clinic/first-visit';
const EMAIL = 'hello@smile.example';

// The JSON get_post returns in its tool text when a page holds a Calendly button and contact links (#1244).
const getPostResult = JSON.stringify({
  id: 10,
  title: 'First implant visit',
  url: 'https://smile.example/first-implant-visit/',
  date: '2026-12-23',
  excerpt: 'Implants take two visits. The first visit is free.',
  content: 'Implants take two visits. The first visit is free. Book your free visit Questions? Call us or write to us.',
  links: [
    { text: 'Book your free visit', url: BOOKING },
    { text: 'Call us', url: 'tel:+15550100' },
    { text: 'write to us', url: `mailto:${EMAIL}`, email: EMAIL },
  ],
});

test('get_post content links keep booking and contact hrefs as whole fields', () => {
  const run = spawnSync('php', [script], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /All content-links assertions passed/);
});

test('a get_post links field lets the answer give the booking link and the email', () => {
  const context = { origin: 'https://smile.example', toolResults: [getPostResult] };
  const answer = `Book here: [Book your free visit](${BOOKING}). Or write to ${EMAIL}.`;
  assert.equal(validateAnswer(answer, context).ok, true, answer);
  assert.equal(linkAllowed(BOOKING, context), true);
  assert.equal(linkAllowed(`mailto:${EMAIL}`, context), true);
  // tel: stays in links for the model to speak; the answer guard does not accept it as a clickable link.
  assert.equal(linkAllowed('tel:+15550100', context), false);
  assert.equal(validateAnswer(`[Call us](tel:+15550100)`, context).ok, false);
  assert.equal(validateAnswer(`See [elsewhere](https://attacker.example/x).`, context).ok, false);
});
