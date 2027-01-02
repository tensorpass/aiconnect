// What `useAiChat` does with the conversation every chat keeps for the rest of the tab's visit
// (savedConversation.ts): the key, read once as the chat starts; taking back what an earlier page kept once an AI
// answers the page; keeping the conversation each time an answer ends, at once each time a running answer writes into
// it (runRecord.ts), and as the page goes; and forgetting it when the page loses the AI it had. An answer that runs as
// the page goes, or as the chat leaves it, is kept as stopped with the calls and results it saved, so the next page's
// model reads what the tools did.
//
// A page the browser's back/forward cache gives back, on Back or Forward, still holds the conversation as the visitor
// left it, while the pages they opened since in the tab may have kept a newer one, or forgotten it with New chat. The
// page keeps and forgets nothing from the moment it goes. Once given back, it goes on as it was when the tab still
// keeps what the page kept as it went, as after a checkout on another site. Otherwise it stops the answer it ran,
// empties the chat and takes back what the tab keeps, as a page that loads does. Kept as it was, the older
// conversation would be written over the newer one as the visitor asks there or leaves.
//
// A page forgets the conversation only once it was connected during this visit and then lost the connection, as when
// the visitor signs out of a web account or disconnects the site in the wallet. A page that has not connected yet keeps
// it, whatever it answers until then: a locked wallet answers `disconnected` until the visitor unlocks it, and an
// Android phone answers `noWallet` until the TensorPass app answers the page. New chat forgets it too.
//
// A web account's conversation is kept with its sign in, and a page another sign in answers forgets it in place of
// taking it back, whatever account it is (savedConversation.ts). A chat that still shows the turns of a sign in that
// ended keeps them for no one, since written with the next sign in they would reach that sign in's next page. Such a
// chat starts again as it sees the end of the sign in (`useSignInEnd`, useAiChat.ts), and this rule holds until then.
// The wallet that starts answering beside the account goes on with the conversation without the chat starting again,
// so the chat keeps it for the wallet at once: once the visitor signs out of the account, the wallet answers alone and
// the tab keeps the conversation for it.
//
// TensorPass's free answers, which `answeringState` names as the TensorPass account, keep their own conversation,
// marked `free`. A page they answer takes back only theirs and leaves another account's for that account to take back
// once it connects, as on the Android phone above. Once a wallet or an account connected the page during this visit,
// they keep nothing until New chat, since the turns on the page are that account's. Their end forgets nothing, so a
// sign in on that page goes on with the conversation.
//
// A conversation kept for a visitor signed in to the site's own accounts goes back to that visitor alone
// (siteVisitor.ts). While the site does not tell who is signed in, the page leaves the record as it is, shows none of
// it and keeps nothing over it, and takes it back or forgets it once the site tells. The chat starts again as its
// visitor leaves (`useConversationEnd`, useAiChat.ts), which forgets the record.
//
// A chat whose tool source can resume a call (`ToolSource.resume`) takes the calls of the last answer back waiting for
// their result, for the chat to ask the source for them (chatRun.ts); any other chat gives them the interrupted result.
// The source finds the task of a call under the id of the conversation (`conversationId`), which the chat draws as the
// conversation starts, keeps with it and takes back with it. New chat draws another one, and forgetting the
// conversation drops the tasks the tab kept under its id.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { answeringState, createChatGuard, forgetConversationTasks } from '@tensorpass/aiconnect';
import type {
  AiConnect, ChatGuard, ChatMessage, ConnectionState, ForeignAddresses, GuardPolicy,
} from '@tensorpass/aiconnect';
import {
  belongsTo, claimConversation, conversationKey, forgetSaved, keptConversation, newConversationId, readConversation,
  tabStorage, webSignInOf, writeConversation,
} from './savedConversation.ts';
import type { Answerer, ChatVariant, SavedConversation } from './savedConversation.ts';
import { PAGE_LEFT } from './chatRun.ts';
import type { RunningAnswer } from './chatRun.ts';
import { visitorClaim } from './siteVisitor.ts';
import type { SiteVisitor } from './siteVisitor.ts';
import type { ChatTurn } from './useAiChat.ts';

