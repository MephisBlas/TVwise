#!/usr/bin/env bash
# Actualización segura de TVwise en el VPS OpenCloud (1 vCPU / 1 GB).
# Uso: PROJECT_DIR=/srv/tvwise/TVwise bash deploy/upgrade.sh
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/srv/tvwise/TVwise}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/tvwise-backups}"
STAMP="$(date +%F-%H%M%S)"

cd "$PROJECT_DIR"
mkdir -p "$BACKUP_DIR"

echo "==> 1/5 Backup de BD, media y .env"
tar_args=()
for target in db.sqlite3 media .env; do
    if [ -e "$target" ]; then
        tar_args+=("$target")
    fi
done
tar czf "$BACKUP_DIR/tvwise-$STAMP.tar.gz" "${tar_args[@]}"
echo "    $BACKUP_DIR/tvwise-$STAMP.tar.gz"

echo "==> 2/5 Código nuevo"
if [ -d .git ]; then
    git pull --ff-only
else
    echo "    Sin .git: subí el código con WinSCP y volvé a ejecutar."
fi

echo "==> 3/5 Migraciones y estáticos"
source .venv/bin/activate
python manage.py migrate
python manage.py collectstatic --noinput
python manage.py check --deploy

echo "==> 4/5 Datos iniciales (categoría barra)"
python manage.py setup_barra

echo "==> 5/5 Reinicio y health check"
if command -v systemctl >/dev/null 2>&1; then
    sudo -n systemctl restart tvwise || systemctl restart tvwise || true
fi
curl -fsS http://127.0.0.1:8000/health/
echo

echo "Listo. Seguí los logs con: journalctl -u tvwise -f"
