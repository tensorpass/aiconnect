// The page behind a module that covers the screen: the full page mode always, the panel and the popup on a
// phone. While the module covers it, the page holds its scroll, so a swipe on the module's header or past
// the end of its conversation leaves the page and the browser's address bar in place under the module.
// Every covering module of the document shares one hold of the page, which the last of them to close gives back.
// The module also follows the visual viewport, the part of the page the keyboard leaves visible, so its header and
// its question box both stay in view once the keyboard opens. The panel and the popup follow it on every touch
// screen, also beside a page they leave usable, since the browser otherwise scrolls their header away.

import { useEffect } from 'react';
import type { RefObject } from 'react';
import { fitHeight, overflowOf } from './fieldHeight.ts';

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

// An open module and its question box.
interface OpenLayerRefs {
  layerRef: RefObject<HTMLElement | null>;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}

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
// keeps to its own place, so a visitor who zooms in to read it does not see it shrink and move. It does so too where
// the part is too short for its header and its question box with the question's files, as the 4 pixels the keyboard
// leaves on a phone held sideways are, so the browser scrolls to the question box. The question box takes the height
// the module leaves it each time, and a file or a note that joins the box places the layer again.
export function useViewportFit({ layerRef, fieldRef }: OpenLayerRefs, enabled: boolean, beside: boolean) {
  useEffect(() => {
    const layer = layerRef.current;
    const viewport = window.visualViewport;
    if (!enabled || !layer || !viewport) {
      return undefined;
    }
    const fitField = () => {
      if (fieldRef.current?.value) {
        fitHeight(fieldRef.current);
      }
    };
    const fit = () => {
      if (beside && viewport.scale > ZOOMED) {
        releaseViewport(layer.style);
        fitField();
        return;
      }
      fitToViewport(layer.style, viewport);
      fitField();
      if (beside && fieldRef.current && overflowOf(fieldRef.current) > 0) {
        releaseViewport(layer.style);
        fitField();
      }
    };
    fit();
    // On the next frame, since a box that takes a new height while its observer reports makes the browser log an error.
    // A new conversation brings a new composer, and the one that leaves the page reports too.
    let frame = 0;
    let watched: Element | null = null;
    const resized = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        watch();
        fit();
      });
    });
    const watch = () => {
      const composer = layer.querySelector('.aic-composer');
      if (composer && composer !== watched) {
        resized.disconnect();
        resized.observe(composer);
        watched = composer;
      }
    };
    watch();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      resized.disconnect();
      cancelAnimationFrame(frame);
      releaseViewport(layer.style);
    };
  }, [layerRef, fieldRef, enabled, beside]);
}

// What an open module does with the page: it holds its scroll while it `covers` the screen, and keeps to what the
// keyboard leaves visible while it covers the screen or the visitor points by `touch`.
export function useOpenLayer(refs: OpenLayerRefs, open: boolean,
  { covers, touch }: { covers: boolean; touch: boolean }) {
  useScrollLock(open && covers);
  useViewportFit(refs, open && (covers || touch), !covers);
}
