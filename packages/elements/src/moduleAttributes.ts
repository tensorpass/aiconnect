// Reads the attributes every element shares into the props of a module: the instructions, the MCP
// server and whether its images reach the model, the copy, the language, the guards, the attachments
// and the TensorPass credit. `tool-images="false"` keeps the tools' images from the model. Lists, maps,
// the guards, the attachments and the credit's link are written as JSON in their attribute; one that
// does not parse or has a field of the wrong shape is reported in the console and left out, and a
// guards field the policy does not know is reported and skipped so the fields it knows stay on.
// `attachments` alone, with no value, takes every kind with the default caps, and `credit` alone draws
// the credit with its link to TensorPass. The module's heading is `heading`, since `title` would show as
// the browser's tooltip over the whole element. `approval` takes the mode of tool approval, `ask`, `auto`
// or `trust`; a policy with rules, whose `when` is a function, goes through the element's `approval`
// property (ModuleElement.tsx). `visitor` holds the site's ID of the visitor signed in to its accounts,
// and `visitor=""` says that nobody is.

import type { ApprovalMode, ApprovalSetting, GuardPolicy, ToolSource } from '@tensorpass/aiconnect';
import type { AttachmentPolicy } from '@tensorpass/aiconnect/attachments';
import { builtInModuleMessages } from '@tensorpass/aiconnect-react';
import { isOn } from './booleanAttribute.ts';
import { spokenLanguage } from './languageTag.ts';
import type { ReactNode } from 'react';
import type { AiModuleProps, Locale, ModuleCredit } from '@tensorpass/aiconnect-react';

export const SHARED_ATTRIBUTES = [
  'system', 'mcp', 'tool-images', 'heading', 'intro', 'placeholder', 'suggestions', 'tool-labels', 'locale', 'guards',
  'attachments', 'credit', 'approval', 'visitor',
];

function jsonAttribute<T>(element: HTMLElement, name: string, valid: (value: unknown) => value is T): T | undefined {
  const raw = element.getAttribute(name);
  if (raw === null) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (valid(value)) {
      return value;
    }
  } catch {
    // Reported below with the shape the attribute takes.
  }
  console.error(`<${element.localName}> ignores its ${name} attribute, which is not valid JSON of the right shape.`);
  return undefined;
}

const isStringList = (value: unknown): value is string[] => (
  Array.isArray(value) && value.every((item) => typeof item === 'string')
);

const isStringMap = (value: unknown): value is Record<string, string> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.values(value).every((item) => typeof item === 'string')
);

// A regular expression's source, read with `flags` as the guard reads it: the question guard reads a site's
// patterns with the Unicode flag, under which a source such as `\-` outside a class is no longer valid.
const isPattern = (value: string, flags = ''): boolean => {
  try {
    return Boolean(new RegExp(value, flags));
  } catch {
    return false;
  }
};

const isText = (field: unknown): boolean => typeof field === 'string';
const isPositiveInteger = (field: unknown): boolean => Number.isInteger(field) && (field as number) > 0;
const isPatternList = (field: unknown): boolean => isStringList(field) && field.every((value) => isPattern(value));
const isUnicodePatternList = (field: unknown): boolean => (
  isStringList(field) && field.every((value) => isPattern(value, 'u'))
);

// The check of each field of `GuardPolicy`, with each pattern a regular expression's source. The type names
// every field, so a field added to the policy fails to compile here until the attribute knows how to read it.
const GUARD_FIELDS: { [Field in keyof GuardPolicy]-?: (field: unknown) => boolean } = {
  maxInputLength: isPositiveInteger,
  maxAttachmentText: isPositiveInteger,
  scope: isText,
  allowedLinkHosts: isStringList,
  allowedEmails: isStringList,
  denyPatterns: isPatternList,
  withholdPatterns: isPatternList,
  questionPatterns: isUnicodePatternList,
  visibleTools: isStringList,
  safeAnswer: isText,
};

// The words the console uses for each field's shape, named when a known field has the wrong one.
const GUARD_FIELD_SHAPES: { [Field in keyof GuardPolicy]-?: string } = {
  maxInputLength: 'a positive integer',
  maxAttachmentText: 'a positive integer',
  scope: 'a string',
  allowedLinkHosts: 'a list of strings',
  allowedEmails: 'a list of strings',
  denyPatterns: 'a list of valid patterns',
  withholdPatterns: 'a list of valid patterns',
  questionPatterns: 'a list of valid Unicode patterns',
  visibleTools: 'a list of strings',
  safeAnswer: 'a string',
};

const isGuardField = (name: string): name is keyof GuardPolicy => Object.hasOwn(GUARD_FIELDS, name);

