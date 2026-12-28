# Root URL configuration for the AI Connect Django example.

from django.urls import include, path

urlpatterns = [
    path("", include("bookshop.urls")),
]
