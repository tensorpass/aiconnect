# The bookshop's catalog and its one search tool, matching the other examples in this repository.
# It holds no Django code, so tests and tools can import it directly without starting a server.

from __future__ import annotations

import json
import math
from typing import Any

BOOKS: tuple[dict[str, Any], ...] = (
    {
        "title": "The Left Hand of Darkness",
        "author": "Ursula K. Le Guin",
        "mood": ["thoughtful", "cold"],
        "pages": 304,
    },
    {
        "title": "Piranesi",
        "author": "Susanna Clarke",
        "mood": ["dreamy", "calm", "mysterious"],
        "pages": 272,
    },
    {
        "title": "The Hobbit",
        "author": "J. R. R. Tolkien",
        "mood": ["cosy", "adventurous"],
        "pages": 310,
    },
    {
        "title": "Project Hail Mary",
        "author": "Andy Weir",
        "mood": ["funny", "adventurous", "hopeful"],
        "pages": 496,
    },
    {
        "title": "Gilead",
        "author": "Marilynne Robinson",
        "mood": ["calm", "thoughtful", "hopeful"],
        "pages": 247,
    },
)

# Offer only the catalog's own mood words in the enum: a spelling outside them (like "cozy" for "cosy")
# would match no book.
MOODS: tuple[str, ...] = tuple(sorted({mood for book in BOOKS for mood in book["mood"]}))

# A limit above the longest book filters nothing, so the schema caps maxPages here.
LONGEST_BOOK: int = max(book["pages"] for book in BOOKS)

SEARCH_BOOKS = "search_books"

BOOK_TOOLS: list[dict[str, Any]] = [
    {
        "name": SEARCH_BOOKS,
        "title": "Search the catalog",
        # A model asked for the whole catalog would otherwise search mood by mood (#586).
        "description": (
            "Find books in the catalog by mood and maximum length, as JSON with each book's title, author, "
            "mood and pages. Each filter narrows the results, so send only the ones the visitor named. "
            "With no arguments it lists every book. If nothing matches, the answer is [] and a relaxed filter "
            "is the next try."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "mood": {
                    "type": "string",
                    "enum": list(MOODS),
                    "description": "The mood the visitor asks for. Leave it out for any mood.",
                },
                "maxPages": {
                    "type": "number",
                    "maximum": LONGEST_BOOK,
                    "description": "The most pages a book may have. Leave it out for any length.",
                },
            },
        },
        # readOnlyHint tells an MCP client this tool only reads published catalog data.
        "annotations": {"readOnlyHint": True, "openWorldHint": False},
    }
]


def read_max_pages(value: Any) -> tuple[float | None, str | None]:
    """Parse maxPages from a number, numeric string, or None/omitted.

    Returns (limit_or_none, error_message_or_none). A non-numeric value returns a
    message the model can read and correct instead of silently dropping the filter.
    """
    if value is None:
        return None, None
    if isinstance(value, bool):
        return None, _invalid_limit_error(value)
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return None, _invalid_limit_error(value)
        try:
            number = float(stripped)
        except ValueError:
            return None, _invalid_limit_error(value)
    elif isinstance(value, (int, float)):
        number = float(value)
    else:
        return None, _invalid_limit_error(value)

    if not math.isfinite(number):
        return None, _invalid_limit_error(value)
    return number, None


def _invalid_limit_error(value: Any) -> str:
    return (
        "maxPages must be a number of pages, such as 300, or left out. "
        f"It was {json.dumps(value)}."
    )


def search_books(args: dict[str, Any]) -> tuple[list[dict[str, Any]] | None, str | None]:
    """Filter books by optional mood and maxPages.

    Returns (books, error_message).
    """
    limit, error = read_max_pages(args.get("maxPages"))
    if error is not None:
        return None, error

    raw_mood = args.get("mood")
    mood = raw_mood.strip().lower() if isinstance(raw_mood, str) else None
    if raw_mood is not None and not isinstance(raw_mood, str):
        return None, f"mood must be a string from {', '.join(MOODS)}, or left out."

    matches = [
        book
        for book in BOOKS
        if (not mood or mood in book["mood"]) and (limit is None or book["pages"] <= limit)
    ]
    return matches, None
