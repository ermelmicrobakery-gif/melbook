// Weekly numbers from Melbook data, with the same formulas as the app. Usage: node recap.mjs data.json 2026-12-21 (any day of the week)
import fs from 'fs';
import * as C from '../js/core.js';
const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); if (!raw.ok || !Array.isArray(raw.rows)) { console.error('No data: ' + JSON.stringify(raw).slice(0, 200)); process.exit(1) }
const KINDS = ['ingredient', 'packaging', 'product', 'event', 'order', 'sale', 'move', 'done', 'money', 'asset', 'pay', 'todo'], D = Object.fromEntries(KINDS.map(k => [k, []]));
D.settings = { labor: '250', over: '10', target: '60', vat: '0', tax: '0', est: true, fee: '0' };
raw.rows.forEach(r => { if (r.kind === 'settings') Object.assign(D.settings, r.data); else if (D[r.kind]) D[r.kind].push({ ...r.data, id: r.id }) });
const day = process.argv[3] || raw.day, mon = C.monday(day), sun = C.addDays(mon, 6), k = v => Math.round(v), names = Object.fromEntries(D.product.map(p => [p.id, (p.name || '').trim()]));
const dates = (a, b) => D.event.filter(e => e.date && e.date >= a && e.date <= b).sort((x, y) => x.date.localeCompare(y.date));
const card = e => { const r = C.eventResult(e, D), O = C.eventOrders(e, D), real = O.filter(o => !o.desk); return { name: e.name, date: e.date, preorders: real.length, fromWebsite: real.filter(o => o.id.startsWith('s-')).length, sales: k(r.gross), preorderSales: k(C.sum(real.map(C.orderTotal))), counter: k(r.gross - C.sum(real.map(C.orderTotal))), unpaid: k(r.gross - r.paid), ingredientsAndPackaging: k(r.mat), leftOver: k(r.waste), extraCosts: k(r.extra), overheadsAndLabour: k(r.work), contribution: k(r.contrib), sold: Object.fromEntries(r.by.filter(b => b.q).map(b => [names[b.ref] || b.ref, b.q])) } };
const total = L => { const c = L.map(card), s = f => C.sum(c.map(x => x[f])); return { dates: c.length, preorders: s('preorders'), fromWebsite: s('fromWebsite'), sales: s('sales'), contribution: s('contribution') } };
const m = C.month(D, day.slice(0, 7), day), M = Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean' || v === null).map(([a, v]) => [a, typeof v === 'number' ? k(v) : v]));
console.log(JSON.stringify({
  week: [mon, sun], total: total(dates(mon, sun)), events: dates(mon, sun).map(card),
  before: [1, 2, 3, 4].map(i => ({ from: C.addDays(mon, -7 * i), ...total(dates(C.addDays(mon, -7 * i), C.addDays(sun, -7 * i))) })),
  month: M, salesLast12Months: k(C.sum(dates(C.addDays(day, -365), day).map(e => C.eventResult(e, D).gross))),
  unpaidPast: dates('2026-11-20', day).map(card).filter(x => x.unpaid > 0).map(x => ({ name: x.name, date: x.date, unpaid: x.unpaid })),
  next7: dates(C.addDays(day, 1), C.addDays(day, 7)).map(e => ({ name: e.name, date: e.date, time: e.time, place: e.place, onWebsite: e.pub ?? !!e.site, preorders: C.eventOrders(e, D).length, sales: k(C.eventResult(e, D).gross), toMake: Object.fromEntries(Object.entries(C.eventNeed(e, D)).map(([r, q]) => [names[r] || r, q])) })),
  reminders: D.todo.filter(x => x.date && x.date <= C.addDays(day, 14)), stock: Object.values(C.stock(D, day)).map(s => ({ product: names[s.ref], left: s.left, free: s.left - s.booked })),
  missing: { expensesThisMonth: !D.money.some(x => x.t === 'out' && (x.date || '').startsWith(day.slice(0, 7))), productsWithoutCost: D.product.filter(p => !p.off && !(C.productCost(p, D).mat > 0)).map(p => p.name), drobakWithoutCounter: dates(mon, day).filter(e => /dr[øo]bak/i.test(e.name || '') && !card(e).counter).map(e => e.date) }
}, null, 1));
