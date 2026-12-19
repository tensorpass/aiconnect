// What `useAiChat` does with the conversation every chat keeps for the rest of the tab's visit
// (savedConversation.ts): the key, read once as the chat starts; taking back what an earlier page kept once an AI
// answers the page; keeping the conversation each time an answer ends, at once each time a running answer writes into
// it (runRecord.ts), and as the page goes; and forgetting it when the page loses the AI it had. An answer that runs as
// the page goes, or as the chat leaves it, is kept as stopped with the calls and results it saved, so the next page's
// model reads what the tools did.
//
// A page forgets the conversation only once it was connected during this visit and then lost the connection, as when
// the visitor signs out of a web account or disconnects the site in the wallet. A page that has not connected yet keeps
// it, whatever it answers until then: a locked wallet answers `disconnected` until the visitor unlocks it, and an
// Android phone answers `noWallet` until the TensorPass app answers the page. New chat forgets it too.
//
// A page the browser gives back from its back/forward cache, as Back and Forward do, comes back with the memory it was
// left with, while the pages after it may have gone on with the conversation or forgotten it. The tab's record is the
// one that counts: once it changed since the page read or wrote it last, the chat starts again from the record, as a
// page that loads does, and writes nothing of its own over it. It looks as the page comes back, at a `storage` event,
// since Chrome gives the page back before the page it replaces keeps its running answer, and before each write. A
// question the visitor asked since the page came back stays after what the record holds, and its answer goes on.
//
// A chat whose tool source can resume a call (`ToolSource.resume`) takes the calls of the last answer back waiting for
// their result, for the chat to ask the source for them (chatRun.ts); any other chat gives them the interrupted result.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { createChatGuard } from '@tensorpass/aiconnect';
import type { AiConnect, ChatGuard, ChatMessage, ConnectionState, GuardPolicy } from '@tensorpass/aiconnect';
import {
  belongsTo, claimConversation, conversationKey, conversationMark, forgetSaved, goesOnFrom, keptConversation,
  readConversation, writeConversation,
} from './savedConversation.ts';
import type { ChatVariant, SavedConversation } from './savedConversation.ts';
import { PAGE_LEFT } from './chatRun.ts';
import type { RunningAnswer } from './chatRun.ts';
import type { ChatTurn } from './useAiChat.ts';

// The states of a page that lost the AI it had: no wallet and no web account, or a wallet that does not connect the
// site. They forget the conversation only after the page was connected.
const LOST = new Set<ConnectionState['status']>(['noWallet', 'disconnected']);

// What keeping a conversation reads from the hook and writes back into it.
export interface KeptChat {
  // The key the conversation is kept under, or null for a chat that keeps none, as the search bar.
  key: string | null;
  client: AiConnect;
  system: string;
  guards?: GuardPolicy;
  transcript: RefObject<ChatMessage[]>;
  // Where the messages of each turn begin in the transcript, turn by turn.
  turnStarts: RefObject<number[]>;
  // Whether the chat's tool source can resume a call that started without a result.
  resumes: boolean;
  activeGuard: RefObject<ChatGuard | null>;
  setGuard: Dispatch<SetStateAction<ChatGuard | null>>;
  setTurns: Dispatch<SetStateAction<ChatTurn[]>>;
  running: KeptRun;
  // Empties the chat and stops the answer it runs, as `reset` does, and leaves the record.
  restart: (reason: Error) => void;
}

// What the chat shows and runs: its turns as rendered and as written last, whether an answer runs, and the answer
// itself.
interface KeptRun {
  turns: ChatTurn[];
  busy: boolean;
  latestTurns: RefObject<ChatTurn[]>;
  answer: RefObject<RunningAnswer | null>;
}

// What a page the visitor left once knows of the record: its mark as the page read or wrote it last
// (`conversationMark`), how many of the chat's turns it held then, and how many the chat had as the page came back.
interface LeftPage {
  mark: string | null;
  held: number;
  given: number;
}

