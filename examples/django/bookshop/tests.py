# Tests for the Django bookshop example: page rendering, SEP-2127 discovery, CORS/Origin rules,
# rate limiting, 16 KB body cap, catalog filtering, and stateless MCP JSON-RPC responses.

from __future__ import annotations

import json

from django.test import SimpleTestCase, override_settings

from bookshop import catalog, discovery, mcp, views
from bookshop.rate_limit import network_of


class CatalogTests(SimpleTestCase):
    def test_limit_as_number_or_numeric_string_filters_books(self) -> None:
        books, error = catalog.search_books({"maxPages": 300})
        self.assertIsNone(error)
        self.assertEqual([b["title"] for b in books], ["Piranesi", "Gilead"])

        for raw_limit in ("300", " 300 ", "3e2", "300.5"):
            found, err = catalog.search_books({"maxPages": raw_limit})
            self.assertIsNone(err)
            self.assertEqual([b["title"] for b in found], ["Piranesi", "Gilead"], raw_limit)

        calm_short, err = catalog.search_books({"mood": "calm", "maxPages": "250"})
        self.assertIsNone(err)
        self.assertEqual([b["title"] for b in calm_short], ["Gilead"])

    def test_no_limit_or_null_lists_all_books(self) -> None:
        all_books, error = catalog.search_books({})
        self.assertIsNone(error)
        self.assertEqual(len(all_books), 5)

        null_limit, error = catalog.search_books({"maxPages": None})
        self.assertIsNone(error)
        self.assertEqual(len(null_limit), 5)

    def test_invalid_limit_returns_model_readable_error(self) -> None:
        for bad_value in ("300 pages", "abc", "", True, [300], "Infinity", float("nan"), {"pages": 300}):
            books, error = catalog.search_books({"maxPages": bad_value})
            self.assertIsNone(books)
            self.assertIsNotNone(error)
            self.assertTrue(error.startswith("maxPages must be a number of pages"))

        _, error = catalog.read_max_pages("300 pages")
        self.assertEqual(
            error,
            'maxPages must be a number of pages, such as 300, or left out. It was "300 pages".',
        )

    def test_tool_schema_and_description_match_repo_convention(self) -> None:
        tool = catalog.BOOK_TOOLS[0]
        self.assertEqual(tool["name"], "search_books")
        self.assertIn("With no arguments it lists every book.", tool["description"])
        self.assertIn("cosy", tool["inputSchema"]["properties"]["mood"]["enum"])
        self.assertEqual(tool["inputSchema"]["properties"]["maxPages"]["maximum"], 496)
        self.assertEqual(tool["annotations"], {"readOnlyHint": True, "openWorldHint": False})


class BookshopPageTests(SimpleTestCase):
    def test_index_renders_catalog_discovery_link_and_chat_widget(self) -> None:
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, '<link rel="mcp" href="/mcp/server-card" />')
        self.assertContains(response, "Piranesi")
        self.assertContains(response, "<aiconnect-chat")
        self.assertContains(response, 'mcp="/api/mcp"')
        self.assertContains(response, 'variant="inline"')

    @override_settings(TENSORPASS_SITE_KEY="tpk_test_example")
    def test_index_includes_site_key_when_configured(self) -> None:
        response = self.client.get("/")
        self.assertContains(response, 'data-site-key="tpk_test_example"')


class DiscoveryTests(SimpleTestCase):
    @override_settings(ALLOWED_HOSTS=["testserver", "shop.example"])
    def test_server_card_get_head_and_405(self) -> None:
        response = self.client.get(
            discovery.SERVER_CARD_PATH,
            HTTP_HOST="shop.example",
            HTTP_X_FORWARDED_PROTO="https",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith(discovery.SERVER_CARD_TYPE))
        body = response.json()
        self.assertEqual(body["remotes"], [{"type": "streamable-http", "url": "https://shop.example/api/mcp"}])

        head = self.client.head(discovery.SERVER_CARD_PATH, HTTP_HOST="shop.example")
        self.assertEqual(head.status_code, 200)
        self.assertEqual(head.content, b"")

        post = self.client.post(discovery.SERVER_CARD_PATH)
        self.assertEqual(post.status_code, 405)
        self.assertEqual(post["Allow"], "GET, HEAD")

    def test_ai_catalog_get_head_and_405(self) -> None:
        response = self.client.get(discovery.AI_CATALOG_PATH)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith(discovery.AI_CATALOG_TYPE))
        entries = response.json()["entries"]
        self.assertEqual(entries[0]["type"], discovery.SERVER_CARD_TYPE)
        self.assertEqual(entries[0]["url"], discovery.SERVER_CARD_PATH)

        head = self.client.head(discovery.AI_CATALOG_PATH)
        self.assertEqual(head.status_code, 200)
        self.assertEqual(head.content, b"")

        delete = self.client.delete(discovery.AI_CATALOG_PATH)
        self.assertEqual(delete.status_code, 405)

    def test_malformed_host_falls_back_to_localhost(self) -> None:
        self.assertEqual(discovery.request_origin("bad host/path"), "http://localhost:8000")
        self.assertEqual(
            discovery.request_origin("shop.example", forwarded_proto="https, http"),
            "https://shop.example",
        )


