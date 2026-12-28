# URL routes for the bookshop page, MCP discovery documents, and /api/mcp.

from django.urls import path

from . import views

urlpatterns = [
    path("", views.index, name="bookshop-index"),
    path("api/mcp", views.mcp_endpoint, name="bookshop-mcp"),
    path("mcp/server-card", views.server_card_view, name="bookshop-server-card"),
    path(".well-known/ai-catalog.json", views.ai_catalog_view, name="bookshop-ai-catalog"),
]
