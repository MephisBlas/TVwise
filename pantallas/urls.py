from django.contrib.auth import views as auth_views
from django.urls import path
from django.views.decorators.cache import never_cache
from . import views
from .forms import StyledLoginForm, StyledPasswordChangeForm

app_name = "pantallas"

urlpatterns = [
    path("", views.dashboard, name="dashboard"),

    path("health/", views.health_check, name="health"),
    path("favicon.ico", views.favicon, name="favicon"),

    path(
        "ingresar/",
        never_cache(
            auth_views.LoginView.as_view(
                template_name="registration/login.html",
                authentication_form=StyledLoginForm,
                redirect_authenticated_user=True,
            )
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
    path("configuracion/", views.settings_view, name="settings"),
    path("configuracion/accion/", views.settings_action, name="settings_action"),
    path("configuracion/usuarios/", views.users_manage, name="users_manage"),
    path("configuracion/usuarios/nuevo/", views.user_create, name="user_create"),
    path("configuracion/usuarios/<int:pk>/rol/", views.user_role_update, name="user_role_update"),
    path("configuracion/usuarios/<int:pk>/eliminar/", views.user_delete, name="user_delete"),

    path("categorias/nueva/", views.category_create, name="category_create"),
    path("categorias/<int:pk>/editar/", views.category_edit, name="category_edit"),
    path("categorias/<int:pk>/eliminar/", views.category_delete, name="category_delete"),
    path("categorias/<int:pk>/recorrido/", views.category_wall, name="category_wall"),
    path("categorias/<int:pk>/orden-bucle/", views.category_playback_order, name="category_playback_order"),
    path("categorias/<int:pk>/recorrido/guardar/", views.wall_pass_save, name="wall_pass_save"),
    path("categorias/<int:pk>/composicion/", views.category_composition, name="category_composition"),
    path("categorias/<int:pk>/composicion/subir/", views.category_composition_upload, name="category_composition_upload"),
    path(
        "categorias/<int:pk>/composicion/archivo/<int:asset_id>/eliminar/",
        views.category_composition_asset_delete,
        name="category_composition_asset_delete",
    ),
    path(
        "categorias/<int:pk>/composicion/archivos/eliminar/",
        views.category_composition_assets_delete,
        name="category_composition_assets_delete",
    ),
    path("categorias/<int:pk>/composicion/guardar/", views.category_composition_save, name="category_composition_save"),
    path("categorias/<int:pk>/composicion/lanzar/", views.category_composition_launch, name="category_composition_launch"),
    path("categorias/<int:pk>/composicion/detener/", views.category_composition_stop, name="category_composition_stop"),
    path("categorias/<int:pk>/composicion/eliminar/", views.category_composition_delete, name="category_composition_delete"),
    path("categorias/<int:pk>/fondo/", views.category_background_save, name="category_background_save"),
    path("recorrido/<int:pk>/activar/", views.wall_pass_toggle, name="wall_pass_toggle"),
    path("recorrido/<int:pk>/eliminar/", views.wall_pass_delete, name="wall_pass_delete"),

    path("pantallas/nueva/", views.screen_create, name="screen_create"),
    path("pantallas/<int:pk>/mover/", views.screen_move, name="screen_move"),
    path("pantallas/<int:pk>/reordenar/", views.screen_reorder, name="screen_reorder"),
    path("pantallas/<int:pk>/", views.screen_detail, name="screen_detail"),
    path("pantallas/<int:pk>/editor/", views.screen_editor, name="screen_editor"),
    path("pantallas/<int:pk>/timeline/guardar/", views.screen_timeline_save, name="screen_timeline_save"),
    path("pantallas/<int:pk>/editar/", views.screen_edit, name="screen_edit"),
    path("pantallas/<int:pk>/eliminar/", views.screen_delete, name="screen_delete"),

    path("pantallas/<int:screen_pk>/publicidad/nueva/", views.media_create_for_screen, name="media_create_for_screen"),
    path("publicidad/<int:pk>/editar/", views.media_edit, name="media_edit"),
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