// What the page knows of its conversation: whether it was connected during this visit, whether this chat holds the
// conversation's key on the page, and the record, from the first time the visitor left the page on.
interface KeptProgress {
  connectedRef: RefObject<boolean>;
  ownsRef: RefObject<boolean>;
  leftRef: RefObject<LeftPage | null>;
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
// turn with its exchange. Its guard reads what the visitor wrote and what the tools returned, so the answers taken
// back draw their links.
function putBack(saved: SavedConversation, kept: KeptChat): void {
  const messages = saved.exchanges.flat();
  kept.transcript.current = [
    { role: 'system', content: kept.system }, ...messages, ...kept.transcript.current.slice(1),
  ];
  kept.turnStarts.current = [
    ...startsOf(saved.exchanges), ...kept.turnStarts.current.map((start) => start + messages.length),
  ];
  const guard = kept.activeGuard.current ?? createChatGuard(kept.guards);
  guard.remember(kept.transcript.current);
  kept.activeGuard.current = guard;
  kept.setGuard(guard);
  kept.setTurns((current) => [...saved.turns, ...current]);
}

// Keeps the conversation with the account that answers it, from the turns as written last. A running answer's turn is
// kept as a stop would leave it. A page no AI answers keeps nothing, so a conversation forgotten as the visitor
// disconnected is not written back as the page goes.
function save(key: string, kept: KeptChat): void {
  const { state } = kept.client;
  if (state.status !== 'connected') {
    return;
  }
  const open = readConversation(key)?.open ?? false;
  const turns = kept.running.latestTurns.current;
  const asKept = kept.running.answer.current?.asKept;
  const shown = asKept && turns.length > 0 ? turns.with(-1, asKept(turns.at(-1)!)) : turns;
  const conversation = keptConversation({ turns: shown, busy: asKept !== undefined, transcript: kept.transcript.current,
    starts: kept.turnStarts.current });
  writeConversation(key, { ...conversation, open, account: state.account ?? null });
}

// Takes back what an earlier page kept under `key`, when the account that answers this page answered it. A
// conversation of another account is forgotten, since its questions and its tools' results belong to that account.
function takeBack(key: string, state: Extract<ConnectionState, { status: 'connected' }>, kept: KeptChat): boolean {
  // Only the last turn continues, so a call that waits before a question of this page is interrupted.
  const saved = readConversation(key, undefined, kept.resumes && kept.running.latestTurns.current.length === 0);
  if (!saved) {
    return false;
  }
  if (!belongsTo(saved, state.account ?? null)) {
    forgetSaved(key);
    return false;
  }
  putBack(saved, kept);
  return true;
}

// Notes the record as the page just read or wrote it, with the first `held` turns of the chat, once the visitor left
// the page a first time.
function noteRecord(key: string, leftRef: KeptProgress['leftRef'], held: number, given = leftRef.current?.given): void {
  if (leftRef.current) {
    leftRef.current = { mark: conversationMark(key), held, given: Math.min(given ?? 0, held) };
  }
}

// Takes the turns another page's record replaces out of the chat: every turn the page that wrote it knew of, so only
// a question asked here that it did not read stays, with its answer running. With none, the chat starts again.
function makeWay(key: string, { mark, held, given }: LeftPage, kept: KeptChat): void {
  const { turnStarts, transcript, setTurns, running } = kept;
  const replaced = goesOnFrom(mark, key) ? held : given;
  if (running.latestTurns.current.length <= replaced) {
    kept.restart(PAGE_LEFT);
    return;
  }
  const start = turnStarts.current[replaced];
  transcript.current = [transcript.current[0], ...transcript.current.slice(start)];
  turnStarts.current = turnStarts.current.slice(replaced).map((begins) => begins - start + 1);
  setTurns((current) => current.slice(replaced));
}

// Whether the visitor asked a question on a page given back beside no conversation, or beside another account's: the
// account that answers the page keeps its own from then on. A conversation of that account is still to be taken back.
function wentOn(key: string, { client: { state }, running }: KeptChat): boolean {
  const saved = readConversation(key);
  return state.status === 'connected' && running.latestTurns.current.length > 0
    && (!saved?.turns.length || !belongsTo(saved, state.account ?? null));
}

// Takes back what an earlier page kept the first time the page connects, and forgets it when a page that was connected
// loses its AI (`LOST`). A wallet that is locked or failed, and a page that has not connected yet, keep it. Returns
// `follow`, which does so for each state, `takenBack`, the number of times the page took a conversation back, and
// `takeNewer`, which takes a record another page changed since this one was left. A page given back may not have heard
// yet of the account a later page signed in to, so it leaves the record of another account, for its next state or a
// question asked on it to settle.
function useFollowedState(key: string | null, latest: RefObject<KeptChat>, progress: KeptProgress) {
  const { connectedRef, ownsRef, leftRef } = progress;
  const [restored, setRestored] = useState(false);
  const [takenBack, setTakenBack] = useState(0);
  const follow = useCallback((state: ConnectionState) => {
    if (!key || !ownsRef.current) {
      return;
    }
    if (state.status === 'connected' && !connectedRef.current) {
      const saved = leftRef.current ? readConversation(key) : null;
      if (saved && !belongsTo(saved, state.account ?? null)) {
        return;
      }
      connectedRef.current = true;
      const { latestTurns } = latest.current.running;
      const own = latestTurns.current.length;
      const taken = takeBack(key, state, latest.current);
      setRestored(taken);
      setTakenBack((count) => count + (taken ? 1 : 0));
      const read = latestTurns.current.length - own;
      noteRecord(key, leftRef, read, read);
    } else if (connectedRef.current && LOST.has(state.status)) {
      forgetSaved(key);
      noteRecord(key, leftRef, latest.current.running.latestTurns.current.length);
    }
  }, [key, latest, connectedRef, ownsRef, leftRef]);
  const takeNewer = useCallback(() => {
    if (!key || !ownsRef.current || !leftRef.current || leftRef.current.mark === conversationMark(key)) {
      return;
    }
    makeWay(key, leftRef.current, latest.current);
    noteRecord(key, leftRef, 0);
    connectedRef.current = false;
    follow(latest.current.client.state);
  }, [key, latest, follow, connectedRef, ownsRef, leftRef]);
  return { restored, takenBack, follow, takeNewer };
}

// Claims the key for this chat of the page and follows the page's connection and its return from the browser's cache.
function useTakeBack(key: string | null, client: AiConnect, latest: RefObject<KeptChat>, progress: KeptProgress) {
  const { ownsRef } = progress;
  const { restored, takenBack, follow, takeNewer } = useFollowedState(key, latest, progress);
  useEffect(() => {
    const release = key ? claimConversation(key) : null;
    ownsRef.current = release !== null;
    if (!key || !release) {
      return undefined;
    }
    let live = true;
    void client.settledState().then((state) => live && follow(state));
    const unsubscribe = client.subscribe(follow);
    return () => {
      live = false;
      unsubscribe();
      release();
    };
  }, [client, key, follow, ownsRef]);
  useEffect(() => {
    if (!key || typeof window === 'undefined') {
      return undefined;
    }
    const written = (event: StorageEvent) => {
      if (event.key === key) {
        takeNewer();
      }
    };
    window.addEventListener('pageshow', takeNewer);
    window.addEventListener('storage', written);
    return () => {
      window.removeEventListener('pageshow', takeNewer);
      window.removeEventListener('storage', written);
    };
  }, [key, takeNewer]);
  return { restored, takenBack, takeNewer };
}

// Keeps the conversation each time an answer ends and as the page goes, once the page took back what an earlier page
// kept: the empty conversation a page opens with replaces nothing. Returns `keep`, which a running answer calls each
// time it writes into the conversation, so that write is kept at once, whether the page closes or the chat leaves it
// right after. A record another page changed is taken back first (`takeNewer`), and written with this page's question
// after it when it has one.
function useSaving(key: string | null, latest: RefObject<KeptChat>, progress: KeptProgress,
  { turns, busy, takeNewer }: KeptRun & { takeNewer: () => void }): () => void {
  const { connectedRef, ownsRef, leftRef } = progress;
  const keep = useCallback(() => {
    takeNewer();
    if (key && leftRef.current && wentOn(key, latest.current)) {
      connectedRef.current = true;
    }
    if (key && connectedRef.current && ownsRef.current) {
      save(key, latest.current);
      noteRecord(key, leftRef, latest.current.running.latestTurns.current.length);
    }
  }, [key, latest, takeNewer, connectedRef, ownsRef, leftRef]);
  useEffect(() => {
    if (!busy) {
      keep();
    }
  }, [keep, turns, busy]);
  useEffect(() => {
    if (!key || typeof window === 'undefined') {
      return undefined;
    }
    const leave = () => {
      keep();
      const { length } = latest.current.running.latestTurns.current;
      leftRef.current = { mark: conversationMark(key), held: length, given: length };
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [key, latest, keep, leftRef]);
  return keep;
}

// Keeps the conversation under the chat's key. Returns whether the page took a kept conversation back, for a module
// to open again where the visitor left it, `takenBack`, the number of times it did, `forget`, which New chat calls, and
// `keep`, which keeps it at once.
export function useKeptConversation(kept: KeptChat) {
  const { key } = kept;
  const connectedRef = useRef(false);
  const ownsRef = useRef(false);
  const latest = useRef(kept);
  const leftRef = useRef<LeftPage | null>(null);
  useEffect(() => {
    latest.current = kept;
  });
  const progress = { connectedRef, ownsRef, leftRef };
  const { restored, takenBack, takeNewer } = useTakeBack(key, kept.client, latest, progress);
  const keep = useSaving(key, latest, progress, { ...kept.running, takeNewer });
  const forget = useCallback(() => {
    if (key && ownsRef.current) {
      forgetSaved(key);
      noteRecord(key, leftRef, 0);
    }
  }, [key]);
  return { restored, takenBack, forget, keep };
}
