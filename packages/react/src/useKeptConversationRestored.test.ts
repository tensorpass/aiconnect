// The conversation of a page the browser gives back from its back/forward cache (useKeptConversation.ts), read from
// `useAiChat` on the stand-ins of React (chatHook.testing.ts). The page comes back as it was left, its memory included,
// while the pages after it may have gone on with the tab's conversation, forgotten it or changed the account.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  AiConnect, ChatMessage, ChatRequest, ConnectionState, ProviderSession, ToolSource,
} from '@tensorpass/aiconnect';
import { PAGE_LEFT } from './chatRun.ts';
import { conversationKey, keepOpen } from './savedConversation.ts';
import type { ChatTurn, UseAiChatOptions } from './useAiChat.ts';
import { answer, bookSession, cells, connect, runCleanups, useAiChat as chatOnCells } from './chatHook.testing.ts';

const SYSTEM = 'You answer about books.';
const KEY = conversationKey({ variant: 'hook', system: SYSTEM });
const options: UseAiChatOptions = { system: SYSTEM };

// The tab of the page: what its sessionStorage holds, and the events the browser gives the page.
interface Tab {
  values: Map<string, string>;
  // The visitor follows a link: the browser freezes the page with its memory.
  leave: () => void;
  // Back: the browser gives the page back.
  comeBack: () => void;
  // Another page of the tab writes the conversation, which the page hears of once it is back.
  written: () => void;
}

function openTab(t: { after: (cleanup: () => void) => void }): Tab {
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
  const page = new EventTarget();
  Object.assign(globalThis, { window: Object.assign(page, { sessionStorage }) });
  t.after(() => {
    runCleanups();
    Reflect.deleteProperty(globalThis, 'window');
  });
  const tell = (type: string, fields: object) => void page.dispatchEvent(Object.assign(new Event(type), fields));
  return {
    values,
    leave: () => tell('pagehide', { persisted: true }),
    comeBack: () => tell('pageshow', { persisted: true }),
    written: () => tell('storage', { key: KEY }),
  };
}

// Lets what the chat started arrive. A test waits so while an answer runs, since the stand-ins run every cleanup
// before a render, which the running answer reads as its chat leaving the page.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Renders the hook again and runs the effects of that render.
function renderedChat(chatOptions: UseAiChatOptions = options) {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
  const chat = chatOnCells(chatOptions);
  for (const effect of cells.effects) {
    const cleanup = effect();
    if (typeof cleanup === 'function') {
      cells.cleanups.push(cleanup as () => void);
    }
  }
  return chat;
}

// What the chat draws now, with no effect or cleanup run: a running answer goes on, and nothing but the event a test
// told the page of changes the chat.
function drawnChat(chatOptions: UseAiChatOptions = options) {
  cells.cursor = 0;
  cells.effects = [];
  return chatOnCells(chatOptions);
}

// Renders the hook and lets what its effects started arrive, until the chat draws what it holds.
async function settledChat(chatOptions: UseAiChatOptions = options) {
  renderedChat(chatOptions);
  await settle();
  return renderedChat(chatOptions);
}

interface Kept {
  account: string | null;
  turns: { question: string; stopped?: boolean }[];
  exchanges: ChatMessage[][];
}

const keptOf = (tab: Tab) => JSON.parse(tab.values.get(KEY)!) as Kept;
const keptQuestions = (tab: Tab) => (tab.values.has(KEY) ? keptOf(tab).turns.map(({ question }) => question) : []);
const questionsOf = (turns: ChatTurn[]) => turns.map(({ question }) => question);
const askedIn = (request: ChatRequest) => request.messages.flatMap(({ role, content }) => (
  role === 'user' ? [content] : []));

