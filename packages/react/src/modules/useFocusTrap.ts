// Keeps the Tab key inside a layer while it is open, such as a chat that covers the screen, the lightbox of a
// question's images or the connect window: Tab on the last control goes to the first, and Shift and Tab on the
// first goes to the last. A layer that took the focus itself on open, as the connect window's card does, sends
// Shift and Tab to its last control too, where the browser would leave the layer.

import { useEffect } from 'react';
import type { RefObject } from 'react';

// The controls Tab reaches, which useFocusReturn.ts also reads.
export const FOCUSABLE = 'a[href], button:not([disabled]):not([tabindex="-1"]), textarea, '
  + 'input:not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

// The element with focus, read from the node's own root so it works inside a shadow root too.
export function activeElement(node: Node): Element | null {
  return (node.getRootNode() as Document | ShadowRoot).activeElement;
}

export function useFocusTrap(layerRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const layer = layerRef.current;
    if (!enabled || !layer) {
      return undefined;
    }
    const onKey = (event: KeyboardEvent) => {
      const focusable = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (event.key !== 'Tab' || focusable.length === 0) {
        return;
      }
      const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
      const active = activeElement(layer);
      if (active === edge || (event.shiftKey && active === layer)) {
        event.preventDefault();
        (event.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus();
      }
    };
    layer.addEventListener('keydown', onKey);
    return () => layer.removeEventListener('keydown', onKey);
  }, [layerRef, enabled]);
}
