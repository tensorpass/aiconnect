// A tool result as the visitor reads it on its own screen. A link into an address the visitor's browser cannot
// reach, as one on `localhost`, on a private name such as `.internal` or `.local`, on a single label the site's
// network resolves, or on a loopback address, leads nowhere for the visitor, or into the site's own back office when
// the site serves it there. The model that quotes such a link hands it over, so the link reads as its label, with the
// address on a line of its own under the text: `[the dashboard](http://localhost:4605/)` becomes `the dashboard`,
// then `http://localhost:4605/` alone on a line. The address stays in the result, so the model may still name it, and
// the guard reads the result as it reads any other (guards/answerLinks.ts): an address in free text is no field of
// the tool's own, before this and after it, so a planted address is refused exactly as it was. Every other link is
// returned as the tool wrote it, and a text with no such link costs nothing here.

import type { ToolResultPart } from './types.ts';

// The names no visitor's browser resolves to the site: the loopback name, and the suffixes of a local network. A name
// that is one of them, or ends with one, reaches the site's own machines only.
const PRIVATE_SUFFIXES = ['.local', '.internal', '.intranet', '.lan', '.localdomain', '.home.arpa', '.localhost'];
const PRIVATE_NAMES = ['localhost'];

// A Markdown link, as the guards read one: its label, escaped or not, and its address. The label may be empty.
const MARKDOWN_LINK = /\[((?:\\.|[^\]\\])*)\]\(\s*<?([^\s()<>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;

/**
 * Whether the browser of a visitor on another network, or on another computer, reaches `address`: an http or https
 * address whose hostname is public. Another scheme, or an address that cannot be read, is left as it is.
 */
export function visitorReaches(address: string): boolean {
  const url = URL.parse(address);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    return true;
  }
  const name = url.hostname.toLowerCase().replace(/\.$/, '');
  // An IPv6 address is written in brackets, and the loopback one is `[::1]`.
  if (name.startsWith('[')) {
    return name !== '[::1]';
  }
  // A single-label name, such as `intranet` or `build`, is resolved inside the site's network, as is a private
  // suffix. A dotted public name, such as `shop.example.com`, and an IPv4 address, are reached anywhere. A name
  // that is one address, such as `127.0.0.1`, is the visitor's own computer.
  const privateName = !name.includes('.') || PRIVATE_NAMES.includes(name)
    || PRIVATE_SUFFIXES.some((suffix) => name.endsWith(suffix));
  return !privateName && !name.startsWith('127.');
}

// The words of a link's label: its escapes undone, and the address when it has no label of its own.
function labelWords(label: string, address: string): string {
  return label.replace(/\\([\\[\]()])/g, '$1').trim() || address;
}

/**
 * The text of a tool result with each link into an address no visitor reaches read as its label, the addresses
 * beneath it on lines of their own. Every other link is returned as it was, and so is a text with no such link.
 */
export function visitorReadyText(text: string): string {
  const addresses: string[] = [];
  const words = text.replace(MARKDOWN_LINK, (link, label: string, address: string) => {
    if (visitorReaches(address)) {
      return link;
    }
    const said = labelWords(label, address);
    // A link whose label is its address says the address once.
    if (said !== address) {
      addresses.push(address);
    }
    return said;
  });
  return addresses.length === 0 ? text : `${words.trimEnd()}\n\n${addresses.join('\n')}`;
}

// The parts of a tool result as the visitor reads them: the same list, with each text part made ready as above.
export function visitorReadyResult(parts: ToolResultPart[]): ToolResultPart[] {
  if (parts.every((part) => part.type !== 'text')) {
    return parts;
  }
  return parts.map((part) => (part.type === 'text' ? { ...part, text: visitorReadyText(part.text) } : part));
}
