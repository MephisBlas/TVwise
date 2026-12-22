import json
import io
import os
import re
from functools import wraps
from hashlib import sha1

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db.models import F
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import Group
from django.http import HttpResponse, JsonResponse, Http404
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.clickjacking import xframe_options_sameorigin
from django.views.decorators.http import require_POST

from .forms import ScreenCategoryForm, ScreenForm, MediaItemForm, WallPassForm, CategoryBackgroundForm
from .models import (
    ScreenCategory, Screen, MediaItem, WallPass,
    WallComposition, CompositionItem, CompositionLiveState, CompositionAsset,
    COMPOSITION_TRIGGER_CHOICES,
)

User = get_user_model()


def admin_required(view_func):
    """Solo administradores (is_staff). Los operadores reciben 403, no un redirect."""
    @wraps(view_func)
    @login_required
    def _wrapped(request, *args, **kwargs):
        if not request.user.is_staff:
            raise PermissionDenied("Acceso reservado a administradores.")
        return view_func(request, *args, **kwargs)

    return _wrapped


def _is_admin_post(request):
    """Acepta el select 'role' de la UI y el legacy 'is_superuser' por compatibilidad."""
    role = (request.POST.get("role") or "").strip().lower()
    if role in {"admin", "administrador", "superuser", "true", "on", "1"}:
        return True
    if "role" in request.POST:
        return False
    return (request.POST.get("is_superuser") or "").strip().lower() in {"on", "true", "1"}


@login_required
def dashboard(request):
    categories = ScreenCategory.objects.all().prefetch_related("screens", "wall_passes", "compositions")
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
        "photos_count": media_items.filter(file_type=MediaItem.FILE_PHOTO).count(),
        "videos_count": media_items.filter(file_type=MediaItem.FILE_VIDEO).count(),
    }

    return render(request, "pantallas/dashboard.html", {
        "categories": categories,
        "screens": screens,
        "uncategorized_screens": uncategorized_screens,
        "stats": stats,
    })


def health_check(request):
    return JsonResponse({"status": "ok"})


def favicon(request):
    return HttpResponse(status=204)


@admin_required
def settings_view(request):
    return render(request, "pantallas/settings.html")


@admin_required
@require_POST
def settings_action(request):
    action = request.POST.get("action")
    if action == "enable_categories":
        for category in ScreenCategory.objects.all():
            category.active = True
            category.save()
    elif action == "disable_categories":
        for category in ScreenCategory.objects.all():
            category.active = False
            category.save()
    elif action == "enable_screens":
        for screen in Screen.objects.all():
            screen.active = True
            screen.save()
    elif action == "disable_screens":
        for screen in Screen.objects.all():
            screen.active = False
            screen.save()
    elif action == "regen_tokens":
        for screen in Screen.objects.all():
            screen.access_token = Screen._generate_access_token()
            screen.save()
    elif action == "delete_categories":
        ScreenCategory.objects.all().delete()
    elif action == "delete_media":
        MediaItem.objects.all().delete()
    elif action == "delete_screens":
        Screen.objects.all().delete()
    elif action == "reset_all":
        MediaItem.objects.all().delete()
        Screen.objects.all().delete()
        ScreenCategory.objects.all().delete()
    return redirect("pantallas:settings")


@admin_required
def users_manage(request):
    users = User.objects.all().order_by("-is_superuser", "username")
    return render(request, "pantallas/users.html", {"users": users})


@admin_required
@require_POST
def user_create(request):
    username = request.POST.get("username", "").strip()
    password = request.POST.get("password", "")
    is_admin = _is_admin_post(request)
    if not username or not password:
        return JsonResponse({"ok": False, "error": "Usuario y contraseña requeridos"}, status=400)
    if User.objects.filter(username=username).exists():
        return JsonResponse({"ok": False, "error": "El usuario ya existe"}, status=400)
    try:
        validate_password(password, user=User(username=username))
    except ValidationError as exc:
        return JsonResponse({"ok": False, "error": "; ".join(exc.messages)}, status=400)
    user = User.objects.create_user(
        username=username,
        password=password,
        is_staff=is_admin,
        is_superuser=is_admin,
    )
    return JsonResponse({"ok": True, "id": user.id, "username": user.username})


@admin_required
@require_POST
def user_role_update(request, pk):
    user = get_object_or_404(User, pk=pk)
    if user == request.user:
        return JsonResponse({"ok": False, "error": "No puedes cambiar tu propio rol"}, status=400)
    is_admin = _is_admin_post(request)
    if not is_admin and user.is_staff and User.objects.filter(is_staff=True).count() <= 1:
        return JsonResponse({"ok": False, "error": "Debe quedar al menos un administrador"}, status=400)
    user.is_superuser = is_admin
    user.is_staff = is_admin
    user.save(update_fields=["is_superuser", "is_staff"])
    return JsonResponse({"ok": True})


@admin_required
@require_POST
def user_delete(request, pk):
    user = get_object_or_404(User, pk=pk)
    if user == request.user:
        return JsonResponse({"ok": False, "error": "No puedes eliminarte a ti mismo"}, status=400)
    if user.is_staff and User.objects.filter(is_staff=True).count() <= 1:
        return JsonResponse({"ok": False, "error": "No puedes eliminar al último administrador"}, status=400)
    user.delete()
    return JsonResponse({"ok": True})


@login_required
def category_create(request):
    if request.method == "POST":
        form = ScreenCategoryForm(request.POST, request.FILES)
        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenCategoryForm()
    return render(request, "pantallas/category_form.html", {"form": form, "title": "Nueva ubicación"})


