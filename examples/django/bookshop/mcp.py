# Stateless Streamable HTTP MCP (JSON-RPC 2.0) handler for the bookshop's /api/mcp endpoint.
# Uses only Python's standard library so the example stays small, auditable, and dependency-free beyond Django.
# Advertises the 2025-* MCP revisions whose JSON-RPC wire format this module implements; when an MCP 2.x client
# probes for 2026-07-28 first, it negotiates down automatically to the 2025 handshake.

from __future__ import annotations

import json
from typing import Any

from . import catalog

SUPPORTED_PROTOCOL_VERSIONS = (
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
)
DEFAULT_PROTOCOL_VERSION = "2025-03-26"
SERVER_INFO = {"name": "bookshop", "version": "0.1.0"}
# A JSON-RPC call to one tool is well under 16 KB (matching examples/nextjs/app/api/mcp/route.ts).
MAX_REQUEST_BYTES = 16_384

# JSON-RPC 2.0 and MCP error codes
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
SERVER_ERROR = -32000


def _jsonrpc_result(req_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def jsonrpc_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    """Build a JSON-RPC 2.0 error object."""
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": code, "message": message},
    }


def _call_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    if name != catalog.SEARCH_BOOKS:
        return {
            "isError": True,
            "content": [{"type": "text", "text": f"Unknown tool {name}"}],
        }
    books, error = catalog.search_books(arguments)
    if error is not None:
        return {
            "isError": True,
            "content": [{"type": "text", "text": error}],
        }
    return {
        "isError": False,
        "content": [{"type": "text", "text": json.dumps(books, ensure_ascii=False)}],
    }


def handle_jsonrpc_message(message: Any) -> tuple[dict[str, Any] | None, int]:
    """Handle one parsed JSON-RPC 2.0 message and return (response_or_none, http_status)."""
    if not isinstance(message, dict):
        return jsonrpc_error(None, INVALID_REQUEST, "Expected a JSON-RPC object."), 400

    if message.get("jsonrpc") != "2.0":
        return jsonrpc_error(message.get("id"), INVALID_REQUEST, "Field 'jsonrpc' must be '2.0'."), 400

    method = message.get("method")
    if not isinstance(method, str) or not method:
        return (
            jsonrpc_error(message.get("id"), INVALID_REQUEST, "Field 'method' must be a non-empty string."),
            400,
        )

    # Notifications carry no id and expect HTTP 202 with an empty body.
    if "id" not in message:
        return None, 202

    req_id = message.get("id")
    params = message.get("params")

    if method == "initialize":
        requested = params.get("protocolVersion") if isinstance(params, dict) else None
        negotiated = (
            requested if requested in SUPPORTED_PROTOCOL_VERSIONS else DEFAULT_PROTOCOL_VERSION
        )
        return (
            _jsonrpc_result(
                req_id,
                {
                    "protocolVersion": negotiated,
                    "capabilities": {"tools": {}},
                    "serverInfo": SERVER_INFO,
                },
            ),
            200,
        )

    if method == "ping":
        return _jsonrpc_result(req_id, {}), 200

    if method == "tools/list":
        return _jsonrpc_result(req_id, {"tools": catalog.BOOK_TOOLS}), 200

    if method == "tools/call":
        if not isinstance(params, dict):
            return jsonrpc_error(req_id, INVALID_PARAMS, "Field 'params' must be an object."), 200
        tool_name = params.get("name")
        if not isinstance(tool_name, str) or not tool_name:
            return jsonrpc_error(req_id, INVALID_PARAMS, "Parameter 'name' must be a non-empty string."), 200
        arguments = params.get("arguments")
        if arguments is None:
            arguments = {}
        if not isinstance(arguments, dict):
            return jsonrpc_error(req_id, INVALID_PARAMS, "Parameter 'arguments' must be an object."), 200
        return _jsonrpc_result(req_id, _call_tool(tool_name, arguments)), 200

    return jsonrpc_error(req_id, METHOD_NOT_FOUND, f"Method '{method}' not found."), 200


def handle_jsonrpc_body(raw_body: bytes) -> tuple[dict[str, Any] | None, int]:
    """Validate payload size, parse UTF-8 JSON, and dispatch to the MCP handler."""
    if len(raw_body) > MAX_REQUEST_BYTES:
        return (
            jsonrpc_error(
                None,
                SERVER_ERROR,
                f"Payload Too Large: Request body must not exceed {MAX_REQUEST_BYTES} bytes",
            ),
            413,
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return jsonrpc_error(None, PARSE_ERROR, "Invalid JSON payload."), 400

    return handle_jsonrpc_message(payload)
