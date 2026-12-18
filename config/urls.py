import mimetypes
import os
import re

from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404, HttpResponse
from django.urls import include, path, re_path
from django.utils._os import safe_join


_range_re = re.compile(r"bytes\s*=\s*(\d+)\s*-\s*(\d*)", re.I)


def _media_serve_range(request, path):
    """Sirve media en DEBUG con soporte de rangos HTTP para videos en Smart TV."""
    if not path:
        raise Http404("Archivo no encontrado")

    try:
        fullpath = safe_join(str(settings.MEDIA_ROOT), path)
    except Exception:
        raise Http404("Ruta inválida")

    if not os.path.isfile(fullpath):
        raise Http404("Archivo no encontrado")

    content_type, _ = mimetypes.guess_type(fullpath)
    content_type = content_type or "application/octet-stream"
    size = os.path.getsize(fullpath)
    range_header = request.META.get("HTTP_RANGE", "").strip()

    if range_header:
        match = _range_re.match(range_header)
        if match:
            start = int(match.group(1))
            end = int(match.group(2)) if match.group(2) else size - 1
            end = min(end, size - 1)

            if start >= size:
                response = HttpResponse(status=416)
                response["Content-Range"] = f"bytes */{size}"
                return response

            length = end - start + 1
            with open(fullpath, "rb") as f:
                f.seek(start)
                data = f.read(length)

            response = HttpResponse(data, status=206, content_type=content_type)
            response["Content-Range"] = f"bytes {start}-{end}/{size}"
            response["Accept-Ranges"] = "bytes"
            response["Content-Length"] = str(length)
            if "v=" in request.GET:
                response["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                response["Cache-Control"] = "public, max-age=3600"
            return response

    response = FileResponse(open(fullpath, "rb"), content_type=content_type)
    response["Accept-Ranges"] = "bytes"
    response["Content-Length"] = str(size)
    if "v=" in request.GET:
        response["Cache-Control"] = "public, max-age=31536000, immutable"
    else:
        response["Cache-Control"] = "public, max-age=3600"
    return response


urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("", include("pantallas.urls")),
]

if settings.DEBUG:
    media_prefix = settings.MEDIA_URL.lstrip("/")
    urlpatterns += [
        re_path(
            rf"^{re.escape(media_prefix)}(?P<path>.*)$",
            _media_serve_range,
        ),
    ]