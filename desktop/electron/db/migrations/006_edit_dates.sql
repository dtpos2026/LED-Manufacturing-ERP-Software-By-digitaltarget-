-- Correcting a document cancels its old entry and posts a new one. The cancelling entry used to carry the day of the correction instead of the day of the entry it cancels,
-- so a bill of an earlier month that was corrected later showed twice in that month (and as a minus in the month of the correction). Only those automatic entries are re-dated;
-- amounts and accounts are untouched, and a reversal made by a person keeps its own date.
DROP TRIGGER trg_je_no_edit;
UPDATE journal_entries SET entry_date = (SELECT o.entry_date FROM journal_entries o WHERE o.id = journal_entries.reversal_of)
WHERE reversal_of IS NOT NULL AND EXISTS (SELECT 1 FROM journal_entries o WHERE o.id = journal_entries.reversal_of AND o.entry_date <> journal_entries.entry_date AND (
  (o.ref_type='MANUAL' AND journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited, replaced by new entry')
  OR (o.ref_type='SALE' AND EXISTS (SELECT 1 FROM sales_invoices d WHERE d.id=o.ref_id AND journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.invoice_no))
  OR (o.ref_type='PURCHASE' AND EXISTS (SELECT 1 FROM purchase_invoices d WHERE d.id=o.ref_id AND journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.invoice_no))
  OR (o.ref_type='PRODUCTION' AND EXISTS (SELECT 1 FROM production_orders d WHERE d.id=o.ref_id AND journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.order_no))
  OR (o.ref_type='EXPENSE' AND EXISTS (SELECT 1 FROM expenses d WHERE d.id=o.ref_id AND journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.expense_no))
  OR (o.ref_type='PAYMENT' AND EXISTS (SELECT 1 FROM payments d WHERE d.id=o.ref_id AND (journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.voucher_no OR journal_entries.description LIKE '%: Invoice % moved to another supplier')))
  OR (o.ref_type='RECEIPT' AND EXISTS (SELECT 1 FROM receipts d WHERE d.id=o.ref_id AND (journal_entries.description = 'Reversal of ' || o.entry_no || ': Edited ' || d.voucher_no OR journal_entries.description LIKE '%: Invoice % moved to another customer')))
));
CREATE TRIGGER trg_je_no_edit BEFORE UPDATE ON journal_entries WHEN OLD.is_posted = 1 AND
  (NEW.entry_date <> OLD.entry_date OR NEW.description <> OLD.description OR NEW.entry_no <> OLD.entry_no OR NEW.is_posted <> OLD.is_posted)
BEGIN SELECT RAISE(ABORT, 'POSTED_ENTRY_IMMUTABLE'); END;