// The states of a page that lost the AI it had: no wallet and no web account, or a wallet that does not connect the
// site. They forget the conversation only after the page was connected.
const LOST = new Set<ConnectionState['status']>(['noWallet', 'disconnected']);

// TensorPass's free answers, as they answer a page or once they ended on it.
const FREE_ANSWERS: Answerer = { account: 'tensorpass', signInId: null, free: true };

// Who the page's conversation belongs to, or null when nothing answers the page. Free answers that ended still hold
// theirs: the last one ends them with its first bytes, before the page can keep it, and a page loaded after it shows
// the conversation above the invitation to sign in.
function answererOf(state: ConnectionState): Answerer | null {
  if (state.status === 'noWallet' && state.free?.ended) {
    return FREE_ANSWERS;
  }
  const answering = answeringState(state);
  return answering && {
    account: answering.account ?? null, signInId: answering.signInId ?? null, free: state.status !== 'connected',
  };
}

// KeptChat holds what keeping a conversation reads from the hook and writes back into it.
export interface KeptChat {
  // The key the conversation is kept under, or null for a chat that keeps none, as the search bar.
  key: string | null;
  client: AiConnect;
  system: string;
  guards?: GuardPolicy;
  foreignAddresses?: ForeignAddresses;
  // The visitor signed in to the site's own accounts.
  visitor: SiteVisitor;
  webOwner: RefObject<string | null | undefined>;
  transcript: RefObject<ChatMessage[]>;
  // Where the messages of each turn begin in the transcript, turn by turn.
  turnStarts: RefObject<number[]>;
  // Whether the chat's tool source can resume a call that started without a result.
  resumes: boolean;
  activeGuard: RefObject<ChatGuard | null>;
  setGuard: Dispatch<SetStateAction<ChatGuard | null>>;
  setTurns: Dispatch<SetStateAction<ChatTurn[]>>;
  // `restart` empties the chat on the page and stops its running answer with `reason`. It leaves the conversation the
  // tab keeps as it is.
  restart: (reason: unknown) => void;
  running: KeptRun;
}

// What the chat shows and runs: its turns as rendered and as written last, whether an answer runs, and the answer
// itself, with whether the last one failed with an error a browser's cancellation as the page goes gives
// (chatRun.ts).
interface KeptRun {
  turns: ChatTurn[];
  busy: boolean;
  latestTurns: RefObject<ChatTurn[]>;
  answer: RefObject<RunningAnswer | null>;
  cancelledFailure: RefObject<boolean>;
}

// What answered the page during this visit, once it took back what it may: `free` for the free answers alone,
// `linked` once a wallet or an account connected it, which New chat turns to `free` on a page none connects any more.
type Answered = 'none' | 'free' | 'linked';

// KeptProgress holds what the page knows of its conversation. `answeredRef` holds what answered it. `ownsRef` says
// whether this chat holds the conversation's key on the page, which it holds no more once the page went, until the
// back/forward cache gives the page back. `conversationRef` holds the conversation's id, null until the chat draws or
// takes back one. `keptForRef` holds the sign in the conversation was kept for last, undefined before the chat kept
// any. `wentRef` holds the text the tab kept under the key as the page went, null when it kept none.
interface KeptProgress {
  answeredRef: RefObject<Answered>;
  ownsRef: RefObject<boolean>;
  conversationRef: RefObject<string | null>;
  keptForRef: RefObject<string | null | undefined>;
  wentRef: RefObject<string | null>;
}

// storedUnder returns the text the tab keeps under `key`, or null when it keeps none or the browser blocks its storage.
function storedUnder(key: string): string | null {
  return tabStorage()?.getItem(key) ?? null;
}

// The key the chat keeps its conversation under, read once as the chat starts, as its instructions are: a chat whose
// key changed would write one conversation under another's key. A null variant keeps none.
export function useConversationKey(variant: ChatVariant | null, system: string): string | null {
  const [key] = useState(() => (variant ? conversationKey({ variant, system }) : null));
  return key;
}

