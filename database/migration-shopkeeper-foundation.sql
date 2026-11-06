
USE printmitra;

-- 1. Shops managed by PrintMitra
CREATE TABLE IF NOT EXISTS shops (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(160) NOT NULL,
    address VARCHAR(500) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_shops_name (name),
    KEY idx_shops_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- 2. Shopkeeper accounts
CREATE TABLE IF NOT EXISTS shopkeeper_accounts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(320) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_shopkeeper_email (email),
    KEY idx_shopkeeper_shop (shop_id),
    KEY idx_shopkeeper_active (is_active),

    CONSTRAINT fk_shopkeeper_shop
        FOREIGN KEY (shop_id)
        REFERENCES shops(id)
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- 3. Shop-specific printing prices
CREATE TABLE IF NOT EXISTS shop_prices (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    shop_id BIGINT UNSIGNED NOT NULL,

    black_white_price DECIMAL(10,2) NOT NULL DEFAULT 3.00,
    colour_price DECIMAL(10,2) NOT NULL DEFAULT 8.00,

    premium_fee DECIMAL(10,2) NOT NULL DEFAULT 5.00,
    spiral_binding_fee DECIMAL(10,2) NOT NULL DEFAULT 35.00,
    stapling_fee DECIMAL(10,2) NOT NULL DEFAULT 20.00,

    a3_multiplier DECIMAL(6,2) NOT NULL DEFAULT 1.50,
    double_sided_multiplier DECIMAL(6,2) NOT NULL DEFAULT 0.80,

    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_shop_prices_shop (shop_id),

    CONSTRAINT fk_shop_prices_shop
        FOREIGN KEY (shop_id)
        REFERENCES shops(id)
        ON DELETE CASCADE,

    CONSTRAINT chk_shop_bw_price CHECK (black_white_price >= 0),
    CONSTRAINT chk_shop_colour_price CHECK (colour_price >= 0),
    CONSTRAINT chk_shop_premium_fee CHECK (premium_fee >= 0),
    CONSTRAINT chk_shop_spiral_fee CHECK (spiral_binding_fee >= 0),
    CONSTRAINT chk_shop_stapling_fee CHECK (stapling_fee >= 0),
    CONSTRAINT chk_shop_a3_multiplier CHECK (a3_multiplier > 0),
    CONSTRAINT chk_shop_double_multiplier CHECK (double_sided_multiplier > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