// The next page went on with the conversation the tab keeps: it asked `question`, answered by `account`.
function nextPageAsks(tab: Tab, question: string, account: string | null = null): void {
  const kept = tab.values.has(KEY) ? keptOf(tab) : { turns: [], exchanges: [] };
  const own = { role: 'assistant', content: `Answer to ${question}` };
  tab.values.set(KEY, JSON.stringify({ format: 2, account, open: false,
    turns: [...kept.turns, { question, answer: own.content, tools: [] }],
    exchanges: [...kept.exchanges, [{ role: 'user', content: question }, own]] }));
}

// A page that asked `q1`, got its answer and was left.
async function leftPage(tab: Tab, session: ProviderSession) {
  connect(session);
  await (await settledChat()).send('q1');
  await settledChat();
  tab.leave();
}

test('a page given back takes the questions the next page asked, and its model and the tab keep them', async (t) => {
  const tab = openTab(t);
  const { session, requests } = bookSession('Piranesi.', 'Circe.');
  await leftPage(tab, session);
  nextPageAsks(tab, 'q2');
  tab.comeBack();
  const chat = await settledChat();
  assert.deepEqual(questionsOf(chat.turns), ['q1', 'q2']);
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
  await chat.send('q3');
  await settledChat();
  assert.deepEqual(askedIn(requests.at(-1)!), ['q1', 'q2', 'q3']);
  tab.leave();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
});

test('a page given back shows and keeps nothing of a conversation New chat forgot on the next page', async (t) => {
  const tab = openTab(t);
  const { session, requests } = bookSession('Piranesi.', 'Circe.');
  await leftPage(tab, session);
  tab.values.delete(KEY);
  tab.comeBack();
  const chat = await settledChat();
  assert.deepEqual(questionsOf(chat.turns), []);
  tab.leave();
  assert.deepEqual(keptQuestions(tab), []);
  tab.comeBack();
  await (await settledChat()).send('A new question');
  assert.deepEqual(askedIn(requests.at(-1)!), ['A new question']);
});

// Another session answers the page from here on.
function answersWith(session: ProviderSession): void {
  Object.assign((cells.context as { client: { state: object } }).client.state, { session });
}

// A session whose answer waits for `finish`, with the words it wrote before.
function heldSession() {
  let finish = () => {};
  const requests: ChatRequest[] = [];
  const session: ProviderSession = { providerId: 'aiwallet', model: 'm', chat: async (request) => {
    requests.push(request);
    request.onText?.('Partial');
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    return answer(request, ' and whole');
  } };
  return { session, requests, finish: () => finish() };
}

test('a page given back with the conversation as it left it goes on with the answer it runs', async (t) => {
  const tab = openTab(t);
  const { session, finish } = heldSession();
  connect(session);
  const sent = (await settledChat()).send('q1');
  await settle();
  tab.leave();
  // The next page only closed its module, which is no change of the conversation.
  keepOpen(KEY, true);
  keepOpen(KEY, false);
  tab.comeBack();
  finish();
  await sent;
  const chat = await settledChat();
  assert.deepEqual(chat.turns.map(({ question, answer: text, stopped }) => [question, text, stopped]),
    [['q1', 'Partial and whole', undefined]]);
  assert.deepEqual(keptOf(tab).turns.map(({ question, stopped }) => [question, stopped]), [['q1', undefined]]);
});

test('a page given back stops the answer it runs when the next page went on, and the late answer writes nothing',
  async (t) => {
    const tab = openTab(t);
    const { session, requests, finish } = heldSession();
    connect(session);
    const sent = (await settledChat()).send('q1');
    await settle();
    tab.leave();
    nextPageAsks(tab, 'q2');
    tab.comeBack();
    assert.equal(requests[0].signal?.aborted, true);
    assert.equal(requests[0].signal?.reason, PAGE_LEFT, 'a task the site\'s server runs goes on for the next page');
    finish();
    await sent;
    const chat = await settledChat();
    assert.deepEqual(chat.turns.map(({ question, stopped }) => [question, stopped]),
      [['q1', true], ['q2', undefined]]);
    assert.equal(chat.busy, false);
    tab.leave();
    assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
  });