// Where each of `exchanges` begins in a transcript that holds them after its instructions.
function startsOf(exchanges: ChatMessage[][]): number[] {
  let start = 1;
  return exchanges.map((exchange) => {
    const begins = start;
    start += exchange.length;
    return begins;
  });
}

// Puts a kept conversation back, before any question this page already sent, under this page's instructions, each
// turn with its exchange, and goes on under its id. Its guard reads what the visitor wrote and what the tools
// returned, so the answers taken back draw their links.
function putBack(saved: SavedConversation, kept: KeptChat, conversationRef: RefObject<string | null>): void {
  if (saved.account === null && saved.turns.length > 0) {
    kept.webOwner.current = saved.handedFrom;
  }
  conversationRef.current = saved.conversationId ?? conversationRef.current;
  const messages = saved.exchanges.flat();
  kept.transcript.current = [
    { role: 'system', content: kept.system }, ...messages, ...kept.transcript.current.slice(1),
  ];
  kept.turnStarts.current = [
    ...startsOf(saved.exchanges), ...kept.turnStarts.current.map((start) => start + messages.length),
  ];
  const guard = kept.activeGuard.current ?? createChatGuard(kept.guards, { foreignAddresses: kept.foreignAddresses });
  guard.remember(kept.transcript.current);
  kept.activeGuard.current = guard;
  kept.setGuard(guard);
  kept.setTurns((current) => [...saved.turns, ...current]);
}

// Keeps the conversation with the account that answers it and that account's sign in, from the turns as written last.
// A running answer's turn is kept as a stop would leave it. A page no AI answers keeps nothing, so a conversation
// forgotten as the visitor disconnected is not written back as the page goes. Neither do the free answers once an
// account connected the page: the turns it shows are that account's. Returns who it kept the conversation for, or null
// when it kept nothing.
interface SaveCall {
  answered: Answered;
  conversationId: string;
  // Whether the page is going: the answer it was streaming, and the one whose request the browser cancelled as it
  // unloaded, are kept as stopped, so the page that shows the chat next keeps the question. A failure the page leaving
  // does not explain is not one of them (`cancelledFailure`), and its turn stays out as on a page that stays.
  left?: boolean;
}

function save(key: string, kept: KeptChat, { answered, conversationId, left = false }: SaveCall): Answerer | null {
  const answering = answererOf(kept.client.state);
  if (!answering || (answering.free && answered === 'linked')) {
    return null;
  }
  const open = readConversation(key)?.open ?? false;
  const turns = kept.running.latestTurns.current;
  const running = kept.running.answer.current;
  const asKept = running?.asKept;
  const shown = asKept && turns.length > 0 ? turns.with(-1, asKept(turns.at(-1)!)) : turns;
  const conversation = keptConversation({ turns: shown, busy: running !== null, transcript: kept.transcript.current,
    starts: kept.turnStarts.current }, { left, cancelled: kept.running.cancelledFailure.current });
  const { account, signInId, free } = answering;
  writeConversation(key,
    { ...conversation, open, account, ...(signInId && { signInId }), ...(free && { free }), conversationId,
      ...(account === null && { handedFrom: kept.webOwner.current }),
      ...(kept.visitor && { visitor: kept.visitor }) });
  return answering;
}

// Whether the conversation on the page, last kept for the web sign in `keptFor`, belongs to a sign in the page lost:
// `state` shows no web account signed in, or another sign in. A state that does not tell the sign in, as while the
// wallet answers beside the account, leaves the conversation to the source that answers.
function signInLeft(keptFor: string | null | undefined, state: ConnectionState): boolean {
  const current = webSignInOf(state);
  return typeof keptFor === 'string' && current !== undefined && current !== keptFor;
}

// Whether the chat shows turns kept for a sign in the page lost, which it keeps no more.
function leftBehind(kept: KeptChat, keptFor: string | null | undefined): boolean {
  return kept.running.latestTurns.current.length > 0 && signInLeft(keptFor, kept.client.state);
}

