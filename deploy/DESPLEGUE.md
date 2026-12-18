# Despliegue TVwise en OpenCloud (1 vCPU / 1 GB RAM / 20 GB SSD)

Este archivo resume los pasos para subir y dejar operativo el proyecto en el servidor.

## 1. En tu PC (antes de subir con WinSCP)

Crea el archivo **`.env`** en la raíz del proyecto (no subirlo a git):

```
DJANGO_DEBUG=False
DJANGO_SECRET_KEY=pon_aqui_una_clave_larga_aleatoria_de_minimo_50_caracteres
DJANGO_ALLOWED_HOSTS=tu-ip-del-vps,localhost,127.0.0.1
DJANGO_CSRF_TRUSTED_ORIGINS=http://tu-ip-del-vps,http://localhost:8000
DJANGO_LANGUAGE_CODE=es
DJANGO_TIME_ZONE=America/Argentina/Buenos_Aires
DJANGO_SECURE_SSL_REDIRECT=False
DJANGO_SESSION_COOKIE_SECURE=True
DJANGO_CSRF_COOKIE_SECURE=True
DJANGO_BEHIND_PROXY=False
```

Verifica que `requirements.txt` incluya `gunicorn==22.0.0` (ya está agregado).

Sube con WinSCP toda la carpeta del proyecto al servidor, por ejemplo:

```
/srv/tvwise/TVwise/
```

## 2. En el servidor (por SSH)

Entra como usuario con sudo y ejecuta:

```bash
# 1. Entrar al proyecto
cd /srv/tvwise/TVwise

# 2. Crear entorno virtual e instalar dependencias
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

# 3. Verificar que .env existe
cat .env

# 4. Migraciones y superusuario
python manage.py migrate
python manage.py createsuperuser

# 5. Recolectar estáticos
python manage.py collectstatic --noinput

# 6. Verificación rápida
python manage.py check --deploy

# 7. Dar permisos al script de arranque
chmod +x deploy/gunicorn_start.sh

# 8. Copiar servicio systemd
sudo cp deploy/tvwise.service /etc/systemd/system/tvwise.service
sudo systemctl daemon-reload
sudo systemctl enable tvwise
sudo systemctl start tvwise

# 9. Copiar configuración de Nginx
sudo cp deploy/nginx-tvwise.conf /etc/nginx/sites-available/tvwise
sudo ln -sf /etc/nginx/sites-available/tvwise /etc/nginx/sites-enabled/tvwise
sudo nginx -t
sudo systemctl restart nginx
```

## 3. Verificación

| Paso | Comando / URL | Resultado esperado |
|------|---------------|-------------------|
| Django responde | `curl -I http://127.0.0.1:8000/health/` | `HTTP/1.1 200 OK` |
| Nginx arriba | Abrir `http://tu-ip-del-vps/` en el navegador | Carga el login de TVwise |
| TV pública | `http://tu-ip-del-vps/tv/<codigo>/?t=<token>` | Se ve el contenido de la pantalla |
| Estáticos | Herramientas de desarrollador → `/static/...` | `200` y caché larga |
| Media | Herramientas de desarrollador → `/media/...` | `200` y caché según versión |

## 4. Seguridad ya incluida

- Solo se aceptan imágenes (JPG/PNG/WEBP/GIF) y videos (MP4/WEBM).
- Nginx bloquea ejecución de scripts (`.php`, `.py`, `.sh`, etc.) dentro de `/media/`.
- Los endpoints de playlist usan `never_cache` para que las TVs no vean contenido obsoleto.
- Roles: Operador no puede entrar a Configuración ni Usuarios.