test('an answer the page given back stopped marks no turn of the next page, while it settles or a new question waits '
  + 'for it', async (t) => {
  const tab = openTab(t);
  const { session, finish } = heldSession();
  connect(session);
  const sent = (await settledChat()).send('q1');
  await settle();
  tab.leave();
  nextPageAsks(tab, 'q2');
  const { turns } = keptOf(tab);
  tab.comeBack();
  tab.leave();
  assert.deepEqual(keptOf(tab).turns, turns);
  tab.comeBack();
  const next = drawnChat().send('q3');
  tab.leave();
  assert.deepEqual(keptOf(tab).turns, turns);
  finish();
  await sent;
  await settle();
  finish();
  await next;
  await settledChat();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
});

test('a page left while a new question waits for the answer it stopped keeps that answer as stopped', async (t) => {
  const tab = openTab(t);
  const { session, finish } = heldSession();
  connect(session);
  const sent = (await settledChat()).send('q1');
  await settle();
  const next = drawnChat().send('q2');
  tab.leave();
  assert.deepEqual(keptOf(tab).turns.map(({ question, stopped }) => [question, stopped]), [['q1', true]]);
  finish();
  await sent;
  await settle();
  finish();
  await next;
});

// Chrome gives a page back before it tells the page it replaces that it goes, which keeps its running answer then.
test('what the page left by Back keeps as it goes reaches the page given back before it', async (t) => {
  const tab = openTab(t);
  await leftPage(tab, bookSession('Piranesi.').session);
  tab.comeBack();
  nextPageAsks(tab, 'q2');
  tab.written();
  assert.deepEqual(questionsOf(drawnChat().turns), ['q1', 'q2'], 'the event alone brings the question');
  const chat = await settledChat();
  assert.deepEqual(questionsOf(chat.turns), ['q1', 'q2']);
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
});

test('a page given back writes nothing over what the page left by Back kept, before it hears of it', async (t) => {
  const tab = openTab(t);
  await leftPage(tab, bookSession('Piranesi.').session);
  nextPageAsks(tab, 'q2');
  tab.comeBack();
  nextPageAsks(tab, 'q3');
  const chat = await settledChat();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
  assert.deepEqual(questionsOf(chat.turns), ['q1', 'q2', 'q3']);
});

test('New chat and the module\'s own opening on a page given back are no change another page made', async (t) => {
  const tab = openTab(t);
  const { session, finish } = heldSession();
  await leftPage(tab, bookSession('Piranesi.').session);
  nextPageAsks(tab, 'q2');
  tab.comeBack();
  answersWith(session);
  (await settledChat()).reset();
  const sent = (await settledChat()).send('A new question');
  await settle();
  keepOpen(KEY, true);
  finish();
  await sent;
  const chat = await settledChat();
  assert.deepEqual(chat.turns.map(({ question, answer: text }) => [question, text]),
    [['A new question', 'Partial and whole']]);
  assert.deepEqual(keptQuestions(tab), ['A new question']);
});

test('a question asked right after New chat on a page given back is kept as the page goes again', async (t) => {
  const tab = openTab(t);
  await leftPage(tab, bookSession('Piranesi.').session);
  tab.comeBack();
  const { session, finish } = heldSession();
  answersWith(session);
  drawnChat().reset();
  const sent = drawnChat().send('A new question');
  await settle();
  tab.leave();
  assert.deepEqual(keptQuestions(tab), ['A new question']);
  finish();
  await sent;
});

