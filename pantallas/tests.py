import shutil
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from .models import MediaItem, Screen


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
            reverse("pantallas:tv_screen", args=[self.screen.code])
        )
        playlist = self.client.get(
            reverse("pantallas:playlist_screen", args=[self.screen.code])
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

        url = reverse("pantallas:playlist_version", args=[self.screen.code])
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
            reverse("pantallas:playlist_screen", args=[self.screen.code])
        ).json()

        self.assertEqual([item["title"] for item in data["items"]], ["Activa"])
        self.assertTrue(data["items"][0]["url"].startswith("/media/tvwise/"))
        self.assertNotIn("publicidad", data["items"][0]["url"])
