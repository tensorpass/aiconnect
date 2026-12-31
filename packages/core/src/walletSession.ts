// What the page asks of the wallet once it connected the site: its chat, with the developer's `devId` when the site
// carries one, so the wallet can send it to the TensorPass plan with the site's origin, and its dictation for the
// account that answers, when that account has a transcription service.

import type { Dictation } from './dictation.ts';
import type { ChatRequest, ChatResponse, ProviderSession, WalletLink } from './types.ts';
import type { ChatEvent, WalletChatParams, WalletProvider } from './walletProvider.ts';

// Hands each event the wallet streams to the request's hook for it.
function chatListener(request: ChatRequest): (event: ChatEvent) => void {
  return (event) => {
    if (event.kind === 'start') {
      request.onStart?.({ providerName: event.providerName, model: event.model });
    } else {
      request.onText?.(event.delta);
    }
  };
}

// The most output tokens a chat may ask the wallet for, which answers 400 above it.
const MOST_OUTPUT_TOKENS = 64_000;

// An AI SDK may ask for its model's own limit when the site sets none, as the Vercel AI SDK's anthropic() does with
// 128,000, and the visitor's account answers with another model.
function withinWalletLimit(options: ChatRequest['options']): ChatRequest['options'] {
  return options?.maxTokens && options.maxTokens > MOST_OUTPUT_TOKENS
    ? { ...options, maxTokens: MOST_OUTPUT_TOKENS } : options;
}

// The wallet's chat on this site. `devId` goes with each chat when the site carries one, so the wallet can send it
// to the TensorPass plan with the site's origin.
export function walletSession(
  wallet: WalletProvider, link: Extract<WalletLink, { connected: true }>, devId: string | undefined,
): ProviderSession {
  return {
    providerId: 'aiwallet',
    model: link.model ?? '',
    chat: async (request) => {
      const params: WalletChatParams = {
        messages: request.messages,
        tools: request.tools,
        options: withinWalletLimit(request.options),
        ...(devId ? { devId } : {}),
      };
      return (await wallet.request('chat', params, chatListener(request), request.signal)) as ChatResponse;
    },
  };
}

// The wallet's dictation for the account that answers, when the account has a transcription service.
export function walletDictation(
  wallet: WalletProvider, link: Extract<WalletLink, { connected: true }>,
): Dictation | null {
  if (!wallet.dictate || !link.dictation || link.dictation === 'none') {
    return null;
  }
  return { mode: link.dictation, start: wallet.dictate.bind(wallet) };
}
