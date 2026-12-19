UPDATE products SET sales_type = 'wholesale';
CREATE INDEX IF NOT EXISTS idx_products_wholesale_only ON products(active, category_id) WHERE sales_type = 'wholesale';
