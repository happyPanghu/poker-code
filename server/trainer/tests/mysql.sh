#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)"
export MYSQL_PASSWORD="$(openssl rand -hex 24)"
id=$(docker run --pull=never -d --rm -e MYSQL_ROOT_PASSWORD -p 127.0.0.1::3306 mysql:8.4)
trap 'docker stop "$id" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$id" mysqladmin --host=127.0.0.1 ping >/dev/null 2>&1; then break; fi
  sleep 1
done
{
  cat schema.sql game.sql
  printf "CREATE USER 'trainer_auth'@'%%' IDENTIFIED BY '%s';\n" "$MYSQL_PASSWORD"
  cat grants.sql
  echo 'CREATE DATABASE friends_fixture; CREATE TABLE friends_fixture.users (id INT);'
} | docker exec -i "$id" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'
unset MYSQL_ROOT_PASSWORD
TEST_TRAINER_PORT=$(docker port "$id" 3306/tcp | cut -d: -f2)
export TEST_TRAINER_PORT
node --experimental-strip-types --test tests/*.test.mjs
