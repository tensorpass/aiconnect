// A conversation a site keeps for the rest of the tab's visit, under a name it gives (`persist`): the turns the
// module shows, the transcript the model reads and whether the module was open, in the tab's sessionStorage under
// `aiconnect:chat:<name>`. A page that loads again, such as the next page of a site whose every link loads a new
// page, takes the conversation back where it stopped. The tab keeps it until it closes; New chat, signing out of a
// web account and a wallet that no longer connects the site forget it. Chats with one name share their conversation
// from page to page; the chats of one page each take their own (`claimConversation`).
//
// It keeps what the conversation needs to go on, in a size that leaves the tab's storage to the rest of the page,
// whose web account sign in waits in the same storage. The files the visitor attached and the images the tools
// returned give way to notes, since one photo would fill the storage; their chips keep their name and size. A
// turn that failed stays out, and an answer still streaming when the page left is kept as stopped. Past
// `SAVED_CONVERSATION_LIMIT` characters the oldest exchanges give way. A conversation that does not read back, or
// that another version of this format wrote, is dropped.

import { toolResultsForModel } from '@tensorpass/aiconnect';
import type { ChatMessage } from '@tensorpass/aiconnect';
import type { PreparedAttachment } from '@tensorpass/aiconnect/attachments';
import { withoutAttachments } from './transcriptBudget.ts';
import type { ChatTurn } from './useAiChat.ts';

export const CONVERSATION_FORMAT = 1;

// About 2 MB in the UTF-16 the browser stores, under half of the 5 MB a browser gives a site's sessionStorage.
export const SAVED_CONVERSATION_LIMIT = 1_000_000;

const KEY_PREFIX = 'aiconnect:chat:';

export interface SavedConversation {
  turns: ChatTurn[];
  // The messages after the instructions: the page that takes the conversation back gives its own.
  transcript: ChatMessage[];
  open: boolean;
}

interface StoredConversation extends SavedConversation {
  format: number;
}

// What a conversation holds as it runs: its turns, its transcript from the instructions on, and whether an answer
// is still streaming or the last one failed.
export interface RunningConversation {
  turns: ChatTurn[];
  transcript: ChatMessage[];
  busy: boolean;
  failed: boolean;
}

function attempt<T>(work: () => T): T | null {
  try {
    return work();
  } catch {
    return null;
  }
}

// The tab's storage, or null where there is no page, and where the browser blocks it: reading `sessionStorage`
// throws there. Read from the page's window, since Node has a `sessionStorage` of its own, which every visitor of a
// server render would share.
export function tabStorage(): Storage | null {
  return attempt(() => (globalThis as { window?: Window }).window?.sessionStorage ?? null);
}

export function conversationKey(name: string): string {
  return KEY_PREFIX + name;
}

// A file the visitor attached without its data: its chip keeps the name, the size and the kind. `source`, the PDF
// a question asked again reads, goes too.
function fileWithoutData({ name, size, kind, part, bytes }: PreparedAttachment): PreparedAttachment {
  return { name, size, kind, bytes, part: { ...part, url: '' } };
}

function turnWithoutFiles(turn: ChatTurn): ChatTurn {
  return turn.attachments ? { ...turn, attachments: turn.attachments.map(fileWithoutData) } : turn;
}

// The conversation as it is kept: the turns without a failed last one, an answer still streaming flagged as
// stopped, the files and the tools' images as notes, and the transcript without its instructions.
export function keptConversation({ turns, transcript, busy, failed }: RunningConversation):
  Omit<SavedConversation, 'open'> {
  const shown = failed ? turns.slice(0, -1) : turns;
  const ended = busy && shown.length > 0 ? shown.with(-1, { ...shown.at(-1)!, stopped: true }) : shown;
  const messages = toolResultsForModel(transcript.slice(1), false)
    .map((message) => (message.role === 'user' ? withoutAttachments(message) : message));
  return { turns: ended.map(turnWithoutFiles), transcript: messages };
}

function serialized(conversation: SavedConversation): string {
  return JSON.stringify({ format: CONVERSATION_FORMAT, ...conversation } satisfies StoredConversation);
}

// Where the exchange after the one starting at `from` starts, a question with what answered it being one exchange.
function nextExchange(transcript: ChatMessage[], from: number): number {
  const next = transcript.findIndex((message, index) => index > from && message.role === 'user');
  return next === -1 ? transcript.length : next;
}

// The question of a visitor's message as its turn shows it: the text it starts with.
function questionOf(message: ChatMessage): string {
  if (typeof message.content === 'string') {
    return message.content;
  }
  const first = message.content.find((part) => part.type === 'text');
  return first?.type === 'text' ? first.text : '';
}

