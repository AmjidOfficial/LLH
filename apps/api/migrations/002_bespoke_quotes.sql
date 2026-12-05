-- Bespoke quotations: the atelier must be able to price a custom request.
ALTER TABLE bespoke_orders ADD COLUMN quote_pkr INTEGER;
ALTER TABLE bespoke_orders ADD COLUMN quote_notes TEXT;

-- Order tracking lookups by reference + phone need a composite index.
CREATE INDEX IF NOT EXISTS orders_number_phone_idx ON orders(order_number, customer_phone);

-- Reviews may be linked to a bespoke or general feedback thread.
ALTER TABLE reviews ADD COLUMN context TEXT NOT NULL DEFAULT 'product';