class McpEndpointTests(SimpleTestCase):
    def setUp(self) -> None:
        views.rate_limiter.reset()

    def _post_mcp(self, payload: object, **headers: str):
        return self.client.post(
            "/api/mcp",
            data=json.dumps(payload),
            content_type="application/json",
            **headers,
        )

    @override_settings(ALLOWED_ORIGIN="https://mysite.example")
    def test_preflight_echoes_requested_headers(self) -> None:
        probe_headers = "content-type,mcp-method,mcp-protocol-version"
        response = self.client.options(
            "/api/mcp",
            HTTP_ORIGIN="https://mysite.example",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS=probe_headers,
        )
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response["Access-Control-Allow-Origin"], "https://mysite.example")
        self.assertEqual(response["Access-Control-Allow-Methods"], "POST")
        self.assertEqual(response["Access-Control-Allow-Headers"], probe_headers)
        self.assertEqual(response["Access-Control-Max-Age"], "600")
        self.assertEqual(response["Access-Control-Expose-Headers"], "mcp-session-id")
        self.assertEqual(response["Vary"], "Origin")

    @override_settings(ALLOWED_ORIGIN="https://mysite.example")
    def test_disallowed_origin_returns_403_without_cors_headers(self) -> None:
        preflight = self.client.options("/api/mcp", HTTP_ORIGIN="https://other.example")
        self.assertEqual(preflight.status_code, 403)
        self.assertNotIn("Access-Control-Allow-Origin", preflight)

        post = self._post_mcp({"jsonrpc": "2.0", "id": 1, "method": "ping"}, HTTP_ORIGIN="https://other.example")
        self.assertEqual(post.status_code, 403)

    @override_settings(ALLOWED_ORIGIN="")
    def test_same_origin_and_sec_fetch_site_pass_without_allow_list(self) -> None:
        same_host = self._post_mcp({"jsonrpc": "2.0", "id": 1, "method": "ping"}, HTTP_ORIGIN="http://testserver")
        self.assertEqual(same_host.status_code, 200)
        self.assertNotIn("Access-Control-Allow-Origin", same_host)

        proxied = self._post_mcp(
            {"jsonrpc": "2.0", "id": 2, "method": "ping"},
            HTTP_ORIGIN="https://preview.example",
            HTTP_SEC_FETCH_SITE="same-origin",
        )
        self.assertEqual(proxied.status_code, 200)

    @override_settings(ALLOWED_ORIGIN="*")
    def test_star_allow_list_answers_with_star_and_no_vary(self) -> None:
        response = self._post_mcp({"jsonrpc": "2.0", "id": 1, "method": "ping"}, HTTP_ORIGIN="https://any.example")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Access-Control-Allow-Origin"], "*")
        self.assertNotIn("Vary", response)

    @override_settings(ALLOWED_ORIGIN="https://mysite.example")
    def test_get_and_delete_return_405_with_cors_for_allowed_origin(self) -> None:
        get_response = self.client.get("/api/mcp", HTTP_ORIGIN="https://mysite.example")
        delete_response = self.client.delete("/api/mcp")
        self.assertEqual(get_response.status_code, 405)
        self.assertEqual(delete_response.status_code, 405)
        self.assertEqual(get_response["Allow"], "POST, OPTIONS")
        self.assertEqual(get_response["Access-Control-Allow-Origin"], "https://mysite.example")

    def test_initialize_negotiates_2025_and_falls_back_from_2026(self) -> None:
        supported = self._post_mcp(
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {"protocolVersion": "2025-06-18", "capabilities": {}},
            }
        )
        self.assertEqual(supported.status_code, 200)
        self.assertEqual(supported.json()["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual(supported.json()["result"]["serverInfo"]["name"], "bookshop")
        self.assertEqual(supported["Cache-Control"], "no-store")

        newer = self._post_mcp(
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "initialize",
                "params": {"protocolVersion": "2026-07-28", "capabilities": {}},
            }
        )
        self.assertEqual(newer.status_code, 200)
        self.assertEqual(newer.json()["result"]["protocolVersion"], mcp.DEFAULT_PROTOCOL_VERSION)

    def test_notification_returns_202_with_empty_body(self) -> None:
        response = self._post_mcp({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.content, b"")

    def test_tools_list_and_search_books_calls(self) -> None:
        listed = self._post_mcp({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        self.assertEqual(listed.status_code, 200)
        tools = listed.json()["result"]["tools"]
        self.assertEqual([t["name"] for t in tools], ["search_books"])

        calm = self._post_mcp(
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {"name": "search_books", "arguments": {"mood": "calm"}},
            }
        )
        calm_result = calm.json()["result"]
        self.assertFalse(calm_result["isError"])
        titles = [b["title"] for b in json.loads(calm_result["content"][0]["text"])]
        self.assertEqual(titles, ["Piranesi", "Gilead"])

        bad_limit = self._post_mcp(
            {
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "search_books", "arguments": {"maxPages": "three hundred"}},
            }
        )
        self.assertTrue(bad_limit.json()["result"]["isError"])
        self.assertIn("maxPages", bad_limit.json()["result"]["content"][0]["text"])

        unknown_tool = self._post_mcp(
            {
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {"name": "delete_books", "arguments": {}},
            }
        )
        self.assertTrue(unknown_tool.json()["result"]["isError"])

    def test_invalid_json_and_unknown_method(self) -> None:
        bad = self.client.post("/api/mcp", data="{not json", content_type="application/json")
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(bad.json()["error"]["code"], mcp.PARSE_ERROR)

        unknown = self._post_mcp({"jsonrpc": "2.0", "id": 9, "method": "resources/list"})
        self.assertEqual(unknown.status_code, 200)
        self.assertEqual(unknown.json()["error"]["code"], mcp.METHOD_NOT_FOUND)

    def test_body_over_16kb_returns_413_and_exact_16kb_passes(self) -> None:
        ping = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping"})
        exact = ping + " " * (mcp.MAX_REQUEST_BYTES - len(ping.encode("utf-8")))
        too_big = exact + " "

        refused = self.client.post("/api/mcp", data=too_big, content_type="application/json")
        self.assertEqual(refused.status_code, 413)
        self.assertEqual(refused.json()["error"]["code"], mcp.SERVER_ERROR)

        accepted = self.client.post("/api/mcp", data=exact, content_type="application/json")
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(accepted.json()["result"], {})

    @override_settings(MCP_TRUSTED_IP_HEADER="X-Real-IP")
    def test_rate_limit_returns_429_with_retry_after_and_isolates_addresses(self) -> None:
        ping = {"jsonrpc": "2.0", "id": 1, "method": "ping"}
        for _ in range(60):
            ok = self._post_mcp(ping, HTTP_X_REAL_IP="198.51.100.7")
            self.assertEqual(ok.status_code, 200)

        refused = self._post_mcp(ping, HTTP_X_REAL_IP="198.51.100.7")
        self.assertEqual(refused.status_code, 429)
        retry_after = int(refused["Retry-After"])
        self.assertTrue(1 <= retry_after <= 60)
        self.assertEqual(refused.json()["error"]["code"], mcp.SERVER_ERROR)

        other = self._post_mcp(ping, HTTP_X_REAL_IP="198.51.100.8")
        self.assertEqual(other.status_code, 200)

    def test_ipv6_network_normalization(self) -> None:
        self.assertEqual(network_of("::ffff:192.0.2.1"), "192.0.2.1")
        self.assertEqual(network_of("2001:db8:abcd:0012::1"), network_of("2001:db8:abcd:12::99"))
