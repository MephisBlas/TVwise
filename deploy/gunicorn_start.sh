#!/bin/bash
# Arranque liviano de TVwise para VPS 1 vCPU / 1 GB RAM
set -e

# AJUSTA esta ruta según donde subas el proyecto en el servidor
PROJECT_DIR="/srv/tvwise/TVwise"

cd "$PROJECT_DIR"
source .venv/bin/activate
export DJANGO_SETTINGS_MODULE=config.settings

exec gunicorn config.wsgi:application \
    --name tvwise \
    --workers 1 \
    --threads 2 \
    --bind 127.0.0.1:8000 \
    --max-requests 1000 \
    --max-requests-jitter 50 \
    --timeout 120 \
    --access-logfile - \
    --error-logfile -
