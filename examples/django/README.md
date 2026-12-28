# AI Connect example: a chat in a Django app

A server-rendered **Django** bookshop page using `@tensorpass/aiconnect-elements` (`<aiconnect-chat>`), a stateless Streamable HTTP MCP endpoint at `/api/mcp`, and SEP-2127 discovery documents at `/mcp/server-card` and `/.well-known/ai-catalog.json`.

It serves the same five-book catalog and `search_books` tool as the other examples in `examples/`, with only `Django` as a Python dependency and no server-side LLM API key.

## Run it

```bash
cd examples/django
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py runserver 8000
```

Open http://127.0.0.1:8000 in a desktop browser with AI Wallet installed and one account connected, or choose **Sign in with OpenRouter** in the chat. Ask for *"A calm book for tonight"* or *"An adventure under 320 pages"*.

On the first question, the browser's console may log a 400 and a 405 from `/api/mcp`. Both are part of the connection: the MCP client first probes for a newer revision of MCP than this server speaks, then checks for an event stream, which a stateless server does not offer.

## Your site key

The example runs without a site key. To enable free answers, Sign in with TensorPass, Explore listing, and the TensorPass connector, create a public site key and pass it in `TENSORPASS_SITE_KEY`:

```bash
npx @tensorpass/aiconnect site-key shop.example
export TENSORPASS_SITE_KEY="tpk_..."
python manage.py runserver 8000
```

## Discovery and cross-origin calls

- The page links `/mcp/server-card` with `<link rel="mcp">`, and `/.well-known/ai-catalog.json` lists the same Server Card (following SEP-2127).
- While the Django page and `/api/mcp` share one origin, no CORS allow-list is needed.
- To let another site call `/api/mcp` cross-origin, set `ALLOWED_ORIGIN` to one origin, a comma-separated list, or `*`:

```bash
ALLOWED_ORIGIN=https://mysite.example python manage.py runserver 8000
```

Preflights echo the request's `Access-Control-Request-Headers` (so the 2026-07-28 probe headers `mcp-method`, `mcp-name`, and `Mcp-Param` are allowed), return `Access-Control-Max-Age: 600`, and expose `mcp-session-id`. Disallowed origins receive `403`.

## Tests

```bash
python manage.py test
```

## Why stdlib JSON-RPC instead of the Python `mcp` SDK?

This example targets a minimal Django WSGI app with a single read-only tool. Keeping the stateless Streamable HTTP JSON-RPC 2.0 handler in `bookshop/mcp.py` (~120 lines of standard library code) keeps the example small, easy to audit, and free of ASGI/extra runtime dependencies. For a larger production server with many tools, resources, or MCP Tasks, swap `/api/mcp` for the official Python `mcp` SDK (`FastMCP` / `StreamableHTTPSessionManager`).

## Files

| File | What it does |
| --- | --- |
| `bookshop/catalog.py` | The five books and the `search_books` tool |
| `bookshop/mcp.py` | Stateless Streamable HTTP JSON-RPC 2.0 handler (stdlib only, 16 KB body cap) |
| `bookshop/cors.py` | Same-origin checks and dynamic CORS preflight headers |
| `bookshop/discovery.py` | SEP-2127 Server Card and AI Catalog builders |
| `bookshop/rate_limit.py` | Bounded fixed-window limiter (60 req/min per IPv4 or IPv6 `/64`) |
| `bookshop/views.py` | Page view, discovery views, and `/api/mcp` endpoint |
| `bookshop/tests.py` | Django `SimpleTestCase` suite |
| `bookshop/templates/bookshop/index.html` | Server-rendered catalog and `<aiconnect-chat>` Web Component |

## Before you publish

- Replace the in-memory `BOOKS` tuple in `bookshop/catalog.py` with Django ORM queries.
- Set `DJANGO_DEBUG=0`, a strong `DJANGO_SECRET_KEY`, and explicit `DJANGO_ALLOWED_HOSTS`.
- Set `MCP_TRUSTED_IP_HEADER` only when running behind a reverse proxy that overwrites that header (for example `X-Real-IP` behind nginx or Caddy).
- Move rate-limit counts out of process memory into a shared store (such as Redis) when running multiple workers.
- `@csrf_exempt` is scoped strictly to `/api/mcp` because it is a stateless read-only JSON-RPC endpoint; authenticate and protect any write tools you add.
