# Integration tests: never against live

These hit a real Postgres, so they refuse to run unless:
- the database name is `dochub_test`, AND
- `AppSetting['test:sentinel']` exists in it.

## Recipe
Restore the latest backup into a throwaway container, add the sentinel row, then run the tests:

```bash
docker run -d --name dochub-test-pg -e POSTGRES_USER=dochub -e POSTGRES_PASSWORD=testonly -p 127.0.0.1:5499:5432 postgres:16-alpine
zcat ~/backups/dochub/latest.sql.gz | awk '/^CREATE DATABASE pcc_scout/{exit} {print}' \
  | sed -e 's/^CREATE DATABASE dochub WITH/CREATE DATABASE dochub_test WITH/' -e 's/^\\connect dochub$/\\connect dochub_test/' \
  | docker exec -i dochub-test-pg psql -q -U dochub -d postgres
docker exec dochub-test-pg psql -U dochub -d dochub_test -c "INSERT INTO \"AppSetting\"(key,value,\"updatedAt\") VALUES ('test:sentinel','throwaway',now())"
DOCHUB_TEST_UPLOAD_DIR=$(mktemp -d) DOCHUB_TEST_DATABASE_URL=postgresql://dochub:testonly@127.0.0.1:5499/dochub_test npx vitest run -c vitest.integration.config.mts
docker rm -f dochub-test-pg
```
