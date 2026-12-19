ALTER TABLE products ADD COLUMN sales_type TEXT NOT NULL DEFAULT 'retail' CHECK (sales_type IN ('retail','wholesale'));
CREATE INDEX idx_products_sales_type ON products(sales_type, active);
