# Рутік

Вебзастосунок для телефона, у якому двоє людей записують прогулянки собаки Рудбекії (Рутік).
Одним дотиком фіксується прогулянка з кількістю «пісь» і «как», у канал Slack приходить повідомлення,
а якщо прогулянка запізнюється більш ніж на пів години, туди ж приходить нагадування.

Розділ «Здоров’я» веде таблетки й вакцини та нагадує про них у тому ж каналі Slack. `QUIET_HOURS` цих нагадувань
не стосується: годину порції людина ставить сама.

Вхід лише через Google і лише для адрес зі списку `ALLOWED_EMAILS`.

- Опис поведінки: `docs/superpowers/specs/2026-12-11-rutik-walks-design.md`
- Розділ «Здоров’я»: `docs/superpowers/specs/2026-12-30-health-schedule-design.md`
- Дизайн-система: `docs/design-system/`
- Прототип екранів: `docs/prototype/index.html`

## Локальний запуск

Потрібні Node.js 22+ і Docker.

```sh
npm install
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL на 127.0.0.1:54329
cp .env.example .env                             # і заповнити значення
npm run dev                                      # http://localhost:5173
```

Міграції бази застосовуються самі під час старту застосунку.
Щоб увійти локально, у Google Cloud Console до OAuth-клієнта треба додати redirect URI
`http://localhost:5173/login/google/callback`.

## Тести

```sh
npm run test:unit   # логіка часу, прогнозу, текстів; база не потрібна
npm run test:db     # сховище, сторінки, нагадування; потрібна база з docker-compose.dev.yml
npm run check       # типи
```

Тести з базою працюють в окремій базі `rutik_test` і очищають її перед кожним тестом.

## Змінні середовища

| Змінна | За замовчуванням | Що означає |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | обов'язкова | ідентифікатор OAuth-клієнта Google |
| `GOOGLE_CLIENT_SECRET` | обов'язкова | секрет OAuth-клієнта Google |
| `ALLOWED_EMAILS` | обов'язкова | хто має доступ: `адреса=Ім'я` через кому; ім'я необов'язкове (тоді береться з Google) |
| `SLACK_WEBHOOK_URL` | обов'язкова | адреса Incoming Webhook каналу Slack |
| `DATABASE_URL` | обов'язкова | рядок підключення до PostgreSQL; на сервері хост `postgres` і пароль із `POSTGRES_PASSWORD` |
| `ORIGIN` | обов'язкова | публічна адреса застосунку; на сервері `https://` + `DOMAIN` |
| `DOMAIN` | лише сервер | домен, за яким Traefik маршрутизує запити й отримує сертифікат |
| `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD` | лише сервер | користувач, назва й пароль бази; пароль лише з літер і цифр |
| `NODE_ENV`, `PORT` | лише сервер | `production` і `3000` |
| `TZ` | `Europe/Kyiv` | часовий пояс, у якому рахуються дні й показується час |
| `SLOT_DEFAULTS` | `08:00,14:00,20:00` | очікуваний час трьох прогулянок, доки немає п'яти днів історії |
| `REMINDER_GRACE_MIN` | `30` | через скільки хвилин після очікуваного часу надсилати нагадування |
| `QUIET_HOURS` | `22:00-07:00` | коли нагадування про прогулянку не надсилаються (на «Здоров’я» не діє) |
| `MISSED_BUSINESS_SHIFT_MIN` | `60` | на скільки хвилин раніше очікується наступна прогулянка, якщо на останній не було «пісь» або «как» |
| `MAX_WALK_INTERVAL_MIN` | `480` | найдовша перерва між прогулянками вдень, хвилини |
| `DATABASE_URL_TEST` | лише тести | база для `npm run test:db` |

Якщо обов'язкової змінної немає або значення хибне, застосунок не стартує і пише, якої саме.

Якщо адресу прибрати з `ALLOWED_EMAILS` і перезапустити застосунок, ця людина втрачає доступ одразу.

## Що треба зробити власнику один раз

### 1. OAuth-клієнт Google

