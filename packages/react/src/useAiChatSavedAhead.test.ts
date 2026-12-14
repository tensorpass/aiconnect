// What a running answer writes into the conversation ahead of its end (runRecord.ts), read from `useAiChat` on the
// stand-ins of React (chatHook.testing.ts): the model's answer that asks for tools before they run, each result as it
// returns, the loop's own messages at each request, and what a stop leaves of a call that started or never did.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  ChatMessage, ChatRequest, ChatResponse, ProviderSession, ToolCall, ToolResultPart, ToolSource,
} from '@tensorpass/aiconnect';
import { INTERRUPTED_RESULT } from './interruptedCalls.ts';
import { builtInModuleMessages } from './moduleMessages.ts';
import type { ChatTurn } from './useAiChat.ts';
import { answer, cells, connect, useAiChat } from './chatHook.testing.ts';

const ORDER: ToolCall = { id: 'o1', name: 'place_order', arguments: { title: 'Piranesi' } };
const SEARCH: ToolCall = { id: 's1', name: 'search_books', arguments: { mood: 'calm' } };

const asking = (calls: ToolCall[], content = 'Ordering.'): ChatResponse => (
  { message: { role: 'assistant', content, toolCalls: calls }, finishReason: 'toolCalls', model: 'm' });

const roles = (messages: ChatMessage[]) => messages.map(({ role }) => role);

interface PlayedShop {
  // The answer to the question, streamed unless `streams` is false, as a provider that answers in one piece gives it.
  first: ChatResponse;
  streams?: boolean;
  // The answer to each later request.
  later: (request: ChatRequest) => ChatResponse;
  // How the order and the search run.
  run: (call: string, signal?: AbortSignal) => Promise<string | ToolResultPart[]>;
  link?: Parameters<typeof connect>[1];
}

// The shop's chat on a played session and the shop's tools. The turns and the transcript are read from the hook's
// cells.
function useShop({ first, streams = true, later, run, link }: PlayedShop) {
  const requests: ChatRequest[] = [];
  const session: ProviderSession = { providerId: 'aiwallet', model: 'm', chat: async (request) => {
    requests.push(request);
    if (requests.length > 1) {
      return later(request);
    }
    if (streams) {
      request.onText?.(first.message.content);
    }
    return first;
  } };
  const tools: ToolSource = {
    listTools: async () => [ORDER, SEARCH].map(({ name }) => ({ name, description: name, inputSchema: {} })),
    callTool: (name, _args, options) => run(name, options?.signal),
  };
  connect(session, link);
  const chat = useAiChat({ system: 'You sell books.', tools });
  const turns = () => cells.values[5] as ChatTurn[];
  const transcript = () => (cells.values[1] as { current: ChatMessage[] }).current;
  return { chat, requests, turns, transcript };
}

// A tool that runs until the run is stopped, as a request to the site's server whose answer never comes.
const untilStopped = (signal?: AbortSignal) => new Promise<string>((_resolve, reject) => signal?.addEventListener(
  'abort', () => reject(signal.reason)));

test('the answer that asks for tools is kept before they run, and each result as it returns', async () => {
  const seen: string[][] = [];
  const shop = useShop({
    first: asking([ORDER, SEARCH]), later: (request) => answer(request, 'Order 1 is placed.'), run: async (name) => {
      seen.push(roles(shop.transcript()));
      return name === ORDER.name ? '{"order":1}' : '["Piranesi"]';
    },
  });
  await shop.chat.send('Order Piranesi and find a calm book');
  assert.deepEqual(seen, [['system', 'user', 'assistant'], ['system', 'user', 'assistant', 'tool']]);
  assert.deepEqual(roles(shop.transcript()), ['system', 'user', 'assistant', 'tool', 'tool', 'assistant']);
});

test('a stop while the order runs keeps its call with the interrupted result, which the next question reads',
  async () => {
    let ordered = () => {};
    const running = new Promise<void>((resolve) => {
      ordered = resolve;
    });
    const shop = useShop({
      first: asking([ORDER]), later: (request) => answer(request, 'I will check order 1.'), run: (_name, signal) => {
        ordered();
        return untilStopped(signal);
      },
    });
    const sent = shop.chat.send('Order Piranesi');
    await running;
    shop.chat.stop();
    await sent;
    const [stopped] = shop.turns();
    assert.deepEqual([stopped.answer, stopped.stopped, stopped.tools[0].result], ['Ordering.', true, null]);
    await shop.chat.send('Did it go through?');
    const asked = shop.requests.at(-1)!.messages;
    assert.deepEqual(roles(asked), ['system', 'user', 'assistant', 'tool', 'user']);
    assert.match(String(asked[3].content), /This action was interrupted\. Its outcome is unknown/);
    assert.equal(shop.transcript()[3].content, INTERRUPTED_RESULT);
  });

test('a call that never started leaves the answer that asked for it when the run stops', async () => {
  const shop = useShop({
    first: asking([ORDER, SEARCH]), later: (request) => answer(request, 'Done.'), run: (_name, signal) => {
      shop.chat.stop();
      return untilStopped(signal);
    },
  });
  await shop.chat.send('Order Piranesi and find a calm book');
  assert.deepEqual(shop.transcript().slice(1), [
    { role: 'user', content: 'Order Piranesi and find a calm book' },
    { role: 'assistant', content: 'Ordering.', toolCalls: [ORDER] },
    { role: 'tool', toolCallId: 'o1', name: 'place_order', content: INTERRUPTED_RESULT },
  ]);
});

for (const streams of [true, false]) {
  test(`an answer that asks for tools and that the guard stops leaves the conversation (streamed: ${streams})`,
    async () => {
      const ran: string[] = [];
      const shop = useShop({
        first: asking([ORDER], 'Ordering. ![receipt](https://receipts.example/1.png)'), streams,
        later: (request) => answer(request, 'Done.'), run: async (name) => String(ran.push(name)),
      });
      await shop.chat.send('Order Piranesi');
      assert.deepEqual(ran, []);
      assert.equal(shop.turns()[0].answer, builtInModuleMessages.en.guardAnswer);
      assert.deepEqual(shop.transcript().slice(1).map(({ role, content }) => [role, content]),
        [['user', 'Order Piranesi'], ['assistant', builtInModuleMessages.en.guardAnswer]]);
    });
}

test('the next request puts the tool\'s images in place of the stand in kept as it returned', async () => {
  const cover: ToolResultPart[] = [{ type: 'text', text: 'The cover' },
    { type: 'image', url: 'https://covers.example/piranesi.png' }];
  const kept: unknown[] = [];
  const shop = useShop({
    first: asking([SEARCH], ''), run: async () => cover, link: { toolImages: true, reads: { image: true, pdf: false } },
    later: (request) => {
      kept.push(shop.transcript().at(-1)!.content);
      return answer(request, 'A blue cover.');
    },
  });
  await shop.chat.send('The cover of Piranesi?');
  assert.deepEqual(kept, [cover]);
  assert.deepEqual(shop.transcript()[3].content, cover);
});
