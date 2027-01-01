// How a module that floats over the page opens and closes: the open state, kept by the site or by the module; the
// open layer in the browser's top layer (topLayer.ts); Escape to close, which the connect window takes first while it
// is open; the page held behind the module while it covers the screen (pageLock.ts), where the browser's close
// watcher takes Back on a phone and Escape (closeRequest.ts); focus moved into the module on open, kept inside while
// the module covers the screen (useFocusTrap.ts), with the page behind it out of reach (pageBehind.ts), and moved back
// to the module's button on close. A module keeps whether it is open beside its conversation, and opens again on the
// next page where it leaves that page usable, with the focus left where the visitor has it.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useAiConnect } from '../AiConnectProvider.tsx';
import { hasCloseWatcher, useCloseRequest } from './closeRequest.ts';
import { escapeOwnedElsewhere } from './escapeOwner.ts';
import { COVERS_SCREEN, pointsByTouch, useMediaQuery } from './mediaQuery.ts';
import { isImeKey } from './inputMethod.ts';
import { usePageBehind } from './pageBehind.ts';
import { useCoveringLayer } from './pageLock.ts';
import { useFocusTrap } from './useFocusTrap.ts';
import { useTopLayer } from './topLayer.ts';
import { keepOpen, reopens } from '../savedConversation.ts';
import type { AiOverlayProps } from './types.ts';

// When a module covers the screen: the full page mode always, the panel and the popup on a phone, where
// forms.css gives them the whole screen. On a wider screen the page beside them stays usable.
export type OverlayCover = 'always' | 'phone';

export interface OverlayRefs {
  layerRef: RefObject<HTMLElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  launcherRef: RefObject<HTMLButtonElement | null>;
}

// The key a module keeps its conversation under, or null for none, and whether this page took it back.
export interface KeptOpen {
  key: string | null;
  restored: boolean;
}

function useOpenState({ open, defaultOpen = false, onOpenChange }: AiOverlayProps, key: string | null) {
  const [own, setOwn] = useState(defaultOpen);
  // `restored` marks the opening of a module the visitor left open on the page before, which the visitor did not ask
  // for on this page.
  const setOpen = useCallback((next: boolean, restored = false) => {
    setOwn(next);
    onOpenChange?.(next, { restored });
  }, [onOpenChange]);
  const shown = open ?? own;
  useKeepOpen(shown, key);
  return [shown, setOpen] as const;
}

// Keeps whether the module is open each time that changes, from the module's own button or from the site's, so the
// next page shows it as the visitor left it. The state a page starts with writes nothing, since useReopen reads there
// what the page before kept.
function useKeepOpen(open: boolean, key: string | null) {
  const kept = useRef(open);
  useEffect(() => {
    if (open === kept.current) {
      return;
    }
    kept.current = open;
    if (key) {
      keepOpen(key, open);
    }
  }, [open, key]);
}

// Opens the module again once the page took back a conversation the visitor left open, where the module leaves
// the page usable. The panel and the popup on a phone, and the full page mode anywhere, would cover the page the
// visitor just opened, so they stay closed there, the conversation kept for when the visitor opens them. It
// happens once: a rotation later leaves the module as the visitor has it. The opening is marked in `reopeningRef` for
// the next commit (useFocusOnOpen), so a site that keeps the module closed leaves no mark behind.
function useReopen({ key, restored }: KeptOpen, covers: boolean,
  setOpen: (open: boolean, restored: boolean) => void, reopeningRef: RefObject<boolean>) {
  const done = useRef(false);
  useEffect(() => {
    if (!restored || done.current) {
      return;
    }
    done.current = true;
    if (key && reopens(key, covers)) {
      reopeningRef.current = true;
      setOpen(true, true);
    }
  }, [restored, key, covers, setOpen, reopeningRef]);
}

