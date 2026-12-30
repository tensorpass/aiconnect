// The small script a page loads in place of the Web Components script when its script budget is
// tight, such as a Shopify app embed, which allows 10 KB. It draws the button of each chat that opens
// over the page at once, in the module's own look, and loads the Web Components script only when the
// visitor reaches for a chat: pointing at its button, focusing it, pressing it, or the site opening
// the chat. A chat or a search bar in the page's flow loads it as it nears the screen, and a page that is
// the return of a web sign in loads it at once, since the sign in waits for the client to finish. The page
// puts the Web Components script's address on its elements, in `data-elements-src`. Until that script comes, the
// loader follows the page, since an element can come, move or leave after the page has loaded.

import { isSignInReturn } from '@tensorpass/aiconnect';
import { isOn } from '../booleanAttribute.ts';
import { MOUNT_CLASS } from '../mount.ts';
import { addPageTokens } from '../pageTokens.ts';
import { loadElements } from './elementsScript.ts';
import { drawStandIn } from './standIn.ts';
import type { StandIn } from './standIn.ts';

const CHAT = 'aiconnect-chat';
const NAMES = [CHAT, 'aiconnect-search'];
const OVERLAYS = new Set(['panel', 'popup', 'page']);
const NEAR_SCREEN = '400px';

const report = (error: Error) => console.error(error.message);

// A chat that opens over the page, until its own button has taken the place of its stand-in.
interface Overlay {
  standIn: StandIn | null;
  giveWay(): Promise<void>;
}

// The elements of the page the loader has prepared, null for one in the page's flow. An element that left the page is
// taken out, so a long visit keeps none of the pages it went through.
const prepared = new Map<HTMLElement, Overlay | null>();

// Settles once the element, now defined, has drawn its module, so its own button replaces the
// stand-in with no gap between the two.
function whenDrawn(element: HTMLElement): Promise<void> {
  const mount = element.shadowRoot?.querySelector(`.${MOUNT_CLASS}`);
  if (!mount || mount.childElementCount > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (mount.childElementCount > 0) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(mount, { childList: true });
  });
}

function loadNearScreen(element: HTMLElement, src: string): void {
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      loadElements(src).catch(report);
    }
  }, { rootMargin: NEAR_SCREEN });
  observer.observe(element);
}

// Whatever starts the load, the element's own button takes the stand-in's place once drawn. A press on
// the stand-in opens the chat once the element is drawn, through its `open` attribute, so the chat opens
// as from its own button, at its question field. A site that opens the chat itself sets the attribute,
// often from its own button, and the element opens on its first drawing. A load that fails leaves the
// stand-in, whose next press tries again.
function prepareOverlay(element: HTMLElement, src: string, variant: string): void {
  const standIn: StandIn | null = isOn(element, 'hide-launcher') ? null : drawStandIn(element, variant);
  const observer = new MutationObserver(() => {
    if (isOn(element, 'open')) {
      fetchChat().catch(report);
    }
  });
  const giveWay = () => customElements.whenDefined(CHAT).then(() => whenDrawn(element)).then(() => {
    observer.disconnect();
    standIn?.remove();
  });
  const fetchChat = () => loadElements(src).then(giveWay);
  prepared.set(element, { standIn, giveWay });
  if (isOn(element, 'open')) {
    fetchChat().catch(report);
    return;
  }
  observer.observe(element, { attributes: true, attributeFilter: ['open'] });
  if (!standIn) {
    return;
  }
  for (const intent of ['pointerenter', 'focus', 'touchstart']) {
    standIn.button.addEventListener(intent, () => fetchChat().catch(report), { once: true, passive: true });
  }
  standIn.button.addEventListener('click', () => {
    standIn.busy(true);
    fetchChat().then(() => element.setAttribute('open', ''), (error: Error) => {
      standIn.busy(false);
      report(error);
    });
  });
}

function prepare(element: HTMLElement): void {
  const src = element.dataset.elementsSrc;
  if (!src) {
    console.error(`<${element.localName}> needs data-elements-src.`);
    return;
  }
  if (isSignInReturn(location.href)) {
    loadElements(src).catch(report);
  }
  const variant = element.getAttribute('variant') ?? 'inline';
  if (element.localName === CHAT && OVERLAYS.has(variant)) {
    prepareOverlay(element, src, variant);
  } else {
    loadNearScreen(element, src);
  }
}

// Runs at the start and at each change of the page. An app in Vue, React or Svelte draws its chat after the page has
// loaded, and Astro's router, Turbo and htmx put the next page in this one's place without loading it. A chat such a
// router keeps comes to the next page without its stand-in, and one an app takes away leaves its stand-in behind. So a
// chat and its stand-in that are no longer side by side are forgotten, and what stays on the page is prepared again.
function preparePage(): void {
  if (NAMES.every((name) => customElements.get(name))) {
    changes.disconnect();
    return;
  }
  prepared.forEach((overlay, element) => {
    const standIn = overlay?.standIn;
    if (!element.isConnected || (standIn && standIn.host.nextSibling !== element)) {
      standIn?.remove();
      prepared.delete(element);
    }
  });
  document.querySelectorAll<HTMLElement>(NAMES.join(',')).forEach((element) => {
    if (!prepared.has(element)) {
      prepared.set(element, null);
      addPageTokens();
      prepare(element);
    }
  });
}

const changes = new MutationObserver(preparePage);

// Turbo and htmx run a script of the page's body again on each page. The first run follows them all.
const scope = window as { aiconnectLoader?: boolean };

function start(): void {
  if (scope.aiconnectLoader) {
    return;
  }
  scope.aiconnectLoader = true;
  preparePage();
  changes.observe(document, { childList: true, subtree: true });
  void customElements.whenDefined(CHAT).then(() => prepared.forEach((overlay) => overlay?.giveWay()));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
