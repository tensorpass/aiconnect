// The page's side of protocol 1 of the local connection, kept for the transition to protocol 2 that the owner
// decided on 14 December 2026. The TensorPass app for Android 0.2.2 on Google Play speaks protocol 1, and phones
// take the app's update over days, so the page still takes its hello, `{ "type": "hello", "key", "version": 1 }`,
// for the wallet as it did before protocol 2: the frame key derives from the hello's key, the socket is ready at
// once and the page's first sealed frame is its first message, with no ready frame either way. That hello proves
// nothing, so the scan keeps the first port that answers it only as a fallback, and takes any later port whose app
// proves the session with a hello of protocol 2 instead. This file, the `unproven` phase of LocalChannel and the
// lines that call them are removed in the first release after 28 December 2026.

import type { LocalChannel } from './localChannel.ts';

const PROTOCOL_ONE = 1;

/** Whether a parsed hello is a hello of protocol 1. */
export function isProtocolOneHello(hello: { version?: unknown }): boolean {
  return hello.version === PROTOCOL_ONE;
}

/**
 * The first channel of the scan whose app said a hello of protocol 1, which the scan takes only when no app proves
 * itself on another port.
 */
export class ProtocolOneFallback {
  private channel: LocalChannel | null = null;

  /** Keeps the first channel offered and closes the others. */
  offer(channel: LocalChannel): void {
    if (this.channel) {
      channel.close();
      return;
    }
    this.channel = channel;
  }

  /** Closes the channel kept, once an app proved itself on another port. */
  drop(): void {
    this.channel?.close();
    this.channel = null;
  }

  /** The channel kept, taken for the wallet, or null when there is none or its socket closed during the scan. */
  take(): LocalChannel | null {
    return this.channel?.takeUnproven() ? this.channel : null;
  }
}
