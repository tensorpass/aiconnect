# Django views for the bookshop page, SEP-2127 MCP discovery documents, and stateless /api/mcp endpoint.

from __future__ import annotations

import json

from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.shortcuts import render
from django.views.decorators.csrf import csrf_exempt

from . import catalog, cors, discovery, mcp
from .rate_limit import RateLimiter

rate_limiter = RateLimiter(limit=60, window_seconds=60.0)


def _json_response(payload: dict[str, object], status: int = 200, content_type: str = "application/json") -> HttpResponse:
    return HttpResponse(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        status=status,
        content_type=f"{content_type}; charset=utf-8",
    )


def _visitor_address(request: HttpRequest) -> str:
    trusted_header = settings.MCP_TRUSTED_IP_HEADER
    if trusted_header:
        value = request.headers.get(trusted_header, "").strip()
        if value:
            return value
    return request.META.get("REMOTE_ADDR", "unknown")


def index(request: HttpRequest) -> HttpResponse:
    """Render the server-side bookshop catalog with the <aiconnect-chat> Web Component."""
    return render(
        request,
        "bookshop/index.html",
        {
            "books": catalog.BOOKS,
            "aiconnect_site_key": settings.TENSORPASS_SITE_KEY,
        },
    )


def server_card_view(request: HttpRequest) -> HttpResponse:
    """Serve the SEP-2127 MCP Server Card at /mcp/server-card."""
    if request.method not in ("GET", "HEAD"):
        response = HttpResponse(status=405)
        response["Allow"] = "GET, HEAD"
        return response

    origin = discovery.request_origin(
        request.get_host(),
        is_secure=request.is_secure(),
        forwarded_proto=request.headers.get("X-Forwarded-Proto"),
    )
    response = _json_response(discovery.server_card(origin), content_type=discovery.SERVER_CARD_TYPE)
    if request.method == "HEAD":
        response.content = b""
    return response


def ai_catalog_view(request: HttpRequest) -> HttpResponse:
    """Serve /.well-known/ai-catalog.json referencing the MCP Server Card."""
    if request.method not in ("GET", "HEAD"):
        response = HttpResponse(status=405)
        response["Allow"] = "GET, HEAD"
        return response

    response = _json_response(discovery.ai_catalog(), content_type=discovery.AI_CATALOG_TYPE)
    if request.method == "HEAD":
        response.content = b""
    return response


@csrf_exempt
def mcp_endpoint(request: HttpRequest) -> HttpResponse:
    """Serve the bookshop MCP server over stateless Streamable HTTP.

    CSRF exemption is scoped strictly to this read-only JSON-RPC API endpoint;
    browser Origin headers are checked against the request host, Sec-Fetch-Site,
    and the explicit ALLOWED_ORIGIN allow-list.
    """
    origin = request.headers.get("Origin")
    sec_fetch_site = request.headers.get("Sec-Fetch-Site")
    host = request.get_host()
    allowed_origin = settings.ALLOWED_ORIGIN

    if (
        origin
        and not cors.own_origin(origin, host, sec_fetch_site)
        and not cors.origin_allowed(origin, allowed_origin)
    ):
        return HttpResponse(status=403)

    headers = cors.cors_headers(
        origin,
        allowed_origin,
        request.headers.get("Access-Control-Request-Headers"),
    )

    if request.method == "OPTIONS":
        response = HttpResponse(status=204)
        for key, value in headers.items():
            response[key] = value
        return response

    if request.method != "POST":
        response = HttpResponse(status=405)
        response["Allow"] = "POST, OPTIONS"
        for key, value in headers.items():
            response[key] = value
        return response

    allowed, retry_after = rate_limiter.take(_visitor_address(request))
    if not allowed:
        response = _json_response(
            mcp.jsonrpc_error(None, mcp.SERVER_ERROR, "Too many requests, retry later."),
            status=429,
        )
        response["Retry-After"] = str(retry_after)
        for key, value in headers.items():
            response[key] = value
        return response

    payload, status = mcp.handle_jsonrpc_body(request.body)
    if payload is None:
        response = HttpResponse(status=status)
    else:
        response = HttpResponse(
            json.dumps(payload, ensure_ascii=False),
            status=status,
            content_type="application/json",
        )
    response["Cache-Control"] = "no-store"
    for key, value in headers.items():
        response[key] = value
    return response
