-- Moving-average cost per (warehouse, item). Updated only by the stock services inside the same transaction.
CREATE TABLE stock_cost (
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), item_id INTEGER NOT NULL REFERENCES items(id),
  qty REAL NOT NULL DEFAULT 0, avg_cost REAL NOT NULL DEFAULT 0, PRIMARY KEY (warehouse_id, item_id)
);
-- Party balances now come purely from the ledger (opening balances are posted as journal entries).
DROP VIEW supplier_balances; DROP VIEW customer_balances;
CREATE VIEW supplier_balances AS
SELECT s.id AS supplier_id, s.name, COALESCE((SELECT SUM(l.credit - l.debit) FROM journal_entry_lines l JOIN journal_entries e ON e.id = l.entry_id
  WHERE l.party_type='SUPPLIER' AND l.party_id = s.id AND e.is_posted = 1), 0) AS balance FROM suppliers s;
CREATE VIEW customer_balances AS
SELECT c.id AS customer_id, c.name, COALESCE((SELECT SUM(l.debit - l.credit) FROM journal_entry_lines l JOIN journal_entries e ON e.id = l.entry_id
  WHERE l.party_type='CUSTOMER' AND l.party_id = c.id AND e.is_posted = 1), 0) AS balance FROM customers c;
INSERT INTO sequences (name, prefix, next_no, pad) VALUES ('supplier','S-',1,4),('customer','C-',1,4),('item','RM-',1,4),('product','FG-',1,4),('opening','OB-',1,5),('reversal','RV-',1,5),('bank','BK-',1,3);
INSERT INTO app_meta (key, value) VALUES ('schema_ready', '1');
