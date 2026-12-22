// An invented business, used by "Try with sample data". Prices and recipes are examples.
import { today, addDays, uid, monday } from './core.js';
export function demo() {
  const T = today(), R = [], a = (kind, id, data) => R.push({ kind, id, data }), sat = addDays(monday(T), 5) < T ? addDays(monday(T), 12) : addDays(monday(T), 5);
  [['i1', 'Hvetemel', 340, 25, 'kg', 'gluten'], ['i2', 'Rugmel', 390, 25, 'kg', 'gluten'], ['i3', 'Smør', 118, 1, 'kg', 'milk'], ['i4', 'Helmelk', 21, 1, 'l', 'milk'], ['i5', 'Egg', 62, 18, 'pcs', 'eggs'], ['i6', 'Sukker', 24, 1, 'kg'], ['i7', 'Kardemomme', 89, 100, 'g'], ['i8', 'Havsalt', 32, 1, 'kg'], ['i9', 'Bringebær, frosne', 79, 1, 'kg'], ['i10', 'Hasselnøtter', 189, 1, 'kg', 'nuts']].forEach(([id, name, price, qty, unit, al]) => a('ingredient', id, { name, price: String(price), qty: String(qty), unit, al: al ? { [al]: 1 } : {} }));
  [['k1', 'Papirpose', 185, 100], ['k2', 'Syltetøyglass med lokk', 540, 60], ['k3', 'Etikett', 290, 500]].forEach(([id, name, price, qty]) => a('packaging', id, { name, price: String(price), qty: String(qty) }));
  const P = (id, name, sell, y, min, items, packs, steps) => a('product', id, { name, sell: String(sell), yield: String(y), min: String(min), items: items.map(([ref, q]) => ({ ref, qty: String(q) })), packs: packs.map(([ref, q]) => ({ ref, qty: String(q) })), steps: steps || '', al: {}, alOk: true });
  P('p1', 'Surdeigsbrød', 89, 12, 70, [['i1', 6000], ['i2', 1500], ['i8', 150]], [['k1', 1]], 'Surdeig kvelden før. Bland, brett tre ganger, kaldhev 14 timer, stek ved 245 °C i 40 minutter.');
  P('p2', 'Rugbrød', 95, 8, 45, [['i2', 4800], ['i1', 800], ['i8', 95]], [['k1', 1]]);
  P('p3', 'Kardemommeboller, 4 stk', 120, 15, 85, [['i1', 3000], ['i3', 450], ['i4', 1500], ['i5', 6], ['i6', 480], ['i7', 40]], [['k1', 1]]);
  P('p4', 'Bringebærsyltetøy', 85, 20, 60, [['i9', 5000], ['i6', 2500]], [['k2', 1], ['k3', 1]]);
  P('p5', 'Hasselnøttkjeks', 75, 24, 60, [['i10', 900], ['i1', 1100], ['i3', 700], ['i6', 600], ['i5', 5]], [['k1', 1], ['k3', 1]]);
  const price = { p1: 89, p2: 95, p3: 120, p4: 85, p5: 75 }, E = (id, name, date, time, place, plan, extra, deadline) => a('event', id, { name, date, time, place, deadline: deadline || '', plan, extra, hours: name === 'Lørdagstorget' ? '7' : '1.5' });
  let no = 0; const O = (ev, name, items, paid, note, done) => a('order', uid(), { no: ++no, ev, name, contact: '', note: note || '', paid: !!paid, done: !!done, adjs: [], items: Object.entries(items).map(([ref, q]) => ({ ref, qty: String(q), kr: String(price[ref]) })) });
  E('e1', 'REKO Fjordby', addDays(T, 2), '17:00–17:30', 'Parkeringen ved skolen', {}, [], '');
  O('e1', 'Ingrid', { p1: 2, p3: 1 }, 1); O('e1', 'Mohammed', { p2: 1, p4: 2 }, 1); O('e1', 'Solveig', { p3: 2, p5: 1 }, 0, 'Betaler ved henting'); O('e1', 'Tomasz', { p1: 1, p2: 1 }, 1); O('e1', 'Anne-Lise', { p1: 3 }, 0);
  E('e2', 'Lørdagstorget', sat === addDays(T, 2) ? addDays(sat, 7) : sat, '10:00–15:00', 'Torget', { p1: 25, p2: 10, p3: 30, p4: 18, p5: 20 }, [{ d: 'Standleie', kr: '450' }]);
  O('e2', 'Kari', { p1: 1, p5: 2 }, 1);
  [7, 14, 21].forEach((d, k) => { const id = 'h' + d, lastSat = addDays(monday(T), T >= addDays(monday(T), 6) ? 5 : -2); E(id, 'Lørdagstorget', addDays(lastSat, 7 - d), '10:00–15:00', 'Torget', {}, [{ d: 'Standleie', kr: '450' }]); [['p1', 24 - k, 1], ['p2', 9, 2], ['p3', 28 - 2 * k, 2], ['p4', 12 + k, 0], ['p5', 17, 1]].forEach(([ref, q, un]) => a('sale', id + '~' + ref + '~demo', { ev: id, ref, q, un, kr: String(price[ref]) })) });
  [['p4', 64], ['p5', 72]].forEach(([ref, qty], k) => a('move', 's' + k, { ref, qty: String(qty), date: addDays(T, -32), t: 'in' }));
  const m = T.slice(0, 7); a('money', 'm1', { date: m + '-01', t: 'out', d: 'Leie av kjøkken', c: 'rent', a: '2400' }); a('money', 'm2', { date: m + '-03', t: 'out', d: 'Strøm', c: 'utilities', a: '780' }); a('money', 'm3', { date: m + '-05', t: 'in', d: 'Brød til kafé', a: '1650' });
  const S1 = addDays(monday(T), T >= addDays(monday(T), 6) ? 5 : -2);
  [[0, 24, 89], [0, 9, 95], [0, 28, 120], [0, 12, 85], [0, 17, 75], [-7, 23, 89], [-7, 9, 95], [-7, 26, 120], [-7, 13, 85], [-7, 14, 75]].forEach(([d, q, kr], i) => { for (let j = 0; j < q; j++) a('pay', `pd${i}-${j}`, { date: addDays(S1, d), a: kr, f: Math.round(kr * 1.75) / 100 }) });
  a('asset', 'a1', { n: 'Stekeovn', cost: '38000', yrs: '7', from: addDays(T, -200).slice(0, 7) });
  [1, 2, 3].forEach(d => { a('log', 'lt' + d, { t: 'temp', d: addDays(T, -d), h: '07:10', u: 'u1', un: 'Kjøleskap', k: 'chill', v: String(4 - d * .3).slice(0, 3), ok: true, act: '', w: 'EN' }); a('log', 'lf' + d, { t: 'temp', d: addDays(T, -d), h: '07:11', u: 'u2', un: 'Fryser', k: 'freeze', v: '-19', ok: true, act: '', w: 'EN' }) });
  return { records: R, settings: { dv: 2, name: 'Solbakken Bakst', person: 'Eva Nordli', initials: 'EN', tax: '25', goal: '12000', est: true, fee: '1.75' } };
}
