// Gives the focus back once a layer that took it leaves the page, such as the lightbox of a question's images or
// the connect window. The element that held the focus when the layer opened gets it back. When that element
// left the page meanwhile, as the connect button does once the visitor's AI is connected, the focus goes to the
// first control in page order that now stands at or after its place and takes the focus.

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { FOCUSABLE, activeElement } from './useFocusTrap.ts';

interface Opener {
  element: HTMLElement;
  // A live range collapsed before the element. When the element leaves the page, the DOM moves the range to
  // the place the element held, in its closest container still in the page, so it keeps marking that place.
  place: Range;
}

// The element that holds the focus as the layer opens, with its place. Nothing when the focus is on the body.
function openerOf(layer: HTMLElement): Opener | null {
  const element = activeElement(layer);
  if (!(element instanceof HTMLElement) || element === element.ownerDocument.body) {
    return null;
  }
  const place = element.ownerDocument.createRange();
  place.setStartBefore(element);
  return { element, place };
}

// The controls at or after the place, in page order, read in the root that holds the place.
function controlsAfter(place: Range): HTMLElement[] {
  const root = place.startContainer.getRootNode() as Document | ShadowRoot;
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((control) => place.comparePoint(control, 0) > 0);
}

// The opener takes the focus back when it is still in the page and can take it, else the first control after
// its place that can.
function giveFocusBack({ element, place }: Opener) {
  for (const candidate of [element, ...controlsAfter(place)]) {
    candidate.focus();
    if (activeElement(candidate) === candidate) {
      return;
    }
  }
}

export function useFocusReturn(layerRef: RefObject<HTMLElement | null>) {
  // Kept across React's StrictMode check, which runs the effect twice while the layer already holds the focus.
  const opener = useRef<Opener | null>(null);
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) {
      return undefined;
    }
    opener.current ??= openerOf(layer);
    const held = opener.current;
    return () => {
      // StrictMode's check runs this while the layer is still in the page, where nothing must move.
      if (held && !layer.isConnected) {
        giveFocusBack(held);
      }
    };
  }, [layerRef]);
}
