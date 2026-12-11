// A conversation kept for the rest of the tab's visit: what is kept of its turns and transcript, the size it keeps
// to, how it reads back, and a tab storage that is blocked, full or holds what this format did not write.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatMessage } from '@tensorpass/aiconnect';
import type { PreparedAttachment } from '@tensorpass/aiconnect/attachments';
import {
  claimConversation, conversationKey, forgetSaved, keepOpen, keptConversation, readConversation, reopens, storedText,
  tabStorage, writeConversation,
} from './savedConversation.ts';
import type { SavedConversation } from './savedConversation.ts';
import type { ChatTurn } from './useAiChat.ts';

// A tab storage in memory, whose writes a test reads in `values`.
function mapStorage(): Storage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
  };
}

// A storage the browser refuses: every read and write throws, as a blocked or a full one does.
function refusingStorage(): Storage {
  const refuse = () => {
    throw new DOMException('The storage is full', 'QuotaExceededError');
  };
  return { length: 0, key: refuse, getItem: refuse, setItem: refuse, removeItem: refuse, clear: refuse };
}

const cover: PreparedAttachment = {
  name: 'cover.png', size: 48_000, kind: 'image', part: { type: 'image', url: 'data:image/webp;base64,UklGR' },
  bytes: 9_000,
};
const order: PreparedAttachment = {
  name: 'order.pdf', size: 120_000, kind: 'pdf', part: { type: 'file', url: 'data:application/pdf;base64,JVBE',
    name: 'order.pdf' }, bytes: 160_000, source: new Blob(['%PDF']),
};

const turn = (question: string, answer: string): ChatTurn => ({ question, answer, tools: [] });

const system: ChatMessage = { role: 'system', content: 'You answer about books.' };

function exchange(question: string, answer: string): ChatMessage[] {
  return [{ role: 'user', content: question }, { role: 'assistant', content: answer }];
}

test('a kept conversation keeps each file\'s name and size without its data, and the model reads notes instead', () => {
  const kept = keptConversation({
    turns: [{ ...turn('Is this the book?', 'It is Piranesi.'), attachments: [cover, order] }],
    transcript: [system, {
      role: 'user', content: [{ type: 'text', text: 'Is this the book?' }, cover.part, order.part],
    }, { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'cover', arguments: {} }] }, {
      role: 'tool', toolCallId: 'c1', name: 'cover', content: [{ type: 'image', url: 'data:image/png;base64,iVBO' }],
    }, { role: 'assistant', content: 'It is Piranesi.' }],
    busy: false,
    failed: false,
  });
  assert.deepEqual(kept.turns[0].attachments, [
    { name: 'cover.png', size: 48_000, kind: 'image', bytes: 9_000, part: { type: 'image', url: '' } },
    {
      name: 'order.pdf', size: 120_000, kind: 'pdf', bytes: 160_000, part: { type: 'file', url: '', name: 'order.pdf' },
    },
  ]);
  assert.deepEqual(kept.transcript[0], { role: 'user', content: [
    { type: 'text', text: 'Is this the book?' },
    { type: 'text', text: '[An image the visitor attached earlier]' },
    { type: 'text', text: '[order.pdf, a file the visitor attached earlier]' },
  ] });
  assert.equal(kept.transcript.length, 4, 'the instructions stay with the page');
  assert.doesNotMatch(JSON.stringify(kept), /base64/);
});

test('a failed last turn stays out, and an answer still streaming as the page goes is kept as stopped', () => {
  const turns = [turn('Which book first?', 'Try Piranesi.'), turn('And next?', '')];
  const failed = keptConversation({ turns, transcript: [system], busy: false, failed: true });
  assert.deepEqual(failed.turns.map(({ question }) => question), ['Which book first?']);
  const streaming = keptConversation({ turns: [turns[0], turn('And next?', 'Maybe Circe')], transcript: [system],
    busy: true, failed: false });
  assert.deepEqual(streaming.turns.map(({ answer, stopped }) => ({ answer, stopped })), [
    { answer: 'Try Piranesi.', stopped: undefined },
    { answer: 'Maybe Circe', stopped: true },
  ]);
});

test('past the limit the oldest exchanges give way, down to none, and a limit too small keeps nothing', () => {
  const long = 'x'.repeat(300);
  const conversation: SavedConversation = {
    turns: [turn('First?', long), turn('Second?', long), turn('Third?', 'Short.')],
    transcript: [...exchange('First?', long), ...exchange('Second?', long), ...exchange('Third?', 'Short.')],
    open: true,
  };
  const fitted = JSON.parse(storedText(conversation, 1_000)!) as SavedConversation;
  assert.deepEqual(fitted.turns.map(({ question }) => question), ['Second?', 'Third?']);
  assert.deepEqual(fitted.transcript.map(({ content }) => content), ['Second?', long, 'Third?', 'Short.']);
  assert.equal(fitted.open, true);
  assert.deepEqual((JSON.parse(storedText(conversation, 100)!) as SavedConversation).turns, []);
  assert.equal(storedText(conversation, 40), null);
});

