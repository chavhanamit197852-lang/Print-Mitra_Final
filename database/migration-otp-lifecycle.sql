USE printmitra;

ALTER TABLE print_orders
  MODIFY status ENUM('Pending', 'Completed', 'Rejected', 'Expired')
    NOT NULL DEFAULT 'Pending',
  ADD COLUMN expires_at DATETIME NULL AFTER status,
  ADD COLUMN rejected_at DATETIME NULL AFTER expires_at;

UPDATE print_orders
SET expires_at = DATE_ADD(created_at, INTERVAL 24 HOUR)
WHERE expires_at IS NULL;

ALTER TABLE print_orders
  MODIFY expires_at DATETIME NOT NULL;
