// Whether the browser lets this site reach the TensorPass app on the phone's loopback. Chrome asks the visitor
// the first time a page opens such a socket, with Block and Allow, and keeps the answer for the site. After
// Block, every socket to the loopback fails at once, before the app sees it, so a hand over cannot come back
// connected. The page reads the answer from the Permissions API under the name `loopback-network`
// (Local Network Access, https://wicg.github.io/local-network-access/), shipped in Chrome 145, and follows
// its `change` event, which fires when the visitor changes it in the site's settings.
// The page leaves out the older combined name `local-network-access`: Chrome's guide says a query of it crashes
// the renderer in older versions, where `try` cannot catch it
// (https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access). A browser that
// does not know `loopback-network` rejects the query, and the state stays `unknown`, as on any other failure.

// `denied` after Block, `prompt` while the browser will still ask, `granted` after Allow, and `unknown` where
// the browser does not say.
export type LocalAccess = 'granted' | 'prompt' | 'denied' | 'unknown';

const LOOPBACK_PERMISSION = 'loopback-network';
const KNOWN_STATES = new Set<string>(['granted', 'prompt', 'denied']);

// The part of the Permissions API the watch reads, injected so the tests play the browser.
export interface PermissionQuery {
  query(descriptor: { name: string }): Promise<EventTarget & { readonly state: string }>;
}

export class LocalAccessWatch {
  private current: LocalAccess = 'unknown';
  private reading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly permissions: PermissionQuery | undefined;

  constructor(permissions: PermissionQuery | undefined) {
    this.permissions = permissions;
  }

  get state(): LocalAccess {
    return this.current;
  }

  /** Calls `listener` on each change of the state, and starts reading it once. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    void this.read();
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Calls `listener` once, as soon as the browser says the site may reach the loopback, so no prompt holds the
   * page's sockets. Returns the function that stops waiting.
   */
  whenGranted(listener: () => void): () => void {
    let waiting = true;
    const check = () => {
      if (waiting && this.current === 'granted') {
        stop();
        listener();
      }
    };
    const unsubscribe = this.subscribe(check);
    const stop = () => {
      waiting = false;
      unsubscribe();
    };
    void this.read().then(check);
    return stop;
  }

  /** The state, once the browser answered the first query. */
  async read(): Promise<LocalAccess> {
    this.reading ??= this.query();
    await this.reading;
    return this.current;
  }

  private async query(): Promise<void> {
    try {
      const status = await this.permissions?.query({ name: LOOPBACK_PERMISSION });
      if (status) {
        status.addEventListener('change', () => this.update(status.state));
        this.update(status.state);
      }
    } catch {
      // The browser does not know the permission's name.
    }
  }

  private update(state: string): void {
    const next = KNOWN_STATES.has(state) ? state as LocalAccess : 'unknown';
    if (next !== this.current) {
      this.current = next;
      this.listeners.forEach((listener) => listener());
    }
  }
}
