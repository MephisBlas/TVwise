# TVwise

Backend Django para administrar y reproducir publicidad en las televisores del restaurante.

- **Panel** (`/`): categorías, pantallas, carga de fotos/videos, activar/desactivar publicidad. Requiere inicio de sesión.
- **Visor TV** (`/tv/<codigo>/?t=<token>`): página a pantalla completa que rota la publicidad de esa pantalla.
- **Playlist** (`/api/playlist/<codigo>/?t=<token>`): JSON que consume el visor cada 60 segundos.
- **Admin** (`/django-admin/`): administración estándar de Django.

## Instalación local

En PowerShell, desde la carpeta del proyecto:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Genera una clave secreta y pégala en `.env` reemplazando `DJANGO_SECRET_KEY`:

```powershell
python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
```

Luego:

```powershell
python manage.py migrate
python manage.py createsuperuser
python manage.py setup_barra   # opcional: crea la categoría "barra" con pantallas 1-4
python manage.py runserver
```

Ingresa a `http://127.0.0.1:8000/` con el usuario creado. Para abrir una TV, usa el enlace “Abrir visor TV” desde el panel (incluye token): `http://127.0.0.1:8000/tv/<codigo-de-la-pantalla>/?t=<token>`.

## Configuración (.env)

| Variable | Uso |
| --- | --- |
| `DJANGO_DEBUG` | `True` solo en desarrollo. En producción debe ser `False`. |
| `DJANGO_SECRET_KEY` | Clave aleatoria. Obligatoria cuando `DEBUG=False`. |
| `DJANGO_ALLOWED_HOSTS` | Dominios/IPs permitidos, separados por coma. Ej: `tvwise.local,192.168.1.10`. |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Orígenes completos (`https://...`) si el panel se sirve detrás de proxy/HTTPS. |
| `DJANGO_CORS_ALLOWED_ORIGINS` | Orígenes autorizados si algún día el frontend vive en otro dominio. |
| `DJANGO_LANGUAGE_CODE` / `DJANGO_TIME_ZONE` | Idioma y zona horaria. |
| `DJANGO_SECURE_SSL_REDIRECT` | Redirigir todo a HTTPS (solo con HTTPS funcionando). |
| `DJANGO_SESSION_COOKIE_SECURE` / `DJANGO_CSRF_COOKIE_SECURE` | Cookies solo por HTTPS. |
| `DJANGO_HSTS_SECONDS` | HSTS; usar `31536000` cuando el HTTPS esté confirmado. |
| `DJANGO_BEHIND_PROXY` | Activar si nginx/traefik termina TLS y envía `X-Forwarded-Proto`. |

## Puesta en producción

1. Copiar `.env.example` a `.env`, setear `DJANGO_DEBUG=False`, secret key, hosts y HTTPS.
2. `python manage.py check --deploy` para revisar la configuración.
3. `python manage.py collectstatic` (los archivos se guardan en `staticfiles/`).
4. Servir `/static/` y `/media/` con nginx (o el servidor web que uses). En producción **no** conviene servir media desde Django.
5. Ejemplo con gunicorn: `gunicorn config.wsgi:application --bind 127.0.0.1:8000`.
6. Hacer backups de `db.sqlite3` y de la carpeta `media/` (son toda la publicidad cargada).
7. Para actualizar un servidor que ya tenía una versión anterior: `bash deploy/upgrade.sh` (backup + `git pull` + `migrate` + `collectstatic` + `setup_barra` + reinicio).

## Seguridad

- El panel y el admin requieren login. Configuración y Usuarios requieren además perfil de administrador (`is_staff`); los operadores reciben `403` aunque accedan directamente por URL.
- Cambia la contraseña del usuario desde **Cambiar clave**.
- El visor TV y la playlist son **públicos a propósito** para que las TVs puedan cargar sin iniciar sesión. Se accede por el código de la pantalla y un **token secreto por pantalla** (`?t=...`). No expongas esas URLs a Internet; si necesitas exponerlas, trata el enlace como secreto y rótalo si se filtra.
- La playlist devuelve las URLs de media **relativas** (`/media/...`), para que la TV cargue las imágenes desde el mismo host con el que abrió el visor (IP local, túnel o proxy).
- El visor consulta `/api/playlist/<codigo>/version/` usando el `poll_seconds` que devuelve la API (3 s con composición activa, 15 s sin ella): al subir, activar/desactivar o eliminar publicidad, la TV **se actualiza sola** sin intervención. El cambio se aplica sin recargar la página para no perder el modo pantalla completa (si quieres recarga completa, abre con `?hardreload=1`).
- Anti-bloqueo del visor: al despertar la pestaña reanuda el video y vuelve a consultar la versión; pide *Wake Lock* de pantalla, mantiene un audio silencioso en bucle y tiene un watchdog global que recarga la página tras 5 min sin progreso útil. El watchdog espera entre 4 y 12 s al azar por pantalla y se limita a 3 recargas cada 15 min para no entrar en bucle. En TVs que suspenden el navegador por decisión del sistema, esto no basta: hace falta desactivar el ahorro de energía del TV o usar un dispositivo siempre encendido.
- El visor intenta entrar en **pantalla completa** al abrirse. Si el navegador lo bloquea, aparece un botón "Pantalla completa" arriba a la derecha; también se puede usar la tecla de opciones del control remoto → *Pantalla completa*.
- Para probar desde otro dispositivo, el host del link debe estar en `DJANGO_ALLOWED_HOSTS` y el servidor debe escuchar en todas las interfaces: `python manage.py runserver 0.0.0.0:8000`. Si usas un proxy que reescribe el `Host`, activa `DJANGO_USE_X_FORWARDED_HOST=True`.
- `requirements.txt` está en UTF-8 y `python-dotenv` se usa para leer `.env`.

## Tests

```powershell
python manage.py test
```

## Solución de problemas

- **Imágenes en negro con `ERR_BLOCKED_BY_CLIENT`**: algunos bloqueadores de anuncios detectan la palabra "publicidad" en la URL. Las rutas de media usan `/media/tvwise/...` a propósito. Si persiste, prueba en modo incógnito o desactiva la extensión en el navegador de la TV.
- **Pantalla negra desde otro dispositivo**: verifica `DJANGO_ALLOWED_HOSTS`, que el servidor corra con `0.0.0.0` y que la URL incluya el token: `/tv/<codigo>/?t=<token>`.
- **Usas el port forwarding de VS Code / Codespaces**: la URL es `https://<codespace>-8000.app.github.dev/tv/<codigo>/`. Pon el puerto en **Público** en el panel "Puertos" (si queda privado, GitHub pide login y la TV nunca llega a Django). Configura además `DJANGO_BEHIND_PROXY=True`, `DJANGO_USE_X_FORWARDED_HOST=True` y `DJANGO_CSRF_TRUSTED_ORIGINS=http://localhost:8000,http://127.0.0.1:8000,https://*.app.github.dev` (no quites el localhost o tendrás un 403 de CSRF desde la PC).
