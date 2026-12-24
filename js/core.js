// Pure calculations. No screen, no network: everything here is covered by test/core.test.js
export const n = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0 };
export const sum = a => a.reduce((t, x) => t + x, 0);
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
const pad = x => String(x).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => iso(new Date());
export const addDays = (s, k) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + k); return iso(d) };
export const monday = s => addDays(s, -((new Date(s + 'T12:00').getDay() + 6) % 7));
export const addMonths = (m, k) => { const [y, q] = m.split('-').map(Number), d = new Date(y, q - 1 + k, 1); return iso(d).slice(0, 7) };

export const UNIT = { g: 1, kg: 1000, ml: 1, l: 1000, pcs: 1 };
export const baseUnit = u => ({ kg: 'g', l: 'ml' }[u] || u || 'g');
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'];
// Words that usually mean an allergen. Only used to remind the user; it never ticks anything by itself.
const HINT = [[/hvete|spelt|rug|emmer|bygg|havre|mel\b|semule|wheat|rye|barley|oat|flour|pasta|farina/i, 'gluten'], [/melk|smør|\bost|fløte|rømme|yoghurt|milk|butter|cheese|cream|ricotta|mozzarella|pecorino|parmesan/i, 'milk'], [/\begg/i, 'eggs'], [/nøtt|mandel|cashew|pistasj|\bnut|almond|pistachio|hazel|walnut/i, 'nuts'], [/peanøtt|peanut/i, 'peanuts'], [/soya|\bsoy/i, 'soy'], [/sesam/i, 'sesame'], [/sennep|mustard/i, 'mustard'], [/selleri|celer/i, 'celery'], [/\bfisk|\blaks|torsk|ansjos|\bfish|salmon|anchov/i, 'fish'], [/reke|krabbe|hummer|shrimp|prawn|crab/i, 'crustaceans'], [/lupin/i, 'lupin'], [/blåskjell|muslin|mussel|oyster|squid/i, 'molluscs']];
export const allergenHints = name => HINT.filter(([r]) => r.test(name || '')).map(([, a]) => a);

const byId = (L, id) => L.find(x => x.id === id);
export const ingredientCost = i => n(i.qty) > 0 ? n(i.price) / (n(i.qty) * (UNIT[i.unit] || 1)) : 0;
export const packCost = p => n(p.qty) > 0 ? n(p.price) / n(p.qty) : 0;
// VAT and tax can start on a date, so months before it keep the result they had.
export const vatRate = (S, day = today()) => S.vatFrom && day < S.vatFrom ? 0 : n(S.vat);
export const taxRate = (S, m) => S.taxFrom && m < S.taxFrom ? 0 : n(S.tax);
const exVat = (v, S, day) => v / (1 + vatRate(S, day) / 100);

// Cost and margin of one piece. A product without a recipe uses the costs typed by hand.
export function productCost(p, D) {
  const S = D.settings, y = n(p.yield) > 0 ? n(p.yield) : 1, recipe = (p.items || []).some(t => t.ref);
  const ing = sum((p.items || []).map(t => { const i = byId(D.ingredient, t.ref); return i ? ingredientCost(i) * n(t.qty) : 0 }));
  const pack = sum((p.packs || []).map(t => { const i = byId(D.packaging, t.ref); return i ? packCost(i) * n(t.qty) : 0 })) * y;
  const labour = n(p.min) / 60 * n(S.labor), over = (ing + pack + labour) * n(S.over) / 100;
  const mat = recipe ? (ing + pack) / y : n(p.mat), full = recipe ? (ing + pack + labour + over) / y : Math.max(n(p.full), n(p.mat));
  const net = exVat(n(p.sell), S), tg = n(S.target);
  return { recipe, y, ing, pack, labour, over, batch: ing + pack + labour + over, mat, full, net, margin: net - full, pct: net > 0 ? (net - full) / net * 100 : 0, matPct: net > 0 ? mat / net * 100 : 0, suggest: tg < 100 ? full / (1 - tg / 100) * (1 + vatRate(S) / 100) : 0 };
}
export function productAllergens(p, D) {
  const auto = {};
  (p.items || []).forEach(t => { const i = byId(D.ingredient, t.ref); if (i) ALLERGENS.forEach(a => { if (i.al && i.al[a]) auto[a] = 1 }) });
  return { auto, all: ALLERGENS.filter(a => auto[a] || (p.al && p.al[a])) };
}

