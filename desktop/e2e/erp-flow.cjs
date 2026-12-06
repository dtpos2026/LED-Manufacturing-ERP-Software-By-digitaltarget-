// Run: node scripts/dev-bridge.mjs (after npm run build:electron) + VITE_BRIDGE_URL=http://localhost:5174 npx vite, then node e2e/erp-flow.cjs (needs playwright). Uses a fresh in-memory DB.
const { chromium } = require('playwright');
const api = async (channel, payload) => (await (await fetch('http://localhost:5174', { method: 'POST', body: JSON.stringify({ channel, payload }) })).json());
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL:', m)); if (c) console.log('ok  :', m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('http://localhost:5173/'); await p.waitForSelector('text=Create owner account');
  // setup validation
  await p.fill('input[autocomplete=username]', 'owner'); await p.getByLabel('Full name').fill('Test Owner'); await p.locator('input[type=password]').nth(0).fill('short'); await p.locator('input[type=password]').nth(1).fill('short');
  await p.click('text=Create owner account'); await p.waitForSelector('text=at least 8');  ok(true, 'weak password rejected with message');
  await p.locator('input[type=password]').nth(0).fill('StrongPass1'); await p.locator('input[type=password]').nth(1).fill('StrongPass1'); await p.click('text=Create owner account');
  await p.waitForSelector('text=Dashboard', { timeout: 8000 }); ok(true, 'owner created and signed in');
  await p.screenshot({ path: 'e2e-dashboard.png' });
  // supplier via UI
  await p.goto('http://localhost:5173/#/suppliers'); await p.click('text=New supplier'); await p.locator('.modal-back input').first().fill('Chip House'); await p.locator('.modal-back input[type=number]').fill('5000'); await p.click('.modal-back >> text=Save'); await p.waitForSelector('td >> text=Chip House'); ok(await p.locator('td >> text=5,000.00').count() > 0, 'supplier with opening balance appears');
  // master data via API
  const chip = (await api('items:save', { name: 'LED Chip', itemType: 'RAW', unit: 'pcs', minStock: 100 })).data, box = (await api('items:save', { name: 'Box', itemType: 'MISC' })).data;
  const bulb = (await api('items:save', { name: 'LED Bulb 9W', itemType: 'FINISHED', product: { wattage: 9, warrantyMonths: 12, defaultSalePrice: 45000 } })).data;
  await api('bom:save', { productId: bulb, labourCost: 500, overheadCost: 200, lines: [{ itemId: chip, qty: 9 }, { itemId: box, qty: 1 }] });
  await api('customers:save', { name: 'Bright Traders', city: 'Lahore' });
  // purchase through the UI
  await p.goto('http://localhost:5173/#/purchases'); await p.click('text=New purchase');
  const m = p.locator('.modal-back'); await m.locator('select').nth(0).selectOption({ label: 'Chip House' });
  await m.locator('tbody select').nth(0).selectOption({ label: 'LED Chip (pcs)' }); await m.locator('tbody input[type=number]').nth(0).fill('2000'); await m.locator('tbody input[type=number]').nth(1).fill('10');
  await m.locator('text=Add line').click(); await m.locator('tbody select').nth(1).selectOption({ label: 'Box (pcs)' }); await m.locator('tbody input[type=number]').nth(2).fill('300'); await m.locator('tbody input[type=number]').nth(3).fill('15');
  await m.locator('text=Freight / carriage').locator('..').locator('input').fill('500');
  await p.screenshot({ path: 'e2e-purchase-form.png' }); await m.locator('text=Save purchase').click(); await p.waitForSelector('text=PI-00001'); ok(true, 'purchase saved via UI');
  // production through UI
  await p.goto('http://localhost:5173/#/production'); await p.click('text=New production run'); const pm = p.locator('.modal-back');
  await pm.locator('select').first().selectOption({ label: 'LED Bulb 9W' }); await pm.locator('input[type=number]').first().fill('100'); await pm.locator('text=Materials (BOM v1)').first().waitFor();
  await p.screenshot({ path: 'e2e-production-form.png' });
  const dis = await pm.locator('text=Start production').isEnabled(); ok(dis, 'production enabled with enough stock');
  await pm.locator('input[type=number]').first().fill('1000'); await pm.locator('text=short').first().waitFor(); ok(!(await pm.locator('text=Start production').isEnabled()), 'production blocked when material is short');
  await pm.locator('input[type=number]').first().fill('100'); await pm.locator('text=Materials (BOM v1)').first().waitFor(); await pm.locator('text=Start production').click(); await p.waitForSelector('text=PO-00001'); ok(true, 'production run saved');
  // sale through UI
  await p.goto('http://localhost:5173/#/sales'); await p.click('text=New invoice'); const sm = p.locator('.modal-back');
  await sm.locator('select').first().selectOption({ label: 'Bright Traders' }); await sm.locator('tbody select').first().selectOption({ index: 1 }); await sm.locator('tbody input[type=number]').nth(0).fill('40'); await p.waitForTimeout(400);
  await sm.locator('text=Received now').locator('..').locator('input').fill('10000'); await p.screenshot({ path: 'e2e-sale-form.png' }); await sm.locator('text=Create invoice').click();
  await p.waitForSelector('text=SALES INVOICE'); await p.waitForTimeout(700); ok(await p.locator('text=Terms & Conditions').count() > 0, 'invoice shows terms'); ok(await p.locator('text=Prices: All items').count() > 0, 'English T&C printed'); await p.screenshot({ path: 'e2e-invoice.png' });
  // reversal needs reason
  await p.click('text=Reverse invoice'); await p.waitForTimeout(500); ok(await p.locator('.modal-back button:has-text("Reverse")').last().isDisabled(), 'reverse disabled without reason'); await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  // every page loads without error
  for (const [route, text] of [['/', 'Dashboard'], ['/suppliers', 'Suppliers'], ['/customers', 'Customers'], ['/raw-materials', 'Raw Materials'], ['/products', 'Products'], ['/warehouses', 'Warehouses'], ['/purchases', 'Purchases'], ['/production', 'Production'], ['/sales', 'Sales'], ['/sales-return', 'Sales Returns'], ['/warranty', 'Warranty'], ['/accounts', 'Accounts'], ['/expenses', 'Expenses'], ['/reports', 'Reports'], ['/settings', 'Settings']]) {
    await p.goto('http://localhost:5173/#' + route); await p.waitForTimeout(500); ok(await p.locator('h1').first().textContent().then((t) => t.includes(text.split(' ')[0])), `page ${route} renders`);
    await p.screenshot({ path: `e2e${route.replace(/\//g, '-') || '-home'}.png` });
  }
  // accounting figures via API
  // --- POS counter, support, WhatsApp, branding and audit clear ---
  await api('settings:saveCompany', { name: 'Noor LED Works', reminderDays: 7, footerLang: 'both', logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' });
  ok((await api('settings:get')).data.logo?.startsWith('data:image/png'), 'company logo stored');
  await p.goto('http://localhost:5173/#/pos'); await p.waitForSelector('text=POS Counter');
  await p.locator('input[placeholder^="Scan barcode"]').fill('LED Bulb'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  await p.screenshot({ path: 'e2e-pos.png' }); const pay = p.locator('button:has-text("Complete sale")'); ok(await pay.count() > 0, 'POS shows complete-sale button');
  if (await pay.isEnabled()) { await pay.click(); await p.waitForTimeout(1500); await p.screenshot({ path: 'e2e-pos-receipt.png' }); ok(await p.locator('.modal-back').count() > 0, 'POS sale completed and receipt shown'); await p.keyboard.press('Escape'); }
  const sales = (await api('sales:list', {})).data; ok(Array.isArray(sales) && sales.length >= 1, 'sales exist after POS');
  for (const [route, text] of [['/support', 'Support'], ['/whatsapp', 'WhatsApp'], ['/pos', 'POS Counter']]) { await p.goto('http://localhost:5173/#' + route); await p.waitForTimeout(400); ok(await p.locator('h1').first().textContent().then((t) => t.includes(text.split(' ')[0])), `page ${route} renders`); }
  const before = (await api('audit:list', {})).data.length; ok(before > 5, 'audit has entries');
  ok((await api('audit:clear', {})).ok === false, 'audit clear needs a reason');
  const cleared = await api('audit:clear', { reason: 'e2e test' }); ok(cleared.ok, 'owner can clear audit history');
  const after = (await api('audit:list', {})).data; ok(after.length === 1 && after[0].action === 'audit.cleared', 'clearing is itself recorded');
  const tb = (await api('reports:trialBalance', {})).data; ok(tb.balanced, 'trial balance balanced after UI flow');
  const bs = (await api('reports:balanceSheet', {})).data; ok(bs.balanced, 'balance sheet balanced');
  const wh = (await api('warehouses:list')).data; console.log(JSON.stringify(wh.map((w) => [w.code, w.qty, w.value])));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
