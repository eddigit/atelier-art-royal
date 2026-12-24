-- Caisse : fiche client et devis complets (additif, sans effet sur l'existant)
BEGIN;
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS address JSONB,
  ADD COLUMN IF NOT EXISTS lodge_number TEXT,
  ADD COLUMN IF NOT EXISTS lodge_name TEXT,
  ADD COLUMN IF NOT EXISTS lodge_city TEXT,
  ADD COLUMN IF NOT EXISTS rite_id TEXT,
  ADD COLUMN IF NOT EXISTS obedience_id TEXT,
  ADD COLUMN IF NOT EXISTS degree_order_id TEXT,
  ADD COLUMN IF NOT EXISTS customer_source TEXT;
ALTER TABLE quotes
  ADD COLUMN IF NOT EXISTS quote_number TEXT,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS shipping_cost DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS discount DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS tax_rate DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS tax_amount DECIMAL(10,2),
  ADD COLUMN IF NOT EXISTS valid_until DATE,
  ADD COLUMN IF NOT EXISTS shipping_address JSONB,
  ADD COLUMN IF NOT EXISTS billing_address JSONB,
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_quotes_quote_number ON quotes(quote_number);
COMMIT;
