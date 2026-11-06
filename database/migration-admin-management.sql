USE printmitra;

ALTER TABLE users
    ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER image,
    ADD KEY idx_users_active (is_active);

ALTER TABLE shopkeeper_accounts
    ADD COLUMN approval_status ENUM('Pending', 'Approved', 'Rejected', 'Suspended')
        NOT NULL DEFAULT 'Approved' AFTER is_active,
    ADD COLUMN decision_reason VARCHAR(500) NULL AFTER approval_status,
    ADD COLUMN reviewed_by BIGINT UNSIGNED NULL AFTER decision_reason,
    ADD COLUMN reviewed_at DATETIME NULL AFTER reviewed_by,
    ADD KEY idx_shopkeeper_approval (approval_status),
    ADD CONSTRAINT fk_shopkeeper_reviewed_by
        FOREIGN KEY (reviewed_by) REFERENCES admin_accounts(id)
        ON DELETE SET NULL;
