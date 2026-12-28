# Publishes the bookshop's MCP Server Card and AI Catalog (SEP-2127), mirroring
# examples/web-components/discovery.mjs so apps that open the page discover /api/mcp automatically.

from __future__ import annotations

from urllib.parse import urljoin, urlsplit

MCP_PATH = "/api/mcp"
SERVER_CARD_PATH = "/mcp/server-card"
AI_CATALOG_PATH = "/.well-known/ai-catalog.json"
SERVER_CARD_TYPE = "application/mcp-server-card+json"
AI_CATALOG_TYPE = "application/ai-catalog+json"

_SERVER_CARD_SCHEMA = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json"


def _forwarded_proto(header_value: str | None) -> str | None:
    if not header_value:
        return None
    first = header_value.split(",")[0].strip().lower()
    return first if first in ("http", "https") else None


def request_origin(
    host: str | None,
    *,
    is_secure: bool = False,
    forwarded_proto: str | None = None,
    fallback_port: int = 8000,
) -> str:
    """Build the origin used in the Server Card's Streamable HTTP endpoint URL.

    Missing or malformed Host/X-Forwarded-Proto headers fall back safely to localhost.
    """
    scheme = "https" if is_secure or _forwarded_proto(forwarded_proto) == "https" else "http"
    cleaned_host = (host or "").strip()
    if cleaned_host and not any(ch in cleaned_host for ch in " \t\r\n/@?#\\"):
        try:
            parsed = urlsplit(f"{scheme}://{cleaned_host}")
            if (
                parsed.hostname
                and not parsed.username
                and not parsed.password
                and parsed.path == ""
                and not parsed.query
                and not parsed.fragment
            ):
                return f"{parsed.scheme}://{parsed.netloc}"
        except ValueError:
            pass
    return f"http://localhost:{fallback_port}"


def server_card(origin: str) -> dict[str, object]:
    """Return the SEP-2127 MCP Server Card pointing at /api/mcp."""
    return {
        "$schema": _SERVER_CARD_SCHEMA,
        "name": "bookshop",
        "title": "Bookshop",
        "version": "0.1.0",
        "description": "Search the bookshop's catalog by mood and page length.",
        "remotes": [{"type": "streamable-http", "url": urljoin(origin.rstrip("/") + "/", MCP_PATH.lstrip("/"))}],
    }


def ai_catalog() -> dict[str, object]:
    """Return the /.well-known/ai-catalog.json document referencing the Server Card."""
    return {
        "specVersion": "1.0",
        "entries": [
            {
                "identifier": "urn:air:bookshop:mcp:catalog",
                "type": SERVER_CARD_TYPE,
                "url": SERVER_CARD_PATH,
            }
        ],
    }