// Takes back what an earlier page kept under `key`, when the account that answers this page may go on with it. A
// conversation of another account, or of another sign in, is forgotten, since its questions and its tools' results
// belong to that sign in, and so is one of another visitor of the site. The free answers leave another account's
// instead, for its account to take back once it connects, and get null, as does a page whose site does not tell yet
// who is signed in. The calls of its last answer wait for the tool source only on a page that asked nothing yet. A
// question the page already sent comes after them, and resuming them would stop its answer and write into its turn, so
// they get the interrupted result within their own exchange.
function takeBack(key: string, answering: Answerer, kept: KeptChat, conversationRef: RefObject<string | null>):
  boolean | null {
  const asked = kept.turnStarts.current.length > 0;
  // Once the free answers ended, no model reads the result of a waiting call, so the call reads as interrupted.
  const resumes = kept.resumes && !asked && answeringState(kept.client.state) !== null;
  const saved = readConversation(key, undefined, resumes);
  if (!saved) {
    return false;
  }
  const claim = visitorClaim(saved.visitor, kept.visitor);
  const answered = belongsTo(saved, answering);
  if (claim === 'wait' || (claim === 'take' && !answered && answering.free)) {
    return null;
  }
  if (claim === 'forget' || !answered) {
    forgetSaved(key);
    return false;
  }
  putBack(saved, kept, conversationRef);
  return true;
}

// useTakeBack claims the key for this chat of the page, takes back what an earlier page kept the first time the page
// connects, and forgets it when a page that was connected loses its AI (`LOST`). A wallet that is locked or failed, a
// page that has not connected yet, and the end of the free answers keep it. The chat reads a visitor the site tells
// later at that moment. A page the back/forward cache gives back goes on as it was or takes back what the tab keeps,
// as the header says. The client reads its state again before the chat does (webAccountSource.ts of the core), and
// the client's listeners may run on the older conversation meanwhile. They keep and forget nothing, since the page
// went (`useSaving`), and the chat then reads the client's state again as its own.
function useTakeBack({ key, client, visitor }: KeptChat, latest: RefObject<KeptChat>,
  { answeredRef, ownsRef, conversationRef, keptForRef, wentRef }: KeptProgress) {
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const release = key ? claimConversation(key) : null;
    ownsRef.current = release !== null;
    if (!key || !release) {
      return undefined;
    }
    let live = true;
    const follow = (state: ConnectionState) => {
      const answering = answererOf(state);
      if (answering && answeredRef.current === 'none') {
        const taken = takeBack(key, answering, latest.current, conversationRef);
        if (taken !== null) {
          answeredRef.current = answering.free ? 'free' : 'linked';
          setRestored(taken);
        }
      } else if (state.status === 'connected') {
        answeredRef.current = 'linked';
      } else if (answeredRef.current === 'linked' && LOST.has(state.status) && ownsRef.current) {
        forgetSaved(key);
      }
    };
    const givenBack = (event: PageTransitionEvent) => {
      if (!event.persisted || ownsRef.current) {
        return;
      }
      ownsRef.current = true;
      if (storedUnder(key) !== wentRef.current) {
        latest.current.restart(PAGE_LEFT);
        answeredRef.current = 'none';
        conversationRef.current = null;
        keptForRef.current = undefined;
      }
      follow(client.state);
    };
    const page = typeof window === 'undefined' ? null : window;
    void client.settledState().then((state) => live && follow(state));
    const unsubscribe = client.subscribe(follow);
    page?.addEventListener('pageshow', givenBack);
    return () => {
      live = false;
      unsubscribe();
      page?.removeEventListener('pageshow', givenBack);
      release();
    };
  }, [client, key, visitor, latest, answeredRef, ownsRef, conversationRef, keptForRef, wentRef]);
  return restored;
}

