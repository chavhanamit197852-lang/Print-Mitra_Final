# PrintMitra operations

## Database migrations

Apply migrations in filename order with MySQL:

```powershell
Get-Content .\database\migration-notifications.sql | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u $env:MYSQL_USER -p $env:MYSQL_DATABASE
```

Keep a database backup before each production migration:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe" -u $env:MYSQL_USER -p $env:MYSQL_DATABASE > .\backup.sql
```

## Notification delivery

Set `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL`, then run:

```powershell
npm run notifications:process
```

Run this command from a scheduler every minute. Each message retries up to five times and records the last delivery error in `notification_outbox`.

## Production checks

```powershell
npm run typecheck
npm run lint
npm run build
```

Use a long random `AUTH_SECRET`, `SHOPKEEPER_SESSION_SECRET`, and `ADMIN_SESSION_SECRET`. Keep private uploads outside `public/`, and do not commit `.env.local` or database dumps.
