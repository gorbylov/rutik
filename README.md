# Рутік

Вебзастосунок для телефона, у якому двоє людей записують прогулянки собаки Рудбекії (Рутік).
Одним дотиком фіксується прогулянка з кількістю «пісь» і «как», у канал Slack приходить повідомлення,
а якщо прогулянка запізнюється більш ніж на пів години, туди ж приходить нагадування.

Вхід лише через Google і лише для адрес зі списку `ALLOWED_EMAILS`.

- Опис поведінки: `docs/superpowers/specs/2026-12-11-rutik-walks-design.md`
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
| `DATABASE_URL` | обов'язкова | рядок підключення до PostgreSQL; на сервері складається сам із `POSTGRES_PASSWORD` |
| `ORIGIN` | обов'язкова | публічна адреса застосунку; на сервері складається сама з `DOMAIN` |
| `DOMAIN` | лише сервер | домен, для якого Caddy отримує сертифікат |
| `POSTGRES_PASSWORD` | лише сервер | пароль бази; лише літери й цифри |
| `TZ` | `Europe/Kyiv` | часовий пояс, у якому рахуються дні й показується час |
| `SLOT_DEFAULTS` | `08:00,14:00,20:00` | очікуваний час трьох прогулянок, доки немає п'яти днів історії |
| `REMINDER_GRACE_MIN` | `30` | через скільки хвилин після очікуваного часу надсилати нагадування |
| `QUIET_HOURS` | `22:00-07:00` | коли нагадування не надсилаються |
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

### 3. Сервер і домен

1. VPS із Docker і Docker Compose, відкриті порти 80 і 443.
2. A-запис домену на адресу сервера.

## Розгортання

```sh
git clone <адреса-репозиторію> rutik && cd rutik
cp .env.example .env    # заповнити GOOGLE_*, ALLOWED_EMAILS, SLACK_WEBHOOK_URL, DOMAIN, POSTGRES_PASSWORD
docker compose up -d --build
```

Рядки `DATABASE_URL` і `ORIGIN` у `.env` на сервері можна лишити як є: `docker-compose.yml` підставляє свої.
Caddy сам отримає сертифікат для `DOMAIN`. Журнал застосунку: `docker compose logs -f app`.

Файл `.env` містить секрети. Він не потрапляє в репозиторій, і його не варто нікуди копіювати.

### Оновлення

```sh
git pull
docker compose up -d --build
```

### Резервні копії

Сервіс `backup` раз на добу зберігає копію бази в том `backups` і тримає 14 найновіших.

```sh
docker compose exec backup ls -1t /backups        # список копій
```

Відновлення (поточні дані буде замінено даними з копії):

```sh
docker compose exec -T backup sh -c 'gunzip -c /backups/<файл>.sql.gz | psql -h db -U rutik rutik'
```

Том `backups` лежить на тому самому сервері, тож від втрати сервера він не рятує.
Час від часу варто забирати свіжу копію до себе:

```sh
docker compose cp backup:/backups ./backups
```
