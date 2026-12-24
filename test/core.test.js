import test from 'node:test'; import assert from 'node:assert'; import * as C from '../js/core.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const base = () => ({ settings: { labor: '300', over: '10', target: '60', vat: '15', tax: '25', est: true }, ingredient: [{ id: 'f', price: '200', qty: '10', unit: 'kg', al: { gluten: 1 } }], packaging: [{ id: 'b', price: '100', qty: '100' }], product: [{ id: 'p', name: 'Bread', sell: '115', yield: '10', min: '60', items: [{ ref: 'f', qty: '5000' }], packs: [{ ref: 'b', qty: '1' }] }, { id: 'm', name: 'Manual', sell: '50', mat: '10,5', full: '20' }], event: [], order: [], sale: [], pay: [], move: [], done: [], money: [], asset: [], log: [], clean: [] });
test('cost of one piece', () => { const D = base(), c = C.productCost(D.product[0], D); near(c.ing, 100); near(c.pack, 10); near(c.labour, 300); near(c.batch, 451); near(c.full, 45.1); near(c.mat, 11); near(c.net, 100); near(c.margin, 54.9); near(c.suggest, 45.1 / .4 * 1.15); near(C.productCost(D.product[1], D).mat, 10.5) });
test('order, counter and day result', () => {
  const D = base(); D.event = [{ id: 'e', date: '2026-12-10', extra: [{ kr: '50' }], plan: { p: '6' } }]; D.order = [{ id: 'o', ev: 'e', paid: true, items: [{ ref: 'p', qty: '2', kr: '115' }], adjs: [{ t: 'discount', kr: '30' }] }, { id: 'o2', ev: 'e', items: [{ ref: 'p', qty: '1', kr: '100' }] }]; D.sale = [{ ev: 'e', ref: 'p', q: 3, un: 1, kr: '115' }, { ev: 'e', ref: 'p', q: 1, un: 0, kr: '115' }];
  const r = C.eventResult(D.event[0], D); near(r.gross, 200 + 100 + 460); near(r.paid, 200 + 460); near(r.net, 760 / 1.15); near(r.mat, 77); near(r.waste, 11); near(r.result, 760 / 1.15 - 7 * 45.1 - 50 - 11);
  assert.equal(C.eventNeed(D.event[0], D).p, 9); // 3 ordered + 6 planned (only 4 sold so far)
  D.money = [{ date: '2026-12-01', t: 'out', c: 'ingredients', a: '100' }, { date: '2026-12-02', t: 'in', a: '1000' }]; D.asset = [{ cost: '1200', yrs: '1', from: '2026-12' }];
  const m = C.month(D, '2026-12'); near(m.income, 760 / 1.15 + 1000); near(m.costs, 77 + 11 + 50 + 100); near(m.dep, 100); near(m.own, m.profit * .75); assert.ok(m.double); near(C.month(D, '2027-12').dep, 0); near(C.month(D, '2027-11').dep, 100); near(C.month(D, '2026-11').dep, 0);
});
test('stock covers the first day first, unsold goods stay in stock', () => {
  const D = base(); D.move = [{ ref: 'p', qty: '12', date: '2026-12-01', t: 'in' }, { ref: 'p', qty: '1', date: '2026-12-02', t: 'out' }];
  D.event = [{ id: 'a', date: '2026-12-05' }, { id: 'b', date: '2026-12-20', plan: { p: '6' } }, { id: 'c', date: '2026-12-22', plan: { p: '5' } }, { id: 'z', date: '2026-11-20' }]; D.sale = [{ ev: 'a', ref: 'p', q: 3, un: 4, kr: '1' }, { ev: 'z', ref: 'p', q: 9, kr: '1' }];
  const s = C.stock(D, '2026-12-20').p; assert.deepEqual([s.left, s.booked, s.free], [8, 11, -3]);
  const P = C.production(D, '2026-12-20'); assert.deepEqual(P.map(d => [d.list[0].from, d.list[0].make]), [[6, 0], [2, 3]]); near(C.shopping(D, '2026-12-20').ing[0].q, 1500);
});
test('food safety limits', () => { assert.ok(C.tempOk('chill', '4')); assert.ok(!C.tempOk('chill', '4,1')); assert.equal(C.readTemp('freeze', '18'), -18); assert.ok(C.tempOk('freeze', '−19')); assert.ok(!C.tempOk('freeze', '12')); assert.ok(C.coolOk({ v1: '8', h0: '23:10', h1: '01:00' })); assert.ok(!C.coolOk({ v1: '8', h0: '10:00', h1: '12:01' })); assert.ok(!C.coolOk({ v1: '', h0: '10:00', h1: '11:00' })) });
test('dates', () => { assert.equal(C.monday('2026-12-20'), '2026-12-14'); assert.equal(C.addMonths('2026-12', 1), '2027-01'); assert.equal(C.addDays('2026-12-31', 1), '2027-01-01') });
test('the original gestionale backup comes in with the same totals', () => {
  const B = { ver: 1, cfg: { labor: '250', over: '10', target: '60', est: true }, ing: [{ id: 'i', name: 'Farina', price: '20', qty: '1', unit: 'kg' }], pack: [], rec: [{ id: 'r', name: 'Pane', yield: '2', sell: '60', items: [{ ref: 'i', qty: '1000' }], packs: [], laborMin: '6', mb: '', mc: '' }], ev: [{ id: 'e', ring: 'REKO', date: '2026-12-01', orders: [{ id: 'o', name: 'Anna', paid: true, items: [{ ref: 'r', qty: '2' }], adj: [{ t: 'sconto', kr: '10' }, { t: 'cpiu', kr: '5' }] }, { id: 'b', banco: true, paid: true, items: [{ ref: 'r', qty: '3' }] }], extra: [{ t: 'cpiu', kr: '40' }], unsold: [{ ref: 'r', qty: '1' }] }], stock: [], m: { '2026-12': { inc: [{ d: 'x', a: '100' }], exp: [{ d: 'y', c: 'Affitto', a: '30' }] } }, assets: [], ik: { app: [{ id: 'a', n: 'Frigo', k: 'kjol' }], temp: [{ id: 't', d: '2026-12-01', t: '08:00', a: 'a', v: '3', ok: true }], alg: { r: { notter: 1 } } } };
  const x = C.fromGestionale(B), D = Object.assign(base(), { ingredient: [], packaging: [], product: [] }); D.settings = x.settings; x.records.forEach(r => (D[r.kind] ||= []).push({ ...r.data, id: r.id }));
  const e = C.eventResult(D.event[0], D); near(e.gross, 110 + 180); near(e.extra, 45); near(e.result, 290 - 5 * (20 + 25) * 1.1 / 2 - 45 - 10); assert.equal(C.counter(D.event[0], D).r.un, 1); assert.equal(D.money.length, 2); assert.equal(D.log[0].un, 'Frigo'); assert.deepEqual(D.product[0].al, { nuts: 1 });
});

