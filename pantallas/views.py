from hashlib import sha1

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.views.decorators.clickjacking import xframe_options_sameorigin
from django.views.decorators.http import require_POST

from .forms import ScreenCategoryForm, ScreenForm, MediaItemForm
from .models import ScreenCategory, Screen, MediaItem


@login_required
def dashboard(request):
    categories = ScreenCategory.objects.all().prefetch_related("screens")
    screens = Screen.objects.all().select_related("category")
    uncategorized_screens = screens.filter(category__isnull=True)

    media_items = MediaItem.objects.filter(
        screens__isnull=False
    ).exclude(
        file=""
    ).distinct()

    stats = {
        "categories_count": categories.count(),
        "screens_count": screens.count(),
        "active_screens_count": screens.filter(active=True).count(),
        "media_count": media_items.count(),
        "photos_count": media_items.filter(file_type=MediaItem.PHOTO).count(),
        "videos_count": media_items.filter(file_type=MediaItem.VIDEO).count(),
    }

    return render(request, "pantallas/dashboard.html", {
        "categories": categories,
        "screens": screens,
        "uncategorized_screens": uncategorized_screens,
        "stats": stats,
    })


@login_required
def category_create(request):
    if request.method == "POST":
        form = ScreenCategoryForm(request.POST)

        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenCategoryForm()

    return render(request, "pantallas/form.html", {
        "title": "Crear categoría",
        "form": form,
        "button_text": "Guardar categoría",
    })


@login_required
def category_edit(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)

    if request.method == "POST":
        form = ScreenCategoryForm(request.POST, instance=category)

        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenCategoryForm(instance=category)

    return render(request, "pantallas/form.html", {
        "title": f"Editar categoría: {category.name}",
        "form": form,
        "button_text": "Guardar cambios",
    })


@login_required
def screen_create(request):
    if request.method == "POST":
        form = ScreenForm(request.POST)

        if form.is_valid():
            screen = form.save()
            return redirect("pantallas:screen_detail", pk=screen.pk)
    else:
        form = ScreenForm()

    return render(request, "pantallas/form.html", {
        "title": "Crear pantalla",
        "form": form,
        "button_text": "Guardar pantalla",
    })


@login_required
def screen_edit(request, pk):
    screen = get_object_or_404(Screen, pk=pk)

    if request.method == "POST":
        form = ScreenForm(request.POST, instance=screen)

        if form.is_valid():
            form.save()
            return redirect("pantallas:screen_detail", pk=screen.pk)
    else:
        form = ScreenForm(instance=screen)

    return render(request, "pantallas/form.html", {
        "title": f"Editar pantalla: {screen.name}",
        "form": form,
        "button_text": "Guardar cambios",
    })


@login_required
def screen_detail(request, pk):
    screen = get_object_or_404(
        Screen.objects.select_related("category").prefetch_related("media_items"),
        pk=pk
    )

    photos = screen.media_items.filter(
        file_type=MediaItem.PHOTO
    ).exclude(
        file=""
    ).order_by("order", "created_at")

    videos = screen.media_items.filter(
        file_type=MediaItem.VIDEO
    ).exclude(
        file=""
    ).order_by("order", "created_at")

    return render(request, "pantallas/screen_detail.html", {
        "screen": screen,
        "photos": photos,
        "videos": videos,
    })


@login_required
@require_POST
def screen_delete(request, pk):
    screen = get_object_or_404(Screen, pk=pk)

    media_ids = list(screen.media_items.values_list("id", flat=True))

    screen.delete()

    for media in MediaItem.objects.filter(id__in=media_ids):
        if not media.screens.exists():
            if media.file:
                media.file.delete(save=False)
            media.delete()

    return redirect("pantallas:dashboard")


@login_required
def media_create_for_screen(request, screen_pk):
    screen = get_object_or_404(Screen, pk=screen_pk)

    if request.method == "POST":
        form = MediaItemForm(request.POST, request.FILES)

        if form.is_valid():
            media = form.save(commit=False)
            media.save()
            media.screens.set([screen])
            return redirect("pantallas:screen_detail", pk=screen.pk)
    else:
        form = MediaItemForm()

    return render(request, "pantallas/form.html", {
        "title": f"Subir publicidad a {screen.name}",
        "form": form,
        "button_text": "Subir publicidad",
    })


