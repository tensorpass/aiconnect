// The page behind a module that covers the screen: the full page mode always, the panel and the popup on a
// phone. While the module covers it, the page holds its scroll, so a swipe on the module's header or past
// the end of its conversation leaves the page and the browser's address bar in place under the module.
// Every covering module of the document shares one hold of the page, which the last of them to close gives back.
// The module also follows the visual viewport, the part of the page the keyboard leaves visible, so the
// question box stays in view once the keyboard opens.

import { useEffect } from 'react';
import type { RefObject } from 'react';

// The root's inline style the lock sets and gives back.
export interface LockableStyle {
  overflow: string;
  overscrollBehavior: string;
}

// The body's inline style the lock sets and gives back. A page wider than the screen is cut at the screen's edge while
// the module covers it: Safari on an iPhone scrolls a wider page when the keyboard opens, however held, and then takes
// the taps as far from the finger as the page had moved.
export interface LockableBody {
  overflowX: string;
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

// The page a lock holds: the document that keeps the shared hold, the inline styles of its root and its body, and
// its window.
export interface LockablePage {
  document: object;
  style: LockableStyle;
  body: LockableBody;
  view: ScrollingView;
}

// Holds the page's scroll and returns the release. Hidden overflow stops the visitor's swipes, and no
// overscroll keeps the address bar and the pull to refresh still. A scroll the page's own code or the
// browser makes meanwhile, such as a site's scrollBy or a pan towards a focused field, is put back at
// once, since hidden overflow leaves those possible. The release gives back the inline values the
// site had set and the visitor's scroll position.
function holdPage(style: LockableStyle, body: LockableBody, view: ScrollingView): () => void {
  const previous = { overflow: style.overflow, overscrollBehavior: style.overscrollBehavior };
  const previousOverflowX = body.overflowX;
  const { scrollX, scrollY } = view;
  // Instant, so a site's smooth scrolling never shows the page sliding back.
  const hold = () => {
    if (view.scrollX !== scrollX || view.scrollY !== scrollY) {
      view.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    }
  };
  style.overflow = 'hidden';
  style.overscrollBehavior = 'none';
  body.overflowX = 'clip';
  view.addEventListener('scroll', hold);
  return () => {
    view.removeEventListener('scroll', hold);
    style.overflow = previous.overflow;
    style.overscrollBehavior = previous.overscrollBehavior;
    body.overflowX = previousOverflowX;
    hold();
  };
}

// One module's lock on the page. The first lock of the document holds the page, the others count themselves
// in, and the last release, in whatever order the modules close, gives the page back as the first lock found it.
export function lockPageScroll({ document, style, body, view }: LockablePage): () => void {
  const owner = document as HoldingDocument;
  const held = owner[PAGE_HOLD] ?? { holders: 0, release: holdPage(style, body, view) };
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
    return lockPageScroll({
      document, style: document.documentElement.style, body: document.body.style, view: window,
    });
  }, [enabled]);
}

// The custom properties forms.css places a covering module with. Without them, the module fills the
// layout viewport as before.
export const VIEWPORT_TOP = '--aic-viewport-top';
export const VIEWPORT_HEIGHT = '--aic-viewport-height';

// The mark forms.css reads to give the question box the room the keyboard leaves on a phone held sideways, 50 to
// 110 pixels, less than the header and the box take together.
export const TYPING_SHORT = 'data-typing-short';

// Under this height, in pixels, the header, the question box and a line of the conversation no longer fit. A phone
// held sideways shows more than this while its keyboard is closed, and an upright one while it is open.
const SHORT_HEIGHT = 200;

// Whether the visitor writes on a screen the keyboard left too short. A pinch shrinks the visual viewport as well,
// so the height counts as it would without the zoom.
export function typingShort(typing: boolean, { height, scale }: Pick<VisualViewport, 'height' | 'scale'>): boolean {
  return typing && height * scale < SHORT_HEIGHT;
}

// The least the visual viewport grows by, in pixels, when a keyboard closes. The bar of suggestions over the keyboard
// and the browser's own bars are shorter.
const KEYBOARD_GROWTH = 100;

// Whether the visual viewport grew from one height to the next as it does when the keyboard closes.
export function keyboardClosed(before: number, after: number): boolean {
  return after - before >= KEYBOARD_GROWTH;
}

// Moves the page behind by one pixel, which the hold of the page puts back at its scroll event. Once the keyboard
// closed, Safari on an iPhone can keep taking the taps where the keyboard had moved the page, so the question box and
// Send miss them until the page scrolls (https://bugs.webkit.org/show_bug.cgi?id=254861). The held page never scrolls
// by the visitor's hand.
export function nudgePage(view: Pick<ScrollingView, 'scrollX' | 'scrollY' | 'scrollTo'>): void {
  const { scrollX, scrollY } = view;
  view.scrollTo({ left: scrollX, top: scrollY > 0 ? scrollY - 1 : 1, behavior: 'instant' });
}

type LayerStyle = Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;

// `pageHeight` is the height of the layout viewport. A visual viewport as tall as that has nowhere to move, so the
// layer sits at the top whatever offset it reports: Safari on iOS 26 can keep the keyboard's offset after the keyboard
// closed, until the visitor scrolls (https://bugs.webkit.org/show_bug.cgi?id=297779).
export function fitToViewport(style: LayerStyle, viewport: Pick<VisualViewport, 'offsetTop' | 'height'>,
  pageHeight: number): void {
  style.setProperty(VIEWPORT_TOP, `${viewport.height >= pageHeight ? 0 : viewport.offsetTop}px`);
  style.setProperty(VIEWPORT_HEIGHT, `${viewport.height}px`);
}

export function releaseViewport(style: LayerStyle): void {
  style.removeProperty(VIEWPORT_TOP);
  style.removeProperty(VIEWPORT_HEIGHT);
}

// Keeps the layer on the visual viewport while it covers the screen. The keyboard shrinks the visual
// viewport and the browser may scroll it, so both events place the layer again. The header comes back with
// the event of the keyboard closing and not with the box losing the focus, so a tap on Send finds the button
// where the visitor saw it.
export function useViewportFit(layerRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const layer = layerRef.current;
    const viewport = window.visualViewport;
    if (!enabled || !layer || !viewport) {
      return undefined;
    }
    // The height without a pinch's zoom, so that zooming out never reads as the keyboard closing.
    const heightNow = () => viewport.height * viewport.scale;
    let height = heightNow();
    let frame = 0;
    const fit = () => {
      const before = height;
      height = heightNow();
      if (keyboardClosed(before, height)) {
        // In the next frame, once the browser has given the page its full height back.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => nudgePage(window));
      }
      fitToViewport(layer.style, viewport, document.documentElement.clientHeight);
      layer.toggleAttribute(TYPING_SHORT, typingShort(layer.querySelector('textarea:focus') !== null, viewport));
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      releaseViewport(layer.style);
      layer.removeAttribute(TYPING_SHORT);
    };
  }, [layerRef, enabled]);
}

// Everything a module does while it covers the screen.
export function useCoveringLayer(layerRef: RefObject<HTMLElement | null>, covers: boolean) {
  useScrollLock(covers);
  useViewportFit(layerRef, covers);
}
