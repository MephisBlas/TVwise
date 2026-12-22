import os
import shutil
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from .models import MediaItem, Screen, ScreenCategory, WallPass


MEDIA_ROOT = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class PanelAccessTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(MEDIA_ROOT, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="admin",
            password="clave-segura-123",
        )
        self.screen = Screen.objects.create(name="TV Barra")

    def login(self):
        self.client.force_login(self.user)

    def test_dashboard_requires_login(self):
        url = reverse("pantallas:dashboard")
        login_url = reverse("pantallas:login")

        response = self.client.get(url)
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response.url.startswith(login_url))

        self.login()
        self.assertEqual(self.client.get(url).status_code, 200)

    def test_login_redirects_authenticated_user_and_is_not_cached(self):
        login_url = reverse("pantallas:login")

        response = self.client.get(login_url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("no-store", response["Cache-Control"])

        self.login()
        response = self.client.get(login_url)
        self.assertRedirects(response, reverse("pantallas:dashboard"))

    def test_get_admin_views_require_login(self):
        urls = [
            reverse("pantallas:category_create"),
            reverse("pantallas:screen_create"),
            reverse("pantallas:screen_detail", args=[self.screen.pk]),
            reverse("pantallas:screen_edit", args=[self.screen.pk]),
            reverse("pantallas:media_create_for_screen", args=[self.screen.pk]),
        ]

        login_url = reverse("pantallas:login")

        for url in urls:
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 302)
                self.assertTrue(response.url.startswith(login_url))

    def test_post_admin_views_require_login(self):
        media = MediaItem.objects.create(
            title="Promo",
            file=SimpleUploadedFile("promo.png", b"contenido", content_type="image/png"),
        )
        urls = [
            reverse("pantallas:media_toggle", args=[media.pk]),
            reverse("pantallas:media_delete", args=[media.pk]),
            reverse("pantallas:screen_delete", args=[self.screen.pk]),
        ]

        login_url = reverse("pantallas:login")

        for url in urls:
            with self.subTest(url=url):
                response = self.client.post(url)
                self.assertEqual(response.status_code, 302)
                self.assertTrue(response.url.startswith(login_url))

    @override_settings(
        ALLOWED_HOSTS=["localhost", "127.0.0.1", "abc-8000.app.github.dev", "testserver"],
        CSRF_TRUSTED_ORIGINS=["http://localhost:8000", "https://abc-8000.app.github.dev"],
    )
    def test_csrf_allows_localhost_and_tunnel_origins(self):
        origins = [
            "http://localhost:8000",
            "https://abc-8000.app.github.dev",
        ]

        for origin in origins:
            with self.subTest(origin=origin):
                host = origin.split("://", 1)[1]
                client = Client(enforce_csrf_checks=True)

                client.get(reverse("pantallas:login"), HTTP_HOST=host)
                token = client.cookies["csrftoken"].value

                response = client.post(
                    reverse("pantallas:login"),
                    {
                        "username": "admin",
                        "password": "clave-segura-123",
                        "csrfmiddlewaretoken": token,
                    },
                    HTTP_HOST=host,
                    HTTP_ORIGIN=origin,
                )

                self.assertEqual(response.status_code, 302)

    def test_auth_pages_render(self):
        login_page = self.client.get(reverse("pantallas:login"))
        self.assertEqual(login_page.status_code, 200)
        self.assertContains(login_page, 'name="username"')

        self.login()
        change_page = self.client.get(reverse("pantallas:password_change"))
        self.assertEqual(change_page.status_code, 200)

    def test_health_and_favicon(self):
        health = self.client.get(reverse("pantallas:health"))
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json(), {"status": "ok"})

        favicon = self.client.get(reverse("pantallas:favicon"))
        self.assertEqual(favicon.status_code, 204)

    def test_tv_and_playlist_are_public(self):
        tv = self.client.get(
            reverse("pantallas:tv_screen", args=[self.screen.code]) + "?t=" + self.screen.access_token
        )
        playlist = self.client.get(
            reverse("pantallas:playlist_screen", args=[self.screen.code]) + "?t=" + self.screen.access_token
        )

        self.assertEqual(tv.status_code, 200)
        self.assertEqual(tv.headers["X-Frame-Options"], "SAMEORIGIN")
        self.assertEqual(playlist.status_code, 200)
        self.assertEqual(playlist.json()["count"], 0)
        self.assertTrue(playlist.json()["version"])

    def test_playlist_version_changes_when_media_is_toggled(self):
        media = MediaItem.objects.create(
            title="Promo",
            file=SimpleUploadedFile(
                "c.png", b"contenido", content_type="image/png"
            ),
        )
        media.screens.add(self.screen)

        url = reverse("pantallas:playlist_version", args=[self.screen.code]) + "?t=" + self.screen.access_token
        first = self.client.get(url).json()

        self.assertEqual(first["count"], 1)
        self.assertTrue(first["version"])

        media.active = False
        media.save(update_fields=["active"])

        second = self.client.get(url).json()

        self.assertEqual(second["count"], 0)
        self.assertNotEqual(first["version"], second["version"])

    def test_playlist_only_returns_active_media(self):
        active = MediaItem.objects.create(
            title="Activa",
            file=SimpleUploadedFile(
                "a.png", b"contenido", content_type="image/png"
            ),
            duration_seconds=5,
        )
        active.screens.add(self.screen)

        inactive = MediaItem.objects.create(
            title="Inactiva",
            active=False,
            file=SimpleUploadedFile(
                "b.png", b"contenido", content_type="image/png"
            ),
        )
        inactive.screens.add(self.screen)

        data = self.client.get(
            reverse("pantallas:playlist_screen", args=[self.screen.code]) + "?t=" + self.screen.access_token
        ).json()

        self.assertEqual([item["title"] for item in data["items"]], ["Activa"])
        self.assertTrue(data["items"][0]["url"].startswith("/media/tvwise/"))
        self.assertNotIn("publicidad", data["items"][0]["url"])

    def test_media_delete_removes_only_current_screen_when_shared(self):
        self.login()
        screen2 = Screen.objects.create(name="TV Cocina")
        media = MediaItem.objects.create(
            title="Promo compartida",
            file=SimpleUploadedFile("shared.png", b"contenido", content_type="image/png"),
        )
        media.screens.set([self.screen, screen2])

        response = self.client.post(
            reverse("pantallas:media_delete", args=[media.pk]),
            {"screen_pk": self.screen.pk},
        )

        self.assertEqual(response.status_code, 302)
        media.refresh_from_db()
        self.assertEqual(list(media.screens.values_list("pk", flat=True)), [screen2.pk])

    def test_media_delete_removes_media_when_last_screen(self):
        self.login()
        media = MediaItem.objects.create(
            title="Promo unica",
            file=SimpleUploadedFile("single.png", b"contenido", content_type="image/png"),
        )
        media.screens.set([self.screen])

        response = self.client.post(
            reverse("pantallas:media_delete", args=[media.pk]),
            {"screen_pk": self.screen.pk},
        )

        self.assertEqual(response.status_code, 302)
        self.assertFalse(MediaItem.objects.filter(pk=media.pk).exists())

    def test_screen_delete_removes_orphan_media_and_file(self):
        self.login()
        media = MediaItem.objects.create(
            title="Orfana",
            file=SimpleUploadedFile("orphan.png", b"contenido", content_type="image/png"),
        )
        media.screens.set([self.screen])
        file_path = os.path.join(MEDIA_ROOT, media.file.name)

        response = self.client.post(reverse("pantallas:screen_delete", args=[self.screen.pk]))

        self.assertEqual(response.status_code, 302)
        self.assertFalse(MediaItem.objects.filter(pk=media.pk).exists())
        self.assertFalse(os.path.exists(file_path))

    def test_screen_delete_keeps_shared_media(self):
        self.login()
        screen2 = Screen.objects.create(name="TV Cocina")
        media = MediaItem.objects.create(
            title="Compartida",
            file=SimpleUploadedFile("shared2.png", b"contenido", content_type="image/png"),
        )
        media.screens.set([self.screen, screen2])
        file_path = os.path.join(MEDIA_ROOT, media.file.name)

        response = self.client.post(reverse("pantallas:screen_delete", args=[self.screen.pk]))

        self.assertEqual(response.status_code, 302)
        media.refresh_from_db()
        self.assertEqual(list(media.screens.values_list("pk", flat=True)), [screen2.pk])
        self.assertTrue(os.path.exists(file_path))

    def test_media_file_deleted_when_instance_deleted(self):
        media = MediaItem.objects.create(
            title="Borrable",
            file=SimpleUploadedFile("delete-me.png", b"contenido", content_type="image/png"),
        )
        file_path = os.path.join(MEDIA_ROOT, media.file.name)
        self.assertTrue(os.path.exists(file_path))

        media.delete()

        self.assertFalse(os.path.exists(file_path))

    def test_old_file_deleted_when_media_file_changed(self):
        media = MediaItem.objects.create(
            title="Cambiar archivo",
            file=SimpleUploadedFile("old.png", b"viejo", content_type="image/png"),
        )
        old_path = os.path.join(MEDIA_ROOT, media.file.name)

        media.file = SimpleUploadedFile("new.png", b"nuevo", content_type="image/png")
        media.save()

        self.assertFalse(os.path.exists(old_path))
        self.assertTrue(os.path.exists(os.path.join(MEDIA_ROOT, media.file.name)))

    def test_invalid_upload_rejected(self):
        self.login()
        response = self.client.post(
            reverse("pantallas:media_create_for_screen", args=[self.screen.pk]),
            {
                "title": "Malo",
                "file": SimpleUploadedFile("malware.exe", b"MZ", content_type="application/octet-stream"),
                "file_type": MediaItem.PHOTO,
                "animation": MediaItem.ANIMATION_FADE,
                "duration_seconds": 10,
                "order": 0,
                "active": True,
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(MediaItem.objects.filter(title="Malo").exists())

    def test_playlist_respects_order_and_includes_animation(self):
        second = MediaItem.objects.create(
            title="Segunda",
            file=SimpleUploadedFile("b.png", b"b", content_type="image/png"),
            animation=MediaItem.ANIMATION_ZOOM,
            order=2,
            duration_seconds=8,
        )
        first = MediaItem.objects.create(
            title="Primera",
            file=SimpleUploadedFile("a.png", b"a", content_type="image/png"),
            animation=MediaItem.ANIMATION_SLIDE_LEFT,
            order=1,
            duration_seconds=5,
        )
        first.screens.add(self.screen)
        second.screens.add(self.screen)

        data = self.client.get(
            reverse("pantallas:playlist_screen", args=[self.screen.code]) + "?t=" + self.screen.access_token
        ).json()

        self.assertEqual([item["title"] for item in data["items"]], ["Primera", "Segunda"])
        self.assertEqual(data["items"][0]["animation"], MediaItem.ANIMATION_SLIDE_LEFT)
        self.assertEqual(data["items"][0]["duration_seconds"], 5)

    def test_tv_and_playlist_require_valid_token(self):
        tv_url = reverse("pantallas:tv_screen", args=[self.screen.code])
        playlist_url = reverse("pantallas:playlist_screen", args=[self.screen.code])
        version_url = reverse("pantallas:playlist_version", args=[self.screen.code])

        self.assertEqual(self.client.get(tv_url).status_code, 404)
        self.assertEqual(self.client.get(playlist_url).status_code, 404)
        self.assertEqual(self.client.get(version_url).status_code, 404)

        bad = "?t=token-invalido"
        self.assertEqual(self.client.get(tv_url + bad).status_code, 404)
        self.assertEqual(self.client.get(playlist_url + bad).status_code, 404)
        self.assertEqual(self.client.get(version_url + bad).status_code, 404)


WALL_MEDIA_ROOT = tempfile.mkdtemp()


def _tiny_png():
    from io import BytesIO

    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", (8, 8), (214, 58, 58)).save(buf, format="PNG")
    return buf.getvalue()


def _tiny_png_with_background():
    from io import BytesIO

    from PIL import Image, ImageDraw

    image = Image.new("RGB", (20, 20), (255, 255, 255))
    ImageDraw.Draw(image).rectangle((6, 6, 14, 14), fill=(214, 58, 58))
    buf = BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


def _tiny_gif():
    from io import BytesIO

    from PIL import Image, ImageDraw

    frames = []
    for offset in (3, 4):
        image = Image.new("RGB", (8, 8), (255, 255, 255))
        ImageDraw.Draw(image).rectangle((offset, 3, offset + 1, 4), fill=(214, 58, 58))
        frames.append(image)
    buf = BytesIO()
    frames[0].save(
        buf,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=[100, 100],
        loop=0,
    )
    return buf.getvalue()


@override_settings(MEDIA_ROOT=WALL_MEDIA_ROOT)
class WallPassTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(WALL_MEDIA_ROOT, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="walladmin",
            password="clave-segura-123",
        )
        self.category = ScreenCategory.objects.create(name="Barra")
        self.tv1 = Screen.objects.create(name="TV 1", category=self.category, position=1)
        self.tv2 = Screen.objects.create(name="TV 2", category=self.category, position=2)
        self.tv3 = Screen.objects.create(name="TV 3", category=self.category, position=3)

    def login(self):
        self.client.force_login(self.user)

    def test_category_wall_requires_login(self):
        url = reverse("pantallas:category_wall", args=[self.category.pk])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("pantallas:login"), response.url)

    def test_category_wall_page_renders_and_edit_form_loads(self):
        self.login()
        wall_pass = WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Promo de prueba",
            style=WallPass.STYLE_FLASH,
        )
        url = reverse("pantallas:category_wall", args=[self.category.pk])
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Recorrido")
        self.assertContains(response, "Promo de prueba")
        self.assertContains(response, "Quitar fondo")
        edit_response = self.client.get(url + f"?editar={wall_pass.pk}")
        self.assertEqual(edit_response.status_code, 200)
        self.assertContains(edit_response, "Guardar cambios")

    def test_create_text_wall_pass_enables_sync_and_appears_in_playlist(self):
        self.login()
        response = self.client.post(
            reverse("pantallas:wall_pass_save", args=[self.category.pk]),
            {
                "kind": WallPass.KIND_TEXT,
                "text": "2x1 hasta las 20:00",
                "style": WallPass.STYLE_TRAIN,
                "speed": WallPass.SPEED_NORMAL,
                "timing": WallPass.TIMING_END,
                "direction": WallPass.DIRECTION_LTR,
                "active": True,
            },
        )
        self.assertEqual(response.status_code, 302)
        self.category.refresh_from_db()
        self.assertTrue(self.category.sync_enabled)

        wall_pass = WallPass.objects.get(category=self.category)
        self.assertEqual(wall_pass.text, "2x1 hasta las 20:00")
        self.assertEqual(wall_pass.timing, WallPass.TIMING_END)
        self.assertEqual(wall_pass.direction, WallPass.DIRECTION_LTR)

        url2 = reverse("pantallas:playlist_screen", args=[self.tv2.code]) + "?t=" + self.tv2.access_token
        data = self.client.get(url2).json()
        self.assertTrue(data["wall"]["enabled"])
        self.assertEqual(data["wall"]["group_size"], 3)
        self.assertEqual(data["wall"]["group_index"], 1)
        self.assertTrue(data["wall"]["scheduled"])
        self.assertTrue(data["sync"]["enabled"])
        self.assertEqual(len(data["wall"]["passes"]), 1)
        self.assertEqual(data["wall"]["passes"][0]["text"], "2x1 hasta las 20:00")
        self.assertEqual(data["wall"]["passes"][0]["speed_ms"], 13000)
        self.assertEqual(data["wall"]["passes"][0]["timing"], WallPass.TIMING_END)
        self.assertEqual(data["wall"]["passes"][0]["direction"], WallPass.DIRECTION_LTR)
        self.assertEqual(data["wall"]["cycle_ms"], 13000)
        self.assertEqual(data["wall"]["passes"][0]["slot_start_ms"], 0)

    def test_create_image_wall_pass_and_reject_non_image(self):
        self.login()
        save_url = reverse("pantallas:wall_pass_save", args=[self.category.pk])
        bad = self.client.post(
            save_url,
            {
                "kind": WallPass.KIND_IMAGE,
                "image": SimpleUploadedFile("malware.exe", b"MZ", content_type="application/octet-stream"),
                "style": WallPass.STYLE_FLASH,
                "speed": WallPass.SPEED_FAST,
                "timing": WallPass.TIMING_START,
                "direction": WallPass.DIRECTION_RTL,
                "active": True,
            },
        )
        self.assertEqual(bad.status_code, 200)
        self.assertFalse(WallPass.objects.filter(category=self.category).exists())

        ok = self.client.post(
            save_url,
            {
                "kind": WallPass.KIND_IMAGE,
                "image": SimpleUploadedFile("promo.png", _tiny_png(), content_type="image/png"),
                "style": WallPass.STYLE_FLASH,
                "speed": WallPass.SPEED_FAST,
                "timing": WallPass.TIMING_START,
                "direction": WallPass.DIRECTION_RTL,
                "active": True,
            },
        )
        self.assertEqual(ok.status_code, 302)
        wall_pass = WallPass.objects.get(category=self.category)
        self.assertTrue(wall_pass.image.name)
        self.assertIn("?v=", wall_pass.image_url)

        url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        data = self.client.get(url).json()
        self.assertEqual(data["wall"]["passes"][0]["url"], wall_pass.image_url)
        self.assertEqual(data["wall"]["passes"][0]["timing"], WallPass.TIMING_START)
        self.assertEqual(data["wall"]["passes"][0]["direction"], WallPass.DIRECTION_RTL)
        self.assertEqual(data["wall"]["passes"][0]["style"], WallPass.STYLE_FLASH)

    def test_uploaded_gif_keeps_animation_after_save(self):
        from PIL import Image

        self.login()
        response = self.client.post(
            reverse("pantallas:wall_pass_save", args=[self.category.pk]),
            {
                "kind": WallPass.KIND_IMAGE,
                "image": SimpleUploadedFile("esqueleto.gif", _tiny_gif(), content_type="image/gif"),
                "style": WallPass.STYLE_TRAIN,
                "speed_ms": "12000",
                "timing": WallPass.TIMING_END,
                "direction": WallPass.DIRECTION_LTR,
                "lane": WallPass.LANE_BOTTOM,
                "active": True,
            },
        )
        self.assertEqual(response.status_code, 302)
        wall_pass = WallPass.objects.get(category=self.category)
        self.assertTrue(wall_pass.image.name.endswith(".gif"))
        with Image.open(wall_pass.image.path) as image:
            self.assertTrue(getattr(image, "is_animated", False))
            self.assertGreater(image.n_frames, 1)

    def test_remove_background_on_static_image(self):
        from PIL import Image

        self.login()
        response = self.client.post(
            reverse("pantallas:wall_pass_save", args=[self.category.pk]),
            {
                "kind": WallPass.KIND_IMAGE,
                "image": SimpleUploadedFile("logo.png", _tiny_png_with_background(), content_type="image/png"),
                "style": WallPass.STYLE_TRAIN,
                "speed_ms": "12000",
                "timing": WallPass.TIMING_END,
                "direction": WallPass.DIRECTION_LTR,
                "lane": WallPass.LANE_CENTER,
                "remove_background": "on",
                "bg_tolerance": "40",
                "active": True,
            },
        )
        self.assertEqual(response.status_code, 302)
        wall_pass = WallPass.objects.get(category=self.category)
        self.assertTrue(wall_pass.image.name.endswith(".webp"))
        with Image.open(wall_pass.image.path) as image:
            rgba = image.convert("RGBA")
            self.assertEqual(rgba.getpixel((0, 0))[3], 0)
            self.assertEqual(rgba.getpixel((10, 10))[3], 255)

    def test_remove_background_on_gif_keeps_animation(self):
        from PIL import Image

        self.login()
        response = self.client.post(
            reverse("pantallas:wall_pass_save", args=[self.category.pk]),
            {
                "kind": WallPass.KIND_IMAGE,
                "image": SimpleUploadedFile("esqueleto.gif", _tiny_gif(), content_type="image/gif"),
                "style": WallPass.STYLE_TRAIN,
                "speed_ms": "12000",
                "timing": WallPass.TIMING_END,
                "direction": WallPass.DIRECTION_LTR,
                "lane": WallPass.LANE_BOTTOM,
                "remove_background": "on",
                "bg_tolerance": "40",
                "active": True,
            },
        )
        self.assertEqual(response.status_code, 302)
        wall_pass = WallPass.objects.get(category=self.category)
        self.assertTrue(wall_pass.image.name.endswith(".gif"))
        with Image.open(wall_pass.image.path) as image:
            self.assertTrue(getattr(image, "is_animated", False))
            self.assertGreater(image.n_frames, 1)
            rgba = image.convert("RGBA")
            self.assertEqual(rgba.getpixel((0, 0))[3], 0)
            self.assertEqual(rgba.getpixel((3, 3))[3], 255)

    def test_remove_background_applies_to_existing_image_on_edit(self):
        from PIL import Image

        self.login()
        wall_pass = WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_IMAGE,
            image=SimpleUploadedFile("logo.png", _tiny_png_with_background(), content_type="image/png"),
        )
        response = self.client.post(
            reverse("pantallas:wall_pass_save", args=[self.category.pk]),
            {
                "pass_id": wall_pass.pk,
                "kind": WallPass.KIND_IMAGE,
                "style": WallPass.STYLE_TRAIN,
                "speed_ms": "12000",
                "timing": WallPass.TIMING_END,
                "direction": WallPass.DIRECTION_LTR,
                "lane": WallPass.LANE_CENTER,
                "remove_background": "on",
                "bg_tolerance": "40",
                "active": True,
            },
        )
        self.assertEqual(response.status_code, 302)
        wall_pass.refresh_from_db()
        with Image.open(wall_pass.image.path) as image:
            rgba = image.convert("RGBA")
            self.assertEqual(rgba.getpixel((0, 0))[3], 0)
            self.assertEqual(rgba.getpixel((10, 10))[3], 255)

    def test_toggle_and_delete_wall_pass_updates_playlist(self):
        self.login()
        wall_pass = WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Hola",
        )
        url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        version_before = self.client.get(url).json()["version"]

        response = self.client.post(reverse("pantallas:wall_pass_toggle", args=[wall_pass.pk]))
        self.assertEqual(response.status_code, 302)
        wall_pass.refresh_from_db()
        self.assertFalse(wall_pass.active)
        data = self.client.get(url).json()
        self.assertFalse(data["wall"]["enabled"])
        self.assertNotEqual(data["version"], version_before)

        self.client.post(reverse("pantallas:wall_pass_toggle", args=[wall_pass.pk]))
        self.client.post(reverse("pantallas:wall_pass_delete", args=[wall_pass.pk]))
        self.assertFalse(WallPass.objects.filter(pk=wall_pass.pk).exists())

    def test_screen_reorder_moves_screens_and_changes_playlist_group(self):
        self.login()
        wall_pass = WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Recorrido",
        )
        self.assertTrue(wall_pass.active)

        url = reverse("pantallas:screen_reorder", args=[self.tv2.pk])
        response = self.client.post(url, {"direction": "left", "next": "/panel/"})
        self.assertEqual(response.status_code, 302)

        order = list(
            Screen.objects.filter(category=self.category)
            .order_by("position", "name")
            .values_list("id", flat=True)
        )
        self.assertEqual(order, [self.tv2.pk, self.tv1.pk, self.tv3.pk])

        playlist_url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        data = self.client.get(playlist_url).json()
        self.assertEqual(data["wall"]["group_index"], 1)
        self.assertEqual(data["sync"]["group_index"], 1)

    def test_wall_pass_form_validates_required_fields(self):
        self.login()
        url = reverse("pantallas:wall_pass_save", args=[self.category.pk])
        missing_text = self.client.post(url, {
            "kind": WallPass.KIND_TEXT,
            "text": "   ",
            "style": WallPass.STYLE_TRAIN,
            "speed": WallPass.SPEED_NORMAL,
            "timing": WallPass.TIMING_END,
            "direction": WallPass.DIRECTION_LTR,
            "active": True,
        })
        self.assertEqual(missing_text.status_code, 200)
        self.assertFalse(WallPass.objects.filter(category=self.category).exists())

        missing_image = self.client.post(url, {
            "kind": WallPass.KIND_IMAGE,
            "style": WallPass.STYLE_TRAIN,
            "speed": WallPass.SPEED_NORMAL,
            "timing": WallPass.TIMING_END,
            "direction": WallPass.DIRECTION_LTR,
            "active": True,
        })
        self.assertEqual(missing_image.status_code, 200)
        self.assertFalse(WallPass.objects.filter(category=self.category).exists())

    def test_wall_schedule_integrates_with_shared_content_cycle(self):
        self.login()
        # TV1: 2 fotos de 5s y 7s = 12s. TV2: 1 foto de 4s (min 3s -> 4s). Muro compartido = 12s.
        m1 = MediaItem.objects.create(
            title="Foto 1",
            file=SimpleUploadedFile("w1.png", _tiny_png(), content_type="image/png"),
            duration_seconds=5,
            order=1,
        )
        m2 = MediaItem.objects.create(
            title="Foto 2",
            file=SimpleUploadedFile("w2.png", _tiny_png(), content_type="image/png"),
            duration_seconds=7,
            order=2,
        )
        m3 = MediaItem.objects.create(
            title="Foto TV2",
            file=SimpleUploadedFile("w3.png", _tiny_png(), content_type="image/png"),
            duration_seconds=4,
            order=1,
        )
        m1.screens.add(self.tv1)
        m2.screens.add(self.tv1)
        m3.screens.add(self.tv2)

        WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Al inicio",
            speed=WallPass.SPEED_FAST,
            timing=WallPass.TIMING_START,
            direction=WallPass.DIRECTION_LTR,
        )
        WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Al final",
            speed=WallPass.SPEED_NORMAL,
            timing=WallPass.TIMING_END,
            direction=WallPass.DIRECTION_RTL,
        )
        WallPass.objects.create(
            category=self.category,
            kind=WallPass.KIND_TEXT,
            text="Siempre",
            speed=WallPass.SPEED_SLOW,
            timing=WallPass.TIMING_ALWAYS,
            direction=WallPass.DIRECTION_LTR,
        )

        url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        data = self.client.get(url).json()
        wall = data["wall"]
        self.assertTrue(wall["scheduled"])
        self.assertEqual(wall["content_ms"], 12000)
        self.assertEqual(wall["start_ms"], 9000)
        self.assertEqual(wall["end_ms"], 13000)
        self.assertEqual(wall["cycle_ms"], 34000)

        by_text = {p["text"]: p for p in wall["passes"]}
        self.assertEqual(by_text["Al inicio"]["slot_start_ms"], 0)
        self.assertEqual(by_text["Al final"]["slot_start_ms"], 21000)  # 9000 + 12000
        self.assertIsNone(by_text["Siempre"]["slot_start_ms"])
        self.assertEqual(by_text["Al final"]["direction"], WallPass.DIRECTION_RTL)

    def test_wall_pass_custom_speed_new_styles_and_lane(self):
        self.login()
        save_url = reverse("pantallas:wall_pass_save", args=[self.category.pk])
        bad = self.client.post(save_url, {
            "kind": WallPass.KIND_TEXT,
            "text": "Muy rápida",
            "style": WallPass.STYLE_EXPLOSION,
            "speed_ms": "1000",
            "timing": WallPass.TIMING_END,
            "direction": WallPass.DIRECTION_LTR,
            "lane": WallPass.LANE_BOTTOM,
            "active": True,
        })
        self.assertEqual(bad.status_code, 200)
        self.assertFalse(WallPass.objects.filter(category=self.category).exists())

        ok = self.client.post(save_url, {
            "kind": WallPass.KIND_TEXT,
            "text": "Explosión abajo",
            "style": WallPass.STYLE_EXPLOSION,
            "speed_ms": "15500",
            "timing": WallPass.TIMING_END,
            "direction": WallPass.DIRECTION_LTR,
            "lane": WallPass.LANE_BOTTOM,
            "active": True,
        })
        self.assertEqual(ok.status_code, 302)
        wall_pass = WallPass.objects.get(category=self.category)
        self.assertEqual(wall_pass.duration_ms, 15500)
        self.assertEqual(wall_pass.speed_label, "15.5 s")
        self.assertEqual(wall_pass.style, WallPass.STYLE_EXPLOSION)
        self.assertEqual(wall_pass.lane, WallPass.LANE_BOTTOM)

        url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        data = self.client.get(url).json()
        pass_data = data["wall"]["passes"][0]
        self.assertEqual(pass_data["speed_ms"], 15500)
        self.assertEqual(pass_data["style"], WallPass.STYLE_EXPLOSION)
        self.assertEqual(pass_data["lane"], WallPass.LANE_BOTTOM)
        self.assertEqual(data["wall"]["cycle_ms"], 15500)
        self.assertEqual(pass_data["slot_start_ms"], 0)

    def test_wall_pass_defaults_lane_center_and_supports_other_styles(self):
        self.login()
        for style in (WallPass.STYLE_NEON, WallPass.STYLE_CONFETTI):
            response = self.client.post(
                reverse("pantallas:wall_pass_save", args=[self.category.pk]),
                {
                    "kind": WallPass.KIND_TEXT,
                    "text": f"Estilo {style}",
                    "style": style,
                    "speed": WallPass.SPEED_SLOW,
                    "timing": WallPass.TIMING_START,
                    "direction": WallPass.DIRECTION_RTL,
                    "active": True,
                },
            )
            self.assertEqual(response.status_code, 302)
        passes = list(WallPass.objects.filter(category=self.category).order_by("id"))
        self.assertEqual(passes[0].lane, WallPass.LANE_CENTER)
        self.assertEqual(passes[0].duration_ms, 18000)
        self.assertEqual(passes[0].style, WallPass.STYLE_NEON)
        self.assertEqual(passes[1].style, WallPass.STYLE_CONFETTI)

    def test_category_background_color_image_and_playlist_version(self):
        self.login()
        bg_url = reverse("pantallas:category_background_save", args=[self.category.pk])
        playlist_url = reverse("pantallas:playlist_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token

        # Color con formato corto se normaliza.
        ok = self.client.post(bg_url, {"bg_color": "#ABC"})
        self.assertEqual(ok.status_code, 302)
        self.category.refresh_from_db()
        self.assertEqual(self.category.bg_color, "#aabbcc")
        self.assertEqual(self.category.bg_image.name, "")
        before = self.client.get(playlist_url).json()
        self.assertEqual(before["background"]["color"], "#aabbcc")
        self.assertEqual(before["background"]["image_url"], "")

        # Imagen de fondo válida.
        upload = self.client.post(bg_url, {
            "bg_color": "#112233",
            "bg_image": SimpleUploadedFile("fondo.png", _tiny_png(), content_type="image/png"),
        })
        self.assertEqual(upload.status_code, 302)
        self.category.refresh_from_db()
        self.assertEqual(self.category.bg_color, "#112233")
        self.assertTrue(self.category.bg_image.name)
        with_image = self.client.get(playlist_url).json()
        self.assertIn("?v=", with_image["background"]["image_url"])
        self.assertEqual(with_image["background"]["color"], "#112233")
        self.assertNotEqual(with_image["version"], before["version"])
        tv_page = self.client.get(
            reverse("pantallas:tv_screen", args=[self.tv1.code]) + "?t=" + self.tv1.access_token
        )
        self.assertEqual(tv_page.status_code, 200)
        # El fondo se aplica por JS usando la config/playlist; la URL debe estar en la API.
        self.assertContains(tv_page, "data-playlist-url")

        # Quitar imagen conserva el color.
        removed = self.client.post(bg_url, {"bg_color": "#112233", "remove_bg_image": "1"})
        self.assertEqual(removed.status_code, 302)
        self.category.refresh_from_db()
        self.assertFalse(self.category.bg_image)
        after_remove = self.client.get(playlist_url).json()
        self.assertEqual(after_remove["background"]["image_url"], "")
        self.assertEqual(after_remove["background"]["color"], "#112233")

    def test_category_background_rejects_invalid_color_and_non_image(self):
        self.login()
        bg_url = reverse("pantallas:category_background_save", args=[self.category.pk])

        bad_color = self.client.post(bg_url, {"bg_color": "rojo"})
        self.assertEqual(bad_color.status_code, 200)
        self.category.refresh_from_db()
        self.assertEqual(self.category.bg_color, ScreenCategory.DEFAULT_BG_COLOR)

        bad_image = self.client.post(bg_url, {
            "bg_color": "#112233",
            "bg_image": SimpleUploadedFile("malware.exe", b"MZ", content_type="application/octet-stream"),
        })
        self.assertEqual(bad_image.status_code, 200)
        self.category.refresh_from_db()
        self.assertFalse(self.category.bg_image)
        self.assertEqual(self.category.bg_color, ScreenCategory.DEFAULT_BG_COLOR)

    def test_category_background_requires_login(self):
        bg_url = reverse("pantallas:category_background_save", args=[self.category.pk])
        response = self.client.post(bg_url, {"bg_color": "#112233"})
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("pantallas:login"), response.url)


class AdminOnlyTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.admin = User.objects.create_user(
            username="admin",
            password="ClaveAdmin!2026",
            is_staff=True,
            is_superuser=True,
        )
        self.operator = User.objects.create_user(
            username="operador",
            password="ClaveOperador!2026",
        )
        self.category = ScreenCategory.objects.create(name="barra", active=False)
        self.screen = Screen.objects.create(
            name="1", category=self.category, active=False
        )

    def login_admin(self):
        self.client.force_login(self.admin)

    def login_operator(self):
        self.client.force_login(self.operator)

    def test_operator_cannot_use_admin_pages(self):
        self.login_operator()
        get_urls = [
            reverse("pantallas:settings"),
            reverse("pantallas:users_manage"),
        ]
        for url in get_urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 403)

        post_urls = [
            reverse("pantallas:settings_action"),
            reverse("pantallas:user_create"),
            reverse("pantallas:user_role_update", args=[self.operator.pk]),
            reverse("pantallas:user_delete", args=[self.operator.pk]),
        ]
        for url in post_urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.post(url).status_code, 403)

    def test_admin_can_use_admin_pages(self):
        self.login_admin()
        self.assertEqual(self.client.get(reverse("pantallas:settings")).status_code, 200)
        self.assertEqual(self.client.get(reverse("pantallas:users_manage")).status_code, 200)

    def test_role_select_creates_admin_and_operator(self):
        self.login_admin()
        url = reverse("pantallas:user_create")

        admin_response = self.client.post(url, {
            "username": "nuevo_admin",
            "password": "ClaveNueva!2026",
            "role": "admin",
        })
        self.assertEqual(admin_response.status_code, 200)
        created_admin = get_user_model().objects.get(username="nuevo_admin")
        self.assertTrue(created_admin.is_staff)
        self.assertTrue(created_admin.is_superuser)

        operator_response = self.client.post(url, {
            "username": "nuevo_operador",
            "password": "ClaveOperador2!2026",
            "role": "operator",
        })
        self.assertEqual(operator_response.status_code, 200)
        created_operator = get_user_model().objects.get(username="nuevo_operador")
        self.assertFalse(created_operator.is_staff)
        self.assertFalse(created_operator.is_superuser)

    def test_role_select_updates_role(self):
        self.login_admin()
        url = reverse("pantallas:user_role_update", args=[self.operator.pk])

        promoted = self.client.post(url, {"role": "admin"})
        self.assertEqual(promoted.status_code, 200)
        self.operator.refresh_from_db()
        self.assertTrue(self.operator.is_staff)
        self.assertTrue(self.operator.is_superuser)

        demoted = self.client.post(url, {"role": "operator"})
        self.assertEqual(demoted.status_code, 200)
        self.operator.refresh_from_db()
        self.assertFalse(self.operator.is_staff)
        self.assertFalse(self.operator.is_superuser)

    def test_user_create_rejects_weak_password(self):
        self.login_admin()
        response = self.client.post(reverse("pantallas:user_create"), {
            "username": "debil",
            "password": "admin",
            "role": "operator",
        })
        self.assertEqual(response.status_code, 400)
        self.assertFalse(get_user_model().objects.filter(username="debil").exists())

    def test_cannot_change_own_role_or_delete_self(self):
        self.login_admin()
        user_url = reverse("pantallas:user_role_update", args=[self.admin.pk])
        delete_url = reverse("pantallas:user_delete", args=[self.admin.pk])

        self.assertEqual(self.client.post(user_url, {"role": "operator"}).status_code, 400)
        self.assertEqual(self.client.post(delete_url).status_code, 400)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_staff)

    def test_settings_enable_disable_and_regen_tokens(self):
        self.login_admin()
        url = reverse("pantallas:settings_action")

        self.client.post(url, {"action": "enable_categories"})
        self.client.post(url, {"action": "enable_screens"})
        self.category.refresh_from_db()
        self.screen.refresh_from_db()
        self.assertTrue(self.category.active)
        self.assertTrue(self.screen.active)

        old_token = self.screen.access_token
        self.client.post(url, {"action": "regen_tokens"})
        self.screen.refresh_from_db()
        self.assertNotEqual(self.screen.access_token, old_token)

        self.client.post(url, {"action": "disable_screens"})
        self.screen.refresh_from_db()
        self.assertFalse(self.screen.active)

    def test_disabling_screens_empties_the_playlist(self):
        self.category.active = True
        self.category.save()
        self.screen.active = True
        self.screen.save()

        media = MediaItem.objects.create(
            title="Promo",
            file="tvwise/media/fake.png",
            file_type=MediaItem.FILE_PHOTO,
        )
        media.screens.add(self.screen)
        playlist_url = (
            reverse("pantallas:playlist_screen", args=[self.screen.code])
            + "?t=" + self.screen.access_token
        )

        self.assertEqual(len(self.client.get(playlist_url).json()["items"]), 1)

        action_url = reverse("pantallas:settings_action")
        self.login_admin()
        self.client.post(action_url, {"action": "disable_screens"})
        self.assertEqual(len(self.client.get(playlist_url).json()["items"]), 0)

        self.client.post(action_url, {"action": "enable_screens"})
        self.assertEqual(len(self.client.get(playlist_url).json()["items"]), 1)

    def test_login_uses_external_css(self):
        response = self.client.get(reverse("pantallas:login"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "pantallas/css/auth.css")
        self.assertNotContains(response, "<style")

    def test_setup_barra_is_idempotent(self):
        call_command("setup_barra", verbosity=0)
        call_command("setup_barra", verbosity=0)

        self.assertEqual(ScreenCategory.objects.filter(name="barra").count(), 1)
        screens = Screen.objects.filter(category__name="barra").order_by("position")
        self.assertEqual(list(screens.values_list("name", flat=True)), ["1", "2", "3", "4"])
        self.assertEqual(list(screens.values_list("code", flat=True)), ["1", "2", "3", "4"])


class ViewerWatchdogTests(TestCase):
    """El visor no tiene runner JS: verificamos que el anti-bloqueo siga presente."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        base = Path(__file__).resolve().parent
        cls.tv_js = (base / "static/pantallas/js/tv.js").read_text(encoding="utf-8")
        cls.tv_html = (base / "templates/pantallas/tv.html").read_text(encoding="utf-8")

    def test_viewer_has_anti_lock_measures(self):
        for marker in (
            'addEventListener("visibilitychange"',
            'window.addEventListener("focus"',
            'wakeLock.request("screen")',
            'buildSilentWavUri',
            'GLOBAL_STALL_MS',
            'sessionStorage.getItem(RELOAD_KEY)',
            'Math.random() * 8000',
            'removeAttribute("src")',
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, self.tv_js)

    def test_viewer_serves_current_script_version(self):
        self.assertIn("pantallas/js/tv.js' %}?v=10", self.tv_html)