// useSaving keeps the conversation each time an answer ends and as the page goes, once the page took back what an
// earlier page kept: the empty conversation a page opens with replaces nothing. The chat stops keeping the turns it
// kept for a sign in the page lost (`signInLeft`). A visitor who signs in to the site has the conversation kept as
// theirs at once. The hook returns `keep`, which a running answer calls each time it writes into the conversation, so
// that write is kept at once, whether the page closes or the chat leaves it right after.
function useSaving({ key, visitor, running: { turns, busy } }: KeptChat, latest: RefObject<KeptChat>,
  { answeredRef, ownsRef, conversationRef, keptForRef, wentRef }: KeptProgress) {
  const keep = useCallback((left = false) => {
    if (!key || answeredRef.current === 'none' || !ownsRef.current || leftBehind(latest.current, keptForRef.current)) {
      return;
    }
    const answering = save(key, latest.current, { answered: answeredRef.current, left,
      conversationId: conversationRef.current ??= newConversationId() });
    if (answering) {
      keptForRef.current = answering.signInId;
    }
  }, [key, latest, answeredRef, ownsRef, conversationRef, keptForRef]);
  useEffect(() => {
    if (!busy) {
      keep();
    }
  }, [keep, turns, busy, visitor]);
  useEffect(() => {
    if (!key || typeof window === 'undefined') {
      return undefined;
    }
    // The page is going: the answer it was streaming, and the one whose request the browser cancelled as it unloaded,
    // are kept as stopped, so the page that shows the chat next keeps the question. From then on the conversation
    // belongs to the pages that follow in the tab, until the back/forward cache gives this one back (`useTakeBack`).
    const leave = () => {
      keep(true);
      ownsRef.current = false;
      wentRef.current = storedUnder(key);
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [key, keep, ownsRef, wentRef]);
  return keep;
}

// Keeps the conversation at once (`keep`) for the source that goes on with it as the wallet starts answering beside
// the account, or as the visitor picks the account back. `keptForRef` holds the sign in it was kept for last. A
// conversation still kept for the sign in that answered before would be kept no more once the visitor signs out of
// that account beside the wallet (`signInLeft`).
function useKeptForSource(key: string | null, client: AiConnect, keep: () => void,
  keptForRef: RefObject<string | null | undefined>): void {
  useEffect(() => {
    if (!key) {
      return undefined;
    }
    return client.subscribe((state) => {
      if (state.status === 'connected' && state.otherSource && (state.signInId ?? null) !== keptForRef.current) {
        keep();
      }
    });
  }, [key, client, keep, keptForRef]);
}

// Keeps the conversation under the chat's key. Returns whether the page took a kept conversation back, for a module
// to open again where the visitor left it, `forget`, which New chat calls, `keep`, which keeps it at once, and
// `conversationId`, which gives the id the chat's runs pass to the tool source, or undefined for a chat that keeps no
// conversation, whose calls the source records no task for.
export function useKeptConversation(kept: KeptChat): {
  restored: boolean; forget: () => void; keep: () => void; conversationId: () => string | undefined;
} {
  const { key } = kept;
  const answeredRef = useRef<Answered>('none');
  const ownsRef = useRef(false);
  const latest = useRef(kept);
  const conversationRef = useRef<string | null>(null);
  const keptForRef = useRef<string | null | undefined>(undefined);
  const wentRef = useRef<string | null>(null);
  useEffect(() => {
    latest.current = kept;
  });
  const progress = { answeredRef, ownsRef, conversationRef, keptForRef, wentRef };
  const restored = useTakeBack(kept, latest, progress);
  const keep = useSaving(kept, latest, progress);
  useKeptForSource(key, kept.client, keep, keptForRef);
  const conversationId = useCallback(
    () => (key && ownsRef.current ? conversationRef.current ??= newConversationId() : undefined), [key]);
  const forget = useCallback(() => {
    // The new conversation is the free answers' own, unless an account answers the page now.
    if (answeredRef.current === 'linked' && latest.current.client.state.status !== 'connected') {
      answeredRef.current = 'free';
    }
    // It belongs to whoever answers it from now on, under an id of its own.
    keptForRef.current = undefined;
    if (key && ownsRef.current) {
      forgetSaved(key);
      if (conversationRef.current) {
        forgetConversationTasks(conversationRef.current);
      }
    }
    conversationRef.current = null;
  }, [key, keptForRef]);
  return { restored, forget, keep, conversationId };
}
