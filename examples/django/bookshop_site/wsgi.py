# WSGI entrypoint for the AI Connect Django example.

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "bookshop_site.settings")

application = get_wsgi_application()
