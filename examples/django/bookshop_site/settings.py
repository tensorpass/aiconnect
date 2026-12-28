# Minimal Django settings for the AI Connect Bookshop + MCP example.
# Uses an in-memory catalog so the example runs without migrations or database setup.

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or (
    "dev-only-insecure-key-change-in-production" if DEBUG else ""
)
if not SECRET_KEY:
    raise RuntimeError("DJANGO_SECRET_KEY must be set when DJANGO_DEBUG=0.")

ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "django.contrib.staticfiles",
    "bookshop.apps.BookshopConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "bookshop_site.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
            ],
        },
    },
]

WSGI_APPLICATION = "bookshop_site.wsgi.application"

# No database is required for the in-memory catalog in bookshop/catalog.py.
DATABASES = {}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Optional public TensorPass site key (tpk_...) passed to the aiconnect-elements script tag.
TENSORPASS_SITE_KEY = os.environ.get("TENSORPASS_SITE_KEY", "").strip()

# Origins allowed to call /api/mcp cross-origin: one origin, comma-separated origins, or *.
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "").strip()

# Trusted reverse-proxy header that carries the visitor IP (empty uses REMOTE_ADDR).
MCP_TRUSTED_IP_HEADER = os.environ.get("MCP_TRUSTED_IP_HEADER", "").strip()