// Changes on a single order, as in the original gestionale: two change my costs, two change what the customer pays.
export const ADJ = ['costUp', 'costDown', 'discount', 'surcharge'];
const adj = (o, up, down) => sum((o.adjs || []).map(a => a.t === up ? Math.abs(n(a.kr)) : a.t === down ? -Math.abs(n(a.kr)) : 0));
export const orderTotal = o => sum((o.items || []).map(i => n(i.qty) * n(i.kr))) + adj(o, 'surcharge', 'discount');
export const orderCost = o => adj(o, 'costUp', 'costDown');
// Costs per piece for one date. Once a date has passed its costs are locked, so later price changes never rewrite old results.
export function unitCost(e, p, D) {
  const k = (e.costs || {})[p.id]; if (k) return k;
  const c = productCost(p, D); return { mat: c.mat, full: c.full, min: n(p.min) / c.y };
}
export function lockCosts(D, day = today()) {
  const out = [];
  D.event.forEach(e => {
    if (!e.date || e.date >= day) return; const have = e.costs || {}, add = {}, refs = new Set([...eventResult(e, D).by.map(b => b.ref), ...Object.keys(counter(e, D))]);
    refs.forEach(r => { const p = byId(D.product, r); if (!p || have[r]) return; const c = unitCost(e, p, D); if (c.full > 0) add[r] = c });
    if (Object.keys(add).length) out.push({ id: e.id, costs: { ...have, ...add } });
  }); return out;
}
export const eventOrders = (e, D) => D.order.filter(o => o.ev === e.id);
export function counter(e, D) {
  const by = {};
  D.sale.filter(s => s.ev === e.id).forEach(s => { const b = by[s.ref] || (by[s.ref] = { q: 0, un: 0, kr: 0 }); b.q += n(s.q); b.un += n(s.un); b.kr += n(s.q) * n(s.kr) });
  return by;
}
export function eventResult(e, D) {
  const by = {}, S = D.settings; let gross = 0, paid = 0;
  const add = (ref, q, kr) => { const b = by[ref] || (by[ref] = { ref, q: 0, kr: 0, un: 0, mat: 0, full: 0, min: 0, waste: 0 }); b.q += q; b.kr += kr; return b };
  const orders = eventOrders(e, D);
  orders.forEach(o => { const t = orderTotal(o); gross += t; if (o.paid) paid += t; (o.items || []).forEach(i => { if (i.ref) add(i.ref, n(i.qty), n(i.qty) * n(i.kr)) }) });
  const K = counter(e, D); let desk = 0;
  Object.keys(K).forEach(ref => { if (!K[ref].q && !K[ref].un) return; desk += K[ref].kr; add(ref, K[ref].q, K[ref].kr).un += K[ref].un });
  gross += desk; paid += desk;
  Object.values(by).forEach(b => {
    const p = byId(D.product, b.ref); if (!p) return; const c = unitCost(e, p, D); b.mat = c.mat * b.q; b.full = c.full * b.q; b.min = n(c.min) * b.q;
    // Left-over goods cost money unless they went back into a stock that is being counted.
    if (b.un && !D.move.some(m => m.ref === b.ref && m.date && m.date <= e.date)) { b.waste = c.mat * b.un; b.min += n(c.min) * b.un }
  });
  const L = Object.values(by), T = k => sum(L.map(b => b[k])), mat = T('mat'), waste = T('waste'), fee = gross * n(S.fee) / 100;
  const extra = sum((e.extra || []).map(x => n(x.kr))) + sum(orders.map(orderCost)), net = exVat(gross, S, e.date || undefined), work = T('full') - mat, hours = T('min') / 60 + n(e.hours);
  const contrib = net - mat - waste - fee - extra;
  return { by: L, gross, paid, desk, net, vat: gross - net, mat, waste, fee, extra, work, contrib, result: contrib - work, hours, stall: n(e.hours), perHour: hours > 0 ? contrib / hours : null };
}

