from django.contrib.auth import views as auth_views
from django.urls import path
from . import views
from .forms import StyledLoginForm, StyledPasswordChangeForm

app_name = "pantallas"

urlpatterns = [
    path("", views.dashboard, name="dashboard"),

    path("health/", views.health_check, name="health"),
    path("favicon.ico", views.favicon, name="favicon"),

    path(
        "ingresar/",
        auth_views.LoginView.as_view(
            template_name="registration/login.html",
            authentication_form=StyledLoginForm,
        ),
        name="login",
    ),
    path("salir/", auth_views.LogoutView.as_view(), name="logout"),
    path(
        "cambiar-clave/",
        auth_views.PasswordChangeView.as_view(
            template_name="registration/password_change_form.html",
            form_class=StyledPasswordChangeForm,
        ),
        name="password_change",
    ),
    path(
        "cambiar-clave/hecho/",
        auth_views.PasswordChangeDoneView.as_view(
            template_name="registration/password_change_done.html"
        ),
        name="password_change_done",
    ),

    path("categorias/nueva/", views.category_create, name="category_create"),
    path("categorias/<int:pk>/editar/", views.category_edit, name="category_edit"),

    path("pantallas/nueva/", views.screen_create, name="screen_create"),
    path("pantallas/<int:pk>/", views.screen_detail, name="screen_detail"),
    path("pantallas/<int:pk>/editar/", views.screen_edit, name="screen_edit"),
    path("pantallas/<int:pk>/eliminar/", views.screen_delete, name="screen_delete"),

    path("pantallas/<int:screen_pk>/publicidad/nueva/", views.media_create_for_screen, name="media_create_for_screen"),
    path("publicidad/<int:pk>/activar/", views.media_toggle, name="media_toggle"),
    path("publicidad/<int:pk>/eliminar/", views.media_delete, name="media_delete"),

    path("tv/<slug:code>/", views.tv_view, name="tv_screen"),
    path("api/playlist/<slug:code>/", views.playlist_json, name="playlist_screen"),
    path(
        "api/playlist/<slug:code>/version/",
        views.playlist_version,
        name="playlist_version",
    ),
]