// Lets a test change the state of the connected page's client, as a sign in on another page or the wallet does.
function connection() {
  const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
  const connected = client.state;
  const listeners = new Set<(state: ConnectionState) => void>();
  const subscribe = (listener: (state: ConnectionState) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  Object.assign(client, { settledState: async () => client.state, subscribe });
  return { connected, tell: (state: ConnectionState) => {
    client.state = state;
    [...listeners].forEach((listener) => listener(state));
  } };
}

test('a page given back before it hears of the account the next page signed in to keeps that account\'s conversation '
  + 'and takes it once it does', async (t) => {
  const tab = openTab(t);
  const { session, requests } = bookSession('Piranesi.', 'Circe.');
  connect(session, { account: 'openrouter' });
  const { connected, tell } = connection();
  await (await settledChat()).send('A question to OpenRouter');
  await settledChat();
  tab.leave();
  tab.values.delete(KEY);
  nextPageAsks(tab, 'A question to TensorPass', 'tensorpass');
  tab.comeBack();
  const before = await settledChat();
  assert.deepEqual(questionsOf(before.turns), [], 'neither account\'s conversation shows under the other');
  assert.deepEqual(keptQuestions(tab), ['A question to TensorPass']);
  tell({ ...connected, account: 'tensorpass' } as ConnectionState);
  const chat = await settledChat();
  assert.deepEqual(questionsOf(chat.turns), ['A question to TensorPass']);
  await chat.send('And another?');
  assert.deepEqual(askedIn(requests.at(-1)!), ['A question to TensorPass', 'And another?']);
});

test('a question asked on a page given back beside another account\'s conversation is kept as its own', async (t) => {
  const tab = openTab(t);
  const { session, requests } = bookSession('Piranesi.', 'Circe.');
  await leftPage(tab, session);
  tab.values.delete(KEY);
  nextPageAsks(tab, 'A question to TensorPass', 'tensorpass');
  tab.comeBack();
  await (await settledChat()).send('A question to the wallet');
  await settledChat();
  assert.deepEqual(askedIn(requests.at(-1)!), ['A question to the wallet']);
  assert.deepEqual([keptOf(tab).account, keptQuestions(tab)], [null, ['A question to the wallet']]);
});

for (const reopened of [false, true]) {
  test(`New chat on a page given back beside another account's conversation starts one that is kept${
    reopened ? ', the module closed and opened before the question' : ''}`, async (t) => {
    const tab = openTab(t);
    await leftPage(tab, bookSession('Piranesi.', 'Circe.').session);
    tab.values.delete(KEY);
    nextPageAsks(tab, 'A question to TensorPass', 'tensorpass');
    tab.comeBack();
    drawnChat().reset();
    if (reopened) {
      keepOpen(KEY, false);
      keepOpen(KEY, true);
    }
    await drawnChat().send('A question to the wallet');
    tab.leave();
    assert.deepEqual([keptOf(tab).account, keptQuestions(tab)], [null, ['A question to the wallet']]);
  });
}

test('a page left before its account settled keeps the history it has not taken back yet', async (t) => {
  const tab = openTab(t);
  nextPageAsks(tab, 'q1');
  connect(bookSession('Circe.').session);
  const { client } = cells.context as { client: AiConnect };
  const account = Promise.withResolvers<ConnectionState>();
  Object.assign(client, { settledState: () => account.promise });
  const chat = renderedChat();
  tab.leave();
  tab.comeBack();
  const sent = chat.send('q2');
  await settle();
  tab.leave();
  assert.deepEqual(keptQuestions(tab), ['q1']);
  account.resolve(client.state);
  await sent;
  assert.deepEqual(questionsOf(drawnChat().turns), ['q1', 'q2']);
  tab.leave();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
});

test('a page given back that loses its AI forgets the conversation and still shows it', async (t) => {
  const tab = openTab(t);
  connect(bookSession('Piranesi.').session);
  const { connected, tell } = connection();
  await (await settledChat()).send('q1');
  await settledChat();
  tab.leave();
  tab.comeBack();
  // The page it replaced kept its own question late: the sign out counts for that one too.
  nextPageAsks(tab, 'q2');
  tell({ status: 'disconnected' });
  assert.equal(tab.values.has(KEY), false);
  tell(connected);
  assert.deepEqual(questionsOf((await settledChat()).turns), ['q1'], 'the page itself forgot it, not another one');
});

test('a page given back while the wallet is locked takes the newer conversation at the unlock', async (t) => {
  const tab = openTab(t);
  connect(bookSession('Piranesi.').session);
  const { connected, tell } = connection();
  await (await settledChat()).send('q1');
  await settledChat();
  tab.leave();
  nextPageAsks(tab, 'q2');
  (cells.context as { client: { state: ConnectionState } }).client.state = { status: 'disconnected' };
  tab.comeBack();
  await settledChat();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
  tell(connected);
  const chat = await settledChat();
  assert.deepEqual(questionsOf(chat.turns), ['q1', 'q2']);
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2']);
});

test('a page given back asks its source for the call the next page left waiting, though it resumed a call before '
  + 'and the answer it stopped still settles', async (t) => {
  const tab = openTab(t);
  const leftWaiting = (question: string, id: string) => {
    nextPageAsks(tab, question);
    tab.values.set(KEY, tab.values.get(KEY)!.replace(`"content":"Answer to ${question}"`,
      `"content":"","toolCalls":[{"id":"${id}","name":"report","arguments":{}}]`));
  };
  leftWaiting('q1', 'r0');
  const asked: string[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'report', description: 'Build the report', inputSchema: {} }],
    callTool: async () => assert.fail('the tool does not run again'),
    resume: async (_name, callId) => `Report ${asked.push(callId)}`,
  };
  const shop = { system: SYSTEM, tools };
  connect(bookSession('Ready.').session);
  assert.equal((await settledChat(shop)).restored, true);
  await settle();
  const { session, finish } = heldSession();
  answersWith(session);
  void drawnChat(shop).send('q2');
  await settle();
  tab.leave();
  leftWaiting('Build the report', 'r1');
  tab.comeBack();
  drawnChat(shop);
  cells.effects.find((effect) => String(effect).includes('resumeWaitingCalls'))!();
  finish();
  await settle();
  finish();
  await settle();
  assert.deepEqual(asked, ['r0', 'r1']);
  assert.equal(drawnChat(shop).turns.at(-1)?.answer.endsWith('Partial and whole'), true);
});

test('a render with new options leaves a call the page runs after it took a conversation back alone', async (t) => {
  const tab = openTab(t);
  nextPageAsks(tab, 'q1');
  let signal: AbortSignal | undefined;
  const tools: ToolSource = {
    listTools: async () => [{ name: 'order', description: 'Order the book', inputSchema: {} }],
    callTool: (_name, _args, call) => {
      signal = call?.signal;
      return new Promise(() => {});
    },
  };
  connect({ providerId: 'aiwallet', model: 'm', chat: async () => ({ model: 'm', finishReason: 'tool_calls',
    message: { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'order', arguments: {} }] } }) });
  const shop = { system: SYSTEM, tools };
  void (await settledChat(shop)).send('q2');
  await settle();
  assert.equal(signal?.aborted, false, 'the tool runs');
  // React runs this effect again alone, since the context of a run follows the options.
  drawnChat({ ...shop });
  cells.effects.find((effect) => String(effect).includes('resumeWaitingCalls'))!();
  assert.equal(signal?.aborted, false);
});

// Another document of the tab, which read the conversation before this page came back, writes it once the visitor asked
// a new question here.
function lateWrite(tab: Tab, earlier: string): void {
  tab.values.set(KEY, earlier);
  nextPageAsks(tab, 'q2');
  tab.written();
}

// A page given back on which the visitor just asked `q3`, its answer running, with the record as it was before.
async function asksOnReturn(tab: Tab) {
  const held = heldSession();
  await leftPage(tab, bookSession('Piranesi.').session);
  const earlier = tab.values.get(KEY)!;
  tab.comeBack();
  answersWith(held.session);
  const sent = drawnChat().send('q3');
  await settle();
  return { ...held, earlier, sent };
}

