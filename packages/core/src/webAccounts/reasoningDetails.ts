// The reasoning a model wrote before its tool calls, which OpenRouter asks to get back unchanged with those calls, so
// the model continues its reasoning once it reads their results. The session keeps it instead of the chat's messages:
// an AI SDK behind `AiConnect.fetch` rebuilds those in its own format, which has no place for it.
// https://openrouter.ai/docs/guides/best-practices/reasoning-tokens#preserving-reasoning

import { isArgumentObject } from '../toolArguments.ts';
import type { ToolCall, ToolDefinition } from '../types.ts';

// A block of reasoning, or a streamed piece of one. Fields not named here go back as they came.
export interface ReasoningDetail {
  type: string;
  text?: string | null;
  summary?: string | null;
  signature?: string | null;
  format?: string | null;
}

// The field each type streams in pieces. Any other type, such as `reasoning.encrypted`, comes whole.
const STREAMED_FIELDS = new Map<string, 'text' | 'summary'>([
  ['reasoning.text', 'text'],
  ['reasoning.summary', 'summary'],
]);

const isText = (value: unknown) => value === undefined || value === null || typeof value === 'string';

function isReasoning(piece: unknown): piece is ReasoningDetail {
  if (typeof piece !== 'object' || piece === null) {
    return false;
  }
  const { type, text, summary, signature, format } = piece as Record<string, unknown>;
  return typeof type === 'string' && [text, summary, signature, format].every(isText);
}

// Adds the pieces of a chunk to the blocks before them, as OpenRouter's own AI SDK provider joins them: a piece
// continues the last block when both have the same type, and a signature closes the block it signs. A piece in no known
// shape is left out, since the answer does not need it.
export function addReasoning(blocks: ReasoningDetail[], pieces: unknown): void {
  for (const piece of Array.isArray(pieces) ? pieces.filter(isReasoning) : []) {
    const field = STREAMED_FIELDS.get(piece.type);
    const last = blocks.at(-1);
    if (!field || last?.type !== piece.type || last.signature) {
      blocks.push({ ...piece });
      continue;
    }
    last[field] = `${last[field] ?? ''}${piece[field] ?? ''}`;
    last.signature ||= piece.signature;
    last.format ||= piece.format;
  }
}

const KEPT_ANSWERS = 256;

const keyOf = ({ id, name, arguments: args }: ToolCall) => JSON.stringify([id, name, args]);
const idAndNameOf = ({ id, name }: ToolCall) => JSON.stringify([id, name]);

// The arguments as an AI SDK sends them back once the tool's schema parsed them, with their keys sorted: a property the
// model left out has its default, inside objects and lists too. A default under `$ref`, `anyOf` or the like is not
// read, so a call that left such a property out gets no reasoning.
function asParsed(value: unknown, schema?: unknown): unknown {
  const { default: added, items, properties }: Record<string, unknown> = isArgumentObject(schema) ? schema : {};
  const given = value === undefined ? added : value;
  if (Array.isArray(given)) {
    return given.map((item) => asParsed(item, items));
  }
  if (!isArgumentObject(given)) {
    return given;
  }
  const schemas = isArgumentObject(properties) ? properties : {};
  const names = Object.keys({ ...schemas, ...given }).sort();
  return Object.fromEntries(names.map((name) => [name, asParsed(given[name], schemas[name])]));
}

function keep<T>(kept: Map<string, T>, key: string, value: T): void {
  kept.delete(key);
  kept.set(key, value);
  if (kept.size > KEPT_ANSWERS) {
    kept.delete(kept.keys().next().value!);
  }
}

// The reasoning of the answers one session gave, by the first tool call of each. A provider that sends no call ids, or
// the same ones again, can give two answers the same first call. Neither then gets reasoning, since the wrong one is
// worse than none. Writing or reading an answer moves it last, so the chats still going keep theirs while those of
// older chats leave.
//
// A call that comes back as its tool's schema parsed it can match only the last answer whose call had its id and name.
// An earlier one can be from another chat, since a provider can number its calls from 0 in each.
export class SessionReasoning {
  private readonly kept = new Map<string, ReasoningDetail[]>();
  private readonly lastById = new Map<string, { parsed: string; blocks: ReasoningDetail[] }>();

  write(calls: ToolCall[] | undefined, blocks: ReasoningDetail[], tools: ToolDefinition[] = []): void {
    if (calls?.length) {
      const [call] = calls;
      const key = keyOf(call);
      const own = this.kept.has(key) ? [] : blocks;
      keep(this.kept, key, own);
      const idAndName = idAndNameOf(call);
      const schema = tools.find(({ name }) => name === call.name)?.inputSchema;
      const parsed = JSON.stringify(asParsed(call.arguments, schema));
      keep(this.lastById, idAndName, { parsed, blocks: this.lastById.get(idAndName)?.parsed === parsed ? [] : own });
    }
  }

  read(calls: ToolCall[]): ReasoningDetail[] | undefined {
    const [call] = calls;
    const key = keyOf(call);
    const idAndName = idAndNameOf(call);
    const last = this.lastById.get(idAndName);
    let blocks = this.kept.get(key);
    if (blocks) {
      keep(this.kept, key, blocks);
    } else if (last && last.parsed === JSON.stringify(asParsed(call.arguments))) {
      keep(this.lastById, idAndName, last);
      blocks = last.blocks;
    }
    return blocks?.length ? blocks : undefined;
  }
}
