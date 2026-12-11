// How a module that floats over the page opens and closes: the open state, kept by the site or by
// the module; Escape to close, which the connect window takes first while it is open; the page held
// behind the module while it covers the screen (pageLock.ts), where Back on a phone closes the module
// too (closeRequest.ts); focus moved into the module on open and back to the module's button on close.
// useFocusTrap.ts keeps the focus inside the full page mode while it is open.

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useAiConnect } from '../AiConnectProvider.tsx';
import { useCloseRequest } from './closeRequest.ts';
import { COVERS_SCREEN, pointsByTouch, useMediaQuery } from './mediaQuery.ts';
import { isImeKey } from './inputMethod.ts';
import { useCoveringLayer } from './pageLock.ts';
import type { AiOverlayProps } from './types.ts';

// When a module covers the screen: the full page mode always, the panel and the popup on a phone, where
// forms.css gives them the whole screen. On a wider screen the page beside them stays usable.
export type OverlayCover = 'always' | 'phone';

export interface OverlayRefs {
  layerRef: RefObject<HTMLElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  launcherRef: RefObject<HTMLButtonElement | null>;
}

function useOpenState({ open, defaultOpen = false, onOpenChange }: AiOverlayProps) {
  const [own, setOwn] = useState(defaultOpen);
  const setOpen = useCallback((next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  }, [onOpenChange]);
  return [open ?? own, setOpen] as const;
}

// `watched` is true while the module holds a close watcher. The module answers Escape here, so it cancels
// the key then, and the browser sends the watcher no close request for it: a plain Escape closes the module
// once, and an input method's Escape closes nothing.
function useEscape(open: boolean, close: () => void, watched: boolean) {
  const { isPickerOpen } = useAiConnect();
  useEffect(() => {
    if (!open || isPickerOpen) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      if (watched) {
        event.preventDefault();
      }
      // An input method's Escape drops the word being written in the question box.
      if (!isImeKey(event)) {
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isPickerOpen, close, watched]);
}

// On open the focus moves to the question box, or to the module itself on a touch screen, where the
// box would open the keyboard before the visitor asks for it. On close it goes back to the module's
// button, or, for a module the site opened from its own control, to the element that held it before.
function useFocusOnOpen(open: boolean, { layerRef, fieldRef, launcherRef }: OverlayRefs) {
  const wasOpen = useRef(open);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open === wasOpen.current) {
      return;
    }
    wasOpen.current = open;
    if (open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      (pointsByTouch() ? layerRef.current : fieldRef.current ?? layerRef.current)?.focus();
    } else {
      (launcherRef.current ?? opener.current)?.focus();
    }
  }, [open, layerRef, fieldRef, launcherRef]);
}

export function useOverlay(props: AiOverlayProps, cover: OverlayCover) {
  const [open, setOpen] = useOpenState(props);
  const layerRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const layerId = useId();
  const show = useCallback(() => setOpen(true), [setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!open), [setOpen, open]);
  const phone = useMediaQuery(COVERS_SCREEN);
  const covers = open && (cover === 'always' || phone);
  useEscape(open, close, covers);
  // The page is held before the focus moves, so the position the lock gives back is the visitor's.
  useCoveringLayer(layerRef, covers);
  useCloseRequest(covers, close);
  useFocusOnOpen(open, { layerRef, fieldRef, launcherRef });
  return { open, show, close, toggle, layerRef, fieldRef, launcherRef, titleId, layerId };
}