test('costs of past dates are locked, future ones follow the recipe', () => {
  const D = base(); D.event = [{ id: 'a', date: '2026-12-05' }, { id: 'b', date: '2026-12-30' }]; D.order = ['a', 'b'].map(ev => ({ ev, items: [{ ref: 'p', qty: '1', kr: '115' }] }));
  const L = C.lockCosts(D, '2026-12-20'); assert.deepEqual(L.map(x => x.id), ['a']); D.event[0].costs = L[0].costs; D.ingredient[0].price = '400';
  near(C.eventResult(D.event[0], D).mat, 11); near(C.eventResult(D.event[1], D).mat, 21); assert.equal(C.lockCosts(D, '2026-12-20').length, 0);
});
test('hours, fees, loan and cash', () => {
  const D = base(); D.settings.fee = '2'; D.event = [{ id: 'a', date: '2026-12-05', hours: '3' }]; D.order = [{ ev: 'a', paid: true, items: [{ ref: 'p', qty: '10', kr: '115' }] }];
  const r = C.eventResult(D.event[0], D); near(r.fee, 23); near(r.hours, 4); near(r.perHour, (1000 - 110 - 23) / 4);
  D.money = [{ date: '2026-12-01', t: 'out', c: 'loan', a: '200' }]; D.asset = [{ cost: '2400', yrs: '2', from: '2026-12' }]; let m = C.month(D, '2026-12'); near(m.profit, 1000 - 133 - 100); near(m.cash, m.own + 100 - 200 - 2400); near(m.fee, 23);
  D.pay = [{ date: '2026-12-05', a: 1150, f: 20 }]; m = C.month(D, '2026-12'); near(m.fee, 20); assert.ok(m.feeReal); const d = C.payDays(D, '2026-12', '2026-12-31')[0]; near(d.got, d.sold);
  const A = C.analysis(D, '2026-12-01', '9999', '2026-12-31'); near(A.products[0].contrib, 867); near(A.places[0].perHour, 867 / 4);
});
test('Vipps report: English and Norwegian, refunds, payouts, duplicates', () => {
  const en = 'Sales unit,MSN/Vipps number,Country,Payment solution,Time,Booking date,Type,Amount,Balance,Fee,Net amount,Currency,Customer name,PSP reference\nEr Mel,1,NO,VN,2026-12-19 11:02:03,2026-12-20,Capture,"1,180.50",0,20.66,x,NOK,"Ola, N",77\nEr Mel,1,NO,VN,2026-12-19 12:00:00,2026-12-20,Refund,80.00,0,0,x,NOK,,78\nEr Mel,1,NO,VN,2026-12-20 01:00:00,2026-12-20,Scheduled payout,-1000,0,0,x,NOK,,79\n';
  const r = C.fromVipps(en); assert.deepEqual(r.rows.map(x => [x.date, x.a, x.f]), [['2026-12-19', 1180.5, 20.66], ['2026-12-19', -80, 0]]); assert.deepEqual(r.skipped, { 'Scheduled payout': 1 }); assert.ok(!JSON.stringify(r).includes('Ola'));
  const no = C.fromVipps('\ufeffSalgsdato;Transaksjons-ID;Beløp;Gebyr\r\n19.12.2026;5;1 180,50;20,66\r\n19.12.2026;5;1 180,50;20,66\r\n'); assert.deepEqual(no.rows.map(x => x.a), [1180.5, 1180.5]); assert.notEqual(no.rows[0].id, no.rows[1].id); assert.throws(() => C.fromVipps('a;b\n1;2'));
});
test('any colours stay readable', async () => {
  const T = await import('../js/theme.js'), two = v => /light-dark\((#\w+),(#\w+)\)/.exec(v).slice(1);
  for (const main of ['#ffff00', '#ffffff', '#000000', '#1746c7', '#888888', '#ff66aa', '#b8322a']) for (const bg of ['#ffffff', '#f5efe4', '#000000', '#ffee00']) for (const accent of ['#ffc93c', '#000000', '#ffffff']) { const k = T.tokens({ main, bg, accent }); for (const i of [0, 1]) for (const [a, b] of [['--ink', '--bg'], ['--ink', '--soft'], ['--mute', '--soft'], ['--blue', '--soft'], ['--on', '--blue'], ['--ink', '--sunbg']]) { const c = T.contrast(two(k[a])[i], two(k[b])[i]); assert.ok(c >= 4.4, `${a} on ${b} ${main} ${bg} ${accent} theme ${i}: ${c}`) } assert.ok(T.contrast(k['--hd'], k['--awn']) >= 4.4 && T.contrast(k['--hd2'], k['--awn']) >= 4.4 && T.contrast(k['--suni'], k['--sun']) >= 4.4, main) }
});

test('tax and VAT start on a date, and a loan is taken out after tax', () => {
  const D = { settings: { vat: '15', vatFrom: '2027-01-10', tax: '25', taxFrom: '2027-01', est: false }, ingredient: [], packaging: [], sale: [], move: [], pay: [], money: [], done: [], todo: [], product: [{ id: 'p', sell: '100', mat: '20', full: '20' }],
    event: ['2026-12-12', '2027-01-09', '2027-01-10'].map((date, i) => ({ id: 'e' + i, date })), order: [0, 1, 2].map(i => ({ id: 'o' + i, ev: 'e' + i, items: [{ ref: 'p', qty: '100', kr: '115' }] })), asset: [{ cost: '150000', yrs: '2,5', from: '2026-10', loan: true }] };
  const dec = C.month(D, '2026-12'), jan = C.month(D, '2027-01');
  near(dec.vat, 0); near(dec.tax, 0); near(dec.debt, 5000); near(dec.own, 11500 - 5000);
  near(jan.income, 11500 + 10000); near(jan.vat, 1500); near(jan.profit, 21500); near(jan.tax, 5375); near(jan.own, 21500 - 5375 - 5000); near(jan.cash, jan.own); assert.equal(jan.taxPct, 25);
  near(C.month(D, '2029-03').debt, 5000); near(C.month(D, '2029-04').debt, 0);
  D.settings = { vat: '15', tax: '25', est: false }; near(C.month(D, '2026-12').income, 10000); near(C.month(D, '2026-12').tax, 2500);
});