// Pieces needed for one event: orders plus what is planned for (or already sold at) the counter.
export function eventNeed(e, D) {
  const need = {}, C = counter(e, D);
  eventOrders(e, D).forEach(o => (o.items || []).forEach(i => { if (i.ref) need[i.ref] = (need[i.ref] || 0) + n(i.qty) }));
  new Set([...Object.keys(e.plan || {}), ...Object.keys(C)]).forEach(ref => { const q = Math.max(n((e.plan || {})[ref]), C[ref] ? C[ref].q : 0); if (q > 0) need[ref] = (need[ref] || 0) + q });
  return need;
}
// Finished goods. Sales are subtracted from the day of the first stock entry of each product.
export function stock(D, day = today()) {
  const out = {};
  D.move.forEach(m => { if (!m.ref || !m.date) return; const o = out[m.ref] || (out[m.ref] = { ref: m.ref, from: m.date, in: 0, out: 0, sold: 0, booked: 0 }); if (m.date < o.from) o.from = m.date; if (m.t === 'out') o.out += n(m.qty); else o.in += n(m.qty) });
  D.event.forEach(e => {
    if (!e.date) return;
    if (e.date >= day) { const need = eventNeed(e, D); Object.keys(need).forEach(r => { if (out[r] && e.date >= out[r].from) out[r].booked += need[r] }) }
    else eventResult(e, D).by.forEach(b => { if (out[b.ref] && e.date >= out[b.ref].from) out[b.ref].sold += b.q });
  });
  Object.values(out).forEach(o => { o.left = o.in - o.out - o.sold; o.free = o.left - o.booked });
  return out;
}
// What to make, day by day. Stock covers the earliest day first.
export function production(D, day = today()) {
  const have = {}, st = stock(D, day), days = {};
  Object.values(st).forEach(s => have[s.ref] = Math.max(0, s.left));
  D.event.filter(e => e.date && e.date >= day).sort((a, b) => a.date.localeCompare(b.date)).forEach(e => { const d = days[e.date] || (days[e.date] = { date: e.date, events: [], need: {} }); d.events.push(e); const x = eventNeed(e, D); Object.keys(x).forEach(r => d.need[r] = (d.need[r] || 0) + x[r]) });
  return Object.values(days).map(d => ({ date: d.date, events: d.events, list: D.product.filter(p => d.need[p.id]).map(p => { const need = d.need[p.id], from = Math.min(have[p.id] || 0, need); if (have[p.id]) have[p.id] -= from; return { p, need, from, make: need - from, done: !!D.done.find(x => x.id === d.date + '~' + p.id && x.v) } }) })).filter(d => d.list.length);
}
// Ingredients and packaging for everything still to be made.
export function shopping(D, day = today()) {
  const ing = {}, pack = {}, missing = new Set();
  production(D, day).forEach(d => d.list.forEach(({ p, make, done }) => {
    if (done || !make) return; const y = n(p.yield) > 0 ? n(p.yield) : 1;
    if (!(p.items || []).some(t => t.ref)) missing.add(p.name);
    (p.items || []).forEach(t => { if (t.ref) ing[t.ref] = (ing[t.ref] || 0) + n(t.qty) / y * make });
    (p.packs || []).forEach(t => { if (t.ref) pack[t.ref] = (pack[t.ref] || 0) + n(t.qty) * make });
  }));
  return { ing: D.ingredient.filter(i => ing[i.id]).map(i => ({ i, q: ing[i.id], kr: ing[i.id] * ingredientCost(i) })), pack: D.packaging.filter(i => pack[i.id]).map(i => ({ i, q: pack[i.id], kr: pack[i.id] * packCost(i) })), missing: [...missing] };
}

