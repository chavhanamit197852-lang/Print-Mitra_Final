# PrintMitra deployment and document retention

The Next.js app can run directly on Windows for development or in Docker for
persistent document storage. Docker Compose keeps MySQL external, so the
existing database and its authentication configuration remain in use.

## Docker deployment

1. Back up the MySQL database and any existing private uploads before changing
   deployment.
2. Copy `.env.docker.example` to `.env.docker` in the workspace root. Set the
   real MySQL credentials, authentication secrets, Google OAuth credentials,
   and `AUTH_URL`. Do not commit `.env.docker`.
3. If MySQL runs on the Windows host, set `MYSQL_HOST=host.docker.internal`.
   If it runs in another Compose project, use that service's reachable DNS
   hostname. The project does not create or replace a MySQL service.
4. Apply the retention migration after confirming that the existing
   private-document-storage and print-job migrations are already installed:

   ```powershell
   Get-Content .\database\migration-document-retention.sql -Raw |
     mysql --host=<mysql-host> --user=<mysql-user> --password printmitra
   ```

5. Start the app and scheduled worker:

   ```powershell
   docker compose --env-file .env.docker up --build -d
   ```

The web server listens on `0.0.0.0:3001` inside Docker and publishes port 3001
on the host by default. Open it using the server's reachable LAN or public IP,
for example `http://192.168.1.10:3001`; configure `AUTH_URL` and Google OAuth
redirects to use the same address. Set `APP_PORT` to change the host port.

Check service status and logs:

```powershell
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs -f app document-cleanup
```

### Persistent private storage

Compose mounts the named volume `printmitra_uploads` at `/app-data/uploads` in
both the app and cleanup containers. `STORAGE_PROVIDER=local` and
`LOCAL_STORAGE_PATH=/app-data/uploads` are set in the containers. Storage keys
are UUID filenames; the API serves files only after checking the signed-in
student/shopkeeper and associated order. Physical paths and public file URLs
are not returned.

For existing files in `frontend/.private-uploads`, stop the current app before
copying them into the named volume. This copies files without deleting the
source; keep the source and backups until the documents have been verified:

```powershell
$source = (Resolve-Path .\frontend\.private-uploads).Path
docker volume create printmitra_uploads
docker run --rm `
  --mount "type=bind,source=$source,target=/source,readonly" `
  --mount "type=volume,source=printmitra_uploads,target=/dest" `
  alpine:3.20 sh -c 'cp -R /source/. /dest/ && chown -R 1000:1000 /dest'
```

The app also supports direct Windows development with
`STORAGE_PROVIDER=local` and `LOCAL_STORAGE_PATH` set to a private folder
outside the project source. If neither path variable is set, files default to
`%USERPROFILE%\.printmitra\uploads`. Docker named volumes do not attach to a
host process started with `npm run dev`; use the Compose app for volume-backed
storage.

### Seven-day retention and cleanup

`database/migration-document-retention.sql` sets expiry from each document's
upload timestamp in UTC and creates `document_cleanup_log`. The migration
updates metadata only; it does not delete files, orders, or document rows.
New uploads expire seven days after successful storage. The separate
`document-cleanup` container runs at 2:00 AM Asia/Kolkata daily.

Cleanup locks eligible storage records in bounded batches using
`FOR UPDATE SKIP LOCKED`, skips non-expired pending orders and active print
jobs, and removes only UUID-named files inside the configured storage volume.
Successful or already-missing files are marked `Deleted`; failed deletions
remain eligible and are retried on the next run. Every attempt is recorded in
`document_cleanup_log`. `print_documents`, order history, and billing data are
preserved. Admins can also start a cleanup from the Admin dashboard; the
request and result are recorded in the existing admin audit log.
Cleanup is disabled by default. Set `DOCUMENT_CLEANUP_ENABLED=true` in
`.env.docker` only after the migration is applied and any existing files have
been copied into and verified in the named volume. This prevents a fresh empty
volume from marking pre-existing database documents as missing before storage
migration is complete.

For a safe short-retention test, copy `.env.docker.example` to
`.env.docker.test`; use test-only MySQL credentials and a separate database
named with `_test` or `_dev`; set `DOCUMENT_CLEANUP_TEST_DATABASE` to that
exact database; and set `AUTH_URL` to the test app's reachable port 3002
address. The test database must already have the required PrintMitra schema,
including `document_storage`, `print_documents`, `print_orders`, and the
print-job tables. Provision it from schema-only DDL; do not copy production
rows or uploaded files. Apply the retention migration by selecting only that
test database explicitly, for example:

```powershell
Get-Content .\database\migration-document-retention.sql -Raw |
  mysql --host=<test-mysql-host> --user=<test-mysql-user> --password printmitra_test
```

The retention migration intentionally has no hard-coded `USE` statement.
Select `printmitra_test` (or your isolated test DB) in the MySQL command; do
not run this test command with production credentials. The test app and worker
use the separate `printmitra_test_uploads` volume. Start only the isolated test
app:

```powershell
docker compose --env-file .env.docker.test --profile cleanup-test `
  up -d app-test
```

Upload one non-sensitive test document to the app's port 3002 and isolated
database/volume. Read that document's storage UUID from the test database, set
it as `DOCUMENT_CLEANUP_TEST_STORAGE_ID` in `.env.docker.test`, then run only
the test cleanup worker:

```powershell
docker compose --env-file .env.docker.test --profile cleanup-test `
  run --rm --no-deps document-cleanup-test
```

Test mode can select only the configured storage ID after its creation time is
older than `DOCUMENT_CLEANUP_TEST_AGE_SECONDS` (default 60 seconds). It refuses
production mode and database names that do not explicitly identify a test or
development database. Never point the test service at production or the
production volume.

### Backup and restore

Back up MySQL using the database provider's supported backup method, and pair
that backup with a volume archive. Example PowerShell volume backup:

```powershell
$backupDirectory = (Resolve-Path .).Path
docker run --rm `
  --mount "type=volume,source=printmitra_uploads,target=/source,readonly" `
  --mount "type=bind,source=$backupDirectory,target=/backup" `
  alpine:3.20 sh -c 'tar -czf /backup/printmitra-uploads.tar.gz -C /source .'
```

To restore, stop the app and cleanup worker first, restore the matching MySQL
backup, then extract the archive into the existing volume:

```powershell
$backupDirectory = (Resolve-Path .).Path
docker run --rm `
  --mount "type=volume,source=printmitra_uploads,target=/target" `
  --mount "type=bind,source=$backupDirectory,target=/backup,readonly" `
  alpine:3.20 sh -c 'tar -xzf /backup/printmitra-uploads.tar.gz -C /target && chown -R 1000:1000 /target'
```

Do not use `docker compose down -v`; it deletes the named upload volume.

## Typography and responsive UI

Global typography tokens in `src/app/globals.css` standardize the font family,
heading scale, body/control/table sizes, and shared utility classes. Date/time
values are formatted in Asia/Kolkata. Existing mobile-first dashboard layouts,
table scrollers, and modal sizing are retained; global control styles ensure
readable sizing and touch targets on small screens.
