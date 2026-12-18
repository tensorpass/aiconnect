// One local visit. Only the SDK may execute an order. A retry always starts from a read-only search.

import { useEffect, useRef, useState } from 'react';
import { isToolError, runConversation } from '@tensorpass/aiconnect';
import type { ApprovalAnswer, ToolCall } from '@tensorpass/aiconnect';
import type { ShopCopy } from '../modules/shopCopy.ts';
import { SEARCH_BOOKS } from '../bookCatalog.ts';
import { shopTools } from '../shopTools.ts';
import type { Copy } from './copy.ts';
import { firstBook, localModel, SimulatedTimeout } from './model.ts';
import type { Action } from './model.ts';

interface Visit {
  action?: Action;
  call?: ToolCall;
  result?: string;
  answer: string;
  book?: string;
  decide?: (answer: ApprovalAnswer) => void;
  busy?: boolean;
  failure?: 'timeout' | 'unexpected';
}

export function useVisit(shop: ShopCopy, copy: Copy) {
  const [visit, setVisit] = useState<Visit>({ answer: '' });
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  function reset() {
    running.current?.abort();
    running.current = null;
    setVisit({ answer: '' });
  }

  async function send(action: Action) {
    if (running.current) {
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    const patch = (change: Partial<Visit>) => {
      if (!signal.aborted) {
        setVisit((current) => ({ ...current, ...change }));
      }
    };
    setVisit({ action, answer: '', busy: true });
    const content = action.order ? `${copy.order} ${action.order}` : shop.suggestions[action.prompt];
    try {
      await runConversation({
        session: localModel(action, copy), tools: shopTools, signal,
        messages: [{ role: 'user', content }],
        approval: {
          policy: { mode: 'ask' },
          ask: ({ call }) => new Promise((decide) => patch({ call, decide })),
          onUpdate: () => patch({ decide: undefined }),
        },
        onToolCall: (call) => patch({ call }),
        onToolResult: (call, result) => {
          if (isToolError(result)) {
            throw new Error(result);
          }
          patch({ result, book: call.name === SEARCH_BOOKS ? firstBook(result).title : undefined });
        },
        onText: (delta) => {
          if (!signal.aborted) {
            setVisit((current) => ({ ...current, answer: current.answer + delta }));
          }
        },
      });
    } catch (error) {
      patch({ failure: error instanceof SimulatedTimeout ? 'timeout' : 'unexpected' });
    } finally {
      if (running.current === controller) {
        running.current = null;
        patch({ busy: false, decide: undefined });
      }
    }
  }

  return { visit, send, reset };
}
