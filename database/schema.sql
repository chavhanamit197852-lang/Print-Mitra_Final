CREATE TABLE print_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  shop_name VARCHAR(160) NOT NULL,
  otp CHAR(4) NOT NULL,
  total_amount DECIMAL(10, 2) NOT NULL,
  status ENUM('Pending', 'Completed', 'Rejected', 'Expired') NOT NULL DEFAULT 'Pending',
  expires_at DATETIME NOT NULL,
  rejected_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
);

CREATE TABLE print_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL,
  pages INT UNSIGNED NOT NULL,
  dimensions VARCHAR(100) NOT NULL,
  price DECIMAL(10, 2) NOT NULL,
  settings_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_print_documents_order
    FOREIGN KEY (order_id) REFERENCES print_orders(id)
    ON DELETE CASCADE
);