// The conversation without its oldest turn, and the transcript without the exchanges before the first one a turn
// left still asks. A turn that stopped or failed has no exchange in the transcript, so dropping it drops none there,
// and the turns and the transcript lose the same questions.
function withoutOldestTurn({ turns, transcript }: Pick<SavedConversation, 'turns' | 'transcript'>) {
  const rest = turns.slice(1);
  const asked = new Set(rest.map(({ question }) => question));
  let start = 0;
  while (start < transcript.length && !asked.has(questionOf(transcript[start]))) {
    start = nextExchange(transcript, start);
  }
  return { turns: rest, transcript: transcript.slice(start) };
}

// The conversation as stored, its oldest turns dropped with their exchanges until it fits `limit`; null when it
// does not fit even empty of them.
export function storedText(conversation: SavedConversation, limit = SAVED_CONVERSATION_LIMIT): string | null {
  let kept = conversation;
  let text = serialized(kept);
  while (text.length > limit && (kept.turns.length > 0 || kept.transcript.length > 0)) {
    kept = { ...kept, ...withoutOldestTurn(kept) };
    text = serialized(kept);
  }
  return text.length > limit ? null : text;
}

export function forgetSaved(name: string, storage: Storage | null = tabStorage()): void {
  attempt(() => storage?.removeItem(conversationKey(name)));
}

// Forgets the conversation kept under `name`, as a site does when its visitor signs out of the site's own account,
// so the next person at that computer does not see the answers of the signed in account.
export function forgetConversation(name: string): void {
  forgetSaved(name);
}

const claimed = new Map<string, number>();

// Claims `name` for one chat of the page, and returns its release. Two chats of one page under one name would each
// write its own conversation over the other's, so the second one is reported in the console: chats with one name
// share their conversation from page to page, and the chats of one page each take a name of their own.
export function claimConversation(name: string): () => void {
  const count = (claimed.get(name) ?? 0) + 1;
  claimed.set(name, count);
  if (count === 2) {
    console.error(`Two chats of this page keep their conversation under persist="${name}". Give each chat of a page `
      + 'a name of its own: chats with one name share their conversation from page to page, not on one page.');
  }
  return () => {
    const left = (claimed.get(name) ?? 1) - 1;
    if (left > 0) {
      claimed.set(name, left);
    } else {
      claimed.delete(name);
    }
  };
}

const ROLES = new Set<unknown>(['user', 'assistant', 'tool']);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isTurn = (value: unknown): boolean => isRecord(value) && typeof value.question === 'string'
  && typeof value.answer === 'string' && Array.isArray(value.tools);

const isMessage = (value: unknown): boolean => isRecord(value) && ROLES.has(value.role);

function isStored(value: unknown): value is StoredConversation {
  return isRecord(value) && value.format === CONVERSATION_FORMAT && typeof value.open === 'boolean'
    && Array.isArray(value.turns) && value.turns.every(isTurn)
    && Array.isArray(value.transcript) && value.transcript.every(isMessage);
}

// The conversation kept under `name`, or null. One that does not read back is forgotten.
export function readConversation(name: string, storage: Storage | null = tabStorage()): SavedConversation | null {
  const text = attempt(() => storage?.getItem(conversationKey(name)) ?? null);
  if (!text) {
    return null;
  }
  const stored: unknown = attempt(() => JSON.parse(text));
  if (!isStored(stored)) {
    forgetSaved(name, storage);
    return null;
  }
  const { turns, transcript, open } = stored;
  return { turns, transcript, open };
}

// Keeps the conversation under `name`. An empty conversation of a closed module leaves nothing behind. A storage that
// refuses the write, as a full one does, keeps nothing either, rather than an earlier conversation the next page
// would take back without its last exchanges.
export function writeConversation(name: string, conversation: SavedConversation,
  storage: Storage | null = tabStorage()): void {
  const key = conversationKey(name);
  const empty = conversation.turns.length === 0 && conversation.transcript.length === 0;
  const text = empty && !conversation.open ? null : storedText(conversation);
  const written = text !== null && attempt(() => {
    storage?.setItem(key, text);
    return true;
  }) === true;
  if (!written) {
    attempt(() => storage?.removeItem(key));
  }
}

// Keeps whether the module is open beside the conversation kept under `name`.
export function keepOpen(name: string, open: boolean, storage: Storage | null = tabStorage()): void {
  const saved = readConversation(name, storage) ?? { turns: [], transcript: [], open: false };
  writeConversation(name, { ...saved, open }, storage);
}

// Whether a module opens again on the page that took its conversation back: the visitor left it open, and it does not
// cover that page, as the panel and the popup on a phone, and the full page mode anywhere, would.
export function reopens(name: string, covers: boolean, storage: Storage | null = tabStorage()): boolean {
  return !covers && readConversation(name, storage)?.open === true;
}
