CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price DECIMAL(10, 2) NOT NULL DEFAULT 0,
    quantity INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Dữ liệu mẫu (chỉ thêm khi bảng còn trống)
INSERT INTO products (name, description, price, quantity)
SELECT 'Sản phẩm mẫu', 'Sản phẩm dùng để thử nghiệm', 100000, 10
WHERE NOT EXISTS (SELECT 1 FROM products);