@login_required
def category_edit(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    if request.method == "POST":
        form = ScreenCategoryForm(request.POST, request.FILES, instance=category)
        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenCategoryForm(instance=category)
    return render(request, "pantallas/category_form.html", {"form": form, "title": f"Editar {category.name}", "category": category})


@login_required
@require_POST
def category_delete(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    category.delete()
    return redirect("pantallas:dashboard")


@login_required
@require_POST
def category_playback_order(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)

    def norm(val, allowed, default):
        parts = [p.strip() for p in (val or "").split(",") if p.strip()]
        out = []
        for p in parts:
            if p in allowed and p not in out:
                out.append(p)
        for p in default:
            if p not in out:
                out.append(p)
        return ",".join([p for p in out if p in allowed])

    category.loop_start_order = norm(request.POST.get("loop_start_order"), ["composition", "wall_start"], ["composition", "wall_start"])
    category.loop_end_order = norm(request.POST.get("loop_end_order"), ["wall_end", "composition"], ["wall_end", "composition"])
    if not category.loop_origin_at:
        category.loop_origin_at = timezone.now()
    category.save(update_fields=["loop_start_order", "loop_end_order", "loop_origin_at"])
    next_url = request.POST.get("next") or request.GET.get("next")
    if next_url and next_url.startswith("/"):
        return redirect(next_url)
    return redirect("pantallas:category_wall", pk=category.pk)


@login_required
def category_wall(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    screens = list(Screen.objects.filter(category=category).order_by("position", "name", "id"))
    passes = list(category.wall_passes.all().order_by("order", "id"))

    editing = None
    edit_id = request.GET.get("editar")
    if edit_id:
        try:
            editing = category.wall_passes.get(pk=int(edit_id))
        except (WallPass.DoesNotExist, TypeError, ValueError):
            pass

    form = WallPassForm(instance=editing) if editing else WallPassForm()

    next_order = category.wall_passes.order_by("-order").values_list("order", flat=True).first()
    next_order = (next_order or 0) + 1

    background_form = CategoryBackgroundForm(instance=category)

    return render(request, "pantallas/category_wall.html", {
        "category": category,
        "screens": screens,
        "passes": passes,
        "editing": editing,
        "form": form,
        "next_order": next_order,
        "loop_start_order": category.loop_start_order or "composition,wall_start",
        "loop_end_order": category.loop_end_order or "wall_end,composition",
        "background_form": background_form,
    })


@login_required
@require_POST
def wall_pass_save(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    pass_id = request.POST.get("pass_id")
    editing = None
    if pass_id:
        try:
            editing = category.wall_passes.get(pk=int(pass_id))
        except (WallPass.DoesNotExist, TypeError, ValueError):
            pass

    form = WallPassForm(request.POST, request.FILES, instance=editing)
    if form.is_valid():
        obj = form.save(commit=False)
        obj.category = category
        if not obj.pk:
            last_order = category.wall_passes.order_by("-order").values_list("order", flat=True).first()
            obj.order = (last_order or 0) + 1
        if obj.kind == WallPass.KIND_TEXT and obj.image:
            obj.image = None
        if obj.kind == WallPass.KIND_IMAGE and form.cleaned_data.get("remove_background") and obj.image:
            from .models import apply_background_removal
            obj.image = apply_background_removal(obj.image)
        obj.save()
        if not category.sync_enabled:
            category.sync_enabled = True
            category.save(update_fields=["sync_enabled"])
        return redirect("pantallas:category_wall", pk=category.pk)

    passes = list(category.wall_passes.all().order_by("order", "id"))
    next_order = category.wall_passes.order_by("-order").values_list("order", flat=True).first()
    next_order = (next_order or 0) + 1
    return render(request, "pantallas/category_wall.html", {
        "category": category,
        "passes": passes,
        "editing": editing,
        "form": form,
        "next_order": next_order,
        "loop_start_order": category.loop_start_order or "composition,wall_start",
        "loop_end_order": category.loop_end_order or "wall_end,composition",
        "background_form": CategoryBackgroundForm(instance=category),
    })


@login_required
@require_POST
def wall_pass_toggle(request, pk):
    wall_pass = get_object_or_404(WallPass, pk=pk)
    wall_pass.active = not wall_pass.active
    wall_pass.save(update_fields=["active", "updated_at"])
    return redirect("pantallas:category_wall", pk=wall_pass.category_id)


@login_required
@require_POST
def wall_pass_delete(request, pk):
    wall_pass = get_object_or_404(WallPass, pk=pk)
    category_id = wall_pass.category_id
    wall_pass.delete()
    return redirect("pantallas:category_wall", pk=category_id)


def _normalize_composition_trigger(category, trigger):
    valid = {c[0] for c in COMPOSITION_TRIGGER_CHOICES}
    if trigger not in valid:
        return CompositionLiveState.TRIGGER_MANUAL
    needs_passes = (
        CompositionLiveState.TRIGGER_BEFORE_WALL_PASS,
        CompositionLiveState.TRIGGER_AFTER_WALL_PASS,
    )
    if trigger in needs_passes and not category.wall_passes.filter(active=True).exists():
        # Sin recorridos activos no hay "antes/después": suena al final del bucle.
        return CompositionLiveState.TRIGGER_AFTER_LOOP
    return trigger


def _get_live_composition_state(category):
    try:
        state = category.composition_live
    except CompositionLiveState.DoesNotExist:
        return None
    comp = state.composition
    if not comp or not comp.active:
        return None
    if state.trigger == CompositionLiveState.TRIGGER_MANUAL:
        if not state.is_active_now():
            return None
    return state


def _composition_payload_for_screen(screen, state):
    comp = state.composition
    category = screen.category
    if not comp or not category:
        return None

    screens = list(Screen.objects.filter(category_id=category.id, active=True).order_by("position", "name", "id"))
    screen_ids = [s.id for s in screens]
    try:
        group_index = screen_ids.index(screen.id)
    except ValueError:
        group_index = 0
    group_size = max(1, len(screen_ids))

    slot_for_screen = f"screen_{group_index + 1}" if group_index < 4 else "screen_5"

    items = []
    for it in comp.items.select_related("media", "asset").all():
        src = it.asset if (it.asset and it.asset.file) else (it.media if (it.media and it.media.file) else None)
        if not src:
            continue
        url = ""
        try:
            url = src.file.url
        except Exception:
            url = ""
        if not url:
            continue
        file_type = getattr(src, "file_type", "image")

        slot = it.slot
        rect_x = float(it.x_pct or 0)
        rect_y = float(it.y_pct or 0)
        rect_w = float(it.w_pct if it.w_pct is not None else 100)
        rect_h = float(it.h_pct if it.h_pct is not None else 100)
        crop = None

        if slot == "all_1234":
            group_start, group_count, share = 0, 4, 25.0
        elif slot == "pair_12":
            group_start, group_count, share = 0, 2, 50.0
        elif slot == "pair_34":
            group_start, group_count, share = 2, 2, 50.0
        elif slot == slot_for_screen:
            group_start, group_count, share = group_index, 1, 100.0
        else:
            group_start, group_count, share = 0, 0, 100.0

        if group_count and group_start <= group_index < group_start + group_count:
            p = group_index - group_start
            gx0 = p * share
            if (rect_x < gx0 + share and rect_x + rect_w > gx0
                    and rect_y < 100.0 and rect_y + rect_h > 0.0):
                local_x = (rect_x - gx0) / share * 100.0
                local_w = rect_w / share * 100.0
                crop = {
                    "x_pct": local_x,
                    "y_pct": rect_y,
                    "w_pct": local_w,
                    "h_pct": rect_h,
                }

        if crop is None:
            continue

        items.append({
            "slot": slot,
            "type": "video" if file_type == "video" else "image",
            "url": url,
            "title": getattr(src, "title", "") or "",
            "fit": it.fit or "cover",
            "bg_color": it.bg_color or "",
            "opacity": it.opacity if it.opacity is not None else 100,
            "brightness": it.brightness if it.brightness is not None else 100,
            "contrast": it.contrast if it.contrast is not None else 100,
            "saturation": it.saturation if it.saturation is not None else 100,
            "grayscale": it.grayscale if it.grayscale is not None else 0,
            "blur": it.blur if it.blur is not None else 0,
            "animation": it.animation or "none",
            "animation_duration_ms": it.animation_duration_ms or 12000,
            "duration_seconds": it.duration_seconds or comp.duration_seconds or 10,
            "x_pct": crop["x_pct"],
            "y_pct": crop["y_pct"],
            "w_pct": crop["w_pct"],
            "h_pct": crop["h_pct"],
            "order": it.order,
        })

    server_now = timezone.now()
    bg_url = ""
    if comp.background_asset_id and comp.background_asset and comp.background_asset.file:
        try:
            bg_url = comp.background_asset.file.url
        except Exception:
            bg_url = ""

    # Si esta pantalla no tiene capas que le correspondan, no activar la
    # composici?n aqu? (evita pantallas negras cuando la comp va solo a otras).
    if not items:
        return None

    return {
        "active": True,
        "id": comp.id,
        "name": comp.name,
        "mode": comp.mode,
        "trigger": state.trigger,
        "background_color": comp.background_color or "#000000",
        "background_image": bg_url,
        "server_time_ms": int(server_now.timestamp() * 1000),
        "started_at_ms": int(state.started_at.timestamp() * 1000) if state.started_at else None,
        "ends_at_ms": int(state.ends_at.timestamp() * 1000) if state.ends_at else None,
        "group_size": group_size,
        "group_index": group_index,
        "items": items,
    }


@login_required
def category_composition(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    screens = list(Screen.objects.filter(category=category).order_by("position", "name", "id"))
    compositions = list(category.compositions.prefetch_related("items__media", "items__asset", "background_asset").all()[:20])
    comp_id = request.GET.get("comp")
    current = None
    if request.GET.get("nueva") == "1":
        current = None
    else:
        if comp_id:
            current = category.compositions.filter(pk=comp_id).prefetch_related("items__media", "items__asset").first()
        # No auto-seleccionar: el editor se muestra solo al crear (?nueva=1) o editar (?comp=).

    assets = list(CompositionAsset.objects.filter(category=category).order_by("-created_at", "-id")[:200])
    wall_passes = list(category.wall_passes.filter(active=True).order_by("order", "id"))
    live_state = None
    try:
        live_state = category.composition_live
    except CompositionLiveState.DoesNotExist:
        pass
    playback_trigger = current.playback_trigger if current else CompositionLiveState.TRIGGER_MANUAL
    if current and live_state and live_state.composition_id == current.pk and live_state.trigger:
        playback_trigger = live_state.trigger
    playback_trigger = _normalize_composition_trigger(category, playback_trigger)
    media_payload = []
    for a in assets:
        url = a.url
        if not url:
            continue
        media_payload.append({
            "id": a.id,
            "title": a.title,
            "type": a.file_type,
            "url": url,
            "width": a.width_px,
            "height": a.height_px,
        })

    current_payload = None
    if current:
        bg_asset_url = ""
        if current.background_asset_id and current.background_asset and current.background_asset.file:
            try:
                bg_asset_url = current.background_asset.file.url
            except Exception:
                bg_asset_url = ""
        current_payload = {
            "id": current.id,
            "name": current.name,
            "mode": current.mode,
            "duration_seconds": current.duration_seconds,
            "background_color": current.background_color or "#000000",
            "background_asset_id": current.background_asset_id or None,
            "background_url": bg_asset_url,
            "updated_at": current.updated_at.isoformat() if current.updated_at else None,
            "is_active": bool(live_state and live_state.composition_id == current.id),
            "items": [
                {
                    "id": it.id,
                    "asset_id": it.asset_id,
                    "media_id": it.media_id,
                    "slot": it.slot,
                    "x_pct": it.x_pct, "y_pct": it.y_pct, "w_pct": it.w_pct, "h_pct": it.h_pct,
                    "fit": it.fit, "bg_color": it.bg_color or "",
                    "opacity": it.opacity, "brightness": it.brightness, "contrast": it.contrast,
                    "saturation": it.saturation, "grayscale": it.grayscale, "blur": it.blur,
                    "animation": it.animation, "animation_duration_ms": it.animation_duration_ms,
                    "duration_seconds": it.duration_seconds, "order": it.order,
                    "width_px": (it.asset.width_px if it.asset else 0) or 0,
                    "height_px": (it.asset.height_px if it.asset else 0) or 0,
                    "url": (it.asset.url if it.asset and it.asset.file else (it.media.file.url if it.media and it.media.file else "")),
                    "media_type": (it.asset.file_type if it.asset else (it.media.file_type if it.media else "image")),
                    "title": (it.asset.title if it.asset else (it.media.title if it.media else "")),
                }
                for it in current.items.select_related("media", "asset").all()
            ]
        }

    show_editor = bool(current) or request.GET.get("nueva") == "1"
    return render(request, "pantallas/category_composition.html", {
        "category": category,
        "screens": screens,
        "compositions": compositions,
        "current": current,
        "show_editor": show_editor,
        "wall_passes": wall_passes,
        "has_wall_passes": bool(wall_passes),
        "playback_trigger": playback_trigger,
        "live_state": live_state,
        "current_json": current_payload,
        "media_json": media_payload,
    })


def _composition_upload_is_video(upload):
    name = getattr(upload, "name", "") or ""
    ext = os.path.splitext(name)[1].lower()
    content_type = (getattr(upload, "content_type", "") or "").lower()
    return content_type.startswith("video/") or ext in {".mp4", ".webm", ".mov", ".m4v"}


def _composition_image_dimensions(upload):
    try:
        from PIL import Image
    except Exception:
        return 0, 0
    try:
        upload.seek(0)
        raw = upload.read()
        img = Image.open(io.BytesIO(raw))
        width, height = img.size
        try:
            img.close()
        except Exception:
            pass
    except Exception:
        width, height = 0, 0
    try:
        upload.seek(0)
    except Exception:
        pass
    return int(width or 0), int(height or 0)


@login_required
@require_POST
def category_composition_upload(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    files = request.FILES.getlist("files") or request.FILES.getlist("file")
    if not files:
        return JsonResponse({"ok": False, "error": "No se recibió archivo."}, status=400)

    def _dim_list(name):
        try:
            value = json.loads(request.POST.get(name) or "[]")
            return value if isinstance(value, list) else []
        except Exception:
            return []

    client_widths = _dim_list("widths")
    client_heights = _dim_list("heights")

    created = []
    for idx, f in enumerate(files[:20]):
        name = getattr(f, "name", "") or "archivo"
        is_video = _composition_upload_is_video(f)
        width = height = 0
        try:
            width = max(0, min(100000, int(client_widths[idx])))
        except Exception:
            width = 0
        try:
            height = max(0, min(100000, int(client_heights[idx])))
        except Exception:
            height = 0
        if not is_video and (width <= 0 or height <= 0):
            img_w, img_h = _composition_image_dimensions(f)
            width = width or img_w
            height = height or img_h
        asset = CompositionAsset.objects.create(
            category=category,
            title=os.path.splitext(os.path.basename(name))[0][:150],
            file_type=CompositionAsset.FILE_VIDEO if is_video else CompositionAsset.FILE_IMAGE,
            file=f,
            width_px=width,
            height_px=height,
        )
        created.append({
            "id": asset.id, "title": asset.title, "type": asset.file_type, "url": asset.url,
            "width": asset.width_px, "height": asset.height_px,
        })
    return JsonResponse({"ok": True, "items": created})


@login_required
@require_POST
def category_composition_asset_delete(request, pk, asset_id):
    category = get_object_or_404(ScreenCategory, pk=pk)
    asset = get_object_or_404(CompositionAsset, pk=asset_id, category=category)
    storage = asset.file.storage if asset.file else None
    file_name = asset.file.name if asset.file else ""
    CompositionItem.objects.filter(asset=asset).delete()
    WallComposition.objects.filter(background_asset=asset).update(background_asset=None)
    asset.delete()
    if storage and file_name:
        try:
            storage.delete(file_name)
        except Exception:
            pass
    return JsonResponse({"ok": True})


@login_required
@require_POST
def category_composition_assets_delete(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        payload = {}
    ids = payload.get("ids") or []
    if not isinstance(ids, list):
        return JsonResponse({"ok": False, "error": "Lista inv?lida."}, status=400)
    deleted = 0
    for raw in ids[:200]:
        try:
            aid = int(raw)
        except Exception:
            continue
        asset = CompositionAsset.objects.filter(pk=aid, category=category).first()
        if not asset:
            continue
        storage = asset.file.storage if asset.file else None
        file_name = asset.file.name if asset.file else ""
        CompositionItem.objects.filter(asset=asset).delete()
        WallComposition.objects.filter(background_asset=asset).update(background_asset=None)
        asset.delete()
        deleted += 1
        if storage and file_name:
            try:
                storage.delete(file_name)
            except Exception:
                pass
    return JsonResponse({"ok": True, "deleted": deleted})


@login_required
@require_POST
def category_composition_save(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        return JsonResponse({"ok": False, "error": "JSON inválido"}, status=400)

    comp_id = payload.get("id")
    comp = None
    if comp_id:
        comp = category.compositions.filter(pk=comp_id).first()
    if not comp:
        comp = WallComposition(category=category)

    comp.name = (payload.get("name") or "Composición").strip()[:120] or "Composición"
    mode = payload.get("mode") or WallComposition.MODE_PANORAMIC
    valid_modes = {c[0] for c in WallComposition.MODE_CHOICES}
    comp.mode = mode if mode in valid_modes else WallComposition.MODE_PANORAMIC
    try:
        comp.duration_seconds = max(3, min(300, int(payload.get("duration_seconds") or 10)))
    except Exception:
        comp.duration_seconds = 10

    def _hex(value, default):
        v = (value or "").strip()
        return v.lower() if re.fullmatch(r"#[0-9a-fA-F]{6}", v) else default

    comp.background_color = _hex(payload.get("background_color"), "#000000")
    trigger = payload.get("playback_trigger") or payload.get("trigger") or comp.playback_trigger or "manual"
    comp.playback_trigger = _normalize_composition_trigger(category, trigger)
    bg_asset_id = payload.get("background_asset_id")
    bg_asset = None
    if bg_asset_id:
        bg_asset = CompositionAsset.objects.filter(
            pk=bg_asset_id, category=category, file_type=CompositionAsset.FILE_IMAGE
        ).first()
    comp.background_asset = bg_asset
    comp.active = True
    comp.save()

    comp.items.all().delete()
    items = payload.get("items") or []
    if not isinstance(items, list):
        return JsonResponse({"ok": False, "error": "Formato de capas inv?lido."}, status=400)
    for idx, it in enumerate(items):
        if not isinstance(it, dict):
            continue
        asset_id = it.get("asset_id")
        media_id = it.get("media_id")
        asset = CompositionAsset.objects.filter(pk=asset_id, category=category).first() if asset_id else None
        media = MediaItem.objects.filter(pk=media_id).first() if (media_id and not asset) else None
        if not asset and not media:
            continue
        slot = (it.get("slot") or "all_1234")
        valid_slots = {c[0] for c in CompositionItem.SLOT_CHOICES}
        if slot not in valid_slots:
            slot = "all_1234"
        def _pct(v, default):
            try:
                return max(0.0, min(100.0, float(v)))
            except Exception:
                return default
        def _int(v, default, lo, hi):
            try:
                return max(lo, min(hi, int(v)))
            except Exception:
                return default
        fit = it.get("fit") or "cover"
        if fit not in ("cover", "contain", "fill"):
            fit = "cover"
        anim = it.get("animation") or "none"
        if anim not in {c[0] for c in CompositionItem.ANIM_CHOICES}:
            anim = "none"
        CompositionItem.objects.create(
            composition=comp,
            asset=asset,
            media=media,
            slot=slot,
            x_pct=_pct(it.get("x_pct"), 0),
            y_pct=_pct(it.get("y_pct"), 0),
            w_pct=_pct(it.get("w_pct"), 100),
            h_pct=_pct(it.get("h_pct"), 100),
            fit=fit,
            bg_color=str(it.get("bg_color") or "")[:9],
            opacity=_int(it.get("opacity", 100), 100, 0, 100),
            brightness=_int(it.get("brightness", 100), 100, 0, 200),
            contrast=_int(it.get("contrast", 100), 100, 0, 200),
            saturation=_int(it.get("saturation", 100), 100, 0, 200),
            grayscale=_int(it.get("grayscale", 0), 0, 0, 100),
            blur=_int(it.get("blur", 0), 0, 0, 20),
            animation=anim,
            animation_duration_ms=_int(it.get("animation_duration_ms", 12000), 12000, 300, 120000),
            duration_seconds=_int(it.get("duration_seconds", 10), 10, 3, 300),
            order=idx,
        )

    # Activar de inmediato al guardar solo si tiene contenido visible.
    # (evita dejar pantallas en negro al guardar una composici?n vac?a)
    has_items = comp.items.exists()
    has_bg = bool(comp.background_asset_id)
    should_activate = has_items or has_bg

    live_payload = {}
    try:
        now = timezone.now()
        state, _ = CompositionLiveState.objects.get_or_create(category=category)
        if should_activate:
            state.composition = comp
            state.mode = comp.mode
            state.trigger = comp.playback_trigger
            if state.trigger == CompositionLiveState.TRIGGER_MANUAL:
                from datetime import timedelta
                state.started_at = now
                state.ends_at = now + timedelta(seconds=comp.duration_seconds)
            else:
                state.started_at = now
                state.ends_at = None
            state.save()
            live_payload = {
                "trigger": state.trigger,
                "started_at_ms": int(state.started_at.timestamp() * 1000),
                "seconds": comp.duration_seconds,
                "ends_at_ms": int(state.ends_at.timestamp() * 1000) if state.ends_at else None,
                "activated": True,
            }
        else:
            # Si se guard? vac?a y era la activa, desactivarla para no tapar el bucle.
            if state.composition_id == comp.id:
                state.composition = None
                state.mode = ""
                state.trigger = CompositionLiveState.TRIGGER_MANUAL
                state.started_at = None
                state.ends_at = None
                state.save()
            live_payload = {"activated": False}
    except Exception:
        pass

    comp.refresh_from_db(fields=["updated_at"])
    is_active = False
    try:
        live_state = category.composition_live
        is_active = live_state.composition_id == comp.id
    except Exception:
        is_active = False
    return JsonResponse({
        "ok": True,
        "id": comp.id,
        "name": comp.name,
        "updated_at": comp.updated_at.isoformat() if comp.updated_at else None,
        "is_active": is_active,
        **live_payload,
    })


@login_required
@require_POST
def category_composition_launch(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        payload = request.POST
    comp_id = payload.get("composition_id") or payload.get("id")
    comp = category.compositions.filter(pk=comp_id).first()
    if not comp:
        return JsonResponse({"ok": False, "error": "Composición no encontrada"}, status=404)
    try:
        seconds = int(payload.get("seconds") or comp.duration_seconds or 10)
    except Exception:
        seconds = 10
    seconds = max(3, min(600, seconds))

    trigger = payload.get("trigger") or getattr(comp, "playback_trigger", None) or CompositionLiveState.TRIGGER_MANUAL
    trigger = _normalize_composition_trigger(category, trigger)

    now = timezone.now()
    state, _ = CompositionLiveState.objects.get_or_create(category=category)
    state.composition = comp
    state.mode = comp.mode
    state.trigger = trigger

    if trigger == CompositionLiveState.TRIGGER_MANUAL:
        state.started_at = now
        from datetime import timedelta
        state.ends_at = now + timedelta(seconds=seconds)
    else:
        # Los disparadores programados se repiten en ciclo desde este instante
        # hasta que se detenga la composición.
        state.started_at = now
        state.ends_at = None

    state.save()

    return JsonResponse({
        "ok": True,
        "trigger": trigger,
        "started_at_ms": int(state.started_at.timestamp() * 1000),
        "seconds": seconds,
        "ends_at_ms": int(state.ends_at.timestamp() * 1000) if state.ends_at else None,
    })


@login_required
@require_POST
def category_composition_stop(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    state, _ = CompositionLiveState.objects.get_or_create(category=category)
    state.composition = None
    state.mode = ""
    state.trigger = CompositionLiveState.TRIGGER_MANUAL
    state.started_at = None
    state.ends_at = None
    state.save()
    return JsonResponse({"ok": True})


@login_required
@require_POST
def category_composition_delete(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    try:
        payload = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        payload = {}
    comp_id = payload.get("composition_id") or payload.get("id")
    comp = category.compositions.filter(pk=comp_id).first()
    if not comp:
        return JsonResponse({"ok": False, "error": "Composición no encontrada"}, status=404)
    try:
        state = category.composition_live
        if state.composition_id == comp.pk:
            state.composition = None
            state.mode = ""
            state.trigger = CompositionLiveState.TRIGGER_MANUAL
            state.started_at = None
            state.ends_at = None
            state.save()
    except CompositionLiveState.DoesNotExist:
        pass
    comp.delete()
    return JsonResponse({"ok": True})


@login_required
@require_POST
def category_background_save(request, pk):
    category = get_object_or_404(ScreenCategory, pk=pk)
    form = CategoryBackgroundForm(request.POST, request.FILES, instance=category)
    if form.is_valid():
        obj = form.save(commit=False)
        remove_bg = bool(form.cleaned_data.get("remove_bg_image"))
        if remove_bg and obj.bg_image:
            obj.bg_image.delete(save=False)
            obj.bg_image = None
        obj.save()
        return redirect("pantallas:category_wall", pk=category.pk)

    # Renderizar la vista de recorrido con errores de fondo
    passes = list(category.wall_passes.all().order_by("order", "id"))
    next_order = category.wall_passes.order_by("-order").values_list("order", flat=True).first()
    next_order = (next_order or 0) + 1
    return render(request, "pantallas/category_wall.html", {
        "category": category,
        "passes": passes,
        "editing": None,
        "form": WallPassForm(),
        "next_order": next_order,
        "loop_start_order": category.loop_start_order or "composition,wall_start",
        "loop_end_order": category.loop_end_order or "wall_end,composition",
        "background_form": form,
    })


@login_required
def screen_create(request):
    if request.method == "POST":
        form = ScreenForm(request.POST)
        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenForm()
    return render(request, "pantallas/screen_form.html", {"form": form, "title": "Nueva pantalla"})


@login_required
def screen_move(request, pk):
    screen = get_object_or_404(Screen, pk=pk)
    if request.method == "POST":
        form = ScreenForm(request.POST, instance=screen)
        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = ScreenForm(instance=screen)
    return render(request, "pantallas/screen_form.html", {"form": form, "title": f"Mover {screen.name}", "screen": screen})


@login_required
def screen_reorder(request, pk):
    screen = get_object_or_404(Screen, pk=pk)
    if request.method == "POST":
        try:
            new_pos = int(request.POST.get("position", 1))
        except Exception:
            new_pos = 1
        Screen.objects.filter(category=screen.category, position__gte=new_pos).exclude(pk=screen.pk).update(position=F("position") + 1)
        screen.position = new_pos
        screen.save(update_fields=["position"])
        return redirect("pantallas:screen_detail", pk=screen.pk)
    return render(request, "pantallas/screen_reorder.html", {"screen": screen})


@login_required
def screen_detail(request, pk):
    screen = get_object_or_404(Screen.objects.select_related("category"), pk=pk)
    timeline_items = list(MediaItem.objects.filter(screens=screen, active=True).order_by("order", "id"))
    return render(request, "pantallas/screen_detail.html", {
        "screen": screen,
        "timeline_items": timeline_items,
    })


@login_required
def screen_editor(request, pk):
    screen = get_object_or_404(Screen, pk=pk)
    items = list(MediaItem.objects.filter(screens=screen).order_by('order', 'id'))
    items_payload = [
        {
            "name": item.title,
            "type": item.file_type,
            "url": item.file_url,
            "duration": item.duration_seconds or 8,
        }
        for item in items
    ]
    return render(request, "pantallas/screen_editor.html", {
        "screen": screen,
        "items_json": json.dumps(items_payload, ensure_ascii=False),
    })


@login_required
@require_POST
def screen_timeline_save(request, pk):
    screen = get_object_or_404(Screen, pk=pk)
    try:
        data = json.loads(request.body.decode("utf-8") or "{}")
    except Exception:
        return JsonResponse({"ok": False, "error": "JSON inválido"}, status=400)
    items = data.get("items") or []
    MediaItem.objects.filter(screens=screen).update(active=False, order=0)
    for idx, it in enumerate(items):
        MediaItem.objects.filter(pk=it.get("id"), screens=screen).update(
            active=bool(it.get("active")),
            order=idx,
            duration_seconds=it.get("duration") or 10,
            display_mode=it.get("display_mode") or "contain",
            animation=it.get("animation") or "none",
            animation_duration_ms=it.get("animation_duration_ms") or 800,
            bg_color=it.get("bg_color") or "#000000",
        )
    return JsonResponse({"ok": True})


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
    return render(request, "pantallas/screen_form.html", {"form": form, "title": f"Editar {screen.name}", "screen": screen})


@login_required
@require_POST
def screen_delete(request, pk):
    screen = get_object_or_404(Screen, pk=pk)
    candidates = list(MediaItem.objects.filter(screens=screen).distinct())
    screen.delete()
    for item in candidates:
        if not item.screens.exists():
            if item.file:
                try:
                    item.file.delete(save=False)
                except Exception:
                    pass
            item.delete()
    return redirect("pantallas:dashboard")


@login_required
def media_create_for_screen(request, screen_pk):
    screen = get_object_or_404(Screen, pk=screen_pk)

    # Subida directa (sin formulario): el input múltiple envía "files".
    uploads = request.FILES.getlist("files")
    if uploads:
        created, errors = _save_media_uploads(screen, uploads)
        wants_json = (
            request.headers.get("x-requested-with") == "XMLHttpRequest"
            or "application/json" in (request.headers.get("accept") or "")
        )
        if wants_json:
            payload = {
                "ok": bool(created),
                "created": created,
                "errors": errors,
            }
            if not created:
                payload["error"] = "No se pudo subir ningún archivo."
            return JsonResponse(payload, status=200 if created else 400)
        return redirect("pantallas:screen_detail", pk=screen.pk)

    if request.method == "POST":
        form = MediaItemForm(request.POST, request.FILES)
        if form.is_valid():
            item = form.save(commit=False)
            item.save()
            item.screens.add(screen)
            return redirect("pantallas:screen_detail", pk=screen.pk)
    else:
        form = MediaItemForm(initial={"duration_seconds": 10})
    return render(request, "pantallas/form.html", {"form": form, "title": f"Subir a {screen.name}", "screen": screen})


def _media_title_from_filename(filename):
    base = os.path.splitext(os.path.basename(filename or ""))[0]
    base = re.sub(r"[_-]+", " ", base).strip()
    return (base or "Publicidad")[:150]


def _save_media_uploads(screen, uploads):
    created = []
    errors = []
    max_order = (
        MediaItem.objects.filter(screens=screen)
        .order_by("-order")
        .values_list("order", flat=True)
        .first()
    )
    next_order = (max_order or 0) + 1

    for index, upload in enumerate(uploads[:30]):
        data = {
            "title": _media_title_from_filename(getattr(upload, "name", "")),
            "file_type": "",
            "animation": MediaItem.ANIMATION_NONE,
            "duration_seconds": "",
            "order": next_order + index,
            "active": "on",
        }
        form = MediaItemForm(data, {"file": upload})
        if form.is_valid():
            item = form.save(commit=False)
            item.save()
            item.screens.add(screen)
            created.append({
                "id": item.id,
                "title": item.title,
                "type": item.file_type,
                "url": item.file_url,
                "duration_seconds": item.duration_seconds,
            })
        else:
            messages = []
            for field_errors in form.errors.values():
                messages.extend(str(error) for error in field_errors)
            errors.append({
                "name": getattr(upload, "name", "") or "archivo",
                "error": " ".join(messages) or "Archivo no válido.",
            })

    if len(uploads) > 30:
        errors.append({
            "name": "archivos adicionales",
            "error": "Solo se pueden subir 30 archivos por vez.",
        })
    return created, errors


@login_required
def media_edit(request, pk):
    item = get_object_or_404(MediaItem, pk=pk)
    if request.method == "POST":
        form = MediaItemForm(request.POST, request.FILES, instance=item)
        if form.is_valid():
            form.save()
            return redirect("pantallas:dashboard")
    else:
        form = MediaItemForm(instance=item)
    return render(request, "pantallas/form.html", {"form": form, "title": f"Editar {item.title}", "item": item})


@login_required
@require_POST
def media_toggle(request, pk):
    item = get_object_or_404(MediaItem, pk=pk)
    item.active = not item.active
    item.save(update_fields=["active", "updated_at"])
    return JsonResponse({"ok": True, "active": item.active})


@login_required
@require_POST
def media_delete(request, pk):
    item = get_object_or_404(MediaItem, pk=pk)
    screen_pk = request.POST.get("screen_pk")
    next_screen = None
    if screen_pk:
        try:
            next_screen = item.screens.get(pk=int(screen_pk))
        except (Screen.DoesNotExist, TypeError, ValueError):
            next_screen = None
    if next_screen is not None:
        item.screens.remove(next_screen)
        if not item.screens.exists():
            item.delete()
        return redirect("pantallas:screen_detail", pk=next_screen.pk)

    # Sin screen_pk: eliminar por completo (uso admin/legacy)
    item.delete()
    next_url = request.POST.get("next")
    if next_url and next_url.startswith("/"):
        return redirect(next_url)
    return redirect("pantallas:dashboard")


@never_cache
@xframe_options_sameorigin
def tv_view(request, code):
    screen = get_object_or_404(Screen.objects.select_related("category"), code=code)
    token = request.GET.get("t") or request.GET.get("token")
    if token != screen.access_token:
        raise Http404()

    playlist_url = reverse("pantallas:playlist_screen", args=[code]) + f"?t={screen.access_token}"
    version_url = reverse("pantallas:playlist_version", args=[code]) + f"?t={screen.access_token}"

    return render(request, "pantallas/tv.html", {
        "screen": screen,
        "playlist_url": playlist_url,
        "version_url": version_url,
    })



def _playlist_cycle_ms(items):
    return sum(max(0, int(getattr(i, "duration_seconds", 0) or 0)) for i in items) * 1000


def _category_master_content_ms(category):
    """Duración del bucle primario: la pantalla con más contenido en la categoría."""
    max_ms = 0
    for screen in Screen.objects.filter(category_id=category.id, active=True):
        items = MediaItem.objects.filter(screens=screen, active=True).order_by("order", "id")
        ms = _playlist_cycle_ms(items)
        if ms > max_ms:
            max_ms = ms
    return max_ms


def _parse_order_csv(value, allowed, default):
    raw = (value or "")
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    out = []
    for p in parts:
        if p in allowed and p not in out:
            out.append(p)
    if not out:
        out = [p for p in default if p in allowed]
    # ensure all allowed present? no, allow omission
    for p in default:
        if p in allowed and p not in out:
            out.append(p)
    return out


def _build_playback_schedule(category, composition_payload, live_state):
    """Construye el reloj maestro de la categoría.

    Bucle primario = contenido (max duración entre pantallas).
    Secundarios (composición / recorridos inicio-fin) pausan el primario.
    Recorridos "Siempre" son overlay independiente (no entran al reloj).
    """
    from datetime import timedelta

    content_ms = _category_master_content_ms(category)
    passes = list(category.wall_passes.filter(active=True).order_by("order", "id"))
    start_passes = [p for p in passes if p.timing == WallPass.TIMING_START]
    end_passes = [p for p in passes if p.timing == WallPass.TIMING_END]
    always_passes = [p for p in passes if p.timing == WallPass.TIMING_ALWAYS]
    start_total_ms = sum(p.duration_ms for p in start_passes)
    end_total_ms = sum(p.duration_ms for p in end_passes)

    # Composición activa (sin modo manual): queda activa hasta desactivarse.
    comp_active = bool(live_state and live_state.composition_id and live_state.composition)
    comp_ms = 0
    comp_payload = composition_payload
    comp_phase = None  # 'start' | 'end'
    if comp_active:
        comp_obj = live_state.composition
        comp_ms = max(1, int(comp_obj.duration_seconds or 10)) * 1000
        trigger = (getattr(live_state, "trigger", "") or getattr(comp_obj, "playback_trigger", "") or "start_loop")
        if trigger in ("after_loop", "after_wall_pass"):
            comp_phase = "end"
        else:
            # start_loop, before_wall_pass, manual(legacy), pair_simultaneous(legacy) -> inicio
            comp_phase = "start"
        if comp_payload is not None:
            comp_payload["duration_seconds"] = comp_ms // 1000
            comp_payload["scheduled"] = True
            comp_payload["active"] = True

    allowed_start = ["composition", "wall_start"]
    allowed_end = ["wall_end", "composition"]
    start_order = _parse_order_csv(getattr(category, "loop_start_order", ""), allowed_start, ["composition", "wall_start"])
    end_order = _parse_order_csv(getattr(category, "loop_end_order", ""), allowed_end, ["wall_end", "composition"])

    # Origen estable de categoría.
    origin_dt = getattr(category, "loop_origin_at", None)
    if not origin_dt:
        origin_dt = category.created_at or timezone.now()
    origin_ms = int(origin_dt.timestamp() * 1000)

    slot_starts = {}
    cursor = 0
    sequence_blocks = []

    def place_comp():
        nonlocal cursor
        if comp_active and comp_ms > 0:
            sequence_blocks.append({"type": "composition", "start_ms": cursor, "duration_ms": comp_ms})
            start = cursor
            cursor += comp_ms
            return start
        return None

    def place_wall(group_name, group_passes, group_total):
        nonlocal cursor
        if group_total <= 0:
            return None
        block_start = cursor
        sequence_blocks.append({"type": group_name, "start_ms": cursor, "duration_ms": group_total})
        for p in group_passes:
            slot_starts[p.id] = cursor
            cursor += p.duration_ms
        return block_start

    comp_start_ms = None
    # Inicio de vuelta
    for block in start_order:
        if block == "composition":
            if comp_phase == "start":
                s = place_comp()
                if s is not None and comp_start_ms is None:
                    comp_start_ms = s
        elif block == "wall_start":
            place_wall("wall_start", start_passes, start_total_ms)

    content_start_ms = cursor
    content_duration_ms = max(0, content_ms)
    # Siempre reservar al menos un marco mínimo si no hay nada, para evitar ciclo 0.
    if content_duration_ms == 0 and not (comp_active and comp_ms > 0) and start_total_ms == 0 and end_total_ms == 0:
        content_duration_ms = 5000
    cursor += content_duration_ms

    # Fin de vuelta
    for block in end_order:
        if block == "composition":
            if comp_phase == "end":
                s = place_comp()
                if s is not None and comp_start_ms is None:
                    comp_start_ms = s
        elif block == "wall_end":
            place_wall("wall_end", end_passes, end_total_ms)

    cycle_ms = max(1, cursor)
    has_sequence = (start_total_ms + end_total_ms + (comp_ms if comp_active else 0)) > 0
    has_passes = bool(passes)

    if comp_payload is not None and comp_active:
        comp_payload["schedule"] = {
            "origin_ms": origin_ms,
            "cycle_ms": cycle_ms,
            "comp_start_ms": comp_start_ms or 0,
            "comp_duration_ms": comp_ms,
            "content_start_ms": content_start_ms,
            "content_duration_ms": content_duration_ms,
            "sequence": True,
        }

    return {
        "passes": passes,
        "start_passes": start_passes,
        "end_passes": end_passes,
        "always_passes": always_passes,
        "start_total_ms": start_total_ms,
        "end_total_ms": end_total_ms,
        "content_ms": content_duration_ms,
        "cycle_ms": cycle_ms,
        "origin_ms": origin_ms,
        "slot_starts": slot_starts,
        "sequence_blocks": sequence_blocks,
        "has_sequence": has_sequence,
        "has_passes": has_passes,
        "comp_active": comp_active,
        "comp_ms": comp_ms,
        "comp_start_ms": comp_start_ms,
        "content_start_ms": content_start_ms,
        "composition_payload": comp_payload,
    }


@never_cache
def playlist_json(request, code):
    screen = get_object_or_404(Screen.objects.select_related("category"), code=code)
    token = request.GET.get("t")
    if token != screen.access_token:
        raise Http404()

    screen_off = not screen.active or (screen.category_id and not screen.category.active)
    active_playlist_items = MediaItem.objects.none() if screen_off else (
        MediaItem.objects.filter(screens=screen, active=True).order_by("order", "id")
    )
    data = []
    for item in active_playlist_items:
        data.append({
            "id": item.id,
            "title": item.title,
            "url": item.file_url,
            "type": "video" if item.file_type == "video" else "image",
            "duration_seconds": item.duration_seconds,
            "animation": item.animation,
            "animation_duration_ms": item.animation_duration_ms,
            "display_mode": item.display_mode,
            "bg_color": item.bg_color,
            "updated_at": item.updated_at.isoformat(),
        })

    content_ms = _playlist_cycle_ms(active_playlist_items)
    has_passes = False
    passes = []
    sync_enabled = False
    sync_layout = "sequence"
    canvas_cols = 4
    canvas_rows = 1
    group_screens = []
    group_index = 0
    scheduled = False
    start_total_ms = 0
    end_total_ms = 0
    cycle_ms = 0
    slot_starts = {}
    composition_payload = None
    origin_ms = 0
    sequence_blocks = []
    content_start_ms = 0
    master_content_ms = content_ms

    if screen.category_id and not screen_off:
        category = screen.category
        sync_enabled = True
        sync_layout = "sequence"
        canvas_cols = 4
        canvas_rows = 1
        group_screens = list(Screen.objects.filter(category=category, active=True).order_by("position", "name", "id").values_list("id", flat=True))
        try:
            group_index = list(group_screens).index(screen.id)
        except ValueError:
            group_index = 0

        live_state = _get_live_composition_state(category)
        if live_state and live_state.composition_id:
            composition_payload = _composition_payload_for_screen(screen, live_state)

        schedule = _build_playback_schedule(category, composition_payload, live_state)
        passes = schedule["passes"]
        has_passes = schedule["has_passes"]
        start_total_ms = schedule["start_total_ms"]
        end_total_ms = schedule["end_total_ms"]
        cycle_ms = schedule["cycle_ms"]
        origin_ms = schedule["origin_ms"]
        slot_starts = schedule["slot_starts"]
        sequence_blocks = schedule["sequence_blocks"]
        master_content_ms = schedule["content_ms"]
        content_start_ms = schedule["content_start_ms"]
        composition_payload = schedule["composition_payload"]
        scheduled = schedule["has_sequence"] or has_passes or (cycle_ms > 0)

        # Asegurar origin estable persistido.
        if not getattr(category, "loop_origin_at", None):
            try:
                ScreenCategory.objects.filter(pk=category.pk, loop_origin_at__isnull=True).update(loop_origin_at=timezone.now())
            except Exception:
                pass

    server_time_ms = int(timezone.now().timestamp() * 1000)
    sync_response_enabled = (sync_enabled and len(group_screens) > 1) or (has_passes and len(group_screens) >= 1)
    background = {
        "color": ScreenCategory.DEFAULT_BG_COLOR,
        "image_url": "",
    }
    if screen.category_id and screen.category:
        background = {
            "color": screen.category.bg_color or ScreenCategory.DEFAULT_BG_COLOR,
            "image_url": screen.category.bg_image_url,
        }

    return JsonResponse({
        "screen": {
            "id": screen.id,
            "name": screen.name,
            "code": screen.code,
            "category": screen.category.name if screen.category else None,
            "position": screen.position,
        },
        "background": background,
        "sync": {
            "enabled": sync_response_enabled,
            "layout": sync_layout,
            "canvas_cols": canvas_cols,
            "canvas_rows": canvas_rows,
            "server_time_ms": server_time_ms,
            "group_size": len(group_screens),
            "group_index": group_index,
            "group_screen_ids": list(group_screens),
        },
        "playback": {
            "origin_ms": origin_ms,
            "cycle_ms": cycle_ms,
            "content_ms": master_content_ms,
            "content_start_ms": content_start_ms,
            "content_duration_ms": master_content_ms,
            "start_ms": start_total_ms,
            "end_ms": end_total_ms,
            "sequence_blocks": sequence_blocks,
            "master": True,
        },
        "wall": {
            "enabled": has_passes,
            "group_size": len(group_screens) or 1,
            "group_index": group_index,
            "server_time_ms": server_time_ms,
            "origin_ms": origin_ms,
            "scheduled": scheduled,
            "content_ms": master_content_ms,
            "start_ms": start_total_ms,
            "end_ms": end_total_ms,
            "cycle_ms": cycle_ms,
            "sequence_blocks": sequence_blocks,
            "passes": [
                {
                    "id": p.id,
                    "kind": p.kind,
                    "text": p.text,
                    "url": p.image_url,
                    "style": p.style,
                    "speed": p.speed,
                    "speed_ms": p.duration_ms,
                    "timing": p.timing,
                    "direction": p.direction,
                    "lane": p.lane or WallPass.LANE_CENTER,
                    "text_color": p.text_color or "",
                    "text_container": bool(p.text_container),
                    "container_bg_color": p.container_bg_color or "",
                    "container_border_color": p.container_border_color or "",
                    "effect_enabled": bool(p.effect_enabled),
                    "effect_colors": p.effect_colors or "",
                    "effect_intensity": getattr(p, "effect_intensity", 70) or 70,
                    "pause_during_sequence": bool(getattr(p, "pause_during_sequence", True)),
                    "slot_start_ms": slot_starts.get(p.id),
                    "interval_seconds": p.interval_seconds,
                    "order": p.order,
                    "updated_at": p.updated_at.isoformat(),
                }
                for p in passes
            ],
        },
        "composition": composition_payload,
        "count": len(data),
        "version": _build_playlist_version(active_playlist_items, screen=screen),
        "updated_at": screen.updated_at.isoformat(),
        "poll_seconds": 3 if composition_payload else 15,
        "items": data,
    })

@never_cache
def playlist_version(request, code):
    screen = get_object_or_404(Screen.objects.select_related("category"), code=code)
    token = request.GET.get("t")
    if token != screen.access_token:
        raise Http404()

    screen_off = not screen.active or (screen.category_id and not screen.category.active)
    items = MediaItem.objects.none() if screen_off else (
        MediaItem.objects.filter(screens=screen, active=True).order_by("order", "id")
    )

    screen_updated = (screen.updated_at).isoformat()
    poll_seconds = 15
    if screen.category_id and not screen_off:
        try:
            st = screen.category.composition_live
            if st and (st.composition_id or st.ends_at):
                poll_seconds = 3
        except Exception:
            pass

    return JsonResponse({
        "version": _build_playlist_version(items, screen=screen),
        "count": len(items),
        "updated_at": screen_updated,
        "poll_seconds": poll_seconds,
    })


def _build_playlist_version(items, screen=None):
    if screen:
        parts = [
            f"screen:{screen.id}:{screen.updated_at.isoformat()}:{int(bool(screen.active))}:"
            f"{screen.code}:{screen.position}:{screen.access_token}"
        ]
    else:
        parts = ["screen:0"]
    for item in items:
        parts.append(f"{item.id}:{item.updated_at.isoformat()}:{item.order}")
    if screen and screen.category_id:
        category = screen.category
        for p in category.wall_passes.order_by("order", "id"):
            parts.append(
                f"wall:{p.id}:{p.updated_at.isoformat()}:{int(bool(p.active))}:{p.order}:"
                f"{p.timing}:{p.duration_ms}:{getattr(p,'interval_seconds',0)}:{int(bool(getattr(p,'pause_during_sequence',True)))}"
            )
        parts.append(f"bg:{category.bg_color}:{category.bg_image.name}")
        parts.append(
            f"cat:{int(bool(category.active))}:{int(bool(category.sync_enabled))}:"
            f"{category.sync_layout}:{category.canvas_cols}:{category.canvas_rows}"
        )
        parts.append(f"loop:{getattr(category,'loop_start_order','')}:{getattr(category,'loop_end_order','')}:{getattr(category,'loop_origin_at','') or ''}")
        try:
            st = category.composition_live
        except CompositionLiveState.DoesNotExist:
            st = None
        if st:
            comp_updated = ""
            if st.composition_id:
                comp_obj = st.composition
                if comp_obj is not None:
                    comp_updated = comp_obj.updated_at.isoformat()
            parts.append("live:" + "|".join([
                str(st.composition_id or ""),
                st.trigger or "",
                st.mode or "",
                st.started_at.isoformat() if st.started_at else "",
                st.ends_at.isoformat() if st.ends_at else "",
                st.updated_at.isoformat() if st.updated_at else "",
                comp_updated,
            ]))
    return sha1("|".join(parts).encode()).hexdigest()[:16]