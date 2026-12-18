// The bookshop scripts the model only. The SDK still runs each call, asks for approval and returns the tool result.

import { isToolError } from '@tensorpass/aiconnect';
import type { ChatRequest, ProviderSession, ToolCall } from '@tensorpass/aiconnect';
import { SEARCH_BOOKS } from '../bookCatalog.ts';
import type { Book } from '../bookCatalog.ts';
import { PLACE_ORDER } from '../bookOrder.ts';
import type { BookOrder } from '../bookOrder.ts';
import type { Copy } from './copy.ts';

// Same order as the shop's three suggestions in every language.
const searches = [{ mood: 'calm' }, { mood: 'funny' }, { mood: 'adventurous', maxPages: 319 }];

export type Action = { prompt: number; order?: string; fail?: boolean };

export class SimulatedTimeout extends Error {}

export function firstBook(result: string): Book {
  const [book] = JSON.parse(result) as Book[];
  if (!book) {
    throw new Error('No matching book in the demo catalog');
  }
  return book;
}

function reply(result: string, action: Action, copy: Copy): string {
  if (action.order) {
    if (isToolError(result)) {
      return copy.skipped;
    }
    const order = JSON.parse(result) as BookOrder;
    return `${copy.done} #${order.order} · ${order.title} × ${order.copies}`;
  }
  const book = firstBook(result);
  return `${book.title} · ${book.author}\n${copy.notes[action.prompt]}`;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Each prompt starts a fresh turn. Once the tool replies, its result determines the recommendation or receipt.
export function localModel(action: Action, copy: Copy, interval = 42): ProviderSession {
  const call: ToolCall = action.order
    ? { id: 'order', name: PLACE_ORDER, arguments: { title: action.order } }
    : { id: 'search', name: SEARCH_BOOKS, arguments: searches[action.prompt] };
  return {
    providerId: 'bookshop',
    model: 'scripted',
    async chat({ messages, onText, signal }: ChatRequest) {
      signal?.throwIfAborted();
      const last = messages.at(-1);
      if (last?.role !== 'tool') {
        await wait(interval * 7);
        signal?.throwIfAborted();
        if (action.fail) {
          throw new SimulatedTimeout();
        }
        const message = { role: 'assistant' as const, content: '', toolCalls: [call] };
        return { model: 'scripted', message, finishReason: 'toolCalls' };
      }

      const content = reply(String(last.content), action, copy);
      for (const piece of content.match(/.{1,4}/gsu) ?? []) {
        await wait(interval);
        signal?.throwIfAborted();
        onText?.(piece);
      }
      return { model: 'scripted', message: { role: 'assistant', content }, finishReason: 'stop' };
    },
  };
}