export const COSTS = ['ingredients', 'packaging', 'staff', 'rent', 'utilities', 'marketing', 'services', 'fees', 'loan', 'other'];
export function depreciation(a, m) {
  const mo = n(a.yrs) * 12; if (!(mo > 0) || !a.from) return 0;
  const [y1, m1] = a.from.split('-').map(Number), [y2, m2] = m.split('-').map(Number), k = (y2 - y1) * 12 + m2 - m1;
  return k >= 0 && k < mo ? n(a.cost) / mo : 0;
}
export function month(D, m, day = today()) {
  const S = D.settings, inM = x => (x.date || '').startsWith(m), ev = D.event.filter(inM), R = ev.map(e => ({ e, ...eventResult(e, D) })), rows = D.money.filter(inM), all = k => sum(R.map(r => r[k]));
  const pays = D.pay.filter(inM), out = rows.filter(x => x.t === 'out' && x.c !== 'loan'), spent = sum(out.map(x => n(x.a))), cat = k => sum(out.filter(x => k.includes(x.c)).map(x => n(x.a)));
  const other = sum(rows.filter(x => x.t === 'in').map(x => n(x.a))), loan = sum(rows.filter(x => x.t === 'out' && x.c === 'loan').map(x => n(x.a)));
  const thrown = S.est ? sum(D.move.filter(x => x.t === 'out' && inM(x)).map(x => { const p = byId(D.product, x.ref); return p ? productCost(p, D).mat * n(x.qty) : 0 })) : 0;
  const sales = all('net'), est = S.est ? all('mat') : 0, waste = S.est ? all('waste') + thrown : 0, extra = all('extra');
  // Real fees from the payment report replace the estimate as soon as the month has a report.
  const feeReal = pays.length > 0, fee = feeReal ? sum(pays.map(p => Math.abs(n(p.f)))) : all('fee');
  const income = sales + other, costs = est + waste + fee + extra + spent, spread = f => sum(D.asset.filter(f).map(a => depreciation(a, m))), dep = spread(a => !a.loan), debt = spread(a => a.loan);
  // Paying back a loan is not a cost: tax is worked out first, then the instalment comes out of what is left.
  const taxPct = taxRate(S, m), profit = income - costs - dep, tax = Math.max(profit, 0) * taxPct / 100, own = profit - tax - debt;
  const variable = est + waste + fee + cat(['ingredients', 'packaging', 'fees']), cm = income > 0 ? 1 - variable / income : 0, bought = sum(D.asset.filter(a => a.from === m && !a.loan).map(a => n(a.cost))), hours = all('hours');
  return { events: ev.length, sales, vat: all('vat'), coming: sum(R.filter(r => r.e.date > day).map(r => r.net)), due: all('gross') - all('paid'), other, income, est, waste, fee, feeReal, extra, spent, variable, food: est + waste + cat(['ingredients', 'packaging']), staff: cat(['staff']), costs, dep, profit, taxPct, tax, own, loan, bought, debt, cash: own + dep - loan - bought, hours, perHour: hours > 0 ? (profit - debt) / hours : null, even: cm > 0 ? (costs - variable + dep + debt) / cm : 0, double: est > 0 && cat(['ingredients', 'packaging']) > 0, doubleFee: fee > 0 && cat(['fees']) > 0 };
}
// Which products and which places really earn. Only dates that have been held count.
export function analysis(D, from, to, day = today()) {
  const P = {}, W = {}; let hours = 0, contrib = 0, net = 0;
  D.event.filter(e => e.date && e.date <= day && e.date >= from && e.date <= to).forEach(e => {
    const r = eventResult(e, D), k = (e.name || '').trim().toLowerCase(), w = W[k] || (W[k] = { name: (e.name || '').trim(), dates: 0, net: 0, contrib: 0, hours: 0, waste: 0, noHours: 0 });
    w.dates++; w.net += r.net; w.contrib += r.contrib; w.hours += r.hours; w.waste += r.waste; if (!r.stall) w.noHours++; hours += r.hours; contrib += r.contrib; net += r.net;
    r.by.forEach(b => { const p = P[b.ref] || (P[b.ref] = { ref: b.ref, q: 0, un: 0, net: 0, mat: 0, waste: 0, min: 0, contrib: 0 }), v = exVat(b.kr, D.settings, e.date), fee = b.kr * n(D.settings.fee) / 100; p.q += b.q; p.un += b.un; p.net += v; p.mat += b.mat; p.waste += b.waste; p.min += b.min; p.contrib += v - b.mat - b.waste - fee });
  });
  const f = x => ({ ...x, pct: x.net > 0 ? x.contrib / x.net * 100 : null }), top = (a, b) => b.contrib - a.contrib;
  return { products: Object.values(P).map(x => f({ ...x, perHour: x.min > 0 ? x.contrib / (x.min / 60) : null })).sort(top), places: Object.values(W).map(x => f({ ...x, perHour: x.hours > 0 ? x.contrib / x.hours : null })).sort(top), hours, contrib, net };
}
// Vipps against the app, day by day. Sales of a date and money received that day should be close.
export function payDays(D, m, day = today()) {
  const by = {}, d = k => by[k] || (by[k] = { date: k, got: 0, fee: 0, sold: 0, k: 0 });
  D.pay.filter(p => (p.date || '').startsWith(m)).forEach(p => { const x = d(p.date); x.got += n(p.a); x.fee += Math.abs(n(p.f)); x.k++ });
  D.event.filter(e => (e.date || '').startsWith(m) && e.date <= day).forEach(e => { d(e.date).sold += eventResult(e, D).paid });
  return Object.values(by).sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- payment report (CSV from the Vipps MobilePay portal) ---------- */
export function readCsv(text) {
  const s = text.replace(/^\ufeff/, ''), head = s.slice(0, (s + '\n').indexOf('\n')), sep = [';', ',', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0], R = [[]]; let c = '', q = false;
  for (let i = 0; i < s.length; i++) { const x = s[i]; if (q) { if (x === '"') { if (s[i + 1] === '"') { c += '"'; i++ } else q = false } else c += x } else if (x === '"') q = true; else if (x === sep) { R.at(-1).push(c); c = '' } else if (x === '\n') { R.at(-1).push(c.replace(/\r$/, '')); c = ''; R.push([]) } else c += x }
  if (c || R.at(-1).length) R.at(-1).push(c.replace(/\r$/, '')); return R.filter(r => r.some(v => v.trim()));
}
export const amount = v => { let s = String(v ?? '').replace(/[\s\u00a0]|kr|nok/gi, '').replace('−', '-'); const c = s.lastIndexOf(','), d = s.lastIndexOf('.'); if (c > -1 && d > -1) s = s.split(c > d ? '.' : ',').join(''); return n(s) };
const anyDate = v => { const s = String(v || '').trim(); let m = s.match(/^(\d{4})-(\d\d)-(\d\d)/); if (m) return m[0]; m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/); return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : '' };
// Customer names, phone numbers and messages in the file are never read.
export function fromVipps(text) {
  const R = readCsv(text), H = { date: ['time', 'tid', 'tidspunkt', 'salgsdato', 'sale date', 'dato', 'date'], a: ['amount', 'beløp', 'brutto', 'gross'], f: ['fee', 'gebyr', 'fees', 'avgift'], type: ['type', 'transaksjonstype', 'transaction type'], ref: ['psp reference', 'psp-referanse', 'transaksjons-id', 'transaction id'], cur: ['currency', 'valuta'] };
  const at = R.findIndex(r => { const L = r.map(x => x.trim().toLowerCase()); return H.a.some(k => L.includes(k)) && H.date.some(k => L.includes(k)) }); if (at < 0) throw new Error('format');
  const L = R[at].map(x => x.trim().toLowerCase()), col = Object.fromEntries(Object.entries(H).map(([k, v]) => [k, v.map(x => L.indexOf(x)).find(i => i >= 0) ?? -1])), rows = [], skipped = {}, seen = {};
  R.slice(at + 1).forEach(r => {
    const g = k => col[k] < 0 ? '' : (r[col[k]] || '').trim(), type = g('type'), date = anyDate(g('date')), a = amount(g('a'));
    const refund = /refund|refusjon|refundering|tilbakebetal/i.test(type), sale = !type || /capture|sale|salg|payment|^betaling|kjøp/i.test(type);
    if (/payout|utbetaling|retained|trukket/i.test(type) || !(refund || sale) || !date || !a) { const k = type || '?'; skipped[k] = (skipped[k] || 0) + 1; return }
    const v = refund ? -Math.abs(a) : a, base = `v-${(g('ref') || date + '-' + r.slice(0, 11).join('')).replace(/[^\w.-]/g, '').slice(0, 80)}-${v}`; seen[base] = (seen[base] || 0) + 1;
    rows.push({ id: base + (seen[base] > 1 ? '-' + seen[base] : ''), date, a: v, f: Math.abs(amount(g('f'))), cur: g('cur') });
  });
  if (!rows.length) throw new Error('empty'); return { rows, skipped };
}

