#!/usr/bin/env bash
#
# Відкат «Рутіка» на VPS (за зразком snaha/scripts/rollback.sh).
#
# Читає $REMOTE_DIR/deploy-state.env, який scripts/deploy.sh записує до будь-яких
# змін: попередній IMAGE_TAG і копію бази цього розгортання.
#
# Використання:
#   ./scripts/rollback.sh             показати стан і план; нічого не змінює
#   ./scripts/rollback.sh --tag       попередній образ, базу не чіпає
#   ./scripts/rollback.sh --restore   страхувальна копія поточної бази, відновлення
#                                     копії розгортання, потім попередній образ
#
# --tag безпечний, коли новий реліз не змінював схему бази так, що старий код
# із нею не працює (міграції застосунок накочує сам під час старту і назад не
# відкочує). Якщо реліз додав несумісну міграцію, потрібен --restore: він
# повертає базу до стану перед розгортанням, і записи, зроблені після нього,
# зникнуть.
#
# Змінні: SSH_HOST (за замовчуванням 'heatzner'), REMOTE_DIR ('/home/server/rutik'),
# ASSUME_YES=1 (без підтвердження; лише для репетицій).

set -euo pipefail

SSH_HOST="${SSH_HOST:-heatzner}"
REMOTE_DIR="${REMOTE_DIR:-/home/server/rutik}"
MODE="${1:-plan}"
case "$MODE" in
  plan|--tag|--restore) ;;
  *) echo "Використання: $0 [--tag|--restore]" >&2; exit 2 ;;
esac

fail() { echo "✗ $1" >&2; exit 1; }

STATE=$(ssh -o BatchMode=yes "$SSH_HOST" "cat '$REMOTE_DIR/deploy-state.env'" 2>/dev/null) \
  || fail "На $SSH_HOST немає $REMOTE_DIR/deploy-state.env: відкочуватися нікуди"
# Рядки KEY=value, які пише deploy.sh; без eval.
state_get() { printf '%s\n' "$STATE" | grep -E "^$1=" | tail -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/' || true; }
STATUS=$(state_get STATUS)
DEPLOYED_AT=$(state_get DEPLOYED_AT)
CUR_TAG=$(state_get IMAGE_TAG)
PREV_TAG=$(state_get PREV_IMAGE_TAG)
BACKUP_FILE=$(state_get BACKUP_FILE)

cat <<PLAN
Останнє розгортання: $CUR_TAG ($DEPLOYED_AT, стан: ${STATUS:-невідомий})
Попередній образ:    ${PREV_TAG:-немає}
Копія бази:          ${BACKUP_FILE:-немає}

  --tag      повернути образ ${PREV_TAG:-?}, базу лишити як є
  --restore  зберегти поточну базу, відновити ${BACKUP_FILE:-?}, повернути образ ${PREV_TAG:-?}
PLAN

[[ "$MODE" == "plan" ]] && exit 0

[[ -n "$PREV_TAG" ]] || fail "Попереднього образу немає (це було перше розгортання): відкочуватися нікуди"
[[ "$PREV_TAG" =~ ^[0-9a-f]{7,40}$ ]] || fail "Попередній тег має неочікуваний вигляд: $PREV_TAG"
if [[ "$MODE" == "--restore" ]]; then
  [[ -n "$BACKUP_FILE" ]] || fail "Для цього розгортання немає копії бази"
  [[ "$BACKUP_FILE" == "$REMOTE_DIR/backups/"*.sql.gz ]] || fail "Шлях копії має неочікуваний вигляд: $BACKUP_FILE"
fi

if [[ "${ASSUME_YES:-}" != "1" ]]; then
  printf '\nВведіть "%s", щоб підтвердити відкат (%s): ' "$PREV_TAG" "$MODE"
  read -r answer
  [[ "$answer" == "$PREV_TAG" ]] || fail "Не підтверджено: нічого не змінено"
fi

ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$PREV_TAG" "$MODE" "$BACKUP_FILE" <<'REMOTE'
set -euo pipefail
dir=$1 prev=$2 mode=$3 backup=${4:-}
cd "$dir"
dc() { docker compose --env-file .env.production "$@"; }

curl -fsS -o /dev/null "http://127.0.0.1:5000/v2/rutik-app/manifests/$prev" \
  -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' \
  || { echo "✗ Образу rutik-app:$prev немає в реєстрі" >&2; exit 1; }

if [[ "$mode" == "--restore" ]]; then
  [[ -f "$backup" ]] || { echo "✗ Немає файлу $backup" >&2; exit 1; }
  gunzip -t "$backup"
  umask 077
  safety="$dir/backups/rutik-pg-before-rollback-$(date +%Y%m%d-%H%M%S).sql.gz"
  pg=$(docker ps --filter 'name=rutik-postgres' --filter 'status=running' -q | head -1)
  [[ -n "$pg" ]] || { echo "✗ Контейнер rutik-postgres не працює" >&2; exit 1; }
  echo "Страхувальна копія поточної бази → $safety"
  ( set -o pipefail; docker exec "$pg" sh -c 'pg_dump --clean --if-exists -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$safety" )
  gunzip -t "$safety"
  echo "Зупиняю app і backup на час відновлення"
  dc stop app backup
  echo "Відновлюю $backup"
  gunzip -c "$backup" | docker exec -i "$pg" sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"' >/dev/null
fi

cp .env.production ".env.production.before-rollback"
chmod 600 ".env.production.before-rollback"
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$prev/" .env.production
dc pull -q app
dc up -d --remove-orphans

echo "Чекаю healthy..."
for _ in $(seq 1 30); do
  if dc ps app --format '{{.Status}}' | grep -q '(healthy)'; then
    sed -i -e "s/^STATUS=.*/STATUS=rolled-back/" -e "s/^IMAGE_TAG=.*/IMAGE_TAG=$prev/" deploy-state.env
    echo "✓ Відкат завершено: працює rutik-app:$prev"
    dc ps -a
    exit 0
  fi
  sleep 4
done
dc ps -a
dc logs --no-color --tail=40 app
echo "✗ app не став healthy після відкату" >&2
exit 1
REMOTE
