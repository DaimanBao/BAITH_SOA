CREATE TABLE IF NOT EXISTS orders_reports (
    id SERIAL PRIMARY KEY,
    order_id INT NOT NULL,
    total_revenue DECIMAL(10, 2) NOT NULL DEFAULT 0,
    total_cost DECIMAL(10, 2) NOT NULL DEFAULT 0,
    total_profit DECIMAL(10, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_reports (
    id SERIAL PRIMARY KEY,
    order_report_id INT REFERENCES orders_reports(id) ON DELETE CASCADE,
    product_id INT NOT NULL,
    total_sold INT NOT NULL DEFAULT 0,
    revenue DECIMAL(10, 2) NOT NULL DEFAULT 0,
    cost DECIMAL(10, 2) NOT NULL DEFAULT 0,
    profit DECIMAL(10, 2) NOT NULL DEFAULT 0
);
