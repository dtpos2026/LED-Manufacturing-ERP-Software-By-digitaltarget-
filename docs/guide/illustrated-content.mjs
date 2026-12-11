// Bilingual illustrated guide content. Each figure: img (docs/guide/shots/<img>.jpg), items in the SAME order as the red numbers on the screenshot.
// plain:true = no numbers on the screenshot, items are bullet points.
export const S = [
{ id: 'start', t: ['Getting started', 'آغاز کرنا'], intro: ['The software runs on this computer and works fully offline. Sign in with your own name; every action is saved against your user.', 'یہ سافٹ ویئر اسی کمپیوٹر پر چلتا ہے اور انٹرنیٹ کے بغیر مکمل کام کرتا ہے۔ اپنے نام سے لاگ اِن کریں؛ ہر کام آپ کے یوزر کے نام سے محفوظ ہوتا ہے۔'],
  figs: [{ img: 'login', plain: true, cap: ['Sign-in screen', 'لاگ اِن اسکرین'], items: [
    ['Tap your name card (user + role shown under it) and type your password, or your 4-digit PIN if you have set one.', 'اپنے نام کے کارڈ پر ٹیپ کریں (نام کے نیچے آپ کا رول لکھا ہوتا ہے) اور پاس ورڈ لکھیں، یا اگر 4 ہندسوں کا PIN لگایا ہو تو وہ لکھیں۔'],
    ['"Forgot password / PIN?" — ask the Owner to reset it from Settings → Users & Roles.', '"Forgot password / PIN?" — اونر سے کہیں کہ Settings → Users & Roles سے ری سیٹ کر دے۔'],
    ['First time on a new computer: the software asks for the licence key and registers the device. If the company approval is pending, wait for Digital Target to approve it.', 'نئے کمپیوٹر پر پہلی بار: سافٹ ویئر لائسنس کی مانگتا ہے اور ڈیوائس رجسٹر کرتا ہے۔ اگر منظوری باقی ہو تو ڈیجیٹل ٹارگٹ کی منظوری کا انتظار کریں۔'] ] },
  { img: 'dashboard', cap: ['Screen layout', 'اسکرین کی ترتیب'], items: [
    ['Left menu: every module (Dashboard, Purchases, Raw Materials, Products, Production, Warehouses, Sales, POS, Returns, Warranty, WhatsApp, Support, Suppliers, Customers, Accounts, Expenses, Reports, Settings). You only see what your role allows.', 'بائیں مینو: تمام ماڈیول۔ آپ کو صرف وہی نظر آتا ہے جس کی آپ کے رول کو اجازت ہو۔'],
    ['Search box (Ctrl + K): jump to any page, party or document quickly.', 'سرچ باکس (Ctrl + K): کسی بھی صفحے، پارٹی یا دستاویز تک فوراً پہنچیں۔'] ] } ] },
{ id: 'dash', t: ['Dashboard', 'ڈیش بورڈ'], intro: ['The dashboard is today\'s snapshot of the business: sales, purchases, production, cash, stock and what needs attention. All figures come from the same books as every other screen.', 'ڈیش بورڈ کاروبار کی آج کی تصویر ہے: فروخت، خریداری، پروڈکشن، کیش، اسٹاک اور توجہ طلب باتیں۔ تمام اعداد وہی ہیں جو باقی اسکرینوں میں ہیں۔'],
  figs: [{ img: 'dashboard', cap: ['Dashboard overview', 'ڈیش بورڈ کا جائزہ'], items: [
    ['Dashboard menu item (current page).', 'ڈیش بورڈ مینو (موجودہ صفحہ)۔'],
    ['Global search — Ctrl + K.', 'گلوبل سرچ — Ctrl + K۔'],
    ['Today\'s Sales, Purchases, Production and Net Cash Balance cards (date is your local date).', 'آج کی فروخت، خریداری، پروڈکشن اور نیٹ کیش بیلنس کے کارڈ (تاریخ آپ کے مقامی وقت کی ہے)۔'],
    ['Production strip: bulbs produced, sold, returned, in stock and defective for the period, with a ledger-match check and "Data check: N/N passed". Green means the figures agree with the stock ledger.', 'پروڈکشن پٹی: مدت میں بنے، بکے، واپس آئے، اسٹاک میں موجود اور خراب بلب، ساتھ لیجر میچ چیک اور "Data check: N/N passed"۔ سبز کا مطلب ہے اعداد اسٹاک لیجر سے مطابقت رکھتے ہیں۔'],
    ['Assembly Unit card: raw material stock with level bars. "View Stock" opens the warehouse.', 'اسمبلی یونٹ کارڈ: خام مال کا اسٹاک اور لیول بار۔ "View Stock" گودام کھولتا ہے۔'],
    ['Trade Warehouse card: finished bulbs ready to sell, per product.', 'ٹریڈ ویئر ہاؤس کارڈ: فروخت کے لیے تیار بلب، پروڈکٹ وار۔'] ] }],
  more: [['Lower on the page: Sales Performance chart (this month / year), Recent Transactions, Low Stock Alert, Customer Receivables and Supplier Payables with "View Details".', 'صفحے کے نیچے: فروخت کا چارٹ، حالیہ لین دین، کم اسٹاک الرٹ، وصولیاں اور ادائیگیاں۔']] },
{ id: 'purch', t: ['Purchases', 'خریداری'], intro: ['Buy raw material from suppliers. Posting a purchase adds stock to the Assembly Unit, updates the average cost and the supplier balance automatically.', 'سپلائر سے خام مال خریدیں۔ پوسٹ کرتے ہی اسمبلی یونٹ کا اسٹاک، اوسط لاگت اور سپلائر کا بیلنس خودبخود اپڈیٹ ہوتا ہے۔'],
  figs: [{ img: 'purchases', cap: ['Purchases list', 'خریداری کی فہرست'], items: [
    ['Summary: total purchases for the period and the amount still unpaid.', 'خلاصہ: مدت کی کل خریداری اور ابھی تک باقی ادائیگی۔'],
    ['Pay supplier — record a payment (see below).', 'Pay supplier — سپلائر کو ادائیگی درج کریں (نیچے دیکھیں)۔'],
    ['New purchase — create a purchase invoice.', 'New purchase — نئی خریداری کا بل بنائیں۔'],
    ['Click any invoice row to open it. Status shows Paid / Partial / Unpaid.', 'کسی بھی بل کی قطار پر کلک کر کے کھولیں۔ اسٹیٹس: Paid / Partial / Unpaid۔'],
    ['From / To dates filter the list.', 'From / To تاریخیں فہرست کو فلٹر کرتی ہیں۔'] ] },
  { img: 'purchase-new', cap: ['New purchase form', 'نئی خریداری کا فارم'], items: [
    ['Select the supplier.', 'سپلائر منتخب کریں۔'],
    ['Pick the material, quantity and rate; the line amount is calculated.', 'مٹیریل، مقدار اور ریٹ چنیں؛ رقم خود نکل آئے گی۔'],
    ['Add line — more materials on the same invoice.', 'Add line — اسی بل میں مزید مٹیریل۔'],
    ['Freight / carriage — spread over the items so it becomes part of their cost.', 'Freight / carriage — کرایہ اشیاء پر تقسیم ہو کر ان کی لاگت کا حصہ بنتا ہے۔'],
    ['Paid now — amount paid at purchase time (cash or bank). The rest stays as supplier balance.', 'Paid now — خریداری کے وقت ادا کی گئی رقم۔ باقی سپلائر کے ذمے رہتی ہے۔'],
    ['Save purchase — posts stock and accounts.', 'Save purchase — اسٹاک اور حساب پوسٹ کرتا ہے۔'] ] },
  { img: 'purchase-view', cap: ['Open purchase: Edit / Pay / Reverse', 'کھلی ہوئی خریداری: Edit / Pay / Reverse'], items: [
    ['Edit — fix a mistake (supplier, lines, rate, freight, date). The old posting is reversed and a new one made; stock and cost are corrected automatically.', 'Edit — غلطی درست کریں۔ پرانی پوسٹنگ الٹ کر نئی بن جاتی ہے؛ اسٹاک اور لاگت خود درست ہو جاتے ہیں۔'],
    ['Pay balance — pay what is left on this invoice in one click.', 'Pay balance — اس بل کی باقی رقم ایک کلک میں ادا کریں۔'],
    ['Reverse purchase — cancels the whole purchase (stock goes back out). History is kept.', 'Reverse purchase — پوری خریداری منسوخ (اسٹاک واپس نکل جاتا ہے)۔ ریکارڈ محفوظ رہتا ہے۔'],
    ['Landed cost — material price plus its share of freight.', 'Landed cost — مٹیریل کی قیمت اور اس کا کرائے میں حصہ۔'] ] },
  { img: 'pay-supplier', cap: ['Pay supplier', 'سپلائر کو ادائیگی'], items: [
    ['Choose the supplier — the amount currently owed is shown.', 'سپلائر چنیں — اس کا واجب الادا بیلنس نظر آتا ہے۔'],
    ['Against invoice — pick the invoice so it shows Paid; leave "On account" for advances.', 'Against invoice — بل چنیں تاکہ وہ Paid ہو جائے؛ ایڈوانس کے لیے "On account" رہنے دیں۔'],
    ['Amount in PKR.', 'رقم روپوں میں۔'],
    ['Paid by — Cash or a bank account.', 'Paid by — کیش یا بینک اکاؤنٹ۔'],
    ['Record payment.', 'Record payment — ادائیگی محفوظ کریں۔'] ] }],
  more: [['Editing after the material is used: you can still correct price, freight, supplier or date even if part of the material was already used in production — only the stock still on hand is re-valued. Lowering the quantity below what was already used is refused with a clear message.', 'مال استعمال ہونے کے بعد ایڈٹ: اگر مال کا کچھ حصہ پروڈکشن میں استعمال ہو چکا ہو تب بھی قیمت، کرایہ، سپلائر یا تاریخ درست ہو سکتی ہے — صرف موجودہ اسٹاک کی ویلیو نئی ہوتی ہے۔ استعمال شدہ مقدار سے کم کرنے پر واضح پیغام کے ساتھ انکار ہوتا ہے۔']] },

{ id: 'raw', t: ['Raw Materials', 'خام مال'], intro: ['The list of everything you buy to make bulbs (body, cap, driver, chip, packing …) with code, unit, stock and average cost.', 'ہر وہ چیز جو بلب بنانے کے لیے خریدتے ہیں (باڈی، کیپ، ڈرائیور، چپ، پیکنگ …) کوڈ، یونٹ، اسٹاک اور اوسط لاگت کے ساتھ۔'],
  figs: [{ img: 'raw', cap: ['Raw materials', 'خام مال'], items: [
    ['Import from Excel — add many materials at once from a spreadsheet.', 'Import from Excel — ایکسل سے بہت سے مٹیریل ایک ساتھ شامل کریں۔'],
    ['New material — add one item (name, code, unit, reorder level).', 'New material — ایک آئٹم شامل کریں (نام، کوڈ، یونٹ، ری آرڈر لیول)۔'],
    ['Stock ledger — every movement (in / out) of the item with date and document.', 'Stock ledger — آئٹم کی ہر آمد و رفت تاریخ اور دستاویز کے ساتھ۔'],
    ['Search by name or code.', 'نام یا کوڈ سے تلاش کریں۔'] ] }] },
{ id: 'prod', t: ['Products & BOM', 'پروڈکٹس اور BOM'], intro: ['A product is a finished bulb. Its BOM (bill of materials) lists the raw material needed for one bulb; production uses it to consume stock and calculate cost.', 'پروڈکٹ تیار بلب ہے۔ اس کا BOM بتاتا ہے کہ ایک بلب کے لیے کون سا خام مال کتنا چاہیے؛ پروڈکشن اسی سے اسٹاک خرچ اور لاگت نکالتی ہے۔'],
  figs: [{ img: 'products', cap: ['Products', 'پروڈکٹس'], items: [
    ['New product — name, wattage / type, selling price.', 'New product — نام، واٹ / قسم، فروخت کی قیمت۔'],
    ['BOM — set the materials per bulb, plus labour and overhead.', 'BOM — فی بلب مٹیریل، ساتھ لیبر اور اوور ہیڈ۔'],
    ['Import from Excel.', 'Import from Excel — ایکسل سے درآمد۔'] ] }] },
{ id: 'mfg', t: ['Production', 'پروڈکشن'], intro: ['Turn raw material into finished bulbs. Starting a run consumes raw material from the Assembly Unit and adds bulbs to the Trade Warehouse at the calculated cost.', 'خام مال کو تیار بلب میں بدلیں۔ رن شروع کرتے ہی اسمبلی یونٹ سے خام مال خرچ اور ٹریڈ ویئر ہاؤس میں بلب لاگت کے ساتھ شامل ہوتے ہیں۔'],
  figs: [{ img: 'production', cap: ['Production runs', 'پروڈکشن رن'], items: [
    ['New production run.', 'New production run — نیا پروڈکشن رن۔'],
    ['Click a run (batch) to see its materials, cost and to reverse it.', 'کسی رن (بیچ) پر کلک کر کے مٹیریل، لاگت دیکھیں یا اسے ریورس کریں۔'],
    ['Bulbs produced — total for the period.', 'Bulbs produced — مدت کے کل بنے بلب۔'] ] },
  { img: 'production-new', cap: ['New production run form', 'نئے پروڈکشن رن کا فارم'], items: [
    ['Choose the product (its BOM loads).', 'پروڈکٹ چنیں (اس کا BOM لوڈ ہو جاتا ہے)۔'],
    ['Quantity to produce — required material and stock are checked; "short" in red means not enough stock.', 'Quantity to produce — ضرورت اور اسٹاک چیک ہوتا ہے؛ سرخ "short" کا مطلب اسٹاک کم ہے۔'],
    ['Start production — "Actually used" lets you record wastage if more or less was consumed.', 'Start production — "Actually used" میں کم یا زیادہ خرچ ہونے پر ضیاع درج کر سکتے ہیں۔'] ] }],
  more: [['Edit: open a run and press Edit to correct product, quantity, date, costs or the material actually used. The old run is kept as history (reversed) and the corrected run is created in one step. Only possible while all bulbs of the run are still unsold in the Trade warehouse.', 'Edit: رن کھول کر Edit دبائیں اور پروڈکٹ، مقدار، تاریخ، اخراجات یا اصل استعمال شدہ مال درست کریں۔ پرانا رن ہسٹری میں (ریورس) رہتا ہے اور درست رن ایک ہی قدم میں بن جاتا ہے۔ صرف تب ممکن ہے جب رن کے تمام بلب ٹریڈ ویئر ہاؤس میں بغیر فروخت موجود ہوں۔']] },

{ id: 'wh', t: ['Warehouses', 'گودام'], intro: ['Three stock places: Assembly Unit (raw material), Trade Warehouse (finished bulbs) and Defective Stock (damaged / returned bulbs). Quantity, average cost and value are shown.', 'اسٹاک کی تین جگہیں: اسمبلی یونٹ (خام مال)، ٹریڈ ویئر ہاؤس (تیار بلب) اور ڈیفیکٹیو اسٹاک (خراب / واپس بلب)۔ مقدار، اوسط لاگت اور ویلیو دکھائی جاتی ہے۔'],
  figs: [{ img: 'warehouses', cap: ['Warehouses', 'گودام'], items: [
    ['Assembly Unit — raw material and its value.', 'Assembly Unit — خام مال اور اس کی ویلیو۔'],
    ['Trade Warehouse — finished bulbs ready for sale.', 'Trade Warehouse — فروخت کے لیے تیار بلب۔'],
    ['Defective Stock — damaged or faulty bulbs.', 'Defective Stock — خراب بلب۔'] ] }] },
{ id: 'sales', t: ['Sales & Invoices', 'فروخت اور انوائس'], intro: ['Sell bulbs to customers on cash or credit. Posting reduces Trade Warehouse stock, books the cost of goods sold and updates the customer balance.', 'کسٹمرز کو نقد یا ادھار بلب بیچیں۔ پوسٹ کرنے پر اسٹاک کم، فروخت کی لاگت درج اور کسٹمر کا بیلنس اپڈیٹ ہوتا ہے۔'],
  figs: [{ img: 'sales', cap: ['Sales list', 'فروخت کی فہرست'], items: [
    ['Receive payment — record money received from a customer.', 'Receive payment — کسٹمر سے وصول رقم درج کریں۔'],
    ['New invoice.', 'New invoice — نیا بل۔'],
    ['Click an invoice to view, print, send on WhatsApp or reverse.', 'بل پر کلک کر کے دیکھیں، پرنٹ کریں، واٹس ایپ پر بھیجیں یا ریورس کریں۔'] ] },
  { img: 'sales-new', cap: ['New sales invoice', 'نیا سیلز انوائس'], items: [
    ['Customer.', 'کسٹمر۔'],
    ['Previous balance — what the customer already owes.', 'Previous balance — کسٹمر کے ذمے پہلے سے رقم۔'],
    ['Add line — product, quantity, rate, batch and printed expiry (stock available is shown).', 'Add line — پروڈکٹ، مقدار، ریٹ، بیچ اور پرنٹڈ ایکسپائری (دستیاب اسٹاک نظر آتا ہے)۔'],
    ['Discount in PKR.', 'Discount — ڈسکاؤنٹ روپوں میں۔'],
    ['Received now — cash/bank received on the spot; the rest is credit.', 'Received now — موقع پر ملی رقم؛ باقی ادھار۔'],
    ['Create invoice.', 'Create invoice — بل بنائیں۔'] ] }],
  more: [['Edit: open an invoice and press Edit to correct customer, date, products, quantity, rate, discount or the received amount. The invoice number stays; stock and accounts follow automatically. Not possible if a return is recorded against it.', 'Edit: بل کھول کر Edit دبائیں اور کسٹمر، تاریخ، پروڈکٹ، مقدار، ریٹ، ڈسکاؤنٹ یا وصول رقم درست کریں۔ بل نمبر وہی رہتا ہے؛ اسٹاک اور حساب خود درست ہو جاتے ہیں۔ اگر اس بل پر ریٹرن درج ہو تو ایڈٹ ممکن نہیں۔']] },

{ id: 'pos', t: ['POS Counter', 'پی او ایس کاؤنٹر'], intro: ['Quick counter sale: scan or tap a product, it goes to the cart, take payment and print the receipt.', 'فوری کاؤنٹر سیل: پروڈکٹ اسکین یا ٹیپ کریں، کارٹ میں جائے گی، رقم لیں اور رسید پرنٹ کریں۔'],
  figs: [{ img: 'pos', cap: ['POS', 'پی او ایس'], items: [
    ['Scan barcode / type to search.', 'بار کوڈ اسکین کریں یا لکھ کر تلاش کریں۔'],
    ['Product tiles — tap to add to the cart.', 'پروڈکٹ ٹائل — ٹیپ سے کارٹ میں شامل۔'],
    ['Cart — quantities, total and payment.', 'کارٹ — مقدار، کل رقم اور ادائیگی۔'] ] }] },
{ id: 'ret', t: ['Sales Returns', 'سیلز ریٹرن'], intro: ['Record goods a customer brings back against an invoice, inspect them (resaleable or defective) and approve to credit the customer.', 'کسٹمر کی واپس کی ہوئی چیز بل کے مقابل درج کریں، معائنہ کریں (دوبارہ بکنے کے قابل یا خراب) اور منظور کر کے کسٹمر کو کریڈٹ دیں۔'],
  figs: [{ img: 'returns', cap: ['Sales returns', 'سیلز ریٹرن'], items: [['New return — pick the invoice, items and reason. Good bulbs go back to the Trade Warehouse; defective ones to Defective Stock.', 'New return — بل، آئٹم اور وجہ چنیں۔ ٹھیک بلب ٹریڈ ویئر ہاؤس میں اور خراب ڈیفیکٹیو اسٹاک میں جاتے ہیں۔']] }] },
{ id: 'war', t: ['Warranty & Replacements', 'وارنٹی اور تبدیلی'], intro: ['Register a warranty claim against a sold batch. The printed expiry is final; rust, water, physical damage and fire are not covered.', 'فروخت شدہ بیچ پر وارنٹی کلیم درج کریں۔ پرنٹڈ ایکسپائری حتمی ہے؛ زنگ، پانی، جسمانی نقصان اور آگ وارنٹی میں شامل نہیں۔'],
  figs: [{ img: 'warranty', cap: ['Warranty', 'وارنٹی'], items: [['New claim — customer, product, batch, quantity and exclusion check.', 'New claim — کسٹمر، پروڈکٹ، بیچ، مقدار اور استثنا کی جانچ۔'], ['Replacements — bulbs issued as replacement.', 'Replacements — بدلے میں دیے گئے بلب۔']] }] },
{ id: 'sup', t: ['Suppliers', 'سپلائرز'], intro: ['Supplier list with phone, balance owed and a full ledger.', 'سپلائرز کی فہرست: فون، واجب الادا بیلنس اور مکمل لیجر۔'],
  figs: [{ img: 'suppliers', cap: ['Suppliers', 'سپلائرز'], items: [['Import from Excel.', 'Import from Excel۔'], ['New supplier — name, phone, address, opening balance.', 'New supplier — نام، فون، پتہ، اوپننگ بیلنس۔'], ['Ledger — every purchase and payment with running balance.', 'Ledger — ہر خریداری اور ادائیگی چلتے بیلنس کے ساتھ۔']] }] },
{ id: 'cus', t: ['Customers', 'کسٹمرز'], intro: ['Customer list with phone, balance receivable and a full ledger. The ledger can be sent on WhatsApp.', 'کسٹمرز کی فہرست: فون، وصولی کا بیلنس اور مکمل لیجر۔ لیجر واٹس ایپ پر بھیجا جا سکتا ہے۔'],
  figs: [{ img: 'customers', cap: ['Customers', 'کسٹمرز'], items: [['Import from Excel.', 'Import from Excel۔'], ['New customer.', 'New customer — نیا کسٹمر۔'], ['Ledger — every sale and receipt with running balance.', 'Ledger — ہر فروخت اور وصولی چلتے بیلنس کے ساتھ۔']] }] },
{ id: 'exp', t: ['Expenses', 'اخراجات'], intro: ['Record day-to-day expenses (rent, utilities, salaries, transport). Each posts to the books at once.', 'روزمرہ اخراجات (کرایہ، بل، تنخواہ، ٹرانسپورٹ) درج کریں۔ ہر خرچ فوراً حساب میں پوسٹ ہوتا ہے۔'],
  figs: [{ img: 'expenses', cap: ['Expenses', 'اخراجات'], items: [['New expense — category, amount, paid from cash or bank.', 'New expense — زمرہ، رقم، کیش یا بینک سے ادائیگی۔'], ['Reverse — cancels a wrong expense; the history stays.', 'Reverse — غلط خرچ منسوخ؛ ریکارڈ باقی رہتا ہے۔']] }],
  more: [['Edit: change the category, amount, date, cash/bank or description of any expense. The expense number stays; the books are corrected automatically and the old entry is kept as history.', 'Edit: کسی بھی خرچ کی کیٹیگری، رقم، تاریخ، کیش/بینک یا تفصیل بدلیں۔ نمبر وہی رہتا ہے؛ حساب خود درست ہوتا ہے اور پرانا اندراج ریکارڈ کے طور پر محفوظ رہتا ہے۔']] },

{ id: 'acc', t: ['Accounts', 'اکاؤنٹس'], intro: ['Double-entry books. Everything you do in the software posts here automatically; entries are never erased, only reversed.', 'ڈبل انٹری حسابات۔ سافٹ ویئر میں جو کچھ ہوتا ہے خودبخود یہاں پوسٹ ہوتا ہے؛ اندراج مٹایا نہیں جاتا، صرف ریورس ہوتا ہے۔'],
  figs: [{ img: 'accounts-coa', cap: ['Chart of accounts and tabs', 'چارٹ آف اکاؤنٹس اور ٹیبز'], items: [
    ['Add bank account — name, number, bank and opening balance.', 'Add bank account — نام، نمبر، بینک اور اوپننگ بیلنس۔'],
    ['General ledger tab — every entry of one account.', 'General ledger — کسی ایک اکاؤنٹ کی تمام انٹریاں۔'],
    ['Bank Accounts group; each bank has its own account below.', 'Bank Accounts گروپ؛ ہر بینک کا الگ اکاؤنٹ نیچے ہے۔'],
    ['Other tabs: Cash book, Bank book, Day book, Trial balance, Vouchers, Journal entry.', 'دیگر ٹیبز: کیش بک، بینک بک، ڈے بک، ٹرائل بیلنس، واؤچر، جرنل انٹری۔'] ] },
  { img: 'bank-edit', cap: ['Edit bank account / opening balance', 'بینک اکاؤنٹ ایڈٹ / اوپننگ بیلنس'], items: [
    ['Account title.', 'اکاؤنٹ ٹائٹل۔'],
    ['Account number.', 'اکاؤنٹ نمبر۔'],
    ['Opening balance — can be changed even after payments were made; only the difference is posted.', 'Opening balance — ادائیگیوں کے بعد بھی بدلا جا سکتا ہے؛ صرف فرق پوسٹ ہوتا ہے۔'],
    ['Opening balance as of — date on or before the first payment.', 'Opening balance as of — پہلی ادائیگی سے پہلے یا اسی دن کی تاریخ۔'],
    ['Save.', 'Save — محفوظ کریں۔'] ] },
  { img: 'vouchers', cap: ['Vouchers', 'واؤچرز'], items: [
    ['Payment vouchers — money paid to suppliers. Edit, Reverse or Delete (with rules).', 'Payment vouchers — سپلائرز کو ادا کی گئی رقم۔ Edit، Reverse یا Delete (قواعد کے ساتھ)۔'],
    ['Receipt vouchers — money received from customers; same Edit / Reverse.', 'Receipt vouchers — کسٹمرز سے وصول رقم؛ وہی Edit / Reverse۔'] ] },
  { img: 'trial', cap: ['Trial balance', 'ٹرائل بیلنس'], items: [['Total debits must equal total credits — that proves the books are balanced.', 'کل ڈیبٹ اور کل کریڈٹ برابر ہوں تو حساب متوازن ہے۔']] }],
  more: [['Journal entry tab (manual entries): choose a date, write a description, pick the accounts and amounts so that Debit = Credit (example opening balance: Debit Cash in Hand 5,000, Credit Owner Capital 5,000). The button always shows; if something is missing it tells you exactly what. Every entry in the General ledger, Day book and Trial balance can be clicked: manual entries have Edit and Reverse, and entries made by a sale, purchase, voucher or expense have a button that opens that document for editing.', 'جرنل انٹری ٹیب (دستی اندراج): تاریخ، تفصیل، اکاؤنٹس اور رقم اس طرح لکھیں کہ ڈیبٹ = کریڈٹ ہو (اوپننگ بیلنس کی مثال: Cash in Hand ڈیبٹ 5,000 اور Owner Capital کریڈٹ 5,000)۔ بٹن ہمیشہ نظر آتا ہے؛ کچھ کم ہو تو صاف بتاتا ہے۔ جنرل لیجر، ڈے بک اور ٹرائل بیلنس کی ہر انٹری پر کلک ہو سکتا ہے: دستی انٹری میں Edit اور Reverse ہے، اور فروخت، خریداری، واؤچر یا خرچ سے بنی انٹری کا بٹن اسی دستاویز کو ایڈٹ کے لیے کھولتا ہے۔']] },

{ id: 'rep', t: ['Reports', 'رپورٹس'], intro: ['Sales, purchases, production, wastage, inventory valuation, low / defective stock, receivables, payables, profit & loss and balance sheet. Filter by date, product or customer, then preview, print or save as PDF / PNG.', 'فروخت، خریداری، پروڈکشن، ضیاع، انوینٹری ویلیو، کم / خراب اسٹاک، وصولیاں، ادائیگیاں، منافع و نقصان اور بیلنس شیٹ۔ تاریخ، پروڈکٹ یا کسٹمر سے فلٹر کریں، پھر پریویو، پرنٹ یا PDF / PNG محفوظ کریں۔'],
  figs: [{ img: 'reports', cap: ['Reports', 'رپورٹس'], items: [['Report list on the left — pick one.', 'بائیں طرف رپورٹ کی فہرست — ایک چنیں۔'], ['Preview.', 'Preview — پریویو۔'], ['PDF — save to share or print.', 'PDF — محفوظ کریں یا شیئر / پرنٹ کریں۔']] }] },
{ id: 'sup2', t: ['Support & WhatsApp', 'سپورٹ اور واٹس ایپ'], intro: ['Write to Digital Target from inside the software (needs internet; the rest of the ERP works offline). WhatsApp lets you send documents to customers.', 'سافٹ ویئر کے اندر سے ڈیجیٹل ٹارگٹ کو لکھیں (انٹرنیٹ چاہیے؛ باقی ERP آف لائن چلتا ہے)۔ واٹس ایپ سے کسٹمرز کو دستاویز بھیجی جا سکتی ہیں۔'],
  figs: [{ img: 'support', cap: ['Support', 'سپورٹ'], items: [['Type your message and press Send; replies appear here.', 'پیغام لکھ کر Send دبائیں؛ جواب یہیں آئے گا۔'], ['Phone numbers and emails to reach us directly.', 'براہِ راست رابطے کے فون نمبر اور ای میل۔']] }] },
{ id: 'set', t: ['Settings', 'سیٹنگز'], intro: ['Settings has twelve tabs. The most important ones are explained below.', 'سیٹنگز میں بارہ ٹیبز ہیں۔ اہم ترین نیچے سمجھائے گئے ہیں۔'],
  figs: [
  { img: 'set-appearance', plain: true, cap: ['Appearance', 'ظاہری شکل'], items: [['Choose the theme / dashboard style and the logo shown in the header.', 'تھیم / ڈیش بورڈ اسٹائل اور ہیڈر کا لوگو چنیں۔']] },
  { img: 'set-company', plain: true, cap: ['Company', 'کمپنی'], items: [['Logo, company name, tagline, phone, address, email, NTN and invoice language.', 'لوگو، کمپنی کا نام، ٹیگ لائن، فون، پتہ، ای میل، NTN اور انوائس کی زبان۔'], ['Backup reminder (days) and "Show warranty on invoices".', 'بیک اپ یاد دہانی (دن) اور "انوائس پر وارنٹی دکھائیں"۔']] },
  { img: 'set-users', plain: true, cap: ['Users & Roles', 'یوزرز اور رولز'], items: [['New user — name, role and password. Edit to change role, reset password or deactivate.', 'New user — نام، رول اور پاس ورڈ۔ Edit سے رول بدلیں، پاس ورڈ ری سیٹ کریں یا بند کریں۔'], ['Roles: Owner (everything), Manager, Accountant, Store Keeper, Sales — each sees only its own modules. "Permissions" shows or edits them.', 'رولز: Owner (سب کچھ)، Manager، Accountant، Store Keeper، Sales — ہر ایک صرف اپنے ماڈیول دیکھتا ہے۔ "Permissions" سے دیکھیں یا بدلیں۔']] },
  { img: 'set-backup', plain: true, cap: ['Backup & Restore', 'بیک اپ اور ریسٹور'], items: [['Back up now / Choose USB — keep a copy of all data away from the computer. Take one every day.', 'Back up now / Choose USB — تمام ڈیٹا کی کاپی کمپیوٹر سے باہر رکھیں۔ روزانہ ایک لیں۔'], ['Backup health (smart backup): before every automatic backup the software checks the data (the same checks as Data accuracy), writes the copy, opens it again to verify it is intact and complete, and only then saves it. It watches the data and refreshes today\'s backup whenever something changed. The panel shows the last verified backup, whether changes are unsaved, any problems found, and a history.', 'Backup health (اسمارٹ بیک اپ): ہر خودکار بیک اپ سے پہلے سافٹ ویئر ڈیٹا چیک کرتا ہے (وہی جانچیں جو Data accuracy میں ہیں)، کاپی بناتا ہے، اسے دوبارہ کھول کر دیکھتا ہے کہ مکمل اور درست ہے، پھر محفوظ کرتا ہے۔ ڈیٹا بدلنے پر آج کا بیک اپ خود تازہ ہوتا رہتا ہے۔ پینل میں آخری تصدیق شدہ بیک اپ، غیر محفوظ تبدیلیاں، ملنے والے مسائل اور تاریخچہ نظر آتا ہے۔'], ['Export JSON — readable copy of the data; Restore from JSON brings it back.', 'Export JSON — ڈیٹا کی پڑھنے کے قابل کاپی؛ Restore from JSON سے واپس لائیں۔'], ['Restore from backup — replaces current data; a safety copy of today is saved first.', 'Restore from backup — موجودہ ڈیٹا بدل دیتا ہے؛ پہلے آج کی حفاظتی کاپی بن جاتی ہے۔']] },
  { img: 'set-closing', plain: true, cap: ['Closing', 'کلوزنگ'], items: [['Close the day, week or month: the figures (sales, purchases, expenses, profit, cash, receivables, payables) are saved permanently.', 'دن، ہفتہ یا مہینہ بند کریں: اعداد (فروخت، خریداری، اخراجات، منافع، کیش، وصولیاں، ادائیگیاں) ہمیشہ کے لیے محفوظ۔']] },
  { img: 'set-data', plain: true, cap: ['Data & Reset', 'ڈیٹا اور ری سیٹ'], items: [['Load demo data to practise. Clear sales only / all transactions / Reset everything remove data — a backup is made first. Use only before starting real work.', 'مشق کے لیے ڈیمو ڈیٹا۔ Clear sales / all transactions / Reset everything ڈیٹا ہٹاتے ہیں — پہلے بیک اپ بنتا ہے۔ صرف حقیقی کام شروع کرنے سے پہلے استعمال کریں۔']] },
  { img: 'set-health', plain: true, cap: ['Data accuracy', 'ڈیٹا کی درستگی'], items: [['Runs 13 checks across sales, purchases, production, stock, payments and books (books balance, stock equals ledger, no negative stock, inventory value, party balances, invoice status …).', '13 جانچیں چلتی ہیں: فروخت، خریداری، پروڈکشن، اسٹاک، ادائیگیاں اور حسابات۔'], ['If something is off, the document number is shown. "Fix automatically" repairs safe items (stock figures, average cost, invoice status, leftover reversal rows) and tells you what changed. Run it after a backup restore or whenever figures look odd.', 'کچھ غلط ہو تو دستاویز نمبر دکھایا جاتا ہے۔ "Fix automatically" محفوظ چیزیں ٹھیک کرتا ہے اور بتاتا ہے کیا بدلا۔ بیک اپ ریسٹور کے بعد یا اعداد عجیب لگنے پر چلائیں۔']] },
  { img: 'set-audit', plain: true, cap: ['Audit log', 'آڈٹ لاگ'], items: [['Who did what and when (logins, sales, purchases, edits). Search by user or action and filter by date.', 'کس نے کیا اور کب (لاگ اِن، فروخت، خریداری، ایڈٹ)۔ یوزر یا ایکشن سے تلاش اور تاریخ سے فلٹر۔']] },
  { img: 'set-about', plain: true, cap: ['User Guide & Support / About', 'یوزر گائیڈ اور اباؤٹ'], items: [['User guide in English and Urdu, quick 4-digit PIN setup, change your own password.', 'انگریزی اور اردو گائیڈ، 4 ہندسوں کا PIN، اپنا پاس ورڈ بدلیں۔'], ['"Share this computer\'s location" — optional; only the place of the computer is sent to Digital Target for support and licensing, never business data.', '"Share this computer\'s location" — اختیاری؛ صرف کمپیوٹر کی جگہ بھیجی جاتی ہے، کاروباری ڈیٹا کبھی نہیں۔']] } ] },
];
export const RULES = [
  ['Reverse vs Delete', 'ریورس بمقابلہ ڈیلیٹ', ['Reverse cancels a document properly: stock and accounts go back, history stays visible. Prefer it.', 'Delete removes a document completely, but is refused when it would break other records: already reversed documents, edited purchases or sales, or when later stock movements of the same items exist.', 'Edit (purchases, vouchers, bank accounts) is the right fix for a typing mistake — no need to delete.'], ['Reverse دستاویز کو درست طریقے سے منسوخ کرتا ہے: اسٹاک اور حساب واپس، ریکارڈ نظر آتا رہتا ہے۔ اسے ترجیح دیں۔', 'Delete دستاویز مکمل ہٹا دیتا ہے، مگر جہاں دوسرے ریکارڈ بگڑیں وہاں انکار کر دیتا ہے: پہلے سے ریورس شدہ، ایڈٹ شدہ خریداری، یا بعد میں اسی آئٹم کی حرکت موجود ہو۔', 'ٹائپنگ کی غلطی کے لیے Edit (خریداری، واؤچر، بینک اکاؤنٹ) بہترین ہے — ڈیلیٹ کی ضرورت نہیں۔']],
  ['Daily routine', 'روزانہ کا معمول', ['Morning: sign in, check the dashboard.', 'During the day: purchases, production, sales, payments and receipts.', 'Evening: Closing → close the day, take a Backup to USB.', 'Weekly: Settings → Data accuracy should show all checks passed.'], ['صبح: لاگ اِن کریں اور ڈیش بورڈ دیکھیں۔', 'دن میں: خریداری، پروڈکشن، فروخت، ادائیگیاں اور وصولیاں۔', 'شام: Closing میں دن بند کریں اور USB پر بیک اپ لیں۔', 'ہفتہ وار: Settings → Data accuracy میں تمام جانچیں پاس ہونی چاہئیں۔']],
];
