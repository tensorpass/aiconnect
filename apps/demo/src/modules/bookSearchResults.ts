
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import { SEARCH_BOOKS } from '../bookCatalog.ts';
import type { Book } from '../bookCatalog.ts';

function isBook(value: unknown): value is Book {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const book = value as Record<string, unknown>;

  return (
    typeof book.title === 'string' &&
    typeof book.author === 'string' &&
    Array.isArray(book.mood) &&
    book.mood.every((mood) => typeof mood === 'string') &&
    typeof book.pages === 'number' &&
    Number.isFinite(book.pages) &&
    typeof book.cover === 'string'
  );
}

function readBooks(result: string): Book[] {
  try {
    const parsed: unknown = JSON.parse(result);
    return Array.isArray(parsed) ? parsed.filter(isBook) : [];
  } catch {
    return [];
  }
}

export function foundBooks(turn: ChatTurn): Book[] {
  const found = new Map<string, Book>();

  for (const { call, result } of turn.tools) {
    if (call.name !== SEARCH_BOOKS || !result || result.startsWith('Tool error:')) {
      continue;
    }

    for (const book of readBooks(result)) {
      found.set(book.title, book);
    }
  }

  return [...found.values()];
}
