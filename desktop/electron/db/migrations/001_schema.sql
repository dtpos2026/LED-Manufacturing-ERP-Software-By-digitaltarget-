-- LED Bulb Manufacturing ERP - core schema. Money = INTEGER paisa (PKR x 100). Qty = REAL (3 dp).
PRAGMA foreign_keys = ON;

CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE sequences (name TEXT PRIMARY KEY, prefix TEXT NOT NULL, next_no INTEGER NOT NULL DEFAULT 1, pad INTEGER NOT NULL DEFAULT 5);

CREATE TABLE company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL, tagline TEXT, address TEXT, phone TEXT, email TEXT, ntn TEXT, logo_path TEXT,
  currency TEXT NOT NULL DEFAULT 'PKR', financial_year_start TEXT NOT NULL DEFAULT '07-01',
  terms_en TEXT NOT NULL DEFAULT '', terms_ur TEXT NOT NULL DEFAULT '',
  invoice_footer_lang TEXT NOT NULL DEFAULT 'both' CHECK (invoice_footer_lang IN ('en','ur','both')),
  backup_reminder_days INTEGER NOT NULL DEFAULT 7, last_backup_at TEXT,
  theme_json TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Users / roles / permissions -------------------------------------------------------------
CREATE TABLE roles (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, is_system INTEGER NOT NULL DEFAULT 0);
CREATE TABLE permissions (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, description TEXT);
CREATE TABLE role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE users (
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role_id INTEGER NOT NULL REFERENCES roles(id),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  last_login_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Parties ----------------------------------------------------------------------------------
CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT, address TEXT,
  opening_balance INTEGER NOT NULL DEFAULT 0,  -- positive = we owe the supplier
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE customers (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT, address TEXT, city TEXT,
  opening_balance INTEGER NOT NULL DEFAULT 0,  -- positive = customer owes us
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_suppliers_name ON suppliers(name);
CREATE INDEX idx_customers_name ON customers(name);

-- Warehouses & items -------------------------------------------------------------------------
CREATE TABLE warehouses (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE CHECK (code IN ('ASSEMBLY','TRADE','DEFECTIVE')),
  name TEXT NOT NULL, purpose TEXT NOT NULL
);
CREATE TABLE items (
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('RAW','MISC','FINISHED')),
  unit TEXT NOT NULL DEFAULT 'pcs', min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_items_type ON items(item_type);
CREATE TABLE products (
  item_id INTEGER PRIMARY KEY REFERENCES items(id), wattage INTEGER, warranty_months INTEGER NOT NULL DEFAULT 0,
  default_sale_price INTEGER NOT NULL DEFAULT 0
);

-- BOM (fully configurable) -------------------------------------------------------------------
CREATE TABLE bom_headers (
  id INTEGER PRIMARY KEY, product_item_id INTEGER NOT NULL REFERENCES products(item_id),
  version INTEGER NOT NULL DEFAULT 1, is_active INTEGER NOT NULL DEFAULT 1,
  labour_cost_per_unit INTEGER NOT NULL DEFAULT 0, overhead_cost_per_unit INTEGER NOT NULL DEFAULT 0,
  notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (product_item_id, version)
);
CREATE UNIQUE INDEX uq_bom_one_active ON bom_headers(product_item_id) WHERE is_active = 1;
CREATE TABLE bom_lines (
  id INTEGER PRIMARY KEY, bom_id INTEGER NOT NULL REFERENCES bom_headers(id) ON DELETE CASCADE,
  component_item_id INTEGER NOT NULL REFERENCES items(id), qty_per_unit REAL NOT NULL CHECK (qty_per_unit > 0),
  UNIQUE (bom_id, component_item_id)
);

-- Stock ledger (append-only; one row per movement) -----------------------------------------------
CREATE TABLE stock_transactions (
  id INTEGER PRIMARY KEY, txn_date TEXT NOT NULL,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), item_id INTEGER NOT NULL REFERENCES items(id),
  qty_in REAL NOT NULL DEFAULT 0 CHECK (qty_in >= 0), qty_out REAL NOT NULL DEFAULT 0 CHECK (qty_out >= 0),
  unit_cost INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('OPENING','PURCHASE','PRODUCTION_CONSUME','PRODUCTION_OUTPUT','SALE',
    'SALE_RETURN','REPLACEMENT_ISSUE','DEFECTIVE_RECEIVED','TRANSFER_OUT','TRANSFER_IN','ADJUSTMENT','REVERSAL')),
  ref_id INTEGER, batch_no TEXT, note TEXT, reversal_of INTEGER REFERENCES stock_transactions(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((qty_in > 0 AND qty_out = 0) OR (qty_out > 0 AND qty_in = 0))
);
CREATE INDEX idx_stock_wh_item ON stock_transactions(warehouse_id, item_id);
CREATE INDEX idx_stock_ref ON stock_transactions(ref_type, ref_id);
CREATE INDEX idx_stock_date ON stock_transactions(txn_date);

CREATE VIEW stock_balances AS
SELECT st.warehouse_id, st.item_id, ROUND(SUM(st.qty_in - st.qty_out), 3) AS qty,
       COALESCE(SUM(st.qty_in * st.unit_cost) - SUM(st.qty_out * st.unit_cost), 0) AS value_approx
FROM stock_transactions st GROUP BY st.warehouse_id, st.item_id;

-- never silently go negative, never edit history
CREATE TRIGGER trg_stock_no_negative BEFORE INSERT ON stock_transactions WHEN NEW.qty_out > 0
BEGIN
  SELECT RAISE(ABORT, 'INSUFFICIENT_STOCK') WHERE
    COALESCE((SELECT SUM(qty_in - qty_out) FROM stock_transactions WHERE warehouse_id = NEW.warehouse_id AND item_id = NEW.item_id), 0) - NEW.qty_out < -0.0005;
END;
-- Finished goods only live in TRADE/DEFECTIVE; raw/misc only in ASSEMBLY (explicit rule: no silent cross-warehouse stock)
CREATE TRIGGER trg_stock_item_warehouse BEFORE INSERT ON stock_transactions
BEGIN
  SELECT RAISE(ABORT, 'INVALID_WAREHOUSE_FOR_ITEM') WHERE
    (SELECT item_type FROM items WHERE id = NEW.item_id) IN ('RAW','MISC')
      AND (SELECT code FROM warehouses WHERE id = NEW.warehouse_id) <> 'ASSEMBLY';
  SELECT RAISE(ABORT, 'INVALID_WAREHOUSE_FOR_ITEM') WHERE
    (SELECT item_type FROM items WHERE id = NEW.item_id) = 'FINISHED'
      AND (SELECT code FROM warehouses WHERE id = NEW.warehouse_id) = 'ASSEMBLY';
END;
CREATE TRIGGER trg_stock_no_update BEFORE UPDATE ON stock_transactions BEGIN SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE'); END;
CREATE TRIGGER trg_stock_no_delete BEFORE DELETE ON stock_transactions BEGIN SELECT RAISE(ABORT, 'LEDGER_IMMUTABLE'); END;

CREATE TABLE warehouse_transfers (
  id INTEGER PRIMARY KEY, transfer_no TEXT NOT NULL UNIQUE, transfer_date TEXT NOT NULL,
  from_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), to_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  item_id INTEGER NOT NULL REFERENCES items(id), qty REAL NOT NULL CHECK (qty > 0), note TEXT,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (from_warehouse_id <> to_warehouse_id)
);

