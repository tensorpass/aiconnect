# CORS and Origin checks for the bookshop's MCP endpoint, mirroring examples/web-components/cors.mjs.
# No request to /api/mcp carries credentials, so an ALLOWED_ORIGIN of * answers with *.

from __future__ import annotations

from urllib.parse import urlsplit

PREFLIGHT_MAX_AGE_SECONDS = "600"
MCP_EXPOSE_HEADERS = "mcp-session-id"


def _allow_list(allowed: str) -> list[str]:
    return [item.strip().rstrip("/") for item in (allowed or "").split(",") if item.strip()]


def _host_of(origin: str) -> str | None:
    try:
        parsed = urlsplit(origin)
        return parsed.netloc or None
    except ValueError:
        return None


def own_origin(origin: str, host: str, sec_fetch_site: str | None = None) -> bool:
    """Return True when Origin matches the request host or Sec-Fetch-Site is same-origin."""
    if sec_fetch_site == "same-origin":
        return True
    return bool(host) and _host_of(origin) == host


def origin_allowed(origin: str, allowed: str) -> bool:
    """Return True when Origin appears in ALLOWED_ORIGIN or * is configured."""
    entries = _allow_list(allowed)
    return "*" in entries or origin.rstrip("/") in entries


def cors_headers(
    origin: str | None,
    allowed: str,
    requested_headers: str | None = None,
) -> dict[str, str]:
    """Build CORS headers for an allowed cross-origin browser request.

    Echoes Access-Control-Request-Headers rather than fixing a static list because the
    MCP 2026-07-28 client sends mcp-method, mcp-name, and Mcp-Param headers on preflight.
    """
    if not origin or not origin_allowed(origin, allowed):
        return {}

    any_origin = "*" in _allow_list(allowed)
    headers = {
        "Access-Control-Allow-Origin": "*" if any_origin else origin,
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Max-Age": PREFLIGHT_MAX_AGE_SECONDS,
        "Access-Control-Expose-Headers": MCP_EXPOSE_HEADERS,
    }
    if not any_origin:
        headers["Vary"] = "Origin"
    if requested_headers:
        headers["Access-Control-Allow-Headers"] = requested_headers
    return headers
