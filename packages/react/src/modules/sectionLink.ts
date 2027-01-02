// A link from a module that covers the screen to a section of the page under it, such as `#prices`. The section
// is out of sight behind the module, and the hold of the page's scroll (pageLock.ts) puts the page back as the
// browser jumps there, so the tap closes the module and shows the section once the page is given back.

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

// The id of the section of `page` that `link` leads to, or null for a link that leads anywhere else.
export function sectionOf(link: string, page: string): string | null {
  const at = link.indexOf('#');
  if (at < 0 || at === link.length - 1 || link.slice(0, at) !== page.split('#')[0]) {
    return null;
  }
  const id = link.slice(at + 1);
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

// The section a click inside `layer` leads to, where the click opens it in this tab and the site left it to the
// browser: a card's button written as a link calls preventDefault.
function clickedSection(event: MouseEvent, layer: HTMLElement): string | null {
  const path = event.composedPath();
  const link = path.find((node) => node instanceof HTMLAnchorElement);
  const elsewhere = event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
  if (elsewhere || !link || !path.includes(layer) || (link.target && link.target !== '_self')
    || link.hasAttribute('download')) {
    return null;
  }
  return sectionOf(link.href, window.location.href);
}

// Called after the hooks that hold the page, move the focus and make the page inert, so the scroll comes once the
// closing module gave all three back. The listener is on the document, where a click arrives after the site's own
// handlers.
export function useSectionLink(layerRef: RefObject<HTMLElement | null>, covering: boolean, close: () => void) {
  const section = useRef<string | null>(null);
  useEffect(() => {
    const layer = layerRef.current;
    if (!covering || !layer) {
      return undefined;
    }
    const onClick = (event: MouseEvent) => {
      const id = clickedSection(event, layer);
      if (id !== null) {
        section.current = id;
        close();
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [layerRef, covering, close]);
  useEffect(() => {
    const id = section.current;
    if (!covering && id !== null) {
      section.current = null;
      (document.getElementById(id) ?? document.getElementsByName(id)[0])?.scrollIntoView();
    }
  });
}