test('a kept conversation reads back as it was written, and forgetting it leaves nothing', () => {
  const storage = mapStorage();
  const conversation: SavedConversation = {
    turns: [turn('Which book?', 'Try Piranesi.')], transcript: exchange('Which book?', 'Try Piranesi.'), open: false,
  };
  writeConversation('shop', conversation, storage);
  assert.deepEqual([...storage.values.keys()], ['aiconnect:chat:shop']);
  assert.deepEqual(readConversation('shop', storage), conversation);
  assert.equal(readConversation('other', storage), null);
  forgetSaved('shop', storage);
  assert.equal(storage.values.size, 0);
});

test('a conversation another format wrote, or that does not parse, is forgotten', () => {
  const storage = mapStorage();
  for (const text of ['{"format":2,"turns":[],"transcript":[],"open":false}', '{"format":1,', '[]',
    '{"format":1,"turns":[{"question":1}],"transcript":[],"open":false}']) {
    storage.setItem(conversationKey('shop'), text);
    assert.equal(readConversation('shop', storage), null, text);
    assert.equal(storage.values.size, 0, text);
  }
});

test('a storage the browser refuses, a blocked one and a server render leave the conversation to the page', () => {
  const conversation: SavedConversation = { turns: [turn('Which book?', 'Try Piranesi.')], transcript: [],
    open: false };
  assert.doesNotThrow(() => writeConversation('shop', conversation, refusingStorage()));
  assert.equal(readConversation('shop', refusingStorage()), null);
  assert.doesNotThrow(() => keepOpen('shop', true, null));
  assert.ok(globalThis.sessionStorage, 'Node has a sessionStorage of its own');
  assert.equal(tabStorage(), null, 'a server render, with no window, keeps nothing in it');
  const page = {
    get sessionStorage(): Storage {
      throw new DOMException('Storage is blocked', 'SecurityError');
    },
  };
  Object.assign(globalThis, { window: page });
  try {
    assert.equal(tabStorage(), null);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('whether the module is open is kept beside the conversation, and an empty closed one leaves nothing', () => {
  const storage = mapStorage();
  const conversation: SavedConversation = {
    turns: [turn('Which book?', 'Try Piranesi.')], transcript: exchange('Which book?', 'Try Piranesi.'), open: false,
  };
  writeConversation('shop', conversation, storage);
  keepOpen('shop', true, storage);
  assert.deepEqual(readConversation('shop', storage), { ...conversation, open: true });
  forgetSaved('shop', storage);
  keepOpen('shop', true, storage);
  assert.deepEqual(readConversation('shop', storage), { turns: [], transcript: [], open: true });
  keepOpen('shop', false, storage);
  assert.equal(storage.values.size, 0);
});

test('past the limit a stopped turn, which the transcript lacks, goes without taking another exchange with it', () => {
  const long = 'x'.repeat(300);
  const conversation: SavedConversation = {
    turns: [{ ...turn('Stopped?', long), stopped: true }, turn('Second?', long), turn('Third?', 'Short.')],
    transcript: [...exchange('Second?', long), ...exchange('Third?', 'Short.')],
    open: false,
  };
  const fitted = JSON.parse(storedText(conversation, 900)!) as SavedConversation;
  assert.deepEqual(fitted.turns.map(({ question }) => question), ['Second?', 'Third?']);
  assert.deepEqual(fitted.transcript.map(({ content }) => content), ['Second?', long, 'Third?', 'Short.']);
});

test('a write the storage refuses leaves no earlier conversation for the next page to take back', () => {
  const storage = mapStorage();
  writeConversation('shop', { turns: [turn('First?', 'One.')], transcript: exchange('First?', 'One.'), open: false },
    storage);
  const full: Storage = { ...storage, setItem: () => {
    throw new DOMException('The storage is full', 'QuotaExceededError');
  }, removeItem: storage.removeItem };
  writeConversation('shop', {
    turns: [turn('First?', 'One.'), turn('Second?', 'Two.')],
    transcript: [...exchange('First?', 'One.'), ...exchange('Second?', 'Two.')],
    open: false,
  }, full);
  assert.equal(storage.values.size, 0);
});

test('a second chat of the page under the same name is reported, and a released name is free again', (t) => {
  const errors = t.mock.method(console, 'error', () => undefined);
  const releaseFirst = claimConversation('shop');
  const releaseOther = claimConversation('help');
  assert.equal(errors.mock.callCount(), 0);
  const releaseSecond = claimConversation('shop');
  assert.equal(errors.mock.callCount(), 1);
  assert.match(String(errors.mock.calls[0].arguments[0]), /persist="shop"/);
  releaseSecond();
  releaseFirst();
  releaseOther();
  claimConversation('shop')();
  assert.equal(errors.mock.callCount(), 1);
});

test('a module opens again only when the visitor left it open and it does not cover the page', () => {
  const storage = mapStorage();
  assert.equal(reopens('shop', false, storage), false, 'nothing kept');
  keepOpen('shop', true, storage);
  assert.equal(reopens('shop', false, storage), true);
  assert.equal(reopens('shop', true, storage), false, 'a phone, or the full page mode');
  keepOpen('shop', false, storage);
  assert.equal(reopens('shop', false, storage), false);
});
