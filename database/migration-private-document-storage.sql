USE printmitra;

CREATE TABLE IF NOT EXISTS document_storage (
    id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    storage_key VARCHAR(255) NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL,
    sha256 CHAR(64) NOT NULL,
    status ENUM('Uploaded', 'Attached', 'Deleted', 'Expired')
        NOT NULL DEFAULT 'Uploaded',
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_document_storage_key (storage_key),
    KEY idx_document_storage_user_status (user_id, status),
    KEY idx_document_storage_expiry (status, expires_at),
    CONSTRAINT fk_document_storage_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE print_documents
    ADD COLUMN storage_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci
        NULL AFTER order_id,
    ADD KEY idx_print_documents_storage_id (storage_id),
    ADD CONSTRAINT fk_print_documents_storage
        FOREIGN KEY (storage_id) REFERENCES document_storage(id)
        ON DELETE SET NULL;