/* ---------- food safety ---------- */
export const LIMIT = { chill: 4, freeze: -18 };
export const readTemp = (k, v) => { const x = n(String(v).replace('−', '-')); return k === 'freeze' && x > 0 ? -x : x };
export const tempOk = (k, v) => readTemp(k, v) <= LIMIT[k];
export const minutes = (a, b) => { const f = s => { const [h, m] = String(s || '').split(/[:.]/); return n(h) * 60 + n(m) }; return (f(b) - f(a) + 1440) % 1440 };
export const COOL_MAX = 120; // minutes from 60 to 10 degrees; each business can change it in Settings
export const coolOk = (l, max = COOL_MAX) => l.v1 !== '' && l.v1 != null && n(l.v1) < 10 && !!l.h0 && !!l.h1 && minutes(l.h0, l.h1) <= max;

/* ---------- import of the original Er Mel gestionale backup ---------- */
export function fromGestionale(B) {
  if (!B || !B.rec || !B.ev) throw new Error('format');
  const R = [], add = (kind, id, data) => R.push({ kind, id: String(id), data }), price = {}, c = B.cfg || {}, U = u => u === 'pz' ? 'pcs' : (u || 'g');
  const AL = { gluten: 'gluten', skalldyr: 'crustaceans', egg: 'eggs', fisk: 'fish', peanott: 'peanuts', soya: 'soy', melk: 'milk', notter: 'nuts', selleri: 'celery', sennep: 'mustard', sesam: 'sesame', sulfitt: 'sulphites', lupin: 'lupin', bloytdyr: 'molluscs' };
  const CT = { Ingredienti: 'ingredients', Packaging: 'packaging', Personale: 'staff', Affitto: 'rent', Utenze: 'utilities', Marketing: 'marketing', 'Commercialista e servizi': 'services' };
  const ik = B.ik || {}, al = m => { const o = {}; Object.keys(m || {}).forEach(k => { if (m[k] && AL[k]) o[AL[k]] = 1 }); return o };
  (B.ing || []).forEach(i => add('ingredient', i.id, { name: i.name || '', price: i.price, qty: i.qty, unit: U(i.unit), al: {} }));
  (B.pack || []).forEach(i => add('packaging', i.id, { name: i.name || '', price: i.price, qty: i.qty }));
  B.rec.forEach(r => { price[r.id] = r.sell; add('product', r.id, { name: r.name || '', sell: r.sell, yield: r.yield, items: r.items || [], packs: r.packs || [], min: r.laborMin, steps: r.steps || '', mat: r.mb, full: r.mc, al: al((ik.alg || {})[r.id]) }) });
  B.ev.forEach(e => {
    const extra = (e.extra || []).map(x => ({ d: x.d || '', kr: String((x.t === 'cmeno' ? -1 : 1) * Math.abs(n(x.kr))) }));
    (e.orders || []).forEach(o => {
      const items = (o.items || []).filter(i => i.ref).map(i => ({ ref: i.ref, qty: i.qty, kr: price[i.ref] ?? '' }));
      const adjs = (o.adj || []).map(a => ({ t: { cpiu: 'costUp', cmeno: 'costDown', sconto: 'discount', supp: 'surcharge' }[a.t] || 'costUp', d: a.d || '', kr: String(a.kr ?? '') }));
      if (o.banco && !adjs.length) items.forEach(i => add('sale', e.id + '~' + i.ref + '~import', { ev: e.id, ref: i.ref, q: n(i.qty), un: n(((e.unsold || []).find(u => u.ref === i.ref) || {}).qty), kr: i.kr }));
      else add('order', o.siteId ? 's-' + o.siteId : o.id || uid(), { ev: e.id, name: o.name || '', contact: o.contact || '', note: o.note || '', paid: !!o.paid, done: !!o.done, items, adjs });
    });
    const desk = (e.orders || []).find(o => o.banco);
    (e.unsold || []).filter(u => !desk || !(desk.items || []).some(i => i.ref === u.ref)).forEach(u => add('sale', e.id + '~' + u.ref + '~import', { ev: e.id, ref: u.ref, q: 0, un: n(u.qty), kr: price[u.ref] ?? '' }));
    add('event', e.id, { name: e.ring || '', date: e.date || '', time: e.time || '', place: e.place || '', deadline: e.deadline || '', plan: {}, extra });
  });
  (B.stock || []).filter(m => m.ref).forEach(m => add('move', m.id || uid(), { ref: m.ref, qty: m.qty, date: m.date, t: m.t === 'out' ? 'out' : 'in' }));
  Object.keys(B.m || {}).forEach(m => { const x = B.m[m] || {}; (x.inc || []).forEach(i => add('money', uid(), { date: m + '-01', t: 'in', d: i.d || '', a: i.a })); (x.exp || []).forEach(i => add('money', uid(), { date: m + '-01', t: 'out', d: i.d || '', c: CT[i.c] || 'other', a: i.a })) });
  (B.assets || []).forEach(a => add('asset', uid(), { n: a.n || '', cost: a.cost, yrs: String(a.yrs).replace(',', '.'), from: '2026-10', loan: /debit|prestit|lån|loan|mutuo/i.test(a.n || '') }));
  const I = ik.info || {}, app = ik.app || [];
  (ik.temp || []).forEach(x => { const a = app.find(q => q.id === x.a) || {}; add('log', x.id, { t: 'temp', d: x.d, h: x.t, u: x.a, un: a.n || '', k: a.k === 'frys' ? 'freeze' : 'chill', v: x.v, ok: !!x.ok, act: x.act || '', w: x.w || '' }) });
  (ik.cool || []).forEach(x => add('log', x.id, { t: 'cool', d: x.d, p: x.p, v0: x.v0, h0: x.t0, v1: x.v1, h1: x.t1, ok: !!x.ok, w: x.w || '' }));
  (ik.heat || []).forEach(x => add('log', x.id, { t: 'heat', d: x.d, h: x.t, p: x.p, v: x.v, ok: !!x.ok, w: x.w || '' }));
  (ik.mot || []).forEach(x => add('log', x.id, { t: 'goods', d: x.d, s: x.s, p: x.p, l: x.l, v: x.v, ok: !!x.ok, w: x.w || '' }));
  (ik.dev || []).forEach(x => add('log', x.id, { t: 'dev', d: x.d, what: x.w, why: x.c, act: x.a, prev: x.p }));
  (ik.trn || []).forEach(x => add('log', x.id, { t: 'train', d: x.d, what: x.t, w: x.w || '' }));
  (ik.rev || []).forEach(x => add('log', x.id, { t: 'review', d: x.d, what: x.t, w: x.w || '' }));
  const CL = { benk: 'bench', utst: 'tools', hand: 'sink', gulv: 'floor', avf: 'waste', kjol: 'cold', ovn: 'oven', lager: 'dry', skad: 'pests', box: 'boxes' };
  Object.keys(ik.cln || {}).forEach(k => { const o = {}; Object.keys(ik.cln[k]).forEach(q => { if (CL[q]) o[CL[q]] = 1 }); add('clean', k, o) });
  const set = { labor: c.labor, over: c.over, target: c.target, tax: c.tax, goal: c.goal, est: c.est !== false };
  if (I.navn) Object.assign(set, { name: I.navn, person: I.ansv || '', orgnr: I.orgnr || '', phone: I.tlf || '', address: I.adr || '', initials: I.ini || '', water: I.vann || '', premises: I.lok || '' });
  if (app.length) set.units = app.map(a => ({ id: a.id, n: a.n, k: a.k === 'frys' ? 'freeze' : 'chill' }));
  return { records: R, settings: set };
}
