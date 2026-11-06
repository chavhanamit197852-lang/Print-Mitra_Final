USE printmitra;

ALTER TABLE print_orders
    ADD COLUMN completed_at DATETIME NULL AFTER rejected_at,
    ADD COLUMN completed_by BIGINT UNSIGNED NULL AFTER completed_at,
    ADD COLUMN rejected_by BIGINT UNSIGNED NULL AFTER completed_by,
    ADD COLUMN rejection_reason VARCHAR(500) NULL AFTER rejected_by,
    ADD COLUMN otp_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER rejection_reason,
    ADD COLUMN otp_locked_until DATETIME NULL AFTER otp_attempts,
    ADD KEY idx_print_orders_completed_by (completed_by),
    ADD KEY idx_print_orders_rejected_by (rejected_by),
    ADD CONSTRAINT fk_print_orders_completed_by
        FOREIGN KEY (completed_by) REFERENCES shopkeeper_accounts(id)
        ON DELETE SET NULL,
    ADD CONSTRAINT fk_print_orders_rejected_by
        FOREIGN KEY (rejected_by) REFERENCES shopkeeper_accounts(id)
        ON DELETE SET NULL;