@login_required
@require_POST
def media_toggle(request, pk):
    media = get_object_or_404(MediaItem, pk=pk)
    media.active = not media.active
    media.save(update_fields=["active"])

    screen_pk = request.POST.get("screen_pk")

    if screen_pk:
        return redirect("pantallas:screen_detail", pk=screen_pk)

    return redirect("pantallas:dashboard")


@login_required
@require_POST
def media_delete(request, pk):
    media = get_object_or_404(MediaItem, pk=pk)
    screen_pk = request.POST.get("screen_pk")

    if media.file:
        media.file.delete(save=False)

    media.delete()

    if screen_pk:
        return redirect("pantallas:screen_detail", pk=screen_pk)

    return redirect("pantallas:dashboard")


# El visor y su playlist son públicos a propósito: las TVs no tienen sesión.
# Se identifican por el código de la pantalla. El visor permite SAMEORIGIN
# porque el panel lo incrusta en una vista previa.
@xframe_options_sameorigin
def tv_view(request, code):
    screen = get_object_or_404(Screen, code=code, active=True)
    playlist_url = reverse("pantallas:playlist_screen", args=[screen.code])
    version_url = reverse("pantallas:playlist_version", args=[screen.code])

    return render(request, "pantallas/tv.html", {
        "screen": screen,
        "playlist_url": playlist_url,
        "version_url": version_url,
    })


def active_playlist_items(screen):
    return list(
        screen.media_items.filter(
            active=True
        ).exclude(
            file=""
        ).order_by("order", "created_at")
    )


def build_playlist_version(items, screen=None):
    """Firma corta de la playlist; cambia al alta, baja o cambio de publicidad."""
    parts = []

    if screen is not None:
        screen_updated = getattr(screen, "updated_at", None) or screen.created_at
        parts.append(
            "screen:%s:%s:%s:%s"
            % (screen.id, screen_updated.isoformat(), int(screen.active), screen.name)
        )

    for item in items:
        parts.append("|".join([
            str(item.id),
            item.file.name,
            item.animation,
            str(item.duration_seconds),
            str(item.order),
            item.file_type,
            item.updated_at.isoformat(),
        ]))

    raw = ";".join(parts).encode("utf-8")
    return sha1(raw).hexdigest()[:12]


def playlist_json(request, code):
    screen = get_object_or_404(Screen, code=code, active=True)

    media_items = active_playlist_items(screen)

    data = []

    for item in media_items:
        data.append({
            "id": item.id,
            "title": item.title,
            # URL relativa: el visor resuelve contra el mismo origen desde el
            # que se abrió. Así funciona con IP local, túnel o proxy sin
            # depender del Host que le llegue a Django.
            "url": item.file.url,
            "type": item.file_type,
            "animation": item.animation,
            "duration_seconds": item.duration_seconds,
            "order": item.order,
            "updated_at": item.updated_at.isoformat(),
        })

    screen_updated = (getattr(screen, "updated_at", None) or screen.created_at).isoformat()

    return JsonResponse({
        "screen": {
            "id": screen.id,
            "name": screen.name,
            "code": screen.code,
            "category": screen.category.name if screen.category else None,
            "position": screen.position,
        },
        "count": len(data),
        "version": build_playlist_version(media_items, screen=screen),
        "updated_at": screen_updated,
        "poll_seconds": 15,
        "items": data,
    })


def playlist_version(request, code):
    """Endpoint liviano que la TV consulta para detectar cambios al instante."""
    screen = get_object_or_404(Screen, code=code, active=True)
    items = active_playlist_items(screen)

    screen_updated = (getattr(screen, "updated_at", None) or screen.created_at).isoformat()

    return JsonResponse({
        "version": build_playlist_version(items, screen=screen),
        "count": len(items),
        "updated_at": screen_updated,
        "poll_seconds": 15,
    })


def health_check(request):
    """Chequeo simple para el túnel, balanceador o monitorización."""
    return JsonResponse({"status": "ok"})


def favicon(request):
    """Evita el 404 del favicon.ico que pide el navegador."""
    return HttpResponse(status=204)