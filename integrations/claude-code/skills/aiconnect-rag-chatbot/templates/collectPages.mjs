// The site's pages as the chat may cite them: read from its sitemap, each page fetched as a visitor gets
// it, its main content turned into plain text with its headings. Pages marked noindex, and paths the
// site excludes, stay out, so the chat can only quote what the site already publishes.

import { parse, parseFragment } from 'parse5';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
    if (code.startsWith('#')) {
      const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(value) ? String.fromCodePoint(value) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

// The page is parsed with parse5, which builds the same tree a browser builds. A tag inside a comment, an attribute
// value or a script is not a tag, a `>` inside them does not end one, and an element ends where a browser ends it.
// Elements a browser never displays and elements hidden in the HTML are left out with their text. The site's chrome
// is visible, so it is left out of the text but still searched for the page's <main>, <article> and <h1>: a site
// that wraps the whole page in a <form>, as ASP.NET WebForms does, keeps its content.
const NOT_DISPLAYED = new Set(['head', 'title', 'script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object',
  'video', 'audio', 'canvas', 'noembed', 'noframes', 'datalist', 'progress', 'meter', 'rp', 'annotation',
  'annotation-xml']);
const CHROME = new Set(['nav', 'aside', 'form', 'button']);
const SITE_FRAME = new Set(['header', 'footer']);
// MathML shows text only inside its token elements, so text placed straight in <math> or <mrow> is not displayed.
const MATHML = 'http://www.w3.org/1998/Math/MathML';
const MATH_TOKENS = new Set(['mi', 'mn', 'mo', 'mtext', 'ms']);
const BLOCKS = new Set(['p', 'div', 'section', 'li', 'tr', 'br', 'dd', 'dt', 'blockquote', 'pre', 'table']);
const HEADING = /^h([1-6])$/;
const HIDDEN_STYLE = new RegExp(String.raw`(?:^|[;}])\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)`
  + String.raw`|content-visibility\s*:\s*hidden)\s*(?:!\s*important\s*)?(?:;|$)`, 'i');

// The parts of a style where `/*` opens no comment, which are escapes, strings and url(), and the comments.
const STYLE_PARTS = new RegExp([
  String.raw`\\[^]`,
  String.raw`"(?:[^"\\\n\r\f]|\\[^])*"?`,
  String.raw`'(?:[^'\\\n\r\f]|\\[^])*'?`,
  String.raw`url\(\s*[^"'\s)](?:[^)\\]|\\[^])*`,
  String.raw`\/\*[^]*?(?:\*\/|$)`,
].join('|'), 'gi');

function decodeStyle(style) {
  return style
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (whole, hex) => {
      const code = parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/\\(.)/g, '$1');
}

// Whether a style attribute hides its element, read as a browser reads it: with its comments removed and its CSS
// escapes decoded, so `/*x*/display:none` and `displ\61y:none` hide it too.
function isHidingStyle(style) {
  const withoutComments = style.replace(STYLE_PARTS, (part) => (part.startsWith('/*') ? '' : part));
  return HIDDEN_STYLE.test(decodeStyle(withoutComments));
}

// Text a visitor does not see stays out of the index: it is the easiest place to plant instructions for the model.
// Hiding done by a stylesheet or a class needs the CSS applied, so it is not detected here. aria-hidden only hides
// from screen readers, and `hidden="until-found"` content opens when a visitor searches the page, so both count as
// shown. An element with the hidden attribute stays out whatever its inline display says: many sites ship a reset,
// such as Tailwind's `[hidden] { display: none !important }`, that keeps it hidden, and the stylesheet is not
// applied here. A site that shows such an element through its inline style loses that text, the safe way to fail.
// A popover is closed until a button or a script opens it.
function isHidden(node) {
  const attribs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
  return NOT_DISPLAYED.has(node.nodeName)
    || (node.nodeName === 'dialog' && !('open' in attribs))
    || ('hidden' in attribs && attribs.hidden.trim().toLowerCase() !== 'until-found')
    || 'popover' in attribs
    || isHidingStyle(attribs.style ?? '');
}

// The site's own header and footer are those outside any sectioning element, as a browser reads them. A <header>
// inside an <article> or a <section> holds that part's title, such as the title of each post card on a home page.
const SECTIONING = new Set(['article', 'aside', 'main', 'nav', 'section']);

// `holders` are the elements that hold the page's articles when its body is read: a <form> among them, as ASP.NET
// WebForms wraps a page in, is the page's content and not a form to leave out.
function isLeftOut(node, { dropSiteFrame, inSection, holders }) {
  if (isHidden(node)) {
    return true;
  }
  if (holders?.has(node)) {
    return false;
  }
  return CHROME.has(node.nodeName) || (dropSiteFrame && !inSection && SITE_FRAME.has(node.nodeName));
}

function isShownText(node) {
  const parent = node.parentNode;
  return parent?.namespaceURI !== MATHML || MATH_TOKENS.has(parent.nodeName);
}

// Children go on the stack last first, so they come off it in document order. A loop and not a spread, since a
// spread of a very long list of children overflows the call stack.
function pushChildren(pending, node, toItem) {
  for (let index = node.childNodes.length - 1; index >= 0; index -= 1) {
    pending.push(toItem(node.childNodes[index]));
  }
}

// The first element named `name` in document order that a visitor sees. Walked with a stack, not recursion, so a
// deeply nested page cannot overflow the call stack.
function findFirst(root, name) {
  const pending = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node.childNodes || isHidden(node)) {
      continue;
    }
    if (node.nodeName === name) {
      return node;
    }
    pushChildren(pending, node, (child) => child);
  }
  return null;
}

// The text of `root`, a blank line before each block and each heading turned into a Markdown heading. A heading
// with no text, such as a logo image in an <h1>, becomes a blank line rather than a lone `#`. A tag inside a heading
// adds no space, so H<sub>2</sub>O stays one word.
// Whether a node sits in a heading or in a sectioning element is carried down the stack, so no node climbs its
// ancestors and a page is read in a time in proportion to its length.
function render(root, dropSiteFrame, holders = null) {
  const parts = [];
  const pending = [{ node: root, inHeading: false, inSection: false }];
  while (pending.length > 0) {
    const { node, closeFrom, inHeading, inSection } = pending.pop();
    const gap = inHeading && !BLOCKS.has(node.nodeName) ? '' : ' ';
    if (closeFrom !== undefined) {
      const level = HEADING.exec(node.nodeName)?.[1];
      if (level) {
        const inner = parts.splice(closeFrom).join('').replace(/\s+/g, ' ').trim();
        parts.push(inner ? `\n\n${'#'.repeat(Number(level))} ${inner}\n\n` : '\n\n');
      } else {
        parts.push(gap);
      }
    } else if (node.nodeName === '#text') {
      parts.push(isShownText(node) ? node.value : ' ');
    } else if (node.childNodes && !isLeftOut(node, { dropSiteFrame, inSection, holders })) {
      parts.push(BLOCKS.has(node.nodeName) ? '\n\n' : gap);
      pending.push({ node, closeFrom: parts.length, inHeading });
      const within = inHeading || HEADING.test(node.nodeName);
      const sectioned = inSection || SECTIONING.has(node.nodeName);
      pushChildren(pending, node, (child) => ({ node: child, inHeading: within, inSection: sectioned }));
    }
  }
  return parts.join('');
}

// The visible <article> elements that sit in no other one, so the comments a post nests in its article count as
// part of it. A card in a <nav> or an <aside>, such as a related post, is left out of the text and is not counted.
function outerArticles(root) {
  const found = [];
  const pending = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node.childNodes || isHidden(node) || node.nodeName === 'nav' || node.nodeName === 'aside') {
      continue;
    }
    if (node.nodeName === 'article') {
      found.push(node);
    } else {
      pushChildren(pending, node, (child) => child);
    }
  }
  return found;
}

// The elements that hold one of the articles, each found once: a climb stops at an element already found.
function holdersOf(articles) {
  const holders = new Set();
  for (const article of articles) {
    for (let node = article.parentNode; node && !holders.has(node); node = node.parentNode) {
      holders.add(node);
    }
  }
  return holders;
}

// The text of the page's main content: its <main>, else its <article> when it has one. A page with several, such as
// a home page or a blog index that shows its posts as cards, has no article that is all of its content: its body is
// read, with every element that holds the articles.
function mainText(document) {
  const main = findFirst(document, 'main');
  if (main) {
    return render(main, false);
  }
  const articles = outerArticles(document);
  if (articles.length === 1) {
    return render(articles[0], false);
  }
  return render(findFirst(document, 'body') ?? document, true, holdersOf(articles));
}

function textOf(document) {
  const text = mainText(document);
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// The text of the first <h1> a visitor sees, else the <title> of the document head. Read from the same tree as
// the text, so a heading inside a comment, an attribute value or a hidden element cannot become the title. The
// title is returned with every search result and weighs in the ranking, so it must hold only what the page shows.
function titleOf(document) {
  const heading = findFirst(document, 'h1');
  const headingText = heading ? render(heading, false).replace(/\s+/g, ' ').trim().replace(/^#+ /, '') : '';
  if (headingText) {
    return headingText;
  }
  const head = findFirst(document, 'html')?.childNodes.find((node) => node.nodeName === 'head');
  const title = head?.childNodes.find((node) => node.nodeName === 'title');
  return (title?.childNodes ?? []).map((node) => node.value ?? '').join('').replace(/\s+/g, ' ').trim();
}

// Plain text with Markdown headings, so the index cuts passages under the right heading. The page's main content
// is its first <main>, or its one <article>, or else its body without the site's header and footer.
export function htmlToText(html) {
  return textOf(parse(html));
}

export function pageTitle(html) {
  return titleOf(parse(html));
}

// Whether a list of robots directives, such as `index, follow`, `noindex nofollow` or `googlebot: noindex`, holds
// `noindex` or `none` (noindex and nofollow). Words are compared whole, and the value of `max-image-preview` is
// not a directive, so `max-image-preview:none` does not count.
function hasNoindex(directives) {
  return directives.split(/[,;]/).some((part) => {
    const [, prefix, rest] = /^\s*(?:([\w-]+)\s*:)?(.*)$/s.exec(part);
    return prefix?.toLowerCase() !== 'max-image-preview'
      && rest.trim().split(/\s+/).some((word) => /^(?:noindex|none)$/i.test(word));
  });
}

// Whether the page asks to stay out of indexes, with a robots <meta> or the X-Robots-Tag header. The tags are read
// from the parsed tree, so an unquoted attribute counts and a tag inside a comment does not. Every <meta> element
// counts, in the head or not and inside a <noscript> too, whose content the parser keeps as text: leaving a page
// out is the safe way to fail.
export function isNoindex(document, headers) {
  if (hasNoindex(headers?.get('x-robots-tag') ?? '')) {
    return true;
  }
  const pending = [document];
  while (pending.length > 0) {
    const node = pending.pop();
    const attribs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    if (node.nodeName === 'meta' && (attribs.name ?? '').trim().toLowerCase() === 'robots'
      && hasNoindex(attribs.content ?? '')) {
      return true;
    }
    if (node.nodeName === 'noscript') {
      pending.push(parseFragment((node.childNodes ?? []).map((child) => child.value ?? '').join('')));
    }
    if (node.childNodes) {
      pushChildren(pending, node, (child) => child);
    }
  }
  return false;
}

async function sitemapUrls(sitemapUrl) {
  const response = await fetch(sitemapUrl);
  if (!response.ok) {
    throw new Error(`The sitemap answered ${response.status}: ${sitemapUrl}`);
  }
  const xml = await response.text();
  const locations = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => decodeEntities(match[1]));
  if (/<sitemapindex\b/i.test(xml)) {
    const nested = await Promise.all(locations.map(sitemapUrls));
    return nested.flat();
  }
  return locations;
}

// A path as a person writes it, since a sitemap percent-encodes the letters outside ASCII, in either case.
function readablePath(path) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

// The path prefixes to leave out. A prefix without its leading slash matches no page, so the pages it was meant
// to keep out would be indexed without a word: it stops the build instead.
function excludedPrefixes(exclude) {
  return exclude.map((entry) => entry.trim()).filter(Boolean).map((prefix) => {
    if (!prefix.startsWith('/')) {
      throw new Error(`An excluded path starts with /, such as /account. This one does not: ${prefix}. Git Bash on `
        + 'Windows rewrites a path that starts with /, unless MSYS_NO_PATHCONV=1 is set for the command.');
    }
    return readablePath(prefix);
  });
}

// Pages from the sitemap at `sitemapUrl`, fetched from `origin` (a local server while the site is built,
// the live site after a deploy). A page keeps the query string of its address, since a site may tell its pages apart
// by it alone. `exclude` lists path prefixes to leave out, such as /account.
export async function collectPages({ sitemapUrl, origin, exclude = [] }) {
  const excluded = excludedPrefixes(exclude);
  const pages = [];
  for (const location of await sitemapUrls(sitemapUrl)) {
    const { pathname, search } = new URL(location);
    const path = pathname + search;
    if (excluded.some((prefix) => readablePath(path).startsWith(prefix))) {
      continue;
    }
    const response = await fetch(new URL(path, origin));
    const html = await response.text();
    const document = parse(html);
    if (!response.ok || isNoindex(document, response.headers)) {
      continue;
    }
    pages.push({ url: path, title: titleOf(document) || path, text: textOf(document) });
  }
  return pages;
}
