// The AI a visitor without the wallet picked, kept in the tab while they add the wallet, since a new extension reaches
// the page only once it loads again. That page then leads with the AI they picked (ConnectChoices.tsx). It still waits
// for their click, since the browser opens the wallet's window only from one.

const PICK_KEY = 'aiconnect-pick';

// The tab's own storage, or null where the browser refuses it.
function tabStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function keepPick(provider: string, storage = tabStorage()): void {
  try {
    storage?.setItem(PICK_KEY, provider);
  } catch {
    // A tab whose storage is full shows the wallet's own row first.
  }
}

/** `takePick` returns the AI an earlier page kept in the tab, or null, and removes it. */
export function takePick(storage = tabStorage()): string | null {
  const provider = storage?.getItem(PICK_KEY) ?? null;
  storage?.removeItem(PICK_KEY);
  return provider;
}

let pickOfPage: string | null | undefined;

// The pick for every view of this page: the chat and the connect window both show the rows, and React may draw each
// one twice, while the tab gives the pick once.
export function pickBeforeReload(): string | null {
  if (pickOfPage === undefined) {
    pickOfPage = takePick();
  }
  return pickOfPage;
}
