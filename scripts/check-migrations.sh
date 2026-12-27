#!/usr/bin/env bash
#
# Проверка миграций Supabase на локальном Postgres.
#
# Поднимает контейнер, создаёт заглушки объектов Supabase, применяет
# миграции дважды (проверка идемпотентности) и прогоняет проверки из
# scripts/sql/. Те же самые файлы выполняет job `migrations` в CI —
# поэтому локальный и удалённый результат совпадают.
#
# Требуется Docker.
#
# Запуск:  npm run check:migrations
#
set -euo pipefail

CONTAINER=buryat-migrations-check
PORT=55433
DB=buryat_test
MIGRATIONS_DIR=supabase/migrations
SQL_DIR=scripts/sql

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

psql_run() {
  docker exec -i "$CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q "$@"
}

psql_file() {
  docker exec -i "$CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q -f - < "$1"
}

echo "→ Запускаю Postgres 16"
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB="$DB" \
  -p "$PORT:5432" \
  postgres:16 >/dev/null

echo "→ Жду готовности"
for _ in $(seq 1 30); do
  if docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 2
done
docker exec "$CONTAINER" pg_isready -U postgres >/dev/null

echo "→ Создаю заглушки Supabase"
psql_file "$SQL_DIR/00-stubs.sql"

apply_migrations() {
  local label="$1"
  for f in "$MIGRATIONS_DIR"/*.sql; do
    echo "   $label: $(basename "$f")"
    psql_file "$f" > /dev/null
  done
}

echo "→ Применяю миграции"
apply_migrations "прогон 1"
node scripts/check-catalog.mjs | psql_run

echo "→ Повторный прогон (миграции должны быть идемпотентны)"
apply_migrations "прогон 2"
node scripts/check-catalog.mjs | psql_run

echo "→ Проверяю отклонение подмены ID при том же количестве уроков"
# Подмена в ожидаемом наборе не меняет тестовую базу.
changed=$(node scripts/check-catalog.mjs | sed 's/"id":"[a-z0-9_]*"/"id":"mismatch_fixture"/')
if output=$(psql_run <<< "$changed" 2>&1) || [[ "$output" != *"mismatch_fixture"* ]]; then
  echo "Проверка каталога пропустила подмену ID или вернула неожиданную ошибку"
  exit 1
fi

echo "→ Проверяю схему, RLS и права"
psql_file "$SQL_DIR/10-schema.sql"

echo "→ Проверяю поведение RPC"
psql_file "$SQL_DIR/20-behaviour.sql"

echo "→ Проверяю защиту от накрутки"
psql_file "$SQL_DIR/30-security.sql"
psql_file "$SQL_DIR/40-bot.sql"
psql_file "$SQL_DIR/50-voices.sql"
psql_file "$SQL_DIR/60-learning.sql"

echo ""
echo "Все проверки миграций пройдены."