// `watched` is true while the module holds the browser's close watcher (closeRequest.ts). The watcher then takes a
// plain Escape as its close request, in the browser's own order of layers, so a site's <dialog> opened over the
// module closes first and alone. The listener only cancels an input method's Escape there, which drops the word
// being written in the question box, so the browser sends the watcher no request for it. Without a watcher the
// listener closes the module on a plain Escape that no other layer took (escapeOwner.ts), so a site's <dialog> over
// the panel on a computer closes alone there too.
function useEscape(open: boolean, close: () => void, watched: boolean, layerRef: RefObject<HTMLElement | null>) {
  const { isPickerOpen } = useAiConnect();
  useEffect(() => {
    if (!open || isPickerOpen) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      // An input method's Escape drops the word being written in the question box.
      if (isImeKey(event)) {
        event.preventDefault();
      } else if (!watched && !escapeOwnedElsewhere(event, layerRef.current)) {
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isPickerOpen, close, watched, layerRef]);
}

// The question box takes the focus, or the module itself on a touch screen, where the box would open the keyboard
// before the visitor asks for it.
function focusModule({ layerRef, fieldRef }: Omit<OverlayRefs, 'launcherRef'>) {
  (pointsByTouch() ? layerRef.current : fieldRef.current ?? layerRef.current)?.focus();
}

// Whether the focus is on the page away from the module, on a control of the site. The focus of a layer that just
// closed is on `body` or still on its hidden control, and inside the Web Components the page sees their element.
function focusElsewhere(layer: HTMLElement | null): boolean {
  const active = document.activeElement;
  if (!layer || !active || active === document.body || layer.contains(active)) {
    return false;
  }
  const root = layer.getRootNode();
  return !(root instanceof ShadowRoot && root.host === active);
}

// On open the focus moves into the module. On close it goes back to the module's button, or, for a module the site
// opened from its own control, to the element that held it before, unless the visitor went on to another control of
// the page. A module that opens again by itself on the next page (useReopen) leaves the focus where the visitor has
// it, in the site's search or on its first link (#1605), unless it is on the module's own button, whose next press
// would close it. The effect runs after every commit, so the mark of a reopening lasts one commit, whether the
// module opened or the site kept it closed. It comes before useReopen, which sets the mark after it.
function useFocusOnOpen(open: boolean, { layerRef, fieldRef, launcherRef }: OverlayRefs,
  reopeningRef: RefObject<boolean>) {
  const wasOpen = useRef(open);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const reopened = reopeningRef.current;
    reopeningRef.current = false;
    if (open === wasOpen.current) {
      return;
    }
    wasOpen.current = open;
    if (open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!reopened || launcherRef.current?.matches(':focus')) {
        focusModule({ layerRef, fieldRef });
      }
    } else if (!focusElsewhere(layerRef.current)) {
      (launcherRef.current ?? opener.current)?.focus();
    }
  });
}

// Keeps the focus inside the module while it covers the screen, since the page behind it is hidden. A module that
// comes to cover the page with the focus still out there takes it: one open from the start, or one beside the page
// when the visitor narrows the window or turns the phone. The connect window opens over the module and keeps the
// focus while it is open.
function useFocusInside(covering: boolean, { layerRef, fieldRef }: Omit<OverlayRefs, 'launcherRef'>) {
  const { isPickerOpen } = useAiConnect();
  const holds = covering && !isPickerOpen;
  useFocusTrap(layerRef, holds);
  useEffect(() => {
    if (holds && layerRef.current?.matches(':focus-within') === false) {
      focusModule({ layerRef, fieldRef });
    }
  }, [holds, layerRef, fieldRef]);
}

export function useOverlay(props: AiOverlayProps, cover: OverlayCover, kept: KeptOpen) {
  const [open, setOpen] = useOpenState(props, kept.key);
  const layerRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const layerId = useId();
  const show = useCallback(() => setOpen(true), [setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!open), [setOpen, open]);
  const phone = useMediaQuery(COVERS_SCREEN);
  const covers = cover === 'always' || phone;
  const watched = open && covers && hasCloseWatcher();
  useEscape(open, close, watched, layerRef);
  // The page is held before the focus moves, so the position the lock gives back is the visitor's.
  useCoveringLayer(layerRef, open && covers);
  useCloseRequest(watched, close);
  useTopLayer(layerRef, open);
  const reopeningRef = useRef(false);
  useFocusOnOpen(open, { layerRef, fieldRef, launcherRef }, reopeningRef);
  useReopen(kept, covers, setOpen, reopeningRef);
  useFocusInside(open && covers, { layerRef, fieldRef });
  // After the focus moved, since an element made inert loses the focus the module gives back on close.
  usePageBehind(layerRef, open && covers);
  const layer = useMemo(() => ({ shown: open, watched }), [open, watched]);
  return { open, covers, show, close, toggle, layerRef, fieldRef, launcherRef, titleId, layerId, layer };
}
