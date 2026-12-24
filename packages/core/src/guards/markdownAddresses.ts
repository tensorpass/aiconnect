// The addresses of an answer's Markdown, read as a site's own renderer would draw them, since a site may render
// the answer with its own Markdown renderer: images, links, reference definitions and autolinks with every
// spelling a renderer gives their destination, and bare web addresses. Each search reads a stretch of the answer
// once, and a streamed answer's next check resumes each one where it may still read the answer differently
// (openPattern.ts), so the guard reads each piece in time proportional to the piece.

import { decodeCharacterReferences } from './characterReferences.ts';
import type { Finding } from './htmlAddresses.ts';
import { matchesFrom, openSearch } from './openPattern.ts';
import type { Matches } from './openPattern.ts';

// A Markdown image: `![`, its text, which may run over several lines and hold brackets, as in `![a [b] c](`, and
// the `]` that closes it, followed by `(` for an inline image, or by anything once the answer holds a reference
// definition, for an image written as a reference: `![x][r]`, `![r][]` and `![r]` load the address of the
// definition `[r]: …`. Which `]` closes the text depends on the renderer: CommonMark counts brackets in pairs, a
// code span hides the ones inside it, and a renderer's label rules differ, so every `]` after an `![` of the same
// paragraph counts as its closing one. A blank line ends the paragraph, and no image runs over it. The text is read
// once, from one bracket, backslash or line break to the next: a pattern with a lookbehind such as
// `(?<=!\[[^\]]*)\]\(` costs under 1 ms at 256 KB in V8, but JavaScriptCore, the engine of Safari and of every iOS
// browser, reads back to the text's start from each position, and a 4 KB answer streamed in 4 character pieces
// spent about 20 s in it. An image tag of the answer's HTML is read with its HTML.
// A `](` is read as one mark, so a `]` that ends the text read so far waits for the character after it.
const IMAGE_MARKS = /\\[\s\S]|!\[|\]\(?|\n[\t\r ]*\n/g;
// An address holds its parentheses in pairs, as Wikipedia's `/wiki/Mercury_(planet)` does, so a closing
// parenthesis with no opening one before it ends the address, as the one closing a Markdown link or an
// aside does. Cut at the first one, a tool's own address would no longer match the field that gave it.
// The modules' Markdown (answerMarkdown.ts in the React package) reads an address the same way.
const LINK_DESTINATION = String.raw`(?:[^()\s>]|\([^()\s>]*\)|\()+`;
const BARE_ADDRESS = String.raw`(?:[^\s()\]>"'\x60*]|\([^\s()\]>"'\x60*]*\)|\()+`;
// A Markdown link's destination: in angle brackets, which CommonMark lets hold spaces, or bare. Raw HTML is
// read by htmlAddresses.ts.
const MARKDOWN_DESTINATION = new RegExp(String.raw`\]\(\s*(?:<([^<>\n]*)>|<?(${LINK_DESTINATION}))`, 'g');
// A link reference definition, `[label]: destination`, which an image or a link elsewhere in the answer points
// to by its label. It starts a line, after the marks of a quote or a list item, and its destination may sit on
// the next line, after the quote's marks again. The destination is read ahead without being taken, so the
// definition on the next line is read from its own start.
const REFERENCE_DEFINITION = new RegExp(String.raw`^[\t >*+\-\d.)]*\[(?:\\.|[^\\[\]])+\]:`
  + String.raw`(?=[\s>]*(?:<([^<>\n]*)>|(\S+)))`, 'gmd');
// A CommonMark autolink, `<scheme:address>`, which a renderer links whatever its scheme.
const AUTOLINK = /<([a-z][a-z\d+.-]{1,31}:[^\s<>]*)>/gi;
// Web addresses are read in their own pass over the whole answer. A link's destination can run past a
// pair, as `[notes]((1)https://attacker.example/x` does, and it would hide the address written after it
// from a single pass, while a renderer of the site's own still draws that address as a link. An address is read
// wherever it starts, right after a letter too, since a renderer such as marked links `www.` there.
const WEB_ADDRESS = new RegExp(String.raw`(https?:\/\/${BARE_ADDRESS})|(www\.${BARE_ADDRESS})`, 'gi');
// A web address may name a user before its host, as in `https://user@host/`. markdown-it with `linkify: true` reads
// that name as linkify-it 5 does, across every character but a space, a control, `/`, `[`, `]`, `(` and `)`, and
// the browser takes the host after its last `@`. So markdown-it links `https://"secret"@attacker.example/x` and
// `https://shop.example"@attacker.example/x` to attacker.example, and marked links the second one and
// `www.shop.example"@attacker.example/x` there too. WEB_ADDRESS ends an address at a quote, a backtick, `*`, `>` or a
// U+FEFF, as the modules' Markdown does, so it read the first one as no address and the others as the shop's own.
// This search reads the name whole when it holds one of these characters, and each address it finds is judged
// beside the one WEB_ADDRESS reads at the same place. It covers `ftp://` too, which markdown-it links. The name is
// read in stretches that each end at one of these characters, and a stretch never runs over a `www.`, which is read
// from there, so a run of them is read once.
const USER_INFO_STOP = String.raw`"'\x60*>\uFEFF`;
const USER_INFO_CHARACTER = String.raw`(?!www\.)[^\p{Z}\p{Cc}\/[\]()${USER_INFO_STOP}]`;
const USER_INFO_ADDRESS = new RegExp(String.raw`(?:https?:\/\/|ftp:\/\/|(www\.))`
  + String.raw`(?:${USER_INFO_CHARACTER}*[${USER_INFO_STOP}])+${USER_INFO_CHARACTER}*@${BARE_ADDRESS}`, 'giu');
// A backslash before ASCII punctuation, which CommonMark reads as that character alone.
const MARKDOWN_ESCAPE = /\\([!-/:-@[-\x60{-~])/g;
// A backslash before a parenthesis or at a destination's end: CommonMark reads the parenthesis as part of the
// destination, which the guard's reading may end at, so the rest of the destination is unknown.
const ESCAPED_END = /\\(?:[()]|$)/;
const SENTENCE_PUNCTUATION = '.,;:!?';

const SEARCHES = {
  images: openSearch(IMAGE_MARKS),
  links: openSearch(MARKDOWN_DESTINATION),
  references: openSearch(REFERENCE_DEFINITION),
  autolinks: openSearch(AUTOLINK),
  webAddresses: openSearch(WEB_ADDRESS),
  userInfoAddresses: openSearch(USER_INFO_ADDRESS),
};

type Search = keyof typeof SEARCHES;

// The images read so far: whether an `![` of the current paragraph is open, where a `]` after it closed an
// image's text, and where one closed it before `(`, or -1.
interface Images {
  open: boolean;
  labelled: number;
  inline: number;
}

// What the reading of a streamed answer keeps between two checks: where each search resumes, the images read
// before the images' resume, and whether the answer holds a reference definition before the references' one.
export interface MarkdownReading {
  resume: Record<Search, number>;
  images: Images;
  referenced: boolean;
}

export const NO_MARKDOWN_READ: MarkdownReading = {
  resume: { images: 0, links: 0, references: 0, autolinks: 0, webAddresses: 0, userInfoAddresses: 0 },
  images: { open: false, labelled: -1, inline: -1 },
  referenced: false,
};

// An address without the punctuation that closes the sentence around it. A pattern anchored at the end tried
// each character of a run of dots and read the run from each, 114 ms for one check of a 16k run, so the run is
// read once, from the end.
function withoutSentencePunctuation(address: string): string {
  let end = address.length;
  while (end > 0 && SENTENCE_PUNCTUATION.includes(address[end - 1])) {
    end -= 1;
  }
  return address.slice(0, end);
}

// Every spelling a renderer may give a Markdown destination: as written, with CommonMark's backslash escapes
// read, and with its character references decoded, which a renderer writes into the href for the browser to
// decode, so `[x](&#x2F;&#x2F;evil.example)` links to `//evil.example`.
function markdownSpellings(destination: string): string[] {
  const unescaped = destination.replace(MARKDOWN_ESCAPE, '$1');
  const spellings = [destination, unescaped].flatMap((spelling) => [spelling, decodeCharacterReferences(spelling)]);
  return [...new Set(spellings)];
}

// A Markdown destination is unreadable when a renderer may read it further than the guard did: past a `>`, which
// CommonMark keeps in a bare destination, or past an escaped parenthesis. One that holds `](` hides the start of
// another link's destination, which the guard's single pass then never reads.
function destinationFindings(destination: string, end: number, runsOn: boolean): Finding[] {
  if (runsOn || destination.includes('](') || ESCAPED_END.test(destination)) {
    return [{ kind: 'unreadable', value: destination, end }];
  }
  return markdownSpellings(destination).map((value) => ({ kind: 'address', value, end }));
}

// The images after `images`, read from the marks that follow.
function readImages(marks: RegExpExecArray[], images: Images): Images {
  let { open, labelled, inline } = images;
  for (const { 0: mark, index } of marks) {
    if (mark === '![') {
      open = true;
    } else if (mark.startsWith('\n')) {
      open = false;
    } else if (open && mark.startsWith(']')) {
      labelled = labelled === -1 ? index : labelled;
      inline = inline === -1 && mark === '](' ? index : inline;
    }
  }
  return { open, labelled, inline };
}

function linkFindings(text: string, match: RegExpExecArray): Finding[] {
  const [whole, angled, bare] = match;
  const end = match.index + whole.length;
  return destinationFindings(angled ?? bare, end, angled === undefined && text[end] === '>');
}

function referenceFindings(text: string, match: RegExpExecArray): Finding[] {
  const [, angled, bare] = match;
  const end = match.indices?.[angled === undefined ? 2 : 1]?.[1] ?? text.length;
  return destinationFindings(angled ?? bare, end, false);
}

const autolinkFindings = (text: string, match: RegExpExecArray) => (
  destinationFindings(match[1], match.index + match[0].length - 1, false)
);

// Every web address the answer writes, inside a link or not.
function webAddressFindings(text: string, match: RegExpExecArray): Finding[] {
  const [whole, bare, www] = match;
  const value = `${www ? 'https://' : ''}${withoutSentencePunctuation(bare ?? www)}`;
  return [{ kind: 'address', value, end: match.index + whole.length }];
}

// A web address whose user's name holds a character WEB_ADDRESS ends an address at, judged whole, with `https://`
// before a `www.` one, as the modules open it.
function userInfoAddressFindings(text: string, match: RegExpExecArray): Finding[] {
  const [whole, www] = match;
  const value = `${www ? 'https://' : ''}${withoutSentencePunctuation(whole)}`;
  return [{ kind: 'address', value, end: match.index + whole.length }];
}

// What each search's matches give, in the order a check of the whole answer judges them.
const FINDINGS = {
  links: linkFindings, references: referenceFindings, autolinks: autolinkFindings, webAddresses: webAddressFindings,
  userInfoAddresses: userInfoAddressFindings,
};

const SEARCH_NAMES = ['images', 'links', 'references', 'autolinks', 'webAddresses', 'userInfoAddresses'] as const;

// The image of the answer, from the marks read after the images' resume and the references found: those before
// the resume are final and kept for the next check, those after it are read again then.
function imageFindings(images: Matches, referenced: boolean, kept: Images): Finding[] {
  const latest = readImages(images.found.filter((mark) => mark.index >= images.resume), kept);
  if (latest.inline !== -1) {
    return [{ kind: 'image', value: '![', end: latest.inline }];
  }
  return referenced && latest.labelled !== -1 ? [{ kind: 'image', value: '![', end: latest.labelled }] : [];
}

// The answer's Markdown images, the destinations of its links, images, reference definitions and autolinks, and
// its web addresses, read from where `read` resumes, and the reading the next check resumes from. Every item
// before a search's resume is the same in any longer answer, so only those after it are read again.
export function readMarkdown(text: string, read: MarkdownReading): { findings: Finding[]; read: MarkdownReading } {
  const found = {} as Record<Search, Matches>;
  const resume = { ...read.resume };
  for (const name of SEARCH_NAMES) {
    found[name] = matchesFrom(SEARCHES[name], text, read.resume[name]);
    resume[name] = found[name].resume;
  }
  const { images, references } = found;
  const kept = readImages(images.found.filter((mark) => mark.index < images.resume), read.images);
  const image = imageFindings(images, read.referenced || references.found.length > 0, kept);
  const findings = (['links', 'references', 'autolinks', 'webAddresses', 'userInfoAddresses'] as const)
    .flatMap((name) => found[name].found.flatMap((match) => FINDINGS[name](text, match)));
  const referenced = read.referenced || references.found.some((match) => match.index < references.resume);
  return { findings: [...image, ...findings], read: { resume, images: kept, referenced } };
}
