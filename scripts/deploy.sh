#!/usr/bin/env bash
#
# Розгортання «Рутіка» на VPS (за зразком snaha/scripts/deploy.sh).
#
# Збирає образ локально, пушить у приватний реєстр на VPS через SSH-тунель,
# зберігає знімок конфігурації та копію бази, відвозить compose і .env,
# робить pull + up -d і чекає, доки сервіси стануть healthy.
# Повторний запуск безпечний.
#
# Використання:
#   ./scripts/deploy.sh
#
# Змінні (усі необов'язкові):
#   SSH_HOST              ssh-псевдонім сервера         за замовчуванням 'heatzner'
#   ENV_FILE              локальний файл секретів       '.env.production'
#   REMOTE_DIR            тека застосунку на VPS        '/home/server/rutik'
#   REGISTRY_HOST         хост реєстру в тегах образів  'registry.me'
#                         (у /etc/hosts на ОБОХ кінцях має вказувати на 127.0.0.1)
#   REGISTRY_PORT         порт реєстру                  '5000'
#   REGISTRY_REMOTE_DIR   тека реєстру на VPS           '/home/server/registry'
#   REGISTRY_KEEP         скільки тегів rutik-app лишати в реєстрі   5  (0 = не чистити)
#   BACKUPS_KEEP          скільки копій бази від розгортань лишати   20 (0 = не чистити)
#   BUILD_PLATFORM        архітектура образу            'linux/amd64'
#   HEALTH_TIMEOUT        скільки секунд чекати healthy 120
#   ALLOW_DIRTY=1         розгорнути з незакоміченими змінами
#   ALLOW_UNPUSHED=1      розгорнути HEAD, якого немає в origin/main
#   SKIP_TESTS=1          не запускати перевірку типів і модульні тести
#
# Відкат: ./scripts/rollback.sh
#
# Передумови:
#   - у ~/.ssh/config є псевдонім сервера; користувач на VPS запускає docker без sudo
#   - на VPS працює спільний Traefik із зовнішньою мережею `traefik`
#   - на VPS працює приватний реєстр (його піднімає розгортання snaha)
#   - ENV_FILE заповнений (див. .env.production.example)

set -euo pipefail

