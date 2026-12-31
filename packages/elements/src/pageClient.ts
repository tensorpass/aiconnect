// The one AiConnect client the elements of a page share, so every element follows the same connection
// to the visitor's AI. The first element to connect creates it, with the site's TensorPass site key, its
// sign in return page and the `devId` of the developer who built the integration: the element's `site-key`,
// `sign-in-callback` and `dev-id` attributes, the data attributes of the same names on the script tag that
// loads the elements or the loader, or that attribute of another element of the page, since the elements
// connect in the order index.ts defines them rather than in the page's own order. Without a key, a visitor
// without the wallet gets no free answers and is offered OpenRouter alone, and the page writes a warning to its
// console (missingSiteKey.ts of the core). Without a return page, the sign ins come back to the page itself.
// `free-answers="false"` turns TensorPass's free answers off, as an admin panel or a back office does.

import { AiConnect } from '@tensorpass/aiconnect';

let client: AiConnect | null = null;

// The elements that share the client, as the page writes them.
const PAGE_ELEMENTS = ['aiconnect-chat', 'aiconnect-search'];

// The element's attribute, or else the data attribute of the same name on a script tag of the page, or else that
// attribute of the first element of the page that carries it. The elements connect in the order index.ts defines
// them, not in the order the page writes them, so the element that creates the client may be the chat's while the
// page wrote its key on the search bar: a key the page wrote on either element is the page's key.
export function settingOf(
  element: HTMLElement, attribute: string, page: Pick<Document, 'querySelector'> = document,
): string | undefined {
  const fromScript = page.querySelector(`script[data-${attribute}]`)?.getAttribute(`data-${attribute}`);
  const fromElement = page.querySelector(PAGE_ELEMENTS.map((name) => `${name}[${attribute}]`).join(', '))
    ?.getAttribute(attribute);
  return element.getAttribute(attribute) || fromScript || fromElement || undefined;
}

export function pageClient(element: HTMLElement): AiConnect {
  client ??= new AiConnect({
    siteKey: settingOf(element, 'site-key'),
    signInCallback: settingOf(element, 'sign-in-callback'),
    devId: settingOf(element, 'dev-id'),
    freeAnswers: settingOf(element, 'free-answers') !== 'false',
  });
  return client;
}