test('a late write leaves the question asked since the page was given back, and its answer goes on', async (t) => {
  const tab = openTab(t);
  const { requests, finish, earlier, sent } = await asksOnReturn(tab);
  lateWrite(tab, earlier);
  assert.equal(requests[0].signal?.aborted, false);
  finish();
  await sent;
  const chat = await settledChat();
  assert.deepEqual(chat.turns.map(({ question, answer: text, stopped }) => [question, text, stopped]),
    [['q1', 'Piranesi.', undefined], ['q2', 'Answer to q2', undefined], ['q3', 'Partial and whole', undefined]]);
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
  const next = drawnChat().send('q4');
  await settle();
  assert.deepEqual(askedIn(requests.at(-1)!), ['q1', 'q2', 'q3', 'q4'], 'each question reaches the model once');
  finish();
  await next;
});

test('a late write leaves a question answered since the page was given back, which a write that read it repeats not',
  async (t) => {
    const tab = openTab(t);
    await leftPage(tab, bookSession('Piranesi.', 'Circe.').session);
    const earlier = tab.values.get(KEY)!;
    tab.comeBack();
    await drawnChat().send('q3');
    await settledChat();
    lateWrite(tab, earlier);
    await settledChat();
    assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
    nextPageAsks(tab, 'q4');
    tab.written();
    assert.deepEqual(questionsOf((await settledChat()).turns), ['q1', 'q2', 'q3', 'q4']);
    await drawnChat().send('q5');
    tab.values.set(KEY, earlier);
    tab.leave();
    assert.deepEqual(keptQuestions(tab), ['q1', 'q5'], 'the last write wins, beside the question it had not read');
  });

test('a late write of another account gives way to the question asked since the page was given back', async (t) => {
  const tab = openTab(t);
  const { requests, finish, sent } = await asksOnReturn(tab);
  tab.values.delete(KEY);
  nextPageAsks(tab, 'A question to TensorPass', 'tensorpass');
  tab.written();
  assert.equal(requests[0].signal?.aborted, false);
  finish();
  await sent;
  assert.deepEqual(questionsOf((await settledChat()).turns), ['q3']);
  assert.deepEqual([keptOf(tab).account, keptQuestions(tab)], [null, ['q3']]);
});

test('a late write that holds a waiting call neither runs it nor runs again the call this page runs', async (t) => {
  const tab = openTab(t);
  await leftPage(tab, bookSession('Piranesi.').session);
  const earlier = tab.values.get(KEY)!;
  tab.comeBack();
  const order = Promise.withResolvers<string>();
  const ran: string[] = [];
  const tools: ToolSource = {
    listTools: async () => [{ name: 'order', description: 'Order the book', inputSchema: {} }],
    callTool: (name) => {
      ran.push(name);
      return order.promise;
    },
    resume: async () => assert.fail('no call is resumed'),
  };
  let asked = 0;
  answersWith({ providerId: 'aiwallet', model: 'm', chat: async (request) => {
    asked += 1;
    return asked > 1 ? answer(request, 'Ordered.') : { model: 'm', finishReason: 'tool_calls',
      message: { role: 'assistant', content: '', toolCalls: [{ id: 'c3', name: 'order', arguments: {} }] } };
  } });
  const shop = { system: SYSTEM, tools };
  const sent = (await settledChat(shop)).send('q3');
  await settle();
  tab.values.set(KEY, earlier);
  nextPageAsks(tab, 'q2');
  tab.values.set(KEY, tab.values.get(KEY)!.replace('"content":"Answer to q2"',
    '"content":"","toolCalls":[{"id":"c2","name":"order","arguments":{}}]'));
  tab.written();
  drawnChat(shop);
  cells.effects.filter((effect) => String(effect).includes('resumeWaitingCalls')).forEach((effect) => effect());
  order.resolve('Order 12');
  await sent;
  assert.deepEqual(ran, ['order']);
  assert.equal(drawnChat(shop).turns.at(-1)?.answer, 'Ordered.');
  tab.leave();
  assert.deepEqual(keptQuestions(tab), ['q1', 'q2', 'q3']);
  assert.equal(keptOf(tab).exchanges.flat().filter(({ role }) => role === 'tool').length, 2, 'one result each');
});