1. [Google Cloud Console](https://console.cloud.google.com/) → новий проєкт.
2. «OAuth consent screen»: тип External, режим Testing, додати двох тестових користувачів (обидві адреси з `ALLOWED_EMAILS`).
3. «Credentials» → «Create credentials» → «OAuth client ID», тип «Web application».
4. Authorized redirect URI: `https://<домен>/login/google/callback`.
5. Client ID і Client secret записати у `.env` на сервері.

### 2. Канал Slack

1. Створити канал для повідомлень.
2. [api.slack.com/apps](https://api.slack.com/apps) → «Create New App» → «Incoming Webhooks» → увімкнути → «Add New Webhook to Workspace» → обрати канал.
3. Адресу webhook записати у `.env` як `SLACK_WEBHOOK_URL`. Ця адреса є секретом: хто її знає, той може писати в канал.

### 3. Домен

A-запис домену має вказувати на VPS. Сам сервер уже налаштований: на ньому працюють спільний Traefik
(порти 80 і 443, мережа Docker `traefik`, сертифікати Let's Encrypt) і приватний реєстр образів.

## Розгортання

Розгортання влаштоване так само, як у сусіднього проєкту snaha на тому ж VPS:

- образ збирається локально й пушиться у приватний реєстр на VPS через SSH-тунель (`registry.me:5000`);
- на сервері в `/home/server/rutik` лежать `docker-compose.yml` (копія `docker-compose.prod.yml`) і `.env.production`;
- власного проксі немає: контейнер `app` приєднується до мережі `traefik`, маршрут і сертифікат задаються мітками;
- база живе в приватній мережі `rutik_backend` без виходу назовні;
- перед кожним розгортанням робиться копія бази і знімок конфігурації, щоб було куди відкотитися.

Один раз на своєму комп'ютері:

```sh
cp .env.production.example .env.production   # заповнити DOMAIN, ORIGIN, пароль бази, GOOGLE_*, ALLOWED_EMAILS, SLACK_WEBHOOK_URL
grep registry.me /etc/hosts                  # має бути рядок: 127.0.0.1 ... registry.me
```

Файл `.env.production` містить секрети. Він не потрапляє в репозиторій; на сервер його відвозить скрипт (права 600).

Розгортання й кожне наступне оновлення:

```sh
git push origin main        # скрипт розгортає лише те, що є в origin/main
./scripts/deploy.sh
```

Скрипт перевіряє `.env.production`, чистоту дерева git, типи й модульні тести, збирає образ `linux/amd64`,
пушить його, зберігає знімок і копію бази, застосовує compose і чекає, доки `postgres`, `app` і `backup`
стануть healthy. Наприкінці лишає в реєстрі 5 останніх образів `rutik-app` (образи інших проєктів не чіпає).

Журнал застосунку: `ssh heatzner 'cd ~/rutik && docker compose --env-file .env.production logs -f app'`.

### Відкат

```sh
./scripts/rollback.sh            # показує стан і план, нічого не змінює
./scripts/rollback.sh --tag      # попередній образ, база як є
./scripts/rollback.sh --restore  # відновити копію бази цього розгортання і попередній образ
```

`--restore` повертає базу до стану перед розгортанням: записи, зроблені після нього, зникнуть
(перед відновленням скрипт зберігає страхувальну копію поточної бази).

### Резервні копії

Копій дві:

- перед кожним розгортанням: `/home/server/rutik/backups/rutik-pg-<дата>.sql.gz` на VPS (лишаються 20 останніх);
- щодня: сервіс `backup` пише в том Docker `rutik_backups` і тримає 14 найновіших.

```sh
ssh heatzner 'cd ~/rutik && docker compose --env-file .env.production exec backup ls -1t /backups'
```

Відновлення щоденної копії (поточні дані буде замінено даними з копії):

```sh
ssh heatzner "cd ~/rutik && docker compose --env-file .env.production exec -T backup sh -c 'gunzip -c /backups/<файл>.sql.gz | psql -h postgres'"
```

Обидві копії лежать на тому самому сервері, тож від втрати сервера вони не рятують.
Час від часу варто забирати свіжу копію до себе:

```sh
scp heatzner:rutik/backups/<файл>.sql.gz .
```