SSH_HOST="${SSH_HOST:-heatzner}"
ENV_FILE="${ENV_FILE:-.env.production}"
REMOTE_DIR="${REMOTE_DIR:-/home/server/rutik}"
BUILD_PLATFORM="${BUILD_PLATFORM:-linux/amd64}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
REGISTRY_HOST="${REGISTRY_HOST:-registry.me}"
REGISTRY_PORT="${REGISTRY_PORT:-5000}"
REGISTRY_REF="${REGISTRY_HOST}:${REGISTRY_PORT}"
REGISTRY_REMOTE_DIR="${REGISTRY_REMOTE_DIR:-/home/server/registry}"
REGISTRY_KEEP="${REGISTRY_KEEP:-5}"
BACKUPS_KEEP="${BACKUPS_KEEP:-20}"
IMAGE="rutik-app"
[[ "$REGISTRY_KEEP" =~ ^[0-9]+$ ]] || { echo "REGISTRY_KEEP має бути невід'ємним цілим числом" >&2; exit 1; }
[[ "$BACKUPS_KEEP" =~ ^[0-9]+$ ]] || { echo "BACKUPS_KEEP має бути невід'ємним цілим числом" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker-compose.prod.yml"

# ---------- вивід ----------

if [[ -t 1 ]]; then
  C_RESET=$'\033[0m' C_DIM=$'\033[2m' C_RED=$'\033[31m' C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m' C_BLUE=$'\033[34m' C_BOLD=$'\033[1m'
else
  C_RESET= C_DIM= C_RED= C_GREEN= C_YELLOW= C_BLUE= C_BOLD=
fi

TOTAL_STEPS=10
CURRENT_STEP=0
ts() { date +"%H:%M:%S"; }
step() { CURRENT_STEP=$((CURRENT_STEP + 1)); printf "\n%s%s[%d/%d] %s%s\n" "$C_BOLD" "$C_BLUE" "$CURRENT_STEP" "$TOTAL_STEPS" "$1" "$C_RESET"; }
info() { printf "  %s%s%s  %s\n" "$C_DIM" "$(ts)" "$C_RESET" "$1"; }
ok()   { printf "  %s%s ✓%s %s\n" "$C_GREEN" "$(ts)" "$C_RESET" "$1"; }
warn() { printf "  %s%s ⚠%s %s\n" "$C_YELLOW" "$(ts)" "$C_RESET" "$1"; }
fail() { printf "  %s%s ✗%s %s\n" "$C_RED" "$(ts)" "$C_RESET" "$1" >&2; exit 1; }

# ---------- крок 1: перевірки ----------

step "Перевірки перед розгортанням"

cd "$REPO_ROOT"

[[ -f "$ENV_FILE" ]] || fail "Немає $ENV_FILE (скопіюйте .env.production.example і заповніть)"
[[ -f "$COMPOSE_FILE" ]] || fail "Немає $COMPOSE_FILE"

# Список повторює блоки `environment:` у docker-compose.prod.yml.
# IMAGE_TAG тут немає: його додає цей скрипт.
required=(
  DOMAIN ORIGIN NODE_ENV PORT
  POSTGRES_USER POSTGRES_DB POSTGRES_PASSWORD DATABASE_URL
  GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET ALLOWED_EMAILS SLACK_WEBHOOK_URL
  TZ SLOT_DEFAULTS REMINDER_GRACE_MIN QUIET_HOURS MISSED_BUSINESS_SHIFT_MIN MAX_WALK_INTERVAL_MIN
)
missing=()
for v in "${required[@]}"; do
  grep -qE "^${v}=.+$" "$ENV_FILE" || missing+=("$v")
done
[[ "${#missing[@]}" -eq 0 ]] || fail "У $ENV_FILE немає або порожні: ${missing[*]}"

# Незаповнені заглушки з прикладу: застосунок із ними стартує, але вхід не працюватиме.
if grep -nE '^[A-Z_]+=.*<[A-Z_]+>' "$ENV_FILE" | cut -d= -f1 | grep -q .; then
  fail "У $ENV_FILE лишилися заглушки <...> у: $(grep -E '^[A-Z_]+=.*<[A-Z_]+>' "$ENV_FILE" | cut -d= -f1 | tr '\n' ' ')"
fi

env_get() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'"; }
DOMAIN=$(env_get DOMAIN)
[[ "$(env_get ORIGIN)" == "https://$DOMAIN" ]] || fail "ORIGIN має дорівнювати https://$DOMAIN (зараз інше значення)"
info "Домен: $DOMAIN"

git -C "$REPO_ROOT" rev-parse --git-dir >/dev/null 2>&1 || fail "Це не git-репозиторій"
GIT_SHA=$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)
info "Тег образу (короткий SHA): $GIT_SHA"

# Тег образу = SHA коміту, тож образ має збиратися саме з цього коміту.
git -C "$REPO_ROOT" update-index -q --refresh >/dev/null 2>&1 || true
if ! git -C "$REPO_ROOT" diff-index --quiet HEAD --; then
  [[ "${ALLOW_DIRTY:-}" == "1" ]] || fail "Є незакомічені зміни: закомітьте їх або запустіть з ALLOW_DIRTY=1"
  warn "Є незакомічені зміни, ALLOW_DIRTY=1: тег $GIT_SHA НЕ описує образ."
fi
untracked=$(git -C "$REPO_ROOT" ls-files --others --exclude-standard -- src static drizzle)
if [[ -n "$untracked" ]]; then
  [[ "${ALLOW_DIRTY:-}" == "1" ]] || fail "Невраховані файли потраплять в образ: $(printf '%s' "$untracked" | head -5 | tr '\n' ' ')(ALLOW_DIRTY=1, щоб пропустити)"
  warn "Невраховані файли під src/, static/ або drizzle/ потраплять в образ (ALLOW_DIRTY=1)."
fi

if [[ "${ALLOW_UNPUSHED:-}" == "1" ]]; then
  warn "ALLOW_UNPUSHED=1: не перевіряю, що HEAD є в origin/main."
else
  git -C "$REPO_ROOT" fetch -q origin main || fail "git fetch origin main не вдався"
  git -C "$REPO_ROOT" merge-base --is-ancestor HEAD origin/main \
    || fail "HEAD $GIT_SHA немає в origin/main: спершу запуште або запустіть з ALLOW_UNPUSHED=1"
  ok "HEAD є в origin/main"
fi

if [[ "${SKIP_TESTS:-}" == "1" ]]; then
  warn "SKIP_TESTS=1: розгортання без перевірки типів і модульних тестів."
else
  TEST_LOG="${TMPDIR:-/tmp}"; TEST_LOG="${TEST_LOG%/}/rutik-deploy-tests-$$.log"
  info "npm run check && npm run test:unit (журнал: $TEST_LOG)..."
  if ! (npm run check && npm run test:unit) >"$TEST_LOG" 2>&1; then
    tail -n 40 "$TEST_LOG" >&2
    fail "Перевірка типів або модульні тести впали: див. $TEST_LOG (SKIP_TESTS=1, щоб пропустити)"
  fi
  rm -f "$TEST_LOG"
  ok "Типи й модульні тести зелені"
fi

info "Перевіряю SSH до $SSH_HOST..."
ssh -o ConnectTimeout=10 -o BatchMode=yes "$SSH_HOST" "echo ok" >/dev/null \
  || fail "SSH до $SSH_HOST не вдався (перевірте ~/.ssh/config і чи завантажено ключ)"
ok "SSH працює"

ssh "$SSH_HOST" "docker info >/dev/null 2>&1" || fail "Користувач на $SSH_HOST не може запускати docker"
ok "Docker на VPS доступний"

ssh "$SSH_HOST" "docker network inspect traefik >/dev/null 2>&1" \
  || fail "На VPS немає зовнішньої мережі 'traefik': спершу підніміть спільний Traefik"
ok "Мережа 'traefik' є"

docker info >/dev/null 2>&1 || fail "Локальний Docker не запущено"
ok "Локальний Docker готовий"

COMPOSE_JSON=$(IMAGE_TAG="$GIT_SHA" docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" config --format json 2>/dev/null) \
  || fail "docker compose config не вдався для $COMPOSE_FILE"
expected=$(printf '%s' "$COMPOSE_JSON" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(Object.keys(JSON.parse(s).services).length))')
unset COMPOSE_JSON
[[ "${expected:-0}" -ge 1 ]] || fail "Не вдалося прочитати сервіси з $COMPOSE_FILE"
info "Сервісів у compose: $expected"

# `registry.me` має вказувати на 127.0.0.1 на обох кінцях (читаємо саме /etc/hosts).
HOSTS_RE="^[[:space:]]*127\.0\.0\.1[[:space:]].*\\b${REGISTRY_HOST//./\\.}\\b"
grep -qE "$HOSTS_RE" /etc/hosts \
  || fail "${REGISTRY_HOST} не вказує на 127.0.0.1 у локальному /etc/hosts. Додайте: '127.0.0.1 ${REGISTRY_HOST}'"
ok "${REGISTRY_HOST} → 127.0.0.1 локально"
ssh "$SSH_HOST" "grep -qE '${HOSTS_RE}' /etc/hosts" \
  || fail "${REGISTRY_HOST} не вказує на 127.0.0.1 у /etc/hosts на VPS"
ok "${REGISTRY_HOST} → 127.0.0.1 на VPS"

# Реєстр спільний із snaha; його compose тут не переписуємо, лише перевіряємо, що він відповідає.
ssh "$SSH_HOST" "curl -fsS http://127.0.0.1:$REGISTRY_PORT/v2/ >/dev/null 2>&1" \
  || fail "Приватний реєстр на VPS не відповідає на 127.0.0.1:$REGISTRY_PORT (підніміть: cd $REGISTRY_REMOTE_DIR && docker compose up -d)"
ok "Реєстр на VPS відповідає"

# ---------- крок 2: теки на сервері ----------

step "Готую теки в $REMOTE_DIR"

ssh "$SSH_HOST" "set -e; mkdir -p '$REMOTE_DIR' '$REMOTE_DIR/backups' '$REMOTE_DIR/config-snapshots'"
ok "Теки готові"

# ---------- крок 3: збірка ----------

step "Збираю образ локально ($BUILD_PLATFORM)"

export DOCKER_BUILDKIT=1
docker build \
  --platform "$BUILD_PLATFORM" \
  -t "${REGISTRY_REF}/${IMAGE}:$GIT_SHA" \
  -t "${REGISTRY_REF}/${IMAGE}:latest" \
  .
ok "Образ зібрано"

# ---------- крок 4: тунель і push ----------

step "Пушу образ у приватний реєстр через SSH-тунель"

TUNNEL_CTRL="/tmp/rutik-deploy-tunnel-$$.sock"
TMP_ENV=""
cleanup() {
  [[ -n "$TMP_ENV" ]] && rm -f "$TMP_ENV"
  if [[ -S "$TUNNEL_CTRL" ]]; then
    ssh -O exit -S "$TUNNEL_CTRL" "$SSH_HOST" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

# Локальний 127.0.0.1:5000 → 127.0.0.1:5000 на VPS; теги з registry.me потрапляють у цей тунель.
ssh -M -S "$TUNNEL_CTRL" -fN \
  -o ExitOnForwardFailure=yes \
  -L "127.0.0.1:$REGISTRY_PORT:127.0.0.1:$REGISTRY_PORT" \
  "$SSH_HOST"
ok "Тунель відкрито"

for tag in "$GIT_SHA" latest; do
  info "  → ${IMAGE}:$tag"
  docker push "${REGISTRY_REF}/${IMAGE}:$tag" >/dev/null
done
ok "Образ у реєстрі"

# ---------- крок 5: знімок конфігурації ----------

step "Зберігаю знімок поточних .env і compose на VPS"

TS=$(date +"%Y%m%d-%H%M%S")
SNAPSHOT_DIR="$REMOTE_DIR/config-snapshots/$TS"

# Тег, що зараз працює, — ціль відкату. Читаємо лише рядок IMAGE_TAG, не секрети.
PREV_TAG=$(ssh "$SSH_HOST" "if [ -f '$REMOTE_DIR/.env.production' ]; then grep -E '^IMAGE_TAG=' '$REMOTE_DIR/.env.production' | tail -1 | cut -d= -f2-; fi") \
  || fail "Не вдалося прочитати поточний IMAGE_TAG з $SSH_HOST"
info "Зараз розгорнуто: ${PREV_TAG:-<нічого>}"

# Попереднє розгортання не дійшло до healthy або це повтор того самого SHA:
# справжня точка відкату — та, що записана тоді.
OLD_STATE=$(ssh "$SSH_HOST" "if [ -f '$REMOTE_DIR/deploy-state.env' ]; then cat '$REMOTE_DIR/deploy-state.env'; fi") \
  || fail "Не вдалося прочитати $REMOTE_DIR/deploy-state.env"
old_state_get() { printf '%s\n' "$OLD_STATE" | grep -E "^$1=" | tail -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/' || true; }
ROLLBACK_BACKUP=""
if [[ "$(old_state_get STATUS)" == "pending" || ( -n "$PREV_TAG" && "$(old_state_get IMAGE_TAG)" == "$GIT_SHA" && "$PREV_TAG" == "$GIT_SHA" ) ]]; then
  PREV_TAG=$(old_state_get PREV_IMAGE_TAG)
  ROLLBACK_BACKUP=$(old_state_get BACKUP_FILE)
  warn "Попереднє розгортання ($(old_state_get IMAGE_TAG), стан $(old_state_get STATUS)) невдале або з тим самим SHA:"
  warn "лишаю його точку відкату: тег ${PREV_TAG:-<немає>}, копія ${ROLLBACK_BACKUP:-<немає>}"
fi

# Знімок містить .env.production із секретами: доступ лише власнику.
ssh "$SSH_HOST" bash <<EOF
set -e
umask 077
mkdir -p '$SNAPSHOT_DIR'
copied=0
for f in '.env.production' 'docker-compose.yml'; do
  src="$REMOTE_DIR/\$f"
  if [[ -f "\$src" ]]; then
    cp "\$src" "$SNAPSHOT_DIR/\$f"
    copied=\$((copied + 1))
  fi
done
if [[ "\$copied" -eq 0 ]]; then echo "  (попередньої конфігурації немає: перше розгортання)"; fi
EOF
ok "Знімок у $SNAPSHOT_DIR"

# ---------- крок 6: копія бази ----------

step "Копія бази перед розгортанням (якщо база вже працює)"

PG_RUNNING=$(ssh "$SSH_HOST" "docker ps --filter 'name=rutik-postgres' --filter 'status=running' -q | head -1" || true)
BACKUP_FILE=""
if [[ -n "${PG_RUNNING// /}" ]]; then
  BACKUP_FILE="$REMOTE_DIR/backups/rutik-pg-$TS.sql.gz"
  info "pg_dump → $BACKUP_FILE"
  # pipefail: інакше невдалий pg_dump дає крихітний справний gz і розгортання йде далі без копії.
  ssh "$SSH_HOST" "
    set -eo pipefail
    umask 077
    docker exec $PG_RUNNING sh -c 'pg_dump --clean --if-exists -U \"\$POSTGRES_USER\" \"\$POSTGRES_DB\"' | gzip > '$BACKUP_FILE'
    gunzip -t '$BACKUP_FILE'
  " || fail "pg_dump не вдався: зупиняюся до будь-яких змін у працюючому застосунку"
  size=$(ssh "$SSH_HOST" "stat -c%s '$BACKUP_FILE'")
  [[ "${size:-0}" -ge 1024 ]] || fail "Копія підозріло мала (${size:-0} байтів): $BACKUP_FILE"
  ok "Копію збережено ($size байтів)"
else
  warn "Контейнера rutik-postgres немає: копію пропущено (перше розгортання)"
fi

# Стан для scripts/rollback.sh. Пишемо ДО змін зі STATUS=pending; після healthy стає ok.
ssh "$SSH_HOST" "umask 077 && cat > '$REMOTE_DIR/deploy-state.env'" <<STATE \
  || fail "Не вдалося записати $REMOTE_DIR/deploy-state.env: зупиняюся до будь-яких змін"
STATUS=pending
DEPLOYED_AT=$TS
IMAGE_TAG=$GIT_SHA
PREV_IMAGE_TAG=$PREV_TAG
BACKUP_FILE=${ROLLBACK_BACKUP:-$BACKUP_FILE}
STATE
ok "Стан для відкату → $REMOTE_DIR/deploy-state.env"

# ---------- крок 7: нова конфігурація ----------

step "Відвожу docker-compose.yml і .env.production"

TMP_ENV=$(mktemp)
grep -v '^IMAGE_TAG=' "$ENV_FILE" > "$TMP_ENV" || true
printf "\nIMAGE_TAG=%s\n" "$GIT_SHA" >> "$TMP_ENV"

# umask 077 на боці сервера: файл із секретами ніколи не лежить доступним іншим.
ssh "$SSH_HOST" "umask 077 && cat > '$REMOTE_DIR/.env.production'" < "$TMP_ENV"
ssh "$SSH_HOST" "chmod 600 '$REMOTE_DIR/.env.production'"
scp -q "$COMPOSE_FILE" "$SSH_HOST:$REMOTE_DIR/docker-compose.yml"
ok "Конфігурацію відвезено (IMAGE_TAG=$GIT_SHA)"

# ---------- крок 8: pull + up ----------

step "Застосовую compose (pull + up -d)"

ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file .env.production pull -q" \
  || fail "docker compose pull не вдався: працюючий застосунок не змінено"

if ! ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file .env.production up -d --remove-orphans"; then
  warn "Відкат: ./scripts/rollback.sh   (попередній тег: ${PREV_TAG:-немає})"
  fail "docker compose up -d не вдався"
fi
ok "Compose застосовано"

# ---------- крок 9: очікування healthy ----------

step "Чекаю, доки сервіси стануть healthy (до ${HEALTH_TIMEOUT} с)"

deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
last_state=""
while true; do
  state=$(ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file .env.production ps -a --format '{{.Service}} {{.Status}}'" 2>/dev/null || echo "")
  total=0 unhealthy=0
  while read -r svc status; do
    [[ "$svc" =~ ^[a-z] ]] || continue
    total=$((total + 1))
    [[ "$status" == *"(healthy)"* ]] || unhealthy=$((unhealthy + 1))
  done <<<"$state"

  if [[ "$state" != "$last_state" ]]; then
    printf '%s\n' "$state" | while IFS= read -r line; do [[ -n "$line" ]] && info "    $line"; done
    last_state="$state"
  fi

  if [[ "$total" -ge "$expected" && "$unhealthy" -eq 0 ]]; then
    ok "Усі сервіси healthy"
    ssh "$SSH_HOST" "sed -i 's/^STATUS=pending\$/STATUS=ok/' '$REMOTE_DIR/deploy-state.env'" \
      || warn "Не вдалося позначити STATUS=ok: наступне розгортання вважатиме це невдалим"
    break
  fi

  if [[ $(date +%s) -gt $deadline ]]; then
    warn "Час вийшов. Стан compose і кінець журналу app:"
    ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file .env.production ps -a; docker compose --env-file .env.production logs --no-color --tail=40 app" || true
    warn "Відкат: ./scripts/rollback.sh   (попередній тег: ${PREV_TAG:-немає})"
    fail "Сервіси не стали healthy за ${HEALTH_TIMEOUT} с"
  fi
  sleep 4
done

# ---------- крок 10: прибирання ----------

step "Прибираю старі теги ${IMAGE} в реєстрі та старі копії бази"

# Лише після healthy: невдале розгортання нічого не видаляє. Чіпаємо ТІЛЬКИ репозиторій
# rutik-app; образи snaha та інших проєктів у спільному реєстрі не зачіпаються.
# Лишаємо `latest`, REGISTRY_KEEP найсвіжіших, а також поточний і попередній теги.
# Видалення йде за digest, тому digest збереженого тегу не видаляємо. Після збирання
# сміття реєстр перезапускається, інакше він «пам'ятає» видалені шари.
if [[ "$REGISTRY_KEEP" == "0" ]]; then
  warn "REGISTRY_KEEP=0: чистку реєстру пропущено"
elif ssh "$SSH_HOST" bash -s -- "$REGISTRY_REMOTE_DIR" "$REGISTRY_PORT" "$REGISTRY_KEEP" "$GIT_SHA" "$IMAGE" "${PREV_TAG:-}" <<'REMOTE'
set -euo pipefail
reg_dir=$1 port=$2 keep_n=$3 cur=$4 repo=$5 prev=${6:-}  # prev порожній при першому розгортанні: ssh губить порожні аргументи
reg() { docker compose -f "$reg_dir/docker-compose.yml" exec -T registry "$@" </dev/null; }
accept='Accept: application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json'
dir="/var/lib/registry/docker/registry/v2/repositories/$repo/_manifests/tags"
listing=$(reg sh -c "cd '$dir' && for t in *; do [ -f \"\$t/current/link\" ] && echo \"\$(stat -c %Y \$t/current/link) \$t \$(cat \$t/current/link)\"; done" | sort -rn)
keep_digests=$(printf '%s\n' "$listing" | awk -v n="$keep_n" -v cur="$cur" -v prev="$prev" '
  $2 == "latest" { print $3; next }
  ++i <= n || $2 == cur || $2 == prev { print $3 }' | sort -u)
deleted=0
for d in $(printf '%s\n' "$listing" | awk '{ print $3 }' | sort -u); do
  grep -qxF "$d" <<<"$keep_digests" && continue
  code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "$accept" "http://127.0.0.1:$port/v2/$repo/manifests/$d")
  case "$code" in
    202) deleted=$((deleted + 1)) ;;
    404) ;;
    *) echo "  DELETE $repo@$d → HTTP $code" >&2; exit 1 ;;
  esac
done
echo "  видалено маніфестів: $deleted"
if [[ "$deleted" -gt 0 ]]; then
  reg registry garbage-collect /etc/docker/registry/config.yml >/dev/null
  docker compose -f "$reg_dir/docker-compose.yml" restart registry >/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    curl -fsS "http://127.0.0.1:$port/v2/" >/dev/null 2>&1 && break
    sleep 1
  done
fi
for t in latest "$cur" ${prev:+"$prev"}; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "$accept" "http://127.0.0.1:$port/v2/$repo/manifests/$t")
  [[ "$code" == 200 ]] || { echo "  $repo:$t → HTTP $code після чистки" >&2; exit 1; }
done
REMOTE
then
  ok "Реєстр почищено"
else
  warn "Чистка реєстру не вдалася (див. вище); саме розгортання успішне"
fi

# Копії бази від розгортань: лишаємо BACKUPS_KEEP найновіших і ту, на яку вказує стан відкату.
if [[ "$BACKUPS_KEEP" != "0" ]]; then
  ssh "$SSH_HOST" bash -s -- "$REMOTE_DIR" "$BACKUPS_KEEP" <<'REMOTE' || warn "Чистка старих копій бази не вдалася"
set -euo pipefail
dir=$1 keep=$2
pinned=$(grep -E '^BACKUP_FILE=' "$dir/deploy-state.env" | cut -d= -f2- || true)
{ ls -1t "$dir"/backups/rutik-pg-*.sql.gz 2>/dev/null || true; } | tail -n +$((keep + 1)) | while IFS= read -r f; do
  [[ "$f" == "$pinned" ]] && continue
  rm -f -- "$f"
done
REMOTE
fi

# ---------- підсумок ----------

printf "\n%s%s━━━ Розгортання завершено ━━━%s\n\n" "$C_BOLD" "$C_GREEN" "$C_RESET"
ssh "$SSH_HOST" "cd '$REMOTE_DIR' && docker compose --env-file .env.production ps -a"

cat <<INFO

  ${C_GREEN}Адреса:${C_RESET}      https://$DOMAIN
  ${C_GREEN}Тег образу:${C_RESET}  $GIT_SHA
  ${C_GREEN}Попередній:${C_RESET}  ${PREV_TAG:-немає}
  ${C_GREEN}Копія бази:${C_RESET}  ${BACKUP_FILE:-цього разу не робилася}
  ${C_GREEN}Знімки:${C_RESET}      $REMOTE_DIR/config-snapshots/

  ${C_DIM}Відкат:  ./scripts/rollback.sh            (показує план, нічого не змінює)
           ./scripts/rollback.sh --tag      (лише код: попередній образ, база як є)
           ./scripts/rollback.sh --restore  (відновити копію бази цього розгортання + попередній образ)${C_RESET}

INFO
