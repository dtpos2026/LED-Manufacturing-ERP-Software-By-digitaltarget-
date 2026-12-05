INSERT INTO warehouses (id, code, name, purpose) VALUES
 (1, 'ASSEMBLY', 'Assembly Unit Warehouse', 'Raw materials: body, chip, packing, miscellaneous and other components'),
 (2, 'TRADE', 'Trade Warehouse', 'Completed, ready-for-sale LED bulbs'),
 (3, 'DEFECTIVE', 'Defective Stock', 'Damaged returns and defective bulbs received (not saleable)');

INSERT INTO roles (id, name, is_system) VALUES (1,'Owner',1),(2,'Manager',1),(3,'Accountant',1),(4,'Store Keeper',1),(5,'Sales',1);

INSERT INTO permissions (key, description) VALUES
 ('dashboard.view','View dashboard'),('parties.manage','Manage suppliers and customers'),('purchases.manage','Create/post purchases'),
 ('rawMaterials.manage','Manage raw materials'),('warehouses.view','View warehouses'),('warehouses.transfer','Warehouse transfers'),
 ('products.manage','Manage products and BOM'),('production.manage','Run production'),('sales.manage','Create sales invoices'),
 ('salesReturn.manage','Create sales returns'),('salesReturn.approve','Approve returns / inspection'),
 ('replacement.manage','Create replacements'),('replacement.approve','Approve replacements'),
 ('warranty.manage','Register warranty claims'),('warranty.decide','Approve or reject warranty claims'),
 ('accounts.view','View accounts and ledgers'),('accounts.post','Post vouchers and journals'),('expenses.manage','Manage expenses'),
 ('reports.view','View reports'),('settings.manage','Company settings'),('users.manage','Users and roles'),
 ('backup.manage','Backup and restore'),('audit.view','View audit logs'),('transactions.reverse','Reverse posted transactions');
-- Owner: everything
INSERT INTO role_permissions SELECT 1, id FROM permissions;
INSERT INTO role_permissions SELECT 2, id FROM permissions WHERE key NOT IN ('users.manage','backup.manage');
INSERT INTO role_permissions SELECT 3, id FROM permissions WHERE key IN ('dashboard.view','accounts.view','accounts.post','expenses.manage','reports.view','parties.manage');
INSERT INTO role_permissions SELECT 4, id FROM permissions WHERE key IN ('dashboard.view','rawMaterials.manage','warehouses.view','warehouses.transfer','production.manage','purchases.manage');
INSERT INTO role_permissions SELECT 5, id FROM permissions WHERE key IN ('dashboard.view','parties.manage','sales.manage','salesReturn.manage','replacement.manage','warranty.manage','reports.view');

INSERT INTO accounts (code, name, type, is_system) VALUES
 ('1000','Cash in Hand','ASSET',1),('1010','Bank Accounts','ASSET',1),('1100','Accounts Receivable (Customers)','ASSET',1),
 ('1200','Raw Material Inventory (Assembly Unit)','ASSET',1),('1210','Finished Goods Inventory (Trade Warehouse)','ASSET',1),
 ('1230','Defective Stock Inventory','ASSET',1),
 ('2000','Accounts Payable (Suppliers)','LIABILITY',1),('2100','Customer Credit Balances','LIABILITY',1),
 ('3000','Owner Capital','EQUITY',1),('3100','Retained Earnings','EQUITY',1),('3200','Opening Balance Equity','EQUITY',1),
 ('4000','Sales Revenue','REVENUE',1),('4100','Sales Returns & Allowances','REVENUE',1),
 ('5000','Cost of Goods Sold','EXPENSE',1),('5100','Replacement Cost','EXPENSE',1),('5200','Production Wastage Loss','EXPENSE',1),
 ('5300','Inventory Adjustments','EXPENSE',1),('5400','Production Costs Applied (contra)','EXPENSE',1),
 ('6000','Labour Expense','EXPENSE',1),('6100','Utilities','EXPENSE',0),('6200','Rent','EXPENSE',0),('6300','Salaries','EXPENSE',0),
 ('6400','Transport & Freight Out','EXPENSE',0),('6900','Miscellaneous Expenses','EXPENSE',0);

INSERT INTO sequences (name, prefix, next_no, pad) VALUES
 ('purchase','PI-',1,5),('sale','SI-',1,5),('production','PO-',1,5),('batch','B-',1,5),('return','SR-',1,5),('replacement','RP-',1,5),
 ('claim','WC-',1,5),('expense','EX-',1,5),('payment','PV-',1,5),('receipt','RV-',1,5),('journal','JV-',1,6),('transfer','TR-',1,5);

INSERT INTO company_settings (id, name, terms_en, terms_ur) VALUES (1, 'My LED Company',
'1. Prices: All items will be supplied at the prevailing market rates. Prices are subject to change according to market conditions without prior notice.
2. Warranty & Expiry: The warranty/expiry date printed on each bulb shall be considered valid and final for warranty claim purposes.
3. Warranty Exclusions: Bulbs affected by rust, water/moisture, physical damage, or burning due to fire will not be accepted for warranty claims.
4. Payment Terms: Full payment must be made in advance before order processing or dispatch.
5. Delivery Charges: All delivery, transportation, and courier charges shall be borne by the customer.',
'');  -- Urdu text intentionally empty until the client supplies the approved wording
