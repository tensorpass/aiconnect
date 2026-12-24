// The page behind a module that covers the screen: the full page mode always, the panel and the popup on a
// phone. While the module covers it, the page holds its scroll, so a swipe on the module's header or past
// the end of its conversation leaves the page and the browser's address bar in place under the module.
// Every covering module of the document shares one hold of the page, which the last of them to close gives back.
// The module also follows the visual viewport, the part of the page the keyboard leaves visible, so its header and
// its question box both stay in view once the keyboard opens. The panel and the popup follow it on every touch
// screen, also beside a page they leave usable, since the browser otherwise scrolls their header away.

import { useEffect } from 'react';
import type { RefObject } from 'react';

// The root's inline style the lock sets and gives back.
export interface LockableStyle {
  overflow: string;
  overscrollBehavior: string;
}

// The window whose scroll the lock holds.
export interface ScrollingView {
  scrollX: number;
  scrollY: number;
  scrollTo: (options: ScrollToOptions) => void;
  addEventListener: (type: 'scroll', listener: () => void) => void;
  removeEventListener: (type: 'scroll', listener: () => void) => void;
}

// The hold every covering module of a document shares: how many modules hold the page, and the release of the
// first lock, which saved the site's inline values and the visitor's position. It lives on the document itself,
// under a key of the global symbol registry, so that every copy of this code on one page shares it: the React
// package a site bundles and the elements script beside it each carry their own copy, and a hold kept in a
// module variable would let one copy save the hidden overflow the other had set. A copy that changes this shape
// takes a new key.
const PAGE_HOLD = Symbol.for('@tensorpass/aiconnect-react/pageHold/1');

interface PageHold {
  holders: number;
  release: () => void;
}

type HoldingDocument = { [PAGE_HOLD]?: PageHold };

// The page a lock holds: the document that keeps the shared hold, its root's inline style and its window.
export interface LockablePage {
  document: object;
  style: LockableStyle;
  view: ScrollingView;
}

// Holds the page's scroll and returns the release. Hidden overflow stops the visitor's swipes, and no
// overscroll keeps the address bar and the pull to refresh still. A scroll the page's own code or the
// browser makes meanwhile, such as a site's scrollBy or a pan towards a focused field, is put back at
// once, since hidden overflow leaves those possible. The release gives back the inline values the
// site had set and the visitor's scroll position.
function holdPage(style: LockableStyle, view: ScrollingView): () => void {
  const previous = { overflow: style.overflow, overscrollBehavior: style.overscrollBehavior };
  const { scrollX, scrollY } = view;
  // Instant, so a site's smooth scrolling never shows the page sliding back.
  const hold = () => {
    if (view.scrollX !== scrollX || view.scrollY !== scrollY) {
      view.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    }
  };
  style.overflow = 'hidden';
  style.overscrollBehavior = 'none';
  view.addEventListener('scroll', hold);
  return () => {
    view.removeEventListener('scroll', hold);
    style.overflow = previous.overflow;
    style.overscrollBehavior = previous.overscrollBehavior;
    hold();
  };
}

// One module's lock on the page. The first lock of the document holds the page, the others count themselves
// in, and the last release, in whatever order the modules close, gives the page back as the first lock found it.
export function lockPageScroll({ document, style, view }: LockablePage): () => void {
  const owner = document as HoldingDocument;
  const held = owner[PAGE_HOLD] ?? { holders: 0, release: holdPage(style, view) };
  owner[PAGE_HOLD] = held;
  held.holders += 1;
  return () => {
    held.holders -= 1;
    if (held.holders === 0) {
      delete owner[PAGE_HOLD];
      held.release();
    }
  };
}

export function useScrollLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    return lockPageScroll({ document, style: document.documentElement.style, view: window });
  }, [enabled]);
}

// The custom properties forms.css places a module with. Without them, the module keeps to the layout
// viewport as before.
export const VIEWPORT_TOP = '--aic-viewport-top';
export const VIEWPORT_HEIGHT = '--aic-viewport-height';

// The scale past which the visitor pinched the page, above the rounding of a page at its own size.
const ZOOMED = 1.01;

type LayerStyle = Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;

export function fitToViewport(style: LayerStyle, viewport: Pick<VisualViewport, 'offsetTop' | 'height'>): void {
  style.setProperty(VIEWPORT_TOP, `${viewport.offsetTop}px`);
  style.setProperty(VIEWPORT_HEIGHT, `${viewport.height}px`);
}

export function releaseViewport(style: LayerStyle): void {
  style.removeProperty(VIEWPORT_TOP);
  style.removeProperty(VIEWPORT_HEIGHT);
}

// Keeps the layer on the visual viewport while enabled. The keyboard shrinks the visual viewport and the browser
// may scroll it, so both events place the layer again. A pinch shrinks it too: a layer `beside` the page then
// keeps to its own place, so a visitor who zooms in to read it does not see it shrink and move.
export function useViewportFit(layerRef: RefObject<HTMLElement | null>, enabled: boolean, beside: boolean) {
  useEffect(() => {
    const layer = layerRef.current;
    const viewport = window.visualViewport;
    if (!enabled || !layer || !viewport) {
      return undefined;
    }
    const fit = () => (beside && viewport.scale > ZOOMED
      ? releaseViewport(layer.style) : fitToViewport(layer.style, viewport));
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      releaseViewport(layer.style);
    };
  }, [layerRef, enabled, beside]);
}

// What an open module does with the page: it holds its scroll while it `covers` the screen, and keeps to what the
// keyboard leaves visible while it covers the screen or the visitor points by `touch`.
export function useOpenLayer(layerRef: RefObject<HTMLElement | null>, open: boolean,
  { covers, touch }: { covers: boolean; touch: boolean }) {
  useScrollLock(open && covers);
  useViewportFit(layerRef, open && (covers || touch), !covers);
}