// The guards in JSON: an object of the fields of `GuardPolicy`, each of the right shape. A field the
// policy does not know is skipped with a line in the console, so a shared settings object does not turn
// the site's guards off. A known field of the wrong shape still drops the whole policy.
function guardsOf(element: HTMLElement): GuardPolicy | undefined {
  const raw = element.getAttribute('guards');
  if (raw === null) {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Reported below with the shape the attribute takes.
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    console.error(`<${element.localName}> ignores its guards attribute, which is not valid JSON of the right shape.`);
    return undefined;
  }
  const policy: Record<string, unknown> = {};
  const skipped: string[] = [];
  for (const [name, field] of Object.entries(value)) {
    if (!isGuardField(name)) {
      skipped.push(name);
    } else if (!GUARD_FIELDS[name](field)) {
      console.error(`<${element.localName}> ignores its guards attribute: ${JSON.stringify(name)} is not `
        + `${GUARD_FIELD_SHAPES[name]}.`);
      return undefined;
    } else {
      policy[name] = field;
    }
  }
  if (skipped.length > 0) {
    console.error(`<${element.localName}> skips unknown guards ${skipped.length === 1 ? 'field' : 'fields'}: `
      + `${skipped.map((name) => JSON.stringify(name)).join(', ')}.`);
  }
  return policy as GuardPolicy;
}

const ATTACHMENT_SWITCHES = ['images', 'files', 'voice'];
const ATTACHMENT_CAPS = ['maxBytes', 'maxFiles'];

// The attachments in JSON: the fields of `AttachmentPolicy`.
const isAttachmentPolicy = (value: unknown): value is AttachmentPolicy => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.entries(value).every(([name, field]) => {
    if (ATTACHMENT_SWITCHES.includes(name)) {
      return typeof field === 'boolean';
    }
    if (ATTACHMENT_CAPS.includes(name)) {
      return Number.isInteger(field) && (field as number) > 0;
    }
    return name === 'accept' && isStringList(field);
  });
};

// The credit in JSON: `{ "href": "..." }`, the site's own address for its link.
const isCreditLink = (value: unknown): value is { href: string } => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.entries(value).every(([name, field]) => name === 'href' && typeof field === 'string')
);

// An attribute that turns something on, alone or with its settings in JSON. Astro, React 18 and Svelte write a boolean
// as text, so `true` is the attribute alone and `false` is no attribute.
function switchAttribute<T>(element: HTMLElement, name: string, alone: T, valid: (value: unknown) => value is T) {
  if (!isOn(element, name)) {
    return undefined;
  }
  const value = element.getAttribute(name)?.trim();
  return value === '' || value === 'true' ? alone : jsonAttribute(element, name, valid);
}

// `tool-images` is on unless it reads `false`. Any other value is reported in the console and leaves it on.
function toolImagesOf(element: HTMLElement): boolean | undefined {
  const raw = element.getAttribute('tool-images');
  if (raw === null || raw === '' || raw === 'true') {
    return undefined;
  }
  if (raw === 'false') {
    return false;
  }
  console.error(`<${element.localName}> reads tool-images="false" or "true", not ${JSON.stringify(raw)}.`);
  return undefined;
}

const APPROVAL_MODES: readonly ApprovalMode[] = ['ask', 'auto', 'trust'];

// The mode of tool approval, and Ask for `approval` alone. Any other value is reported in the console and takes Ask,
// the mode that shows a card for each call: a site that wrote the attribute wants its calls approved.
function approvalOf(element: HTMLElement): ApprovalMode | undefined {
  const raw = element.getAttribute('approval');
  if (raw === null) {
    return undefined;
  }
  const value = raw.trim();
  const mode = value === '' ? 'ask' : APPROVAL_MODES.find((each) => each === value);
  if (!mode) {
    console.error(`<${element.localName}> reads approval="ask", "auto" or "trust", not ${JSON.stringify(raw)}, so it `
      + 'asks before each call.');
  }
  return mode ?? 'ask';
}

export function localeOf(element: HTMLElement): Locale {
  const locale = element.getAttribute('locale');
  if (locale === null) {
    return 'en';
  }
  const spoken = spokenLanguage(locale, builtInModuleMessages);
  if (spoken) {
    return spoken;
  }
  console.error(`<${element.localName}> speaks ${Object.keys(builtInModuleMessages).join(', ')}, not ${locale}.`);
  return 'en';
}

export function moduleProps(element: HTMLElement): Omit<AiModuleProps, 'tools'> {
  const text = (name: string) => element.getAttribute(name) ?? undefined;
  return {
    system: element.getAttribute('system') ?? '',
    mcp: text('mcp'),
    toolImages: toolImagesOf(element),
    title: text('heading'),
    intro: text('intro'),
    placeholder: text('placeholder'),
    suggestions: jsonAttribute(element, 'suggestions', isStringList),
    toolLabels: jsonAttribute(element, 'tool-labels', isStringMap),
    guards: guardsOf(element),
    attachments: switchAttribute(element, 'attachments', {}, isAttachmentPolicy),
    credit: switchAttribute<ModuleCredit>(element, 'credit', true, isCreditLink),
    approval: approvalOf(element),
    visitor: element.getAttribute('visitor')?.trim(),
  };
}

// What an element holds besides its attributes: the `tools`, `approval` and `renderToolResults` properties, and the
// page's footer.
export interface ElementExtras {
  tools?: ToolSource;
  approval?: ApprovalSetting;
  renderToolResults?: AiModuleProps['renderToolResults'];
  footer?: ReactNode;
}

// The props an element gives its module. The `approval` property, a whole policy, wins over the attribute's mode.
export function elementProps(element: HTMLElement, { approval, ...extras }: ElementExtras): AiModuleProps {
  const attributes = moduleProps(element);
  return { ...attributes, ...extras, approval: approval ?? attributes.approval };
}
