// The page behind a module that covers the screen, taken out of reach with `inert`. aria-modal alone asks a screen
// reader to leave that page out, and VoiceOver on an iPhone still reaches its controls, by swiping and by touch
// (#1439). Everything beside the module is made inert, from its own button up to the body, through the shadow roots
// around it, and what the site had made inert itself stays as the site left it. A modal <dialog> escapes the inert
// of its ancestors in the browser, so the connect window and a site's own dialogs stay usable over the module. A
// popover does not, so one the site opens over the module is left out here.
//
// Turbo, which swaps the pages of a Ruby on Rails site, copies the page a visitor leaves and shows the copy on Back. A
// copy made while a module covered the page keeps the `inert`, with nothing to say whose it is. So each element made
// inert here carries a mark, which the copy keeps too, and a module that finds marks while no module covers the page
// gives those elements back.

import { useEffect } from 'react';
import type { RefObject } from 'react';

// The covering modules of a document, the last one opened on top, and the release of what is inert behind it. It
// lives on the document, as the hold of the page's scroll does (pageLock.ts), so that the React package a site
// bundles and the elements script beside it share it, and a module opened over another is never left inert by it.
const PAGE_BEHIND = Symbol.for('@tensorpass/aiconnect-react/pageBehind/1');

interface PageBehind {
  layers: HTMLElement[];
  release: () => void;
}

type CoveredDocument = Document & { [PAGE_BEHIND]?: PageBehind };

const MARK = 'data-aic-behind';

function setBehind(element: HTMLElement, behind: boolean) {
  element.inert = behind;
  element.toggleAttribute(MARK, behind);
}

// The node and what holds it on screen, up to the body: a slot before the element whose child it is, and a shadow
// root's host after the root.
function pathToBody(from: Node): Node[] {
  const path: Node[] = [];
  let node: Node | null = from;
  while (node && node !== from.ownerDocument?.body) {
    path.push(node);
    node = (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null;
  }
  return path;
}

// Makes the page around the layer inert and returns the release. What the site adds meanwhile, such as the next page
// a tool call opens, becomes inert too.
function coverPage(layer: HTMLElement): () => void {
  const { ownerDocument } = layer;
  const popovers = new Set<HTMLElement>();
  const inerted = new Set<HTMLElement>();
  const update = () => {
    const kept = new Set([layer, ...popovers].flatMap(pathToBody));
    const parents = new Set([...kept].flatMap((node) => node.parentNode ?? []));
    const beside = new Set([...parents].flatMap((parent) => [...parent.children] as HTMLElement[])
      .filter((element) => !kept.has(element)));
    for (const element of inerted) {
      if (!beside.has(element)) {
        setBehind(element, false);
        inerted.delete(element);
      }
    }
    for (const element of beside) {
      // Undefined in a browser without `inert` and on an element that is not HTML.
      if (element.inert === false) {
        setBehind(element, true);
        inerted.add(element);
      }
    }
    added.disconnect();
    parents.forEach((parent) => added.observe(parent, { childList: true }));
  };
  const added = new MutationObserver(update);
  // The event does not bubble, so it is read on its way down.
  const onToggle = ({ target, newState }: ToggleEvent) => {
    const popover = target as HTMLElement;
    if (!popover.popover || pathToBody(popover).includes(layer)) {
      return;
    }
    if (newState === 'open') {
      popovers.add(popover);
    } else {
      popovers.delete(popover);
    }
    update();
  };
  update();
  ownerDocument.addEventListener('toggle', onToggle, true);
  return () => {
    ownerDocument.removeEventListener('toggle', onToggle, true);
    added.disconnect();
    inerted.forEach((element) => setBehind(element, false));
  };
}

function coverWithLast(behind: PageBehind) {
  behind.release();
  const top = behind.layers.at(-1);
  behind.release = top ? coverPage(top) : () => undefined;
}

export function usePageBehind(layerRef: RefObject<HTMLElement | null>, covering: boolean) {
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) {
      return undefined;
    }
    const owner = layer.ownerDocument as CoveredDocument;
    const behind = owner[PAGE_BEHIND] ?? { layers: [], release: () => undefined };
    owner[PAGE_BEHIND] = behind;
    if (!covering) {
      if (behind.layers.length === 0) {
        owner.querySelectorAll<HTMLElement>(`[${MARK}]`).forEach((element) => setBehind(element, false));
      }
      return undefined;
    }
    behind.layers.push(layer);
    coverWithLast(behind);
    return () => {
      behind.layers = behind.layers.filter((other) => other !== layer);
      coverWithLast(behind);
    };
  }, [layerRef, covering]);
}