-- Accounting ---------------------------------------------------------------------------------------
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
  parent_id INTEGER REFERENCES accounts(id), is_system INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE bank_accounts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, account_no TEXT, bank_name TEXT,
  gl_account_id INTEGER NOT NULL REFERENCES accounts(id), opening_balance INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE journal_entries (
  id INTEGER PRIMARY KEY, entry_no TEXT NOT NULL UNIQUE, entry_date TEXT NOT NULL, description TEXT NOT NULL,
  ref_type TEXT, ref_id INTEGER, is_posted INTEGER NOT NULL DEFAULT 0 CHECK (is_posted IN (0,1)),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')),
  reversal_of INTEGER REFERENCES journal_entries(id), created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_je_date ON journal_entries(entry_date);
CREATE INDEX idx_je_ref ON journal_entries(ref_type, ref_id);
CREATE TABLE journal_entry_lines (
  id INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES journal_entries(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0), credit INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  party_type TEXT CHECK (party_type IN ('SUPPLIER','CUSTOMER')), party_id INTEGER, memo TEXT,
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX idx_jel_entry ON journal_entry_lines(entry_id);
CREATE INDEX idx_jel_account ON journal_entry_lines(account_id);
CREATE INDEX idx_jel_party ON journal_entry_lines(party_type, party_id);

-- An entry can only be posted when it has >= 2 lines and debits = credits; posted lines are frozen.
CREATE TRIGGER trg_je_post_balanced BEFORE UPDATE OF is_posted ON journal_entries WHEN NEW.is_posted = 1 AND OLD.is_posted = 0
BEGIN
  SELECT RAISE(ABORT, 'UNBALANCED_ENTRY') WHERE
    (SELECT COUNT(*) FROM journal_entry_lines WHERE entry_id = NEW.id) < 2
    OR (SELECT SUM(debit) FROM journal_entry_lines WHERE entry_id = NEW.id) <> (SELECT SUM(credit) FROM journal_entry_lines WHERE entry_id = NEW.id);
END;
CREATE TRIGGER trg_je_no_delete BEFORE DELETE ON journal_entries WHEN OLD.is_posted = 1 BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;
CREATE TRIGGER trg_je_no_edit BEFORE UPDATE ON journal_entries WHEN OLD.is_posted = 1 AND
  (NEW.entry_date <> OLD.entry_date OR NEW.description <> OLD.description OR NEW.entry_no <> OLD.entry_no OR NEW.is_posted <> OLD.is_posted)
BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;
CREATE TRIGGER trg_jel_frozen_ins BEFORE INSERT ON journal_entry_lines WHEN (SELECT is_posted FROM journal_entries WHERE id = NEW.entry_id) = 1
BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;
CREATE TRIGGER trg_jel_frozen_upd BEFORE UPDATE ON journal_entry_lines WHEN (SELECT is_posted FROM journal_entries WHERE id = OLD.entry_id) = 1
BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;
CREATE TRIGGER trg_jel_frozen_del BEFORE DELETE ON journal_entry_lines WHEN (SELECT is_posted FROM journal_entries WHERE id = OLD.entry_id) = 1
BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;

-- Purchases ------------------------------------------------------------------------------------------
CREATE TABLE purchase_invoices (
  id INTEGER PRIMARY KEY, invoice_no TEXT NOT NULL UNIQUE, supplier_invoice_ref TEXT, supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  invoice_date TEXT NOT NULL, subtotal INTEGER NOT NULL CHECK (subtotal >= 0), freight INTEGER NOT NULL DEFAULT 0 CHECK (freight >= 0),
  total INTEGER NOT NULL CHECK (total >= 0), paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH','BANK','CREDIT')), bank_account_id INTEGER REFERENCES bank_accounts(id),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('UNPAID','PARTIAL','PAID')),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')), notes TEXT,
  journal_entry_id INTEGER REFERENCES journal_entries(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (paid_amount <= total)
);
CREATE INDEX idx_pi_supplier ON purchase_invoices(supplier_id, invoice_date);
CREATE TABLE purchase_items (
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES purchase_invoices(id), item_id INTEGER NOT NULL REFERENCES items(id),
  qty REAL NOT NULL CHECK (qty > 0), rate INTEGER NOT NULL CHECK (rate >= 0), amount INTEGER NOT NULL CHECK (amount >= 0),
  freight_alloc INTEGER NOT NULL DEFAULT 0 CHECK (freight_alloc >= 0)
);
CREATE INDEX idx_pitem_invoice ON purchase_items(invoice_id);

-- Production --------------------------------------------------------------------------------------------
CREATE TABLE production_orders (
  id INTEGER PRIMARY KEY, order_no TEXT NOT NULL UNIQUE, batch_no TEXT NOT NULL UNIQUE, production_date TEXT NOT NULL,
  product_item_id INTEGER NOT NULL REFERENCES products(item_id), bom_id INTEGER NOT NULL REFERENCES bom_headers(id),
  qty_produced REAL NOT NULL CHECK (qty_produced > 0),
  raw_material_cost INTEGER NOT NULL DEFAULT 0, misc_material_cost INTEGER NOT NULL DEFAULT 0, labour_cost INTEGER NOT NULL DEFAULT 0,
  freight_cost INTEGER NOT NULL DEFAULT 0, other_cost INTEGER NOT NULL DEFAULT 0, wastage_cost INTEGER NOT NULL DEFAULT 0,
  total_cost INTEGER NOT NULL DEFAULT 0, unit_cost INTEGER NOT NULL DEFAULT 0,
  warranty_expiry_date TEXT, notes TEXT, status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED','REVERSED')),
  journal_entry_id INTEGER REFERENCES journal_entries(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_po_product ON production_orders(product_item_id, production_date);
CREATE TABLE production_consumption (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES production_orders(id), item_id INTEGER NOT NULL REFERENCES items(id),
  required_qty REAL NOT NULL, actual_qty REAL NOT NULL CHECK (actual_qty >= 0), wastage_qty REAL NOT NULL DEFAULT 0 CHECK (wastage_qty >= 0),
  unit_cost INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE production_costs (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES production_orders(id),
  cost_type TEXT NOT NULL CHECK (cost_type IN ('LABOUR','OVERHEAD','FREIGHT','OTHER')), description TEXT, amount INTEGER NOT NULL CHECK (amount >= 0)
);

-- Sales ------------------------------------------------------------------------------------------------------
CREATE TABLE sales_invoices (
  id INTEGER PRIMARY KEY, invoice_no TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), invoice_date TEXT NOT NULL,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0), discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0), total INTEGER NOT NULL CHECK (total >= 0),
  cogs INTEGER NOT NULL DEFAULT 0, paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH','BANK','CREDIT')), bank_account_id INTEGER REFERENCES bank_accounts(id),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('UNPAID','PARTIAL','PAID')),
  terms_snapshot_en TEXT, terms_snapshot_ur TEXT, status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')), notes TEXT,
  journal_entry_id INTEGER REFERENCES journal_entries(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (paid_amount <= total)
);
CREATE INDEX idx_si_customer ON sales_invoices(customer_id, invoice_date);
CREATE TABLE sales_items (
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id), product_item_id INTEGER NOT NULL REFERENCES products(item_id),
  qty REAL NOT NULL CHECK (qty > 0), rate INTEGER NOT NULL CHECK (rate >= 0), discount INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL CHECK (amount >= 0),
  unit_cost INTEGER NOT NULL DEFAULT 0, batch_no TEXT, printed_expiry_date TEXT
);
CREATE INDEX idx_sitem_invoice ON sales_items(invoice_id);

CREATE TABLE sales_returns (
  id INTEGER PRIMARY KEY, return_no TEXT NOT NULL UNIQUE, original_invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id), return_date TEXT NOT NULL, reason TEXT NOT NULL,
  inspection_status TEXT NOT NULL DEFAULT 'AWAITING_INSPECTION' CHECK (inspection_status IN ('AWAITING_INSPECTION','SALEABLE','DAMAGED')),
  resolution TEXT CHECK (resolution IN ('CREDIT_NOTE','REFUND','ACCOUNT_ADJUSTMENT')), credit_amount INTEGER NOT NULL DEFAULT 0,
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','APPROVED','REJECTED')),
  approved_by INTEGER REFERENCES users(id), approved_at TEXT, journal_entry_id INTEGER REFERENCES journal_entries(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sales_return_items (
  id INTEGER PRIMARY KEY, return_id INTEGER NOT NULL REFERENCES sales_returns(id), product_item_id INTEGER NOT NULL REFERENCES products(item_id),
  qty REAL NOT NULL CHECK (qty > 0), rate INTEGER NOT NULL, unit_cost INTEGER NOT NULL DEFAULT 0
);

-- Replacement & warranty ------------------------------------------------------------------------------------
CREATE TABLE replacement_records (
  id INTEGER PRIMARY KEY, replacement_no TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id),
  original_invoice_id INTEGER REFERENCES sales_invoices(id), original_sale_date TEXT, product_item_id INTEGER NOT NULL REFERENCES products(item_id),
  qty_replaced REAL NOT NULL CHECK (qty_replaced > 0), defective_received_qty REAL NOT NULL DEFAULT 0, new_issued_qty REAL NOT NULL DEFAULT 0,
  replacement_date TEXT NOT NULL, printed_expiry_date TEXT, batch_no TEXT, reason TEXT NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','APPROVED','REJECTED')),
  unit_cost INTEGER NOT NULL DEFAULT 0, remarks TEXT, approved_by INTEGER REFERENCES users(id), journal_entry_id INTEGER REFERENCES journal_entries(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_repl_customer ON replacement_records(customer_id);
CREATE TABLE warranty_claims (
  id INTEGER PRIMARY KEY, claim_no TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_id INTEGER REFERENCES sales_invoices(id), product_item_id INTEGER NOT NULL REFERENCES products(item_id),
  batch_no TEXT, printed_expiry_date TEXT NOT NULL, claim_date TEXT NOT NULL, qty REAL NOT NULL CHECK (qty > 0),
  exclusion TEXT NOT NULL DEFAULT 'NONE' CHECK (exclusion IN ('NONE','RUST','WATER_MOISTURE','PHYSICAL_DAMAGE','FIRE')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  decision_reason TEXT, decided_by INTEGER REFERENCES users(id), decided_at TEXT,
  replacement_id INTEGER REFERENCES replacement_records(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (status <> 'REJECTED' OR (decision_reason IS NOT NULL AND length(trim(decision_reason)) > 0))
);

-- Expenses, vouchers ---------------------------------------------------------------------------------------------
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY, expense_no TEXT NOT NULL UNIQUE, expense_date TEXT NOT NULL, account_id INTEGER NOT NULL REFERENCES accounts(id),
  amount INTEGER NOT NULL CHECK (amount > 0), payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH','BANK')),
  bank_account_id INTEGER REFERENCES bank_accounts(id), description TEXT, status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')),
  journal_entry_id INTEGER REFERENCES journal_entries(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE payments (  -- payment vouchers: money out (to suppliers)
  id INTEGER PRIMARY KEY, voucher_no TEXT NOT NULL UNIQUE, voucher_date TEXT NOT NULL, supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  purchase_invoice_id INTEGER REFERENCES purchase_invoices(id), amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('CASH','BANK')), bank_account_id INTEGER REFERENCES bank_accounts(id), notes TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')), journal_entry_id INTEGER REFERENCES journal_entries(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE receipts (  -- receipt vouchers: money in (from customers)
  id INTEGER PRIMARY KEY, voucher_no TEXT NOT NULL UNIQUE, voucher_date TEXT NOT NULL, customer_id INTEGER NOT NULL REFERENCES customers(id),
  sales_invoice_id INTEGER REFERENCES sales_invoices(id), amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('CASH','BANK')), bank_account_id INTEGER REFERENCES bank_accounts(id), notes TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','REVERSED')), journal_entry_id INTEGER REFERENCES journal_entries(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Audit (append-only) -------------------------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), user_id INTEGER REFERENCES users(id), username TEXT,
  action TEXT NOT NULL, entity TEXT, entity_id TEXT, details TEXT
);
CREATE INDEX idx_audit_at ON audit_logs(at);
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE'); END;
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'AUDIT_IMMUTABLE'); END;

-- Party balances derived from the ledger (no drift) ------------------------------------------------------------
CREATE VIEW supplier_balances AS
SELECT s.id AS supplier_id, s.name, s.opening_balance + COALESCE((
  SELECT SUM(l.credit - l.debit) FROM journal_entry_lines l JOIN journal_entries e ON e.id = l.entry_id
  WHERE l.party_type = 'SUPPLIER' AND l.party_id = s.id AND e.is_posted = 1), 0) AS balance
FROM suppliers s;
CREATE VIEW customer_balances AS
SELECT c.id AS customer_id, c.name, c.opening_balance + COALESCE((
  SELECT SUM(l.debit - l.credit) FROM journal_entry_lines l JOIN journal_entries e ON e.id = l.entry_id
  WHERE l.party_type = 'CUSTOMER' AND l.party_id = c.id AND e.is_posted = 1), 0) AS balance
FROM customers c;
