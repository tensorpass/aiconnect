import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { segmentJoiner, startBrowserSpeech, withDictatedWords } from './browserSpeech.ts';

class FakeRecognition {
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start() {
    attempts += 1;
    if (refuseStart) {
      throw new DOMException('The recognition could not start', 'InvalidStateError');
    }
    started.push(this);
  }
  stop() {}
  abort() {}
  hear(words: string) {
    this.onresult?.({ results: [{ isFinal: true, 0: { transcript: words } }] });
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}

const scope = globalThis as { SpeechRecognition?: unknown };
let started: FakeRecognition[] = [];
let attempts = 0;
let refuseStart = false;

beforeEach(() => {
  started = [];
  attempts = 0;
  refuseStart = false;
  scope.SpeechRecognition = FakeRecognition;
});

afterEach(() => {
  delete scope.SpeechRecognition;
});

function dictate(language = 'en-US') {
  const heard = { text: '', errors: [] as string[], ended: 0 };
  const speech = startBrowserSpeech(language, {
    onText: (text) => {
      heard.text = text;
    },
    onError: (code) => heard.errors.push(code),
    onEnd: () => {
      heard.ended += 1;
    },
  });
  return { heard, speech };
}

test('a recognition the browser ends after a silence listens again, so words spoken later are written', () => {
  const { heard } = dictate();
  started[0].fail('no-speech');
  assert.equal(heard.ended, 0);
  started.at(-1)!.hear('a cosy mystery');
  assert.equal(started.length, 2);
  assert.equal(heard.text, 'a cosy mystery');
});

test('the words of a recognition the browser ended stay before the next one\'s', () => {
  const { heard } = dictate();
  started[0].hear('a cosy mystery');
  started[0].onend?.();
  started[1].onend?.();
  started[2].hear(' under 300 pages');
  assert.equal(heard.text, 'a cosy mystery under 300 pages');
});

test('a recognition that was stopped or cancelled does not listen again', () => {
  for (const end of ['stop', 'cancel'] as const) {
    started = [];
    const { heard, speech } = dictate();
    speech[end]();
    started[0].onend?.();
    assert.equal(started.length, 1, end);
    assert.equal(heard.ended, 1, end);
  }
});

test('a restart the browser refuses to start ends the dictation with the words heard', () => {
  const { heard } = dictate();
  started[0].hear('a cosy mystery');
  refuseStart = true;
  started[0].onend?.();
  assert.equal(attempts, 2);
  assert.equal(heard.ended, 1);
  assert.deepEqual(heard.errors, []);
  assert.equal(heard.text, 'a cosy mystery');
});

test('an error of a recognition that took over ends the dictation with the words heard', () => {
  for (const error of ['not-allowed', 'network', 'audio-capture', 'service-not-allowed']) {
    started = [];
    const { heard } = dictate();
    started[0].hear('a cosy mystery');
    started[0].onend?.();
    started[1].fail(error);
    assert.equal(started.length, 2, error);
    assert.equal(heard.ended, 1, error);
    assert.deepEqual(heard.errors, [], error);
    assert.equal(heard.text, 'a cosy mystery', error);
  }
  // An error of the first recognition stays the dictation's own, such as a microphone the visitor refused.
  started = [];
  const { heard } = dictate();
  started[0].fail('not-allowed');
  assert.deepEqual(heard.errors, ['not-allowed']);
  assert.equal(started.length, 1);
  assert.equal(heard.ended, 1);
});

test('three restarts in a row that end with no result end the dictation, and a result starts the count again', () => {
  const { heard } = dictate();
  started[0].onend?.();
  started[1].onend?.();
  started[2].hear('a cosy mystery');
  started[2].onend?.();
  for (let restart = 0; restart < 3; restart += 1) {
    assert.equal(heard.ended, 0);
    started.at(-1)!.onend?.();
  }
  assert.equal(started.length, 6);
  assert.equal(heard.ended, 1);
  assert.equal(heard.text, 'a cosy mystery');
});

test('the words of the next recognition follow with no space in Chinese, Japanese and Thai', () => {
  const cases = [['zh-CN', '我想找', '一本书'], ['ja-JP', '本を', '探しています'], ['th-TH', 'ฉันอยาก', 'หาหนังสือ']];
  for (const [language, first, second] of cases) {
    started = [];
    const { heard } = dictate(language);
    started[0].hear(first);
    started[0].onend?.();
    started[1].hear(second);
    assert.equal(heard.text, first + second, language);
  }
  assert.equal(segmentJoiner('he-IL'), ' ');
  assert.equal(segmentJoiner('ar-EG'), ' ');
  assert.equal(segmentJoiner('fr-FR'), ' ');
});

test('dictated words join the text already in the field as the recognitions of one dictation join', () => {
  assert.equal(withDictatedWords('推荐一本', '安静的书', 'zh-CN'), '推荐一本安静的书');
  assert.equal(withDictatedWords('本を', '探しています', 'ja-JP'), '本を探しています');
  assert.equal(withDictatedWords('Recommend a ', 'quiet book', 'en-GB'), 'Recommend a quiet book');
  assert.equal(withDictatedWords('', '安静的书', 'zh-CN'), '安静的书');
});
