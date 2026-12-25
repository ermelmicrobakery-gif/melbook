import { APP, CONTACT } from './config.js';
import * as C from './core.js';
import * as db from './store.js';
import { t, lang, setLang, LANGS, locale } from './i18n.js';
import { PLAN } from './plan.js';
import { demo } from './demo.js';
import { applyTheme, readLogo, readPhoto, isLogo, FONTS, TEXT_FONTS, PRESETS, BASE } from './theme.js';

const { n, sum, today, uid } = C, $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ui = { tab: 'home', sub: {}, sel: '', open: '', m: today().slice(0, 7), y: +today().slice(0, 4), q: '', unpaid: false, log: 'temp' }, draft = {}, ask = '', toast = '', toastT, D, view = 'login', authMsg = '';
try { const u = JSON.parse(db.ls.get('tk-ui') || '{}'); if (u.lang) setLang(u.lang); else setLang(/^(nb|nn|no|da|sv)/.test(navigator.language || '') ? 'nb' : /^it/.test(navigator.language || '') ? 'it' : 'en') } catch { }
const saveUi = () => db.ls.set('tk-ui', JSON.stringify({ tab: ui.tab, lang, quiet: ui.quiet }));

/* ---------- formatting ---------- */
const money = (v, d = 0) => { try { return (Object.is(Math.round(v * 100), -0) ? 0 : v).toLocaleString(locale(), { style: 'currency', currency: D.settings.cur || 'NOK', currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d }).replace('NKr', 'kr') } catch { return v.toFixed(d) } };
const num = (v, d = 1) => v.toLocaleString(locale(), { maximumFractionDigits: d });
const pct = v => num(v, 0) + ' %';
const day = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => d ? new Date(d + 'T12:00').toLocaleDateString(locale(), o) : t('Date to be set');
const short = d => day(d, { day: 'numeric', month: 'short' });
const monthName = m => day(m + '-01', { month: 'long', year: 'numeric' });
const clock = () => new Date().toTimeString().slice(0, 5);
const prod = id => D.product.find(p => p.id === id), pname = id => (prod(id) || {}).name || t('Deleted product'), iname = i => i.ref ? pname(i.ref) : (i.name || t('Unknown product'));
const shown = () => D.product.filter(p => !p.off && p.name).sort((a, b) => a.name.localeCompare(b.name, locale()));

/* ---------- building blocks ---------- */
const I = { link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700L12 17"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', counter: '<path d="M4 10h16M5 10l1-5h12l1 5M6 10v10h12V10M10 14h4"/>', box: '<path d="M4 5h16v4H4zM5.500 9v10h13V9M10 13h4"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"/>', home: '<path d="M4 11.500 12 5l8 6.500V20h-5.500v-5h-5v5H4z"/>', plus: '<path d="M12 5v14M5 12h14"/>', orders: '<path d="M5 4h14v17l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 9h6M9 13h6"/>', make: '<path d="M4 11h16v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 11c0-4 3.500-7 8-7s8 3 8 7M9 7.500l1.500 3.500M14 7l1 4"/>', products: '<path d="M4 12 12 4h7a1 1 0 0 1 1 1v7l-8 8z"/><circle cx="15.500" cy="8.500" r="1.200"/>', money: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', safety: '<path d="M10 14.500V5a2 2 0 1 1 4 0v9.500a4 4 0 1 1-4 0z"/><path d="M12 9v8"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>' };
const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const at = o => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const btn = (a, label, o = {}, cls = '') => `<button type="button" class="${cls}" data-a="${a}"${at(o)}>${label}</button>`;
const del = (a, key, label, o = {}) => btn(a, ask === key ? t('Tap again to confirm') : label, { ...o, key }, ask === key ? 'danger' : 'quiet');
let fid = 0;
// A field bound to a record (k = kind, id, p = path) or to the draft (k = '_').
function field(label, k, id, p, v, o = {}) {
  const i = `f-${k}-${id}-${p}`.replace(/[^\w-]/g, '_'), a = ` id="${i}"${at({ k, id, p })}`, w = o.cls ? ` class="${o.cls}"` : '';
  const c = o.type === 'area' ? `<textarea${a} rows="${o.rows || 4}" placeholder="${esc(o.ph || '')}">${esc(v)}</textarea>`
    : o.opts ? `<select${a}>${o.opts.map(([x, l]) => `<option value="${esc(x)}"${String(x) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : `<input${a} type="${o.type && o.type !== 'num' ? o.type : 'text'}"${o.type === 'num' ? ' inputmode="decimal"' : ''} value="${esc(v)}" placeholder="${esc(o.ph || '')}" autocomplete="off">`;
  return `<label${w}><span${o.bare ? ' class="vh"' : ''}>${label}</span>${c}</label>`;
}
const check = (label, k, id, p, v) => `<label class="chk"><input type="checkbox"${at({ k, id, p })}${v ? ' checked' : ''}><span>${label}</span></label>`;
const dr = (key, label, o = {}) => field(label, '_', 'd', key, draft[key] ?? o.def ?? '', o);
const line = (l, v, cls = '') => `<div class="line ${cls}"><span>${l}</span><b>${v}</b></div>`;
const seg = (key, L, cur) => `<div class="seg" role="tablist">${L.map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === cur}" data-a="sub" data-key="${key}" data-v="${k}">${l}</button>`).join('')}</div>`;
const empty = (h, p, b = '') => `<section class="empty"><h2>${h}</h2><p>${p}</p>${b}</section>`;
const step = (a, id, v, label, o = {}) => `<span class="step">${btn(a, '−', { ...o, id, d: -1 }, '').replace('<button', `<button aria-label="${esc(label)}: ${t('one less')}"`)}<b>${num(v)}</b>${btn(a, '+', { ...o, id, d: 1 }, '').replace('<button', `<button aria-label="${esc(label)}: ${t('one more')}"`)}</span>`;
let undo = null;
const say = (m, u = null) => { toast = m; undo = u; clearTimeout(toastT); toastT = setTimeout(() => { toast = ''; undo = null; render() }, u ? 8000 : 5000) };

/* ---------- today ---------- */
function home() {
  const T = today(), S = D.settings, next = D.event.filter(e => e.date && e.date >= T).sort((a, b) => a.date.localeCompare(b.date))[0], M = C.month(D, T.slice(0, 7)), P = C.production(D)[0], left = P ? P.list.filter(x => x.make && !x.done) : [];
  const late = D.event.filter(e => e.date && e.date < T).map(e => ({ e, k: C.eventOrders(e, D).filter(o => !o.paid && C.orderTotal(o) > 0) })).filter(x => x.k.length), measured = S.units.filter(u => D.log.some(l => l.t === 'temp' && l.d === T && l.u === u.id)).length, bare = shown().filter(p => !(C.productCost(p, D).full > 0));
  const stepsDone = [shown().length > 0, D.event.length > 0, D.order.length + D.sale.length > 0], guide = stepsDone.every(Boolean) ? '' : `<section class="guide"><h2>${t('Three steps to get going')}</h2>${[['newProduct', 'Add a product with its price'], ['newEvent', 'Add your next delivery or market'], ['quickOrder', 'Record your first order']].map(([a, l], i) => `<button type="button" data-a="${a}" class="${stepsDone[i] ? 'ok' : ''}"${i && !stepsDone[i - 1] ? ' disabled' : ''}><i>${stepsDone[i] ? '✓' : i + 1}</i>${t(l)}</button>`).join('')}</section>`;
  const tile = (a, d, l, v, s, cls = '') => `<button type="button" class="tile ${cls}" data-a="${a}"${at(d)}><span>${l}</span><b>${v}</b><small>${s}</small></button>`;
  let hero = ''; if (next) { const R = C.eventResult(next, D), k = C.eventOrders(next, D).length, dd = Math.round((new Date(next.date + 'T12:00') - new Date(T + 'T12:00')) / 864e5); hero = `<section class="hero"><button type="button" class="herot" data-a="goEvent" data-id="${esc(next.id)}"><span class="cal"><b>${+next.date.slice(8)}</b>${day(next.date, { month: 'short' }).replace('.', '')}</span><span class="grow"><small>${dd === 0 ? t('Today') : dd === 1 ? t('Tomorrow') : `${t('In')} ${dd} ${t('days')}`}</small><strong>${esc(next.name || t('Untitled date'))}</strong><small>${[next.time, next.place].filter(Boolean).map(esc).join(', ')}</small></span><span class="right"><strong>${money(R.gross)}</strong><small>${k} ${k === 1 ? t('order') : t('orders')}</small></span></button><div class="foot">${btn('goEvent', t('New order'), { id: next.id, v: 'new' })}${btn('goEvent', t('Sell at the counter'), { id: next.id, v: 'counter' })}</div></section>` }
  const strange = unknown(), todo = [...strange.slice(0, 3).map(i => `<div class="note"><b>${esc(i.name)}</b> ${t('came from the website and is not one of your products yet.')}${mapPick(i)}</div>`), ...late.map(x => btn('goEvent', `<span class="grow">${esc(x.e.name || t('Untitled date'))}, ${short(x.e.date)}: ${x.k.length} ${x.k.length === 1 ? t('unpaid order') : t('unpaid orders')}</span><b>${money(sum(x.k.map(C.orderTotal)))}</b>`, { id: x.e.id, v: 'unpaid' })), bare.length ? btn('tab', `<span class="grow">${t('Products without a cost')}: ${bare.slice(0, 3).map(p => esc(p.name)).join(', ')}${bare.length > 3 ? ' …' : ''}</span><b>${bare.length}</b>`, { v: 'products' }) : ''].filter(Boolean);
  const ask1 = (sites || []).filter(l => !l.approved).map(l => `<div class="note"><b>${esc(l.label || t('Website'))}</b> ${t('wants to send its orders here.')}<div class="foot">${btn('link', t('Approve'), { id: l.key_hash }, 'main')}${btn('unlink', t('No'), { id: l.key_hash })}</div></div>`).join('');
  const bell = canPush() && push !== 'on' && sites !== null && !ui.quiet ? `<div class="note"><b>${t('Get a message when an order comes in')}</b><div class="foot">${btn('pushOn', t('Turn on notifications'), {}, 'main')}${btn('quiet', t('Not now'))}</div></div>` : '';
  return `${ask1}${bell}${remindCards()}${guide}${hero}<div class="tiles">${tile('tab', { v: 'make' }, t('To make'), left.length ? num(sum(left.map(x => x.make))) : '0', left.length ? `${t('for')} ${day(P.date, { weekday: 'long' })}` : t('all done'), left.length ? '' : 'calm')}${tile('tab', { v: 'money' }, t('Left for you this month'), money(M.own), n(S.goal) ? `${t('Your goal').toLowerCase()} ${money(n(S.goal))}` : `${t('Income').toLowerCase()} ${money(M.income)}`)}${S.safety ? tile('tab', { v: 'safety' }, t('Safety'), `${measured}/${S.units.length}`, t('temperatures today'), measured >= S.units.length ? 'calm' : '') : ''}</div>${left.length ? `<section class="gap"><div class="top"><h2>${t('Make next')}</h2>${btn('tab', t('See all'), { v: 'make' }, 'link')}</div>${left.slice(0, 5).map(x => `<label class="todo"><input type="checkbox" data-a="done" data-id="${esc(P.date + '~' + x.p.id)}"><span class="grow">${esc(x.p.name)}</span><b>${num(x.make)}</b></label>`).join('')}</section>` : ''}${todo.length ? `<section class="gap"><h2>${t('Worth a look')}</h2><div class="look">${todo.join('')}</div></section>` : ''}${todos()}`;
}
const QUICK = [['quickOrder', 'orders', 'New order'], ['quickSell', 'products', 'Sell at the counter'], ['newEvent', 'home', 'New date'], ['quickMoney', 'money', 'Add expense'], ['quickStock', 'make', 'Put in stock'], ['quickTemp', 'safety', 'Record temperature']];
const sheet = () => `<div class="veil${ui.sheet ? ' up' : ''}" data-a="sheet"></div><div class="sheet${ui.sheet ? ' up' : ''}" role="dialog" aria-label="${t('What do you want to do?')}"${ui.sheet ? '' : ' inert'}><h2>${t('What do you want to do?')}</h2><div>${QUICK.filter(q => q[0] !== 'quickTemp' || D.settings.safety).map(([a, i, l]) => `<button type="button" data-a="${a}">${icon(i)}<span>${t(l)}</span></button>`).join('')}</div></div><button type="button"${ui.sel || !['home', 'orders', 'make'].includes(ui.tab) ? ' hidden' : ''} class="fab${ui.sheet ? ' up' : ''}" data-a="sheet" aria-expanded="${!!ui.sheet}" aria-label="${t('What do you want to do?')}">${icon('plus')}</button>`;

/* ---------- orders ---------- */
function eventCard(e) {
  const R = C.eventResult(e, D), k = C.eventOrders(e, D).length, key = 'ev-' + e.id, sure = ask === key;
  return `<div class="evw${sure ? ' sure' : ''}"><button type="button" class="ev" data-a="open" data-id="${esc(e.id)}"><span class="cal"><b>${e.date ? +e.date.slice(8) : '?'}</b>${e.date ? day(e.date, { month: 'short' }).replace('.', '') : ''}</span>
  <span class="grow"><strong>${esc(e.name || t('Untitled date'))}</strong><small>${[e.date ? day(e.date, { weekday: 'long' }) + (e.date === today() ? ' (' + t('today') + ')' : '') : t('Date to be set'), e.time, e.place].filter(Boolean).map(esc).join(', ')}</small></span>
  <span class="right"><strong>${money(R.gross)}</strong><small>${k} ${k === 1 ? t('order') : t('orders')}</small></span></button>${sure ? '' : `<button type="button" class="bin" data-a="delEvent" data-id="${esc(e.id)}" data-key="${esc(key)}" aria-label="${t('Delete date')}: ${esc(e.name || t('Untitled date'))}, ${day(e.date)}">${icon('trash')}</button>`}${sure ? `<div class="sureb"><p>${gone(e)}</p><div class="foot">${btn('delEvent', t('Delete date'), { id: e.id, key }, 'danger')}${btn('keep', t('Keep it'))}</div></div>` : ''}</div>`;
}
// Shown on the connected website or not. The website picks changes up within ten minutes.
const linked = () => (sites || []).some(l => l.approved), onWeb = e => e.pub ?? !!e.site;
function webDate(e) {
  if (!linked() || (e.date && e.date < today())) return '';
  return `<div class="web">${check(t('Show on my website'), 'event', e.id, 'pub', onWeb(e))}<p class="hint">${!e.name || !e.date ? t('Needs a name and a date first.') : onWeb(e) ? t('Customers can order until 10:00 the day before. Changes reach the website within 10 minutes.') : t('Customers cannot order for this date. If someone already has, the date stays visible as closed.')}</p></div>`;
}
/* ---------- order page for customers ---------- */
const shop = () => D.settings.shop || {}, shopUrl = () => new URL('b/?' + shop().slug, location.href.split(/[?#]/)[0]).href;
function shopDate(e) {
  if (!shop().slug || (e.date && e.date < today())) return '';
  const L = shown().filter(p => p.web);
  return `<div class="web">${check(t('Take orders on my order page'), 'event', e.id, 'shop', e.shop)}${!e.name || !e.date ? `<p class="hint">${t('Needs a name and a date first.')}</p>` : ''}${e.shop ? `<details${ui.lim ? ' open' : ''}><summary>${t('How many can be ordered')}</summary><p class="hint">${t('Leave empty for no limit. Write 0 to leave a product out on this date. Every order on the date counts.')}</p><div class="grid">${L.map(p => field(esc(p.pn || p.name), 'event', e.id, 'lim.' + p.id, (e.lim || {})[p.id], { type: 'num' })).join('')}</div></details>` : ''}</div>`;
}
// One ready-made reminder per customer, from the producer's own mail or messages: order number, what, total, how to pay.
const reach = o => { const c = String(o.contact || ''), tel = (c.replace(/\S+@\S+/g, '').match(/\+?\d[\d ]{6,}\d/) || [''])[0].replace(/ /g, ''); return { mail: o.mail || (c.match(/[^\s·,;=<>"']+@[^\s·,;<>"'?&]+\.[a-z]{2,}/i) || [''])[0], tel: tel.replace(/^\+/, '').length >= 8 ? tel : '' } };
const toRemind = e => C.eventOrders(e, D).filter(o => !o.done && !o.id.startsWith('s-') && C.orderTotal(o) > 0 && (reach(o).mail || reach(o).tel)).sort((a, b) => (a.no || 1e9) - (b.no || 1e9)); // the connected website reminds its own customers
function reminder(o, e) {
  const S = D.settings, time = String(e.time || '').split('·')[0].trim(), v = C.orderTotal(o), kr = `${v.toLocaleString('nb-NO', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${(S.cur || 'NOK') === 'NOK' ? 'kr' : S.cur}`, dd = Math.round((new Date(e.date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
  const L = [`Hei${o.name ? ' ' + o.name.trim() : ''}!`, '', 'Takk for bestillingen. Her er en liten påminnelse:', '', ...(o.no ? [`Bestillingsnummer: ${o.no}`] : []), `Henting: ${[e.name, new Date(e.date + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }), time, e.place].filter(Boolean).join(', ')}`, `Du har bestilt: ${(o.items || []).filter(i => n(i.qty)).map(i => `${num(n(i.qty))} ${i.ref ? ((prod(i.ref) || {}).pn || pname(i.ref)).trim() : iname(i)}`).join(', ')}`, `Totalt: ${kr}`, '', o.paid ? 'Bestillingen er allerede betalt. Tusen takk!' : shop().vipps ? `Du kan betale med Vipps til ${shop().vipps}${o.no ? ` og skrive nummer ${o.no} i meldingen` : ''}. Har du allerede betalt, tusen takk!` : 'Du kan betale når du henter. Har du allerede betalt, tusen takk!', '', `Ha en fin dag, vi ses${dd === 1 ? ' i morgen' : dd === 0 ? ' i dag' : ''}!`, S.name || ''];
  return { subject: `Påminnelse${o.no ? `, bestilling nummer ${o.no}` : ''} – ${S.name || ''}`, body: L.join('\n') };
}
const remindBtns = o => { const r = reach(o); return `${r.mail ? btn('remind', t('E-mail'), { id: o.id, v: 'mail' }) : ''}${r.tel ? btn('remind', 'SMS', { id: o.id, v: 'sms' }) : ''}` };
function remindCard(e, inside) {
  const L = toRemind(e), T = today(); if (!L.length || (!inside && e.rem) || ![T, C.addDays(T, 1)].includes(e.date) || (!inside && L.every(o => o.rem))) return '';
  return `<section class="item reml"><h3>${t('Reminders to customers')}: ${esc(e.name)}, ${e.date === T ? t('today') : t('Tomorrow').toLowerCase()}</h3><p class="hint">${t('Each message is ready with number, order and total. Open it and press send.')}</p>${L.map(o => `<div class="line"><span>${noTag(o)}<b>${esc(o.name || t('Unnamed'))}</b><small>${money(C.orderTotal(o))}${o.rem ? ` · <span class="good">${t('opened')} ✓</span>` : ''}</small></span><span class="two">${remindBtns(o)}</span></div>`).join('')}${inside ? '' : btn('remDone', t('Not now'), { id: e.id }, 'quiet')}</section>`;
}
const remindCards = () => D.event.map(e => remindCard(e)).join('');
function shopView() {
  const h = shop(), F = (l, p, o) => field(l, 'settings', 'main', 'shop.' + p, h[p], o), web = shown().filter(p => p.web), dates = D.event.filter(e => e.shop && e.date >= today());
  if (!h.slug) return `<section class="item" id="shop"><h3>${t('Your order page')}</h3><p class="hint">${t('A page with your logo, dates and products. Put the link under your REKO post or on Instagram, and orders arrive here by themselves.')}</p><div class="cols">${dr('slug', t('Address of the page'), { def: slugOf(D.settings.name), cls: 'w2' })}${btn('makeShop', t('Create the page'), {}, 'main')}</div><p class="hint">…/b/?${esc(slugOf(draft.slug ?? D.settings.name))}</p></section>`;
  return `<section class="item" id="shop"><h3>${t('Your order page')}</h3>${h.on ? `<p><a href="${esc(shopUrl())}" target="_blank" rel="noopener">${esc(shopUrl().replace('https://', ''))}</a></p>` : `<p class="note">${t('The page is closed. Customers cannot see it.')}</p>`}<div class="foot">${h.on ? btn('copyShop', t('Copy the link'), {}, 'main') : ''}${btn('liveShop', h.on ? t('Close the page') : t('Open the page'), { v: h.on ? '' : '1' }, h.on ? 'quiet' : 'main')}</div>
  <p class="${web.length && dates.length ? 'hint' : 'note'}">${web.length} ${web.length === 1 ? t('Product').toLowerCase() : t('products')}, ${dates.length} ${dates.length === 1 ? t('date') : t('dates')}. ${t('Choose what is shown on each product, and turn on orders under Details on each date.')}</p>
  ${F(t('A few words about you'), 'intro', { type: 'area', rows: 3 })}<div class="grid">${F(t('E-mail customers can write to'), 'mail')}${F(t('Vipps number'), 'vipps')}${F(t('Ordering closes, days before'), 'cd', { type: 'num', ph: '1' })}${F(t('Ordering closes at (hour, 0–23)'), 'ch', { type: 'num', ph: '10' })}</div><p class="hint">${t('Your business name, org. no. and phone are shown too.')}</p></section>`;
}
const slugOf = s => String(s || '').toLowerCase().replace(/[øöó]/g, 'o').replace(/[åäàá]/g, 'a').replace(/æ/g, 'ae').replace(/[èéê]/g, 'e').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
function shopProduct(p) {
  if (!shop().slug) return '';
  return `<h3>${t('Order page')}</h3>${check(t('Show on my order page'), 'product', p.id, 'web', p.web)}${p.web ? `${n(p.sell) > 0 ? '' : `<p class="note">${t('Needs a price before customers can see it.')}</p>`}${p.alOk ? '' : `<p class="hint">${t('The page tells customers to ask you about allergens until you tick «Checked by me» under Food safety, Allergens.')}</p>`}<div class="grid">${field(t('Name customers see'), 'product', p.id, 'pn', p.pn, { ph: p.name })}</div>${field(t('Description'), 'product', p.id, 'desc', p.desc, { type: 'area', rows: 3 })}<div class="logo">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : ''}<label class="filebtn">${p.photo ? t('Change photo') : t('Add a photo')}<input type="file" id="photo" accept="image/*"></label>${p.photo ? btn('delPhoto', t('Remove'), {}, 'quiet') : ''}</div>` : ''}`;
}
// Everything behind us sits in one closed box, month by month once it is opened.
function archive(past) {
  const M = [...new Set(past.map(e => e.date.slice(0, 7)))], tot = L => money(sum(L.map(e => C.eventResult(e, D).gross)));
  return `<section class="arch"><button type="button" class="archh" data-a="past" aria-expanded="${!!ui.past}">${icon('box')}<span class="grow"><strong>${t('Past')}</strong><small>${past.length} ${past.length === 1 ? t('date') : t('dates')}</small></span><span class="right"><strong>${tot(past)}</strong></span><i>${ui.past ? '−' : '+'}</i></button>${ui.past ? M.map(m => { const L = past.filter(e => e.date.startsWith(m)); return `<div class="top"><h3>${day(m + '-01', { month: 'long', year: 'numeric' })}</h3><span>${tot(L)}</span></div><div class="list">${L.map(eventCard).join('')}</div>` }).join('') : ''}</section>`;
}
// What goes with a date when it is deleted.
function gone(e) {
  const R = C.eventResult(e, D), k = C.eventOrders(e, D).length;
  return [k || R.gross ? `${t('This also deletes')} ${k} ${k === 1 ? t('order') : t('orders')} ${t('and')} ${money(R.gross)} ${t('in sales from your accounts.')}` : t('Nothing has been sold on this date.'), e.site && e.date >= today() ? t('It also goes off your website within 10 minutes.') : ''].filter(Boolean).join(' ');
}
function orders() {
  if (ui.sel) { const e = db.get('event', ui.sel); if (e) return event(e); ui.sel = '' }
  if (!D.event.length) return empty(t('No dates yet'), t('Add your next REKO delivery, market or pick-up day. Then add the orders you receive.'), btn('newEvent', t('New date'), {}, 'main') + (shown().length ? '' : `<p>${t('Add your products first, so you can pick them in orders.')}</p>` + btn('tab', t('Add products'), { v: 'products' })));
  const T = today(), L = [...D.event].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')), up = L.filter(e => !e.date || e.date >= T), past = L.filter(e => e.date && e.date < T).reverse();
  return `<div class="top"><h2>${t('Coming up')}</h2>${btn('newEvent', t('New date'), {}, 'main')}</div><div class="list">${up.map(eventCard).join('') || `<p class="hint">${t('No dates yet')}</p>`}</div>${past.length ? archive(past) : ''}`;
}
const conto = R => `${line('− ' + t('Ingredients and packaging'), money(R.mat))}${R.waste ? line('− ' + t('Left-over goods'), money(R.waste)) : ''}${R.fee ? line('− ' + t('Payment fees'), money(R.fee)) : ''}${R.extra ? line('− ' + t('Extra costs'), money(R.extra)) : ''}${line('− ' + t('Labour and overheads'), money(R.work))}${line(t('Result'), money(R.result), 'total ' + (R.result < 0 ? 'bad' : ''))}`;
function event(e) {
  const R = C.eventResult(e, D), sub = ui.sub.ev || 'orders', L = C.eventOrders(e, D), k = L.length;
  const F = (l, p, o) => field(l, 'event', e.id, p, e[p], o);
  let body = '';
  if (sub === 'orders') {
    const q = ui.q.toLowerCase(), V = L.filter(o => (!ui.unpaid || !o.paid) && (!q || [o.no, o.name, o.contact, o.note].join(' ').toLowerCase().includes(q))).sort((a, b) => (a.no || 1e9) - (b.no || 1e9) || (a.name || '\uffff').localeCompare(b.name || '\uffff', locale()));
    body = `${remindCard(e, 1)}<div class="top">${btn('newOrder', t('New order'), {}, 'main')}${k > 4 ? `<div class="filter"><input id="q" type="search" data-k="ui" data-p="q" value="${esc(ui.q)}" placeholder="${t('Search orders')}" aria-label="${t('Search orders')}">${check(t('Unpaid only'), 'ui', '', 'unpaid', ui.unpaid)}</div>` : ''}</div>
    ${shown().length ? '' : `<p class="note">${t('Add your products first, so you can pick them in orders.')} ${btn('tab', t('Add products'), { v: 'products' })}</p>`}
    <div class="list">${V.map(o => order(o)).join('') || `<p class="hint">${k ? t('No order matches.') : t('No orders yet.')}</p>`}</div>`;
  }
  if (sub === 'counter') {
    const K = C.counter(e, D);
    body = `<p class="hint">${t('Tap + for each piece sold. At the end of the day, note what is left over.')}</p><p class="figure"><b>${money(R.desk)}</b> ${t('Sold at the counter')}</p>
    <div class="till"><div class="row head"><span>${t('Product')}</span><span>${t('Plan')}</span><span>${t('Sold')}</span><span>${t('Left over')}</span></div>${shown().map(p => `<div class="row"><span class="nm">${esc(p.name)}<small>${money(n(p.sell))}</small></span>
    ${field(t('Planned for the counter') + ': ' + esc(p.name), 'event', e.id, 'plan.' + p.id, (e.plan || {})[p.id], { type: 'num', bare: 1, cls: 'pl' })}<i class="cap">${t('Sold')}</i>${step('sold', p.id, (K[p.id] || {}).q || 0, p.name + ', ' + t('Sold'))}<i class="cap">${t('Left over')}</i>${step('left', p.id, (K[p.id] || {}).un || 0, p.name + ', ' + t('Left over'))}</div>`).join('')}</div>`;
  }
  if (sub === 'result') {
    body = `<div class="split"><section><h3>${t('Result')}</h3>${line(t('Sales'), money(R.gross))}${R.vat > .5 ? line(t('Sales excl. VAT'), money(R.net)) : ''}${conto(R)}${R.perHour !== null ? line(t('Your earnings per hour') + ` <small>(${num(R.hours)} ${t('hours')})</small>`, money(R.perHour)) : ''}<p class="hint">${e.costs ? t('Costs are locked as they were on this date.') : t("Calculated with today's recipe costs.")} ${R.stall ? '' : t('Add your hours at the stall under Details for a true hourly figure.')}</p>${e.costs ? btn('relock', t('Use current recipe costs instead')) : ''}</section>
    <section><h3>${t('Costs for the day')}</h3><p class="hint">${t('Stall fee, parking, fuel. Use a minus for money back.')}</p>${(e.extra || []).map((x, i) => `<div class="cols">${field(t('What'), 'event', e.id, `extra.${i}.d`, x.d, { cls: 'w2' })}${field(t('Amount'), 'event', e.id, `extra.${i}.kr`, x.kr, { type: 'num' })}${btn('delExtra', t('Remove'), { i }, 'quiet')}</div>`).join('')}${btn('addExtra', t('Add cost'))}</section></div>`;
  }
  if (sub === 'details') body = `<div class="grid">${F(t('Name'), 'name', { ph: t('e.g. REKO, market, pick-up') })}${F(t('Date'), 'date', { type: 'date' })}${F(t('Time'), 'time', { ph: '17:00–17:30' })}${F(t('Place'), 'place')}${F(t('Order deadline'), 'deadline')}${F(t('Your hours at the stall'), 'hours', { type: 'num' })}</div>${webDate(e)}${shopDate(e)}<div class="foot">${del('delEvent', 'ev', t('Delete this date and its orders'))}</div>${ask === 'ev' ? `<p class="hint">${gone(e)}</p>` : ''}`;
  const need = C.eventNeed(e, D), bring = D.product.filter(p => need[p.id]);
  return `<button type="button" class="back" data-a="close">← ${t('All dates')}</button><div class="head"><div><h2>${esc(e.name || t('Untitled date'))}</h2><p>${[day(e.date), e.time, e.place].filter(Boolean).map(esc).join(', ')}</p></div></div>
  <div class="figs"><div><span>${t('Sales')}</span><b>${money(R.gross)}</b></div><div><span>${t('Paid')}</span><b>${money(R.paid)}</b></div><div class="${R.gross - R.paid > .5 ? 'warn' : ''}"><span>${t('To collect')}</span><b>${money(R.gross - R.paid)}</b></div><div class="${R.result < 0 ? 'bad' : ''}"><span>${t('Result')}</span><b>${money(R.result)}</b></div></div>
  ${bring.length ? `<p class="bring"><b>${t('To bring')}:</b> ${bring.map(p => `<span>${num(need[p.id])} ${esc(p.name)}</span>`).join(' ')} ${btn('copyList', t('Copy order list'), {}, 'link')}</p>` : ''}
  ${seg('ev', [['orders', t('Orders') + (k ? ' ' + k : '')], ['counter', t('Counter')], ['result', t('Result')], ['details', t('Details')]], sub)}${body}`;
}
const noTag = o => o.no ? `<i class="no"><span class="vh">${t('Order number')} </span>${o.no}</i>` : '';
function order(o) {
  const tot = C.orderTotal(o), open = ui.open === o.id, its = (o.items || []).filter(i => n(i.qty));
  const tag = `<small class="${o.paid ? 'good' : 'due'}">${o.paid ? t('paid') : t('not paid')}${o.done ? ', ' + t('collected') : ''}</small>`;
  const head = `<button type="button" class="ord-h" data-a="toggle" data-id="${esc(o.id)}" aria-expanded="${open}"><span class="grow"><strong>${noTag(o)}${esc(o.name || t('Unnamed'))}${o.web ? ` <em>${t('website')}</em>` : ''}</strong><small>${its.map(i => num(n(i.qty)) + ' ' + esc(iname(i))).join(', ') || '…'}${o.note ? `<em>${esc(o.note)}</em>` : ''}</small></span><span class="right"><strong>${money(tot)}</strong>${tag}</span></button>`;
  const quick = `<div class="quick">${check(t('Paid'), 'order', o.id, 'paid', o.paid)}${check(t('Collected'), 'order', o.id, 'done', o.done)}</div>`;
  if (!open) return `<article class="ord${o.done ? ' off' : ''}">${head}${quick}</article>`;
  const F = (l, p, x) => field(l, 'order', o.id, p, o[p], x), refs = [...shown().map(p => p.id), ...its.map(i => i.ref).filter(r => r && !shown().some(p => p.id === r))];
  return `<article class="ord open">${head}<div class="grid">${F(t('Customer'), 'name')}${F(t('Phone or e-mail'), 'contact')}</div>
  ${its.filter(i => !i.ref).map(i => `<div class="note"><b>${num(n(i.qty))} ${esc(i.name || t('Unknown product'))}</b> (${money(n(i.kr))})${mapPick(i)}</div>`).join('')}
  <div class="pick">${refs.map(r => { const it = its.find(i => i.ref === r); return `<div class="row${it ? ' on' : ''}"><span class="nm">${esc(pname(r))}<small>${money(n(it ? it.kr : (prod(r) || {}).sell))}</small></span>${step('item', r, it ? n(it.qty) : 0, pname(r), { o: o.id })}</div>` }).join('')}</div>
  <div class="grid">${F(t('Note'), 'note')}</div>${(o.adjs || []).map((a, i) => `<div class="cols">${field(t('Change'), 'order', o.id, `adjs.${i}.t`, a.t, { opts: C.ADJ.map(k => [k, t(k)]) })}${field(t('What'), 'order', o.id, `adjs.${i}.d`, a.d, { cls: 'w2' })}${field(t('Amount'), 'order', o.id, `adjs.${i}.kr`, a.kr, { type: 'num' })}${btn('delAdj', t('Remove'), { id: o.id, i }, 'quiet')}</div>`).join('')}${btn('addAdj', t('Add a change (discount, extra cost)'), { id: o.id }, 'link')}${quick}${o.id.startsWith('s-') || !remindBtns(o) || !(db.get('event', o.ev) || {}).date ? '' : `<div class="foot"><span>${t('Send a reminder')}:</span>${remindBtns(o)}</div>`}<div class="foot">${btn('toggle', t('Done'), { id: o.id }, 'main')}${del('delOrder', 'o' + o.id, t('Delete order'), { id: o.id })}</div></article>`;
}

// A website product the app has not seen before: pick it once and every order with it is fixed.
const mapPick = i => `<label><span>${t('Which of your products is this?')}</span><select data-map="${esc(i.sid || '')}" data-name="${esc(i.name || '')}"><option value="">${t('Choose')}</option>${shown().map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}<option value="+">${t('Add it as a new product')}</option></select></label>`;
const unknown = () => { const U = {}; D.order.forEach(o => (o.items || []).forEach(i => { if (!i.ref) U[i.sid + '|' + i.name] = i })); return Object.values(U) };
function mapProduct(sid, name, id) {
  const hit = i => !i.ref && (sid ? i.sid === sid : i.name === name), one = D.order.flatMap(o => o.items || []).find(hit);
  if (id === '+') { id = uid(); db.put('product', id, { name, sell: one ? String(one.kr) : '', yield: '1', min: '', items: [], packs: [], mat: '', full: '', steps: '', al: {} }) }
  if (sid) { const p = db.get('product', id); db.patch('product', id, { site: [...new Set([...(p.site || []), sid])] }) }
  D.order.filter(o => (o.items || []).some(hit)).forEach(o => db.patch('order', o.id, { items: o.items.map(i => hit(i) ? { ref: id, qty: i.qty, kr: i.kr } : i) })); say(t('Saved. The app will recognise it from now on.'));
}

/* ---------- production ---------- */
function make() {
  const sub = ui.sub.make || 'todo'; let b = '';
  if (sub === 'todo') {
    const P = C.production(D);
    b = P.length ? P.map(d => { const ok = d.list.filter(x => x.done || !x.make).length; return `<section class="day"><div class="top"><h2>${day(d.date)}${d.date === today() ? ` (${t('today')})` : ''}</h2><span>${ok}/${d.list.length} ${t('ready')}</span></div><p class="hint">${d.events.map(e => esc(e.name || t('Untitled date'))).join(', ')}</p>
      ${d.list.map(x => `<label class="todo${x.done || !x.make ? ' on' : ''}"><input type="checkbox" data-a="done" data-id="${esc(d.date + '~' + x.p.id)}"${x.done || !x.make ? ' checked' : ''}${x.make ? '' : ' disabled'}><span class="grow">${esc(x.p.name)}<small>${x.from ? (x.make ? num(x.from) + ' ' + t('from stock') : t('all from stock')) : ''}${x.make && n(x.p.yield) > 1 ? `${x.from ? ', ' : ''}${num(x.make / n(x.p.yield))} ${t('batches')}` : ''}</small></span><b>${num(x.make || x.need)}</b></label>`).join('')}<details><summary>${t('Costs and customers')}</summary>${(() => { const R = d.events.map(e => C.eventResult(e, D)), S = k => sum(R.map(r => r[k])); return line(t('Sales'), money(S('gross'))) + conto({ mat: S('mat'), waste: S('waste'), fee: S('fee'), extra: S('extra'), work: S('work'), result: S('result') }) })()}${d.events.flatMap(e => C.eventOrders(e, D)).map(o => line(`${esc(o.name || t('Unnamed'))} <small>${(o.items || []).filter(i => n(i.qty)).map(i => i.qty + ' ' + esc(iname(i))).join(', ')}</small>`, o.paid ? t('paid') : t('not paid'))).join('')}</details></section>` }).join('')
      : empty(t('Nothing to make'), t('When a coming date has orders or a counter plan, the pieces to make show up here.'));
  }
  if (sub === 'buy') {
    const S = C.shopping(D), q = (x, u) => { const k = C.baseUnit(u); return k === 'pcs' ? num(Math.ceil(x)) + ' ' + t('pcs') : x >= 1000 ? num(x / 1000, 2) + (k === 'g' ? ' kg' : ' l') : num(x, 0) + ' ' + k }, row = (l, a, kr) => `<div class="line"><span>${esc(l)}</span><b>${a}<small>${money(kr)}</small></b></div>`;
    b = S.ing.length || S.pack.length ? `<p class="hint">${t('Ingredients for everything still to make, worked out from your recipes.')} ${t('What you already have at home is not subtracted.')}</p><div class="split"><section><h3>${t('Ingredients')}</h3>${S.ing.map(x => row(x.i.name, q(x.q, x.i.unit), x.kr)).join('')}</section><section><h3>${t('Packaging')}</h3>${S.pack.map(x => row(x.i.name, num(Math.ceil(x.q)) + ' ' + t('pcs'), x.kr)).join('')}${line(t('Estimated cost'), money(sum([...S.ing, ...S.pack].map(x => x.kr))), 'total')}</section></div>` : empty(t('Nothing to buy'), t('Ingredients for everything still to make, worked out from your recipes.'));
    if (S.missing.length) b += `<p class="note">${t('No recipe yet:')} ${S.missing.map(esc).join(', ')}</p>`;
  }
  if (sub === 'stock') {
    const V = Object.values(C.stock(D)).filter(s => prod(s.ref));
    b = `<div class="split"><section>${V.length ? `<div class="row3 head"><span>${t('Product')}</span><span>${t('In stock')}</span><span>${t('Reserved')}</span><span>${t('Free')}</span></div>${V.map(s => `<div class="row3"><span>${esc(pname(s.ref))}</span><span>${num(s.left)}</span><span>${num(s.booked)}</span><b class="${s.free < 0 ? 'bad' : ''}">${s.free < 0 ? `${num(-s.free)} <small>${t('short')}</small>` : num(s.free)}</b></div>`).join('')}` : `<h3>${t('Nothing in stock')}</h3>`}<p class="hint">${t('Note what you put in the freezer or on the shelf. Sales are subtracted by themselves.')}</p></section>
    <section class="panel"><h3>${t('Put in stock')}</h3>${dr('mv_ref', t('Product'), { opts: [['', t('Choose')], ...shown().map(p => [p.id, p.name])] })}<div class="cols">${dr('mv_qty', t('Quantity'), { type: 'num' })}${dr('mv_date', t('Date'), { type: 'date', def: today() })}</div><div class="foot">${btn('move', t('Put in stock'), { v: 'in' }, 'main')}${btn('move', t('Take out'), { v: 'out' })}</div><p class="hint">${t('Taken out: thrown away or given away.')}</p></section></div>
    ${D.move.length ? `<h3>${t('History')}</h3>${[...D.move].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 60).map(m => `<div class="line"><span>${short(m.date)}: ${esc(pname(m.ref))}</span><b>${m.t === 'out' ? '−' : '+'}${num(n(m.qty))} ${del('delMove', 'm' + m.id, t('Remove'), { id: m.id })}</b></div>`).join('')}` : ''}`;
  }
  return seg('make', [['todo', t('To make')], ['buy', t('Shopping list')], ['stock', t('Stock')]], sub) + b;
}

/* ---------- products ---------- */
function products() {
  if (ui.sel) { const p = db.get('product', ui.sel); if (p) return product(p); ui.sel = '' }
  const sub = ui.sub.prod || 'list'; let b = '';
  if (sub === 'list') {
    const row = p => { const c = C.productCost(p, D), has = c.net > 0, known = c.full > 0, w = has && known ? Math.max(0, Math.min(100, c.pct)) : 0; return `<button type="button" class="prod" data-a="open" data-id="${esc(p.id)}"><span class="grow"><strong>${esc(p.name || t('Unnamed'))}</strong><small>${has ? (known ? `${money(c.full, 2)} → ${money(n(p.sell))}` : t('no recipe')) : t('no price')}</small></span><span class="bar" aria-hidden="true"><i class="${c.pct < n(D.settings.target) ? 'low' : ''}" style="width:${w}%"></i></span><b class="${has && known && c.margin < 0 ? 'bad' : ''}">${has && known ? pct(c.pct) : '–'}<small>${t('margin')}</small></b></button>` };
    const hid = D.product.filter(p => p.off), vis = D.product.filter(p => !p.off).sort((a, b) => (a.name || '\uffff').localeCompare(b.name || '\uffff', locale()));
    b = vis.length ? `<div class="top"><h2>${t('Products')}</h2>${btn('newProduct', t('New product'), {}, 'main')}</div><div class="list">${vis.map(row).join('')}</div>` : empty(t('No products yet'), t('Start with what you sell most. A name and a price are enough; add the recipe when you have time.'), btn('newProduct', t('New product'), {}, 'main'));
    if (hid.length) b += `<h3>${t('Hidden')}</h3><div class="list">${hid.map(row).join('')}</div>`;
  } else {
    const ing = sub === 'ing', kind = ing ? 'ingredient' : 'packaging';
    b = `<p class="hint">${t('Type what you pay for a pack. The price per kilo, litre or piece follows.')}</p>${D[kind].map(x => { const F = (l, p, o) => field(l, kind, x.id, p, x[p], o), u = C.baseUnit(x.unit), c = ing ? C.ingredientCost(x) : C.packCost(x), h = ing ? C.allergenHints(x.name).filter(a => !(x.al || {})[a]) : [];
      return `<section class="item"><div class="cols">${F(t('Name'), 'name', { cls: 'w2' })}${F(t('Price'), 'price', { type: 'num' })}${F(ing ? t('Pack size') : t('Pieces in pack'), 'qty', { type: 'num' })}${ing ? F(t('Unit'), 'unit', { opts: ['kg', 'g', 'l', 'ml', 'pcs'].map(k => [k, k === 'pcs' ? t('pcs') : k]) }) : ''}<p class="unit">${money(ing && u !== 'pcs' ? c * 1000 : c, 2)}/${ing ? (u === 'pcs' ? t('pcs') : u === 'g' ? 'kg' : 'l') : t('pcs')}</p></div>
      ${ing ? `<details><summary>${t('Allergens')}: ${C.ALLERGENS.filter(a => (x.al || {})[a]).map(t).join(', ') || t('none')}${h.length ? ` <em>${t('Check:')} ${h.map(t).join(', ')} ${t('missing?')}</em>` : ''}</summary><div class="tags">${C.ALLERGENS.map(a => check(t(a), kind, x.id, 'al.' + a, (x.al || {})[a])).join('')}</div></details>` : ''}${del('delPart', kind + x.id, t('Remove'), { id: x.id, v: kind })}</section>` }).join('')}${btn('addPart', ing ? t('New ingredient') : t('New packaging'), { v: kind }, 'main')}`;
  }
  return seg('prod', [['list', t('Products')], ['ing', t('Ingredients')], ['pack', t('Packaging')]], sub) + b;
}
function product(p) {
  const c = C.productCost(p, D), F = (l, k, o) => field(l, 'product', p.id, k, p[k], o), A = C.productAllergens(p, D), tg = n(D.settings.target);
  const rows = (key, L, unit) => (p[key] || []).map((x, i) => { const g = L.find(q => q.id === x.ref); return `<div class="cols">${field(key === 'items' ? t('Ingredients') : t('Packaging'), 'product', p.id, `${key}.${i}.ref`, x.ref, { cls: 'w2', bare: 1, opts: [['', t('Choose')], ...L.map(q => [q.id, q.name || t('Unnamed')])] })}${field(t('Quantity'), 'product', p.id, `${key}.${i}.qty`, x.qty, { type: 'num', bare: 1 })}<p class="unit">${g ? (unit ? unit(g) : t('pcs')) : ''}</p>${btn('delRow', t('Remove'), { v: key, i }, 'quiet')}</div>` }).join('');
  const parts = c.recipe ? [['ing', t('Ingredients'), c.ing], ['pack', t('Packaging'), c.pack], ['labour', t('Labour'), c.labour], ['over', t('Overheads'), c.over]] : [];
  return `<button type="button" class="back" data-a="close">← ${t('All products')}</button><h2>${esc(p.name || t('New product'))}</h2>${p.off ? `<p class="note">${t('Hidden, because it is used in orders. You can show it again here.')} ${btn('unhide', t('Show in lists again'))}</p>` : ''}
  <div class="grid">${F(t('Name'), 'name')}${F(t('Price per piece'), 'sell', { type: 'num' })}${F(t('Pieces per batch'), 'yield', { type: 'num' })}${F(t('Minutes of work per batch'), 'min', { type: 'num' })}</div>
  <div class="figs three"><div><span>${t('Cost per piece')}</span><b>${money(c.full, 2)}</b></div><div class="${c.margin < 0 ? 'bad' : ''}"><span>${t('Margin')}</span><b>${c.net ? money(c.margin, 2) : '–'}</b><small>${c.net ? pct(c.pct) + ' ' + t('of the price') + ', ' + t('target') + ' ' + pct(tg) : ''}</small></div><div><span>${t('Price for your target margin')}</span><b>${money(c.suggest, 2)}</b></div></div>
  ${c.net && c.margin < 0 ? `<p class="note bad">${t('You lose money on each piece at this price.')}</p>` : ''}
  ${c.recipe && c.batch > 0 ? `<div class="stack" aria-hidden="true">${parts.map(([k, , v]) => `<i class="${k}" style="width:${v / c.batch * 100}%"></i>`).join('')}</div><div class="keys">${parts.map(([k, l, v]) => `<span><i class="${k}"></i>${l} <b>${money(v, 0)}</b></span>`).join('')}</div>` : `<p class="hint">${t('Without a recipe you can type the costs yourself.')}</p><div class="grid">${F(t('Ingredients and packaging per piece'), 'mat', { type: 'num' })}${F(t('Full cost per piece'), 'full', { type: 'num' })}</div>`}
  <div class="split"><section><h3>${t('Recipe for one batch')}</h3>${D.ingredient.length ? rows('items', D.ingredient, g => C.baseUnit(g.unit) === 'pcs' ? t('pcs') : C.baseUnit(g.unit)) + btn('addRow', t('Add ingredient'), { v: 'items' }) : `<p class="hint">${t('First add ingredients with prices under Ingredients.')}</p>`}</section><section><h3>${t('Packaging per piece')}</h3>${rows('packs', D.packaging)}${D.packaging.length ? btn('addRow', t('Add packaging'), { v: 'packs' }) : `<p class="hint">${t('New packaging')}: ${t('Products')} → ${t('Packaging')}</p>`}</section></div>
  ${shopProduct(p)}<h3>${t('Allergens')}</h3>${allergenTags(p, A)}<h3>${t('Method')}</h3>${F(t('Method'), 'steps', { type: 'area', rows: 6, bare: 1 })}<div class="foot">${del('delProduct', 'p' + p.id, t('Delete product'))}</div>`;
}
const allergenTags = (p, A) => `<div class="tags">${C.ALLERGENS.map(a => A.auto[a] ? `<label class="chk"><input type="checkbox" checked disabled><span>${t(a)}<small> ${t('from the recipe')}</small></span></label>` : check(t(a), 'product', p.id, 'al.' + a, (p.al || {})[a])).join('')}</div>`;

/* ---------- money ---------- */
function moneyTab() {
  const sub = ui.sub.money || 'month';
  return seg('money', [['month', t('Month')], ['insight', t('What pays')], ['vipps', 'Vipps'], ['year', t('Year')], ['gear', t('Equipment')]], sub) + (sub === 'month' ? monthView() : sub === 'insight' ? insightView() : sub === 'vipps' ? vippsView() : sub === 'year' ? yearView() : gearView()) + `<p class="hint gap">${t('For your own overview. Your accounts and tax return still need an approved accounting system.')}</p>`;
}
const pager = (a, l, x, y) => `<div class="pager">${btn(a, '‹', { d: -1 }).replace('<button', `<button aria-label="${x}"`)}<h2>${l}</h2>${btn(a, '›', { d: 1 }).replace('<button', `<button aria-label="${y}"`)}</div>`;
function monthView() {
  const m = ui.m, M = C.month(D, m), B = C.month(D, C.addMonths(m, -1)), S = D.settings, goal = n(S.goal), top = Math.max(M.income, M.costs + M.dep + M.tax + M.debt, 1), w = v => Math.max(0, v) / top * 100;
  const rows = k => D.money.filter(x => x.t === k && (x.date || '').startsWith(m)).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(x => { const F = (l, p, o) => field(l, 'money', x.id, p, x[p], o); return `<div class="cols mrow">${F(t('Date'), 'date', { type: 'date' })}${F(t('What'), 'd', { cls: 'w2' })}${k === 'out' ? F(t('Category'), 'c', { opts: C.COSTS.map(c => [c, t(c)]) }) : ''}${F(t('Amount'), 'a', { type: 'num' })}${btn('delMoney', t('Remove'), { id: x.id }, 'quiet')}</div>` }).join('');
  return `${pager('month', monthName(m), t('Previous month'), t('Next month'))}
  <div class="result"><div><span>${t('Left for you')}</span><b class="${M.own < 0 ? 'bad' : ''}">${money(M.own)}</b>${goal ? `<small>${t('Your goal')} ${money(goal)}: ${M.own >= goal ? t('reached') : money(goal - M.own) + ' ' + t('to go')}</small>` : ''}${B.income ? `<small>${t('Previous month')}: ${money(B.own)}</small>` : ''}${M.coming > .5 ? `<small>${t('Includes sales still to come:')} ${money(M.coming)}</small>` : ''}</div>
  <div class="flow"><div><span>${t('Income')}</span><i class="in" style="width:${w(M.income)}%"></i><b>${money(M.income)}</b></div><div><span>${t('Expenses')}</span><i class="out" style="width:${w(M.costs)}%"></i><b>${money(M.costs)}</b></div>${M.dep ? `<div><span>${t('Equipment')}</span><i class="out" style="width:${w(M.dep)}%"></i><b>${money(M.dep)}</b></div>` : ''}${M.taxPct ? `<div><span>${t('Set aside for tax')}</span><i class="tax" style="width:${w(M.tax)}%"></i><b>${money(M.tax)}</b></div>` : ''}${M.debt ? `<div><span>${t('Loan instalment')}</span><i class="out" style="width:${w(M.debt)}%"></i><b>${money(M.debt)}</b></div>` : ''}</div></div>
  ${M.double ? `<p class="note">${t('You may be counting ingredients twice: you typed real purchases and the estimate from recipes is on.')} ${btn('estOff', t('Turn the estimate off'))}</p>` : ''}
  <section><h3>${t('Income')}</h3>${line(`${t('Orders and counter')} (${M.events} ${M.events === 1 ? t('date') : t('dates')})`, money(M.sales))}${rows('in')}${btn('addMoney', t('Add income'), { v: 'in' })}</section>
  <section class="gap"><h3>${t('Expenses')}</h3>${S.est ? line(t('Ingredients and packaging, estimated from recipes'), money(M.est)) : ''}${M.waste ? line(t('Left-over and discarded goods'), money(M.waste)) : ''}${M.fee ? line(`${t('Payment fees')} <small>(${M.feeReal ? t('from the Vipps report') : t('estimate')})</small>`, money(M.fee)) : ''}${M.extra ? line(t('Costs from your dates'), money(M.extra)) : ''}${M.dep ? line(t('Equipment, spread over its life'), money(M.dep)) : ''}${rows('out')}<div class="foot">${btn('addMoney', t('Add expense'), { v: 'out' })}${btn('copyExp', t('Copy last month\'s expenses'), {}, 'link')}</div>${M.doubleFee ? `<p class="note">${t('Fees may be counted twice: they are already included above.')}</p>` : ''}<p class="hint">${t('Amounts without VAT if you are VAT registered.')}</p>${check(t('Estimate ingredients and packaging from recipes'), 'settings', 'main', 'est', S.est)}</section>
  <section class="gap"><h3>${t('Result')}</h3>${line(t('Income'), money(M.income))}${line('− ' + t('Expenses'), money(M.costs))}${line('− ' + t('Equipment'), money(M.dep))}${line(t('Profit'), money(M.profit), 'total')}${line(`− ${t('Set aside for tax')} (${pct(M.taxPct)})`, money(M.tax))}${M.debt ? line('− ' + t('Loan instalment'), money(M.debt)) : ''}${line(t('Left for you'), money(M.own), 'total ' + (M.own < 0 ? 'bad' : ''))}</section>
  <section class="gap"><h3>${t('Key figures')}</h3>${line(t('Cost of ingredients and packaging'), M.income ? pct(M.food / M.income * 100) : '–')}${line(t('staff'), M.income ? pct(M.staff / M.income * 100) : '–')}${line(t('Break-even income'), M.even ? money(M.even) : '–')}${M.even ? line(M.income >= M.even ? t('Above break-even') : t('Below break-even'), money(Math.abs(M.income - M.even))) : ''}${M.perHour !== null ? line(`${t('Your earnings per hour')} <small>(${num(M.hours)} ${t('hours')})</small>`, money(M.perHour)) : ''}${M.vat > .5 ? line(t('VAT in your sales'), money(M.vat)) : ''}${M.due > .5 ? line(t('Still to collect from customers'), money(M.due)) : ''}</section>
  <section class="gap"><h3>${t('Money left in the account')}</h3><p class="hint">${t('Profit is not the same as cash. Equipment is paid at once, and loan repayments are not a cost.')}</p>${line(t('Left for you'), money(M.own))}${M.dep > .5 ? line('+ ' + t('Equipment, spread over its life'), money(M.dep)) : ''}${M.bought ? line('− ' + t('Equipment bought this month'), money(M.bought)) : ''}${M.loan ? line('− ' + t('loan'), money(M.loan)) : ''}${line(t('Change in cash, after tax'), money(M.cash), 'total ' + (M.cash < 0 ? 'bad' : ''))}</section>`;
}
function insightView() {
  const y = ui.span || '3', T = today(), from = y === 'all' ? '0000' : C.addMonths(T.slice(0, 7), 1 - n(y)) + '-01', A = C.analysis(D, from, '9999', T), top = Math.max(...A.products.map(p => Math.abs(p.contrib)), 1), topW = Math.max(...A.places.map(p => Math.abs(p.contrib)), 1);
  const row = (x, name, k, m) => `<div class="rank"><b>${esc(name)}</b><span>${k}</span><span>${money(x.net)}</span><span>${x.pct === null ? '–' : pct(x.pct)}</span><b class="${x.contrib < 0 ? 'bad' : ''}">${money(x.contrib)}</b><i class="${x.contrib < 0 ? 'neg' : ''}" style="width:${Math.abs(x.contrib) / m * 100}%"></i></div>`;
  const head = (a, b) => `<div class="rank head"><span>${a}</span><span>${b}</span><span>${t('Sales')}</span><span>${t('Margin')}</span><span>${t('Leaves')}</span></div>`;
  const pick = `<div class="seg">${[['1', t('This month')], ['3', t('3 months')], ['12', t('12 months')], ['all', t('Everything')]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === y}" data-a="span" data-v="${k}">${l}</button>`).join('')}</div>`;
  if (!A.products.length) return pick + empty(t('Nothing to compare yet'), t('After your first dates you see here which products and places earn the most.'));
  const best = A.products[0], hour = [...A.products].filter(p => p.perHour !== null).sort((a, b) => b.perHour - a.perHour), low = A.products.at(-1), waste = [...A.products].sort((a, b) => b.waste - a.waste)[0], place = [...A.places].filter(p => p.dates).sort((a, b) => b.contrib / b.dates - a.contrib / a.dates)[0];
  return `${pick}<ul class="find"><li><b>${esc(pname(best.ref))}</b> ${t('leaves the most:')} ${money(best.contrib)}</li>${hour[0] ? `<li><b>${esc(pname(hour[0].ref))}</b> ${t('pays your time best:')} ${money(hour[0].perHour)} ${t('per hour of work')}</li>` : ''}${low !== best ? `<li><b>${esc(pname(low.ref))}</b> ${t('leaves the least:')} ${money(low.contrib)}</li>` : ''}${waste && waste.waste > 1 ? `<li><b>${esc(pname(waste.ref))}</b> ${t('costs the most in left-overs:')} ${money(waste.waste)}</li>` : ''}${A.places.length > 1 && place ? `<li><b>${esc(place.name || t('Untitled date'))}</b> ${t('is your best place, per date:')} ${money(place.contrib / place.dates)}</li>` : ''}</ul>
  <h3>${t('Products')}</h3>${head(t('Product'), t('Sold'))}${A.products.map(x => row(x, pname(x.ref), num(x.q), top)).join('')}<p class="hint">${t('Leaves = sales minus VAT, ingredients, packaging, fees and left-overs. Your own hours, rent and other fixed costs come out of this.')}</p>
  <h3>${t('Places')}</h3>${head(t('Place'), t('Per hour'))}${A.places.map(x => row(x, `${x.name || t('Untitled date')} (${x.dates})`, x.perHour === null ? '–' : money(x.perHour), topW)).join('')}${A.places.some(x => x.noHours) ? `<p class="hint">${t('Some dates have no stall hours, so the hourly figure looks better than it is.')}</p>` : ''}`;
}
function vippsView() {
  const m = ui.m, L = C.payDays(D, m), has = L.some(x => x.k), S = k => sum(L.map(x => x[k])), M = C.month(D, m);
  return `${pager('month', monthName(m), t('Previous month'), t('Next month'))}${has ? `<div class="figs"><div><span>${t('Received with Vipps')}</span><b>${money(S('got'))}</b></div><div><span>${t('Fees')}</span><b>${money(S('fee'))}</b><small>${S('got') > 0 ? num(S('fee') / S('got') * 100, 2) + ' %' : ''}</small></div><div><span>${t('Paid to you')}</span><b>${money(S('got') - S('fee'))}</b></div><div><span>${t('Payments')}</span><b>${num(S('k'))}</b></div></div>
  <h3>${t('Vipps against your sales')}</h3><p class="hint">${t('A large difference means a sale you forgot to record, cash, or a payment made on another day.')}</p><div class="rank four head"><span>${t('Date')}</span><span>Vipps</span><span>${t('Your sales')}</span><span>${t('Difference')}</span></div>${L.map(x => { const d = x.got - x.sold; return `<div class="rank four"><span>${short(x.date)}</span><span>${money(x.got)}</span><span>${money(x.sold)}</span><b class="${Math.abs(d) > Math.max(50, x.sold * .03) ? 'bad' : 'good'}">${d > 0 ? '+' : ''}${money(d)}</b></div>` }).join('')}<div class="rank four"><b>${t('Total')}</b><span>${money(S('got'))}</span><span>${money(S('sold'))}</span><b>${money(S('got') - S('sold'))}</b></div>` : `<p class="hint">${t('No Vipps report for this month yet.')}</p>`}
  <section class="panel gap"><h3>${t('Bring in your Vipps payments')}</h3><ol><li>${t('Open')} <a href="https://portal.vippsmobilepay.com" target="_blank" rel="noopener">portal.vippsmobilepay.com</a></li><li>${t('Go to Reports and download the report as CSV. Leave Personal information off.')}</li><li>${t('Choose the file here. You can use the same file again: nothing is counted twice.')}</li></ol><div class="foot"><label class="filebtn main">${t('Choose the Vipps report')}<input type="file" id="vfile" accept=".csv,text/csv"></label>${has ? del('delPay', 'pay', t('Remove this month\'s report')) : ''}</div><p class="hint">${t('Vipps numbers cannot be connected automatically without an approved accounting partner. Names and phone numbers in the file are not read.')}</p></section>`;
}
function yearView() {
  const L = Array.from({ length: 12 }, (_, i) => { const m = ui.y + '-' + String(i + 1).padStart(2, '0'); return { m, ...C.month(D, m) } }), top = Math.max(...L.map(x => Math.abs(x.own)), 1), s = k => sum(L.map(x => x[k]));
  return `${pager('year', ui.y, t('Previous year'), t('Next year'))}<div class="year"><div class="yr head"><span>${t('Month')}</span><span>${t('Income')}</span><span>${t('Expenses')}</span><span>${t('Left for you')}</span></div>${L.map(x => `<button type="button" class="yr" data-a="goMonth" data-v="${x.m}"><span>${day(x.m + '-01', { month: 'short' }).replace('.', '')}</span><span>${money(x.income)}</span><span>${money(x.costs + x.dep + x.debt)}</span><b class="${x.own < 0 ? 'bad' : ''}">${money(x.own)}<i style="width:${Math.abs(x.own) / top * 100}%"></i></b></button>`).join('')}<div class="yr sum"><span>${t('Total')}</span><span>${money(s('income'))}</span><span>${money(s('costs') + s('dep') + s('debt'))}</span><b>${money(s('own'))}</b></div></div>`;
}
const gearView = () => `<p class="hint">${t('Equipment and loans, spread over time')}.</p>${D.asset.map(a => { const F = (l, p, o) => field(l, 'asset', a.id, p, a[p], o); return `<section class="item"><div class="cols">${F(t('What'), 'n', { cls: 'w2' })}${F(t('Price'), 'cost', { type: 'num' })}${F(t('Years of use'), 'yrs', { type: 'num' })}${F(t('Bought'), 'from', { type: 'month' })}${check(t('This is a loan I pay back'), 'asset', a.id, 'loan', a.loan)}<p class="unit">${money(C.depreciation(a, today().slice(0, 7)))}/${t('Month').toLowerCase()}</p></div>${del('delAsset', 'a' + a.id, t('Remove'), { id: a.id })}</section>` }).join('')}${btn('addAsset', t('Add equipment'), {}, 'main')}`;

/* ---------- food safety ---------- */
const DAILY = ['bench', 'tools', 'sink', 'floor', 'waste'], WEEKLY = ['cold', 'oven', 'dry', 'pests', 'boxes'];
const LOGS = { temp: 'Temperatures', cool: 'Cooling', heat: 'Reheating at the stall', goods: 'Goods received', dev: 'Deviation', train: 'Training', review: 'Yearly review' };
const logText = x => ({ temp: () => `${esc(x.un)}: ${esc(x.v)} °C${x.act ? ', ' + esc(x.act) : ''}`, cool: () => `${esc(x.p)}: ${esc(x.v0)} °C ${esc(x.h0)} → ${esc(x.v1)} °C ${esc(x.h1)}`, heat: () => `${esc(x.p)}: ${esc(x.v)} °C`, goods: () => [x.s, x.p, x.l, x.v ? x.v + ' °C' : ''].filter(Boolean).map(esc).join(', '), dev: () => [x.what, x.why, x.act, x.prev].filter(Boolean).map(esc).join('. ') })[x.t]?.() ?? esc(x.what);
function safety() {
  const sub = ui.sub.safe || 'today', S = D.settings, T = today(), wk = 'W' + C.monday(T); let b = '';
  if (sub === 'today') {
    const cl = (id, L) => { const c = db.get('clean', id) || {}; return L.map(k => `<label class="todo${c[k] ? ' on' : ''}"><input type="checkbox" data-k="clean" data-id="${id}" data-p="${k}"${c[k] ? ' checked' : ''}><span class="grow">${t(k)}</span></label>`).join('') };
    b = `<section><h2>${t('Temperatures')}</h2><p class="hint">${t('Once a day on days you produce or store food.')} ${S.units.some(u => u.k === 'freeze') ? t('For a freezer you can type 18; it is saved as −18.') : ''}</p><div class="units">${S.units.map(u => { const last = D.log.filter(x => x.t === 'temp' && x.d === T && x.u === u.id).sort((a, b) => (a.h || '').localeCompare(b.h || '')).at(-1), v = draft['t_' + u.id], hot = v && !C.tempOk(u.k, v);
      return `<div class="unitc${last ? (last.ok ? ' ok' : ' bad') : ''}"><h3>${esc(u.n || t(u.k === 'freeze' ? 'Freezer' : 'Fridge'))}</h3><p class="deg">${last ? esc(String(last.v).replace('-', '−')) + ' °C' : '–'}<small>${last ? esc(last.h) : t('max') + ' ' + (u.k === 'freeze' ? '−18' : '4') + ' °C'}</small></p><div class="cols">${dr('t_' + u.id, '°C', { type: 'num', bare: 1 })}${btn('temp', t('Record'), { id: u.id }, 'main')}</div>${hot ? dr('a_' + u.id, t('Too warm. What did you do?'), { ph: t('e.g. adjusted thermostat, moved food, measured again') }) : ''}</div>` }).join('')}</div></section>
    <div class="split gap"><section><h2>${t('Cleaning today')}</h2>${cl(T, DAILY)}</section><section><h2>${t('Cleaning this week')}</h2>${cl(wk, WEEKLY)}</section></div>`;
  }
  if (sub === 'log') {
    const k = ui.log, F = { cool: [['p', t('Product')], ['v0', t('Start °C'), 'num'], ['h0', t('Start time'), 'time'], ['v1', t('End °C'), 'num'], ['h1', t('End time'), 'time']], heat: [['p', t('Product')], ['v', t('Core °C'), 'num']], goods: [['s', t('Supplier')], ['p', t('Product')], ['l', t('Batch or best before')], ['v', t('°C if chilled'), 'num']], dev: [['what', t('What happened')], ['why', t('Cause')], ['act', t('What you did')], ['prev', t('How to avoid it')]], train: [['what', t('Topic')]], review: [['what', t('What you checked or changed')]] }[k];
    const L = D.log.filter(x => x.t === k).sort((a, b) => ((b.d || '') + (b.h || '')).localeCompare((a.d || '') + (a.h || '')));
    b = `${field(t('Type'), 'ui', '', 'log', k, { opts: Object.entries(LOGS).map(([q, l]) => [q, t(l)]) })}${k === 'heat' ? `<p class="hint">${t('Core temperature of one piece per batch. Aim for at least 75 °C.')}</p>` : k === 'cool' ? `<p class="hint">${t('From 60 °C to below 10 °C within')} ${n(S.coolMax)} ${t('minutes, then into the fridge.')}</p>` : ''}
    ${F ? `<section class="panel"><h3>${t('New entry')}</h3><div class="grid">${F.map(([q, l, ty]) => dr('l_' + q, l, { type: ty })).join('')}</div>${k === 'goods' ? check(t('Goods are fine'), '_', 'd', 'l_ok', draft.l_ok) : ''}<div class="foot">${btn('log', t('Record'), {}, 'main')}</div></section>` : ''}
    ${L.slice(0, 100).map(x => `<div class="line"><span>${short(x.d)} ${esc(x.h || '')}: ${logText(x)}</span><b class="${x.ok === false ? 'bad' : ''}">${x.ok === false ? t('not ok') : ''} ${del('delLog', 'l' + x.id, t('Remove'), { id: x.id })}</b></div>`).join('') || `<p class="hint">${t('Nothing recorded yet.')}</p>`}`;
  }
  if (sub === 'all') b = `<p class="hint">${t('Comes from the ingredients you ticked, plus what you add here. Check each product yourself before you rely on it.')}</p>${btn('copyAl', t('Copy allergen list'))}${shown().map(p => { const A = C.productAllergens(p, D); return `<section class="item"><div class="top"><h3>${esc(p.name)}</h3>${check(t('Checked by me'), 'product', p.id, 'alOk', p.alOk)}</div>${allergenTags(p, A)}</section>` }).join('')}`;
  if (sub === 'plan') {
    const P = S.plan || {}, ok = PLAN.filter(([k]) => (P[k] || {}).ok).length;
    b = `<p>${t('A starting point in Norwegian, since that is what an inspector reads. Change every section so it matches what you really do, then tick it.')}</p><div class="top"><b>${ok}/${PLAN.length} ${t('sections reviewed')}</b>${btn('dossier', t('Download plan and log'), {}, 'main')}</div>${PLAN.map(([k, h, x]) => `<section class="item" lang="nb"><h3>${h}</h3>${field(h, 'settings', 'main', `plan.${k}.x`, (P[k] || {}).x ?? x, { type: 'area', rows: 5, bare: 1 })}<div class="top" lang="${lang}">${check(t('This matches how I work'), 'settings', 'main', `plan.${k}.ok`, (P[k] || {}).ok)}${(P[k] || {}).x !== undefined ? btn('planReset', t('Reset text'), { v: k }, 'quiet') : ''}</div></section>`).join('')}`;
  }
  return seg('safe', [['today', t('Today')], ['log', t('Log')], ['all', t('Allergens')], ['plan', t('Plan and routines')]], sub) + b;
}
function dossier() {
  const S = D.settings, d = x => esc((x || '').split('-').reverse().join('.')), tb = (h, R) => R.length ? `<table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${R.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>` : '<p>Ingen registreringer.</p>', by = k => D.log.filter(x => x.t === k).sort((a, b) => ((a.d || '') + (a.h || '')).localeCompare((b.d || '') + (b.h || ''))), ok = x => x.ok ? 'Ja' : '<b>Nei</b>', P = S.plan || {}, l0 = lang; setLang('nb');
  const h = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Internkontroll ${esc(S.name)}</title><style>body{font:15px/1.5 Arial,sans-serif;max-width:900px;margin:auto;padding:20px;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;padding:5px 7px;text-align:left;vertical-align:top}p.x{white-space:pre-line}h2{margin-top:36px}</style></head><body>${logo() ? `<img src="${logo()}" alt="" style="max-height:90px;max-width:260px">` : ''}<h1>Internkontroll: ${esc(S.name)}</h1><p>Ansvarlig: ${esc(S.person || '')}<br>Org.nr.: ${esc(S.orgnr || '')}<br>${esc(S.address || '')}<br>${esc(S.phone || '')}<br>Skrevet ut ${d(today())}</p>
  ${PLAN.map(([k, t0, x]) => `<h3>${t0}</h3><p class="x">${esc((P[k] || {}).x ?? x)}</p>${(P[k] || {}).ok ? '' : '<p><i>(Forslag, ikke gjennomgått av virksomheten)</i></p>'}`).join('')}
  <h2>Allergenoversikt</h2>${tb(['Produkt', 'Allergener', 'Kontrollert'], shown().map(p => [esc(p.name), C.productAllergens(p, D).all.map(t).join(', ') || 'Ingen registrert', p.alOk ? 'Ja' : 'Nei']))}
  <h2>Temperaturer</h2>${tb(['Dato', 'Kl.', 'Enhet', '°C', 'OK', 'Tiltak', 'Sign.'], by('temp').map(x => [d(x.d), esc(x.h), esc(x.un), esc(x.v), ok(x), esc(x.act), esc(x.w)]))}
  <h2>Nedkjøling (60 °C til under 10 °C innen ${n(S.coolMax)} minutter)</h2>${tb(['Dato', 'Produkt', 'Start', 'Slutt', 'OK', 'Sign.'], by('cool').map(x => [d(x.d), esc(x.p), `${esc(x.v0)} °C kl. ${esc(x.h0)}`, `${esc(x.v1)} °C kl. ${esc(x.h1)}`, ok(x), esc(x.w)]))}
  <h2>Oppvarming</h2>${tb(['Dato', 'Kl.', 'Produkt', 'Kjerne °C', 'OK', 'Sign.'], by('heat').map(x => [d(x.d), esc(x.h), esc(x.p), esc(x.v), ok(x), esc(x.w)]))}
  <h2>Varemottak</h2>${tb(['Dato', 'Leverandør', 'Produkt', 'Parti/holdbarhet', '°C', 'OK', 'Sign.'], by('goods').map(x => [d(x.d), esc(x.s), esc(x.p), esc(x.l), esc(x.v), ok(x), esc(x.w)]))}
  <h2>Renhold</h2>${tb(['Dato', 'Utført'], [...D.clean].sort((a, b) => a.id.replace('W', '').localeCompare(b.id.replace('W', ''))).map(c => [c.id[0] === 'W' ? 'Uke fra ' + d(c.id.slice(1)) : d(c.id), [...DAILY, ...WEEKLY].filter(k => c[k]).map(t).join(', ')]).filter(r => r[1]))}
  <h2>Avvik</h2>${tb(['Dato', 'Hva', 'Årsak', 'Tiltak', 'Forebygging'], by('dev').map(x => [d(x.d), esc(x.what), esc(x.why), esc(x.act), esc(x.prev)]))}
  <h2>Opplæring og gjennomgang</h2>${tb(['Dato', 'Tema'], [...by('train'), ...by('review')].map(x => [d(x.d), esc(x.what)]))}</body></html>`; setLang(l0); return h;
}

/* ---------- settings ---------- */
const logo = () => { const l = db.get('settings', 'logo'); return l && isLogo(l.img) ? l.img : '' };
function lookView() {
  const T = { ...BASE, ...(D.settings.theme || {}) }, F = (l, p, o) => field(l, 'settings', 'main', 'theme.' + p, T[p], o), g = logo();
  return `<section class="item"><h3>${t('Logo, colours and fonts')}</h3><div class="logo">${g ? `<img src="${g}" alt="${t('Your logo')}">` : ''}<label class="filebtn">${g ? t('Change logo') : t('Add your logo')}<input type="file" id="logo" accept="image/*"></label>${g ? btn('delLogo', t('Remove'), {}, 'quiet') : ''}</div>${g ? check(t('White box behind the logo'), 'settings', 'main', 'theme.tile', T.tile) : ''}
  <div class="looks">${Object.entries(PRESETS).map(([k, p]) => `<button type="button" data-a="look" data-v="${k}" aria-pressed="${['main', 'accent', 'bg', 'head', 'text'].every(q => p[q] === T[q])}"><i style="background:${p.main}"></i><i style="background:${p.accent}"></i><i style="background:${p.bg}"></i><br><span style="font-family:'${p.head}'">${k}</span></button>`).join('')}</div>
  <div class="grid">${F(t('Main colour'), 'main', { type: 'color' })}${F(t('Accent colour'), 'accent', { type: 'color' })}${F(t('Background'), 'bg', { type: 'color' })}${F(t('Heading font'), 'head', { opts: Object.keys(FONTS).map(k => [k, k]) })}${F(t('Text font'), 'text', { opts: TEXT_FONTS.map(k => [k, k]) })}</div><p class="hint">${t('Text colours adjust themselves so everything stays readable, in light and dark mode.')}</p></section>`;
}
function settings() {
  const S = D.settings, F = (l, p, o) => field(l, 'settings', 'main', p, S[p], o);
  return `<button type="button" class="back" data-a="tab" data-v="home">← ${t('Today')}</button><h2>${t('Settings')}</h2>
  <section class="item"><h3>${t('Your business')}</h3><div class="grid">${F(t('Business name'), 'name')}${F(t('Contact person'), 'person')}${F(t('Initials for the log'), 'initials')}${F(t('Org. no.'), 'orgnr')}${F(t('Phone'), 'phone')}${F(t('Address'), 'address')}${F(t('Currency'), 'cur', { opts: ['NOK', 'SEK', 'DKK', 'EUR', 'GBP'].map(x => [x, x]) })}${field(t('Language'), 'ui', '', 'lang', lang, { opts: Object.entries(LANGS).map(([k, v]) => [k, v[0]]) })}</div></section>
  ${lookView()}
  <section class="item"><h3>${t('How the app works')}</h3><div class="foot">${btn('tourShow', t('Show the short tour'))}</div></section>
  <section class="item"><h3>${t('Calculation')}</h3><div class="grid">${F(t('Labour per hour'), 'labor', { type: 'num' })}${F(t('Overheads, % on top of cost'), 'over', { type: 'num' })}${F(t('Target margin (%)'), 'target', { type: 'num' })}${F(t('VAT in your prices (%)'), 'vat', { type: 'num' })}${F(t('VAT registered from'), 'vatFrom', { type: 'date' })}${F(t('Payment fee, % of sales (Vipps, card)'), 'fee', { type: 'num' })}${F(t('Set aside for tax (%)'), 'tax', { type: 'num' })}${F(t('Set aside for tax from'), 'taxFrom', { type: 'month' })}${F(t('Monthly goal, after tax'), 'goal', { type: 'num' })}</div><p class="hint">${t('Leave 0 if you are not VAT registered.')} ${t('With a start date, earlier months keep their result.')}</p></section>
  <section class="item"><h3>${t('Food safety')}</h3>${check(t('I keep a food safety log (internkontroll)'), 'settings', 'main', 'safety', S.safety)}${S.safety ? `${S.units.map((u, i) => `<div class="cols">${field(t('Name'), 'settings', 'main', `units.${i}.n`, u.n, { cls: 'w2' })}${field(t('Type'), 'settings', 'main', `units.${i}.k`, u.k, { opts: [['chill', t('Fridge')], ['freeze', t('Freezer')]] })}${btn('delUnit', t('Remove'), { i }, 'quiet')}</div>`).join('')}${btn('addUnit', t('Add unit'))}<p class="hint">${t('Keep a log of measurements: units you remove here stay in old entries.')}</p>${F(t('Cooling limit (minutes)'), 'coolMax', { type: 'num' })}` : ''}</section>
  ${db.isDemo() ? '' : pushView() + shopView() + siteView() + breadView()}
  <section class="item"><h3>${t('Put the app on your phone')}</h3><p>${t('iPhone: open in Safari, tap Share, then Add to Home Screen. Android: open in Chrome, tap the menu, then Add to Home screen.')}</p></section>
  <section class="item"><h3>${t('Your data')}</h3><div class="foot">${btn('backup', t('Download backup'))}${btn('csv', t('Orders as a spreadsheet (CSV)'))}<label class="filebtn">${t('Import backup')}<input type="file" id="file" accept=".json,application/json"></label></div><p class="hint">${t('Accepts a Melbook backup or one from the original Er Mel gestionale.').replace('Melbook', APP)}</p>${del('clean12', 'c12', t('Remove old customer details'))}<p class="hint">${t('Clears names, contact details and notes from orders older than 12 months. Totals stay.')}</p>${copyView()}</section>
  <section class="item"><h3>${t('Account')}</h3><div class="foot">${db.isDemo() ? btn('demoReset', t('Start the sample again')) + btn('signout', t('Leave the sample')) : btn('signout', t('Sign out'))}<a href="privacy.html">${t('Privacy')}</a></div>${db.isDemo() ? '' : `<details><summary>${t('Delete account and all data')}</summary><p>${t('This deletes everything for good. Type DELETE to confirm.')}</p>${dr('wipe', t('DELETE'))}${btn('wipe', t('Delete account and all data'), {}, 'danger')}</details>`}</section>`;
}

let sites = null, saved = null;
const loadSites = () => { if (db.sb && !db.isDemo()) db.links().then(L => { sites = L; if (open) render() }).catch(() => { }) };
const loadCopies = () => { if (db.sb && !db.isDemo()) db.copies().then(L => { saved = L; if (open) render() }).catch(() => { }) };
const when = s => new Date(s).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/* ---------- reminders with a date ---------- */
function todos() {
  const T = today(), L = D.todo.filter(x => !x.date || x.date <= C.addDays(T, 7) || ui.todo).sort((a, b) => (a.date || '').localeCompare(b.date || '')), more = D.todo.length - L.length;
  return `<section class="gap"><h2>${t('Reminders')}</h2>${L.map(x => `<div class="rem${x.date && x.date < T ? ' late' : ''}"><span class="grow">${esc(x.text)}<small>${x.date ? (x.date === T ? t('Today') : short(x.date)) : ''}</small></span>${btn('doneTodo', t('Done'), { id: x.id })}</div>`).join('')}${more ? btn('allTodo', `${t('Later')}: ${more}`, {}, 'link') : ''}
  <form data-form="todo" class="addrem"><input id="td_text" aria-label="${t('New reminder')}" placeholder="${t('New reminder')}" maxlength="200" required><input id="td_date" type="date" aria-label="${t('Date')}" value="${T}"><button class="main">${t('Add')}</button></form></section>`;
}

/* ---------- notifications ---------- */
let push = '';
const inside = /Claude\/|FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent); // windows inside other apps cannot show notifications
const canPush = () => !inside && db.sb && !db.isDemo() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushState = async () => { if (!canPush()) return; try { const r = await navigator.serviceWorker.getRegistration(), s = r && await r.pushManager.getSubscription(); push = s && Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'no' : ''; if (open) render() } catch { } };
function pushView() {
  return `<section class="item" id="notify"><h3>${t('Notifications')}</h3><p class="hint">${t('A message on this phone when an order comes in from your website, and at eight in the morning when there is something to do.')}</p>${inside ? `<p class="note">${t('This window cannot show notifications. Open Melbook in Chrome on your phone and turn them on there.')}</p>` : !canPush() ? `<p class="note">${t('On iPhone, first add Melbook to the home screen and open it from there.')}</p>` : push === 'no' ? `<div class="note"><b>${t('The phone is blocking notifications from Melbook.')}</b><ol><li>${t('In Chrome: tap the icon to the left of the address, then Permissions, then Notifications, and allow them.')}</li><li>${t('If you open Melbook from its own icon: hold the icon, tap App info, then Notifications, and turn them on.')}</li><li>${t('Come back here and try again.')}</li></ol></div>${btn('pushOn', t('Try again'), {}, 'main')}` : push === 'on' ? `<div class="foot">${btn('pushTest', t('Send a test'))}${btn('pushOff', t('Turn off'), {}, 'quiet')}</div>` : btn('pushOn', t('Turn on notifications'), {}, 'main')}</section>`;
}
async function pushOn() {
  const p = await Notification.requestPermission();
  if (p !== 'granted') { push = 'no'; ui.tab = 'settings'; render(); $('#notify')?.scrollIntoView(); say(p === 'denied' ? t('The phone is blocking notifications from Melbook.') : t('No permission was given. Tap the button again and choose Allow.')); return }
  const r = await navigator.serviceWorker.ready, { data, error } = await db.sb.functions.invoke('push', { body: { t: 'key' } }); if (error) throw error;
  const raw = atob(data.key.replace(/-/g, '+').replace(/_/g, '/')), old = await r.pushManager.getSubscription(); if (old) await old.unsubscribe();
  const j = (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) })).toJSON();
  const x = await db.sb.from('push_devices').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, lang }, { onConflict: 'endpoint' }); if (x.error) throw x.error;
  push = 'on'; say(t('Notifications are on.'));
}
const pushLang = async () => { try { const r = canPush() && await navigator.serviceWorker.getRegistration(), s = r && await r.pushManager.getSubscription(); if (s) await db.sb.from('push_devices').update({ lang }).eq('endpoint', s.endpoint) } catch { } };
async function pushOff() {
  const r = await navigator.serviceWorker.getRegistration(), s = r && await r.pushManager.getSubscription(); push = '';
  if (s) { if (db.sb) await db.sb.from('push_devices').delete().eq('endpoint', s.endpoint); await s.unsubscribe() }
}
function copyView() {
  if (db.isDemo() || !db.sb) return '';
  const L = saved || [];
  return `<h3 class="gap">${t('Nightly copies')}</h3><p class="hint">${t('A copy is saved by itself every night when something has changed. The last 14 are kept.')}</p>${L.length ? `<p>${t('Last copy')}: ${when(L[0].at)}</p>${btn('copies', ui.copies ? t('Close') : t('See the copies'), {}, 'link')}${ui.copies ? `<p class="hint">${t('Puts everything back as it was in that copy. What you added later stays.')}</p>${L.map(c => `<div class="line"><span class="grow"><b>${short(c.day)}</b></span><span>${btn('copyGet', t('Download'), { d: c.day }, 'quiet')}${del('copyBack', 'cp' + c.day, t('Bring back'), { d: c.day })}</span></div>`).join('')}` : ''}` : saved ? `<p>${t('The first copy is made tonight.')}</p>` : ''}`;
}
function siteView() {
  const L = sites || [];
  return `<section class="item" id="website"><h3>${t('Your website')}</h3>${L.map(l => l.approved ? `<div class="line"><span><b>${esc(l.label || t('Website'))}</b><small>${t('Connected')}. ${l.last_at ? t('Last message') + ' ' + when(l.last_at) : t('Nothing received yet.')}${l.copy ? ' ' + t('Also keeps a full copy every day, customers included.') : ''}</small>${btn('copyLink', l.copy ? t('Stop the copy') : t('Keep a full copy there too'), { id: l.key_hash, v: l.copy ? '' : '1' }, 'link')}</span>${del('unlink', 'k' + l.key_hash, t('Disconnect'), { id: l.key_hash })}</div>` : `<div class="note"><b>${esc(l.label || t('Website'))}</b> ${t('wants to send its orders here.')} (${when(l.created_at)})<div class="foot">${btn('link', t('Approve'), { id: l.key_hash }, 'main')}${btn('unlink', t('No'), { id: l.key_hash })}</div></div>`).join('') || `<p class="hint">${t('No website connected.')}</p>`}<p class="hint">${t('Orders from a connected website arrive here by themselves, on the right date.')}</p></section>`;
}

let bread = null; // connection to Melbread; the code is shown only right after it is made
// Never lets this part stop the settings screen, not even while an update is only half downloaded.
const loadBread = () => { if (db.sb && !db.isDemo() && db.planLink) db.planLink('state').then(x => { bread = { ...x, key: bread?.key }; if (open) render() }).catch(() => { }) };
const breadUrl = k => new URL('../melbread/#melbook=' + k, location.href.split('#')[0]).href;
function breadView() {
  const B = bread || {};
  return `<section class="item" id="melbread"><h3>Melbread</h3><p class="hint">${t('Melbread can read how many breads to make for each date and work out doughs and times. It only sees product, pieces, date and market, never customers or prices, and cannot change anything here.')}</p>${B.key ? `<div class="note"><b>${t('Open it on the phone where you use Melbread:')}</b><div class="foot"><a class="filebtn" href="${esc(breadUrl(B.key))}">${t('Open Melbread')}</a>${btn('breadCopy', t('Copy the code'))}</div><p class="hint">${t('Or paste the code in Melbread, under Settings. Keep it to yourself: it is shown only now.')}</p></div>` : ''}${B.on ? `<div class="line"><span><b>${t('Connected')}</b><small>${B.last ? t('Last read') + ' ' + when(B.last) : t('Not read yet.')}</small></span>${del('breadDel', 'bread', t('Disconnect'))}</div>${B.key ? '' : btn('breadNew', t('Make a new code'), {}, 'link')}` : btn('breadNew', t('Connect Melbread'))}</section>`;
}

/* ---------- entry screens ---------- */
const langPick = () => `<div class="langs">${Object.entries(LANGS).map(([k, v]) => `<button type="button" data-a="lang" data-v="${k}" aria-pressed="${k === lang}">${v[0]}</button>`).join('')}</div>`;
const STALL = `<svg class="stall" viewBox="0 0 720 420" aria-hidden="true" preserveAspectRatio="xMidYMax slice"><rect class="s-sky" width="720" height="420"/><rect class="s-far" y="250" width="720" height="170"/><path class="s-roof" d="M0 250 60 200l60 50V160l70-46 70 46v90h50v-60l48-40 48 40v60h70V130l60-44 60 44v120h84v170H0z"/><rect class="s-ground" y="372" width="720" height="48"/><rect class="s-pole" x="132" y="150" width="10" height="230"/><rect class="s-pole" x="578" y="150" width="10" height="230"/><g>${Array.from({ length: 10 }, (_, i) => `<path class="${i % 2 ? 's-w' : 's-b'}" d="M${170 + i * 38} 84h38L${160 + i * 50} 178H${110 + i * 50}z"/><path class="${i % 2 ? 's-ws' : 's-bs'}" d="M${110 + i * 50} 178h50v14a25 22 0 0 1-50 0z"/>`).join('')}</g><path class="s-shade" d="M142 178h436v52H142z"/><rect class="s-table" x="112" y="296" width="496" height="86"/><path class="s-fold" d="M160 300h14v82h-14zM240 300h14v82h-14zM460 300h14v82h-14zM546 300h14v82h-14z"/><path class="s-top" d="M100 284h520v16H100z"/><g class="s-bread"><path d="M150 284c0-34 76-34 76 0z"/><path d="M206 284c0-40 84-40 84 0z"/><path d="M168 262c4-6 8-8 14-9M190 256c4-4 8-6 13-6M232 256c5-6 10-8 17-8M258 254c5-4 9-4 14-3" class="s-cut"/></g><g class="s-jar"><path d="M326 238h34v46h-34zM368 238h34v46h-34z"/><path class="s-lid" d="M323 230h40v10h-40zM365 230h40v10h-40z"/><path class="s-label" d="M326 254h34v14h-34zM368 254h34v14h-34z"/></g><g class="s-box"><path d="M438 250h130l-10 34H448z"/><circle cx="462" cy="246" r="13"/><circle cx="488" cy="242" r="14"/><circle cx="516" cy="243" r="13"/><circle cx="542" cy="247" r="12"/></g><path class="s-sign" d="M300 318h120v42H300z"/><path class="s-ink" d="M316 332h60M316 345h38"/></svg>`;
function entry() {
  const f = (id, l, type, ac) => `<label><span>${l}</span><input id="${id}" name="${id}" type="${type}" autocomplete="${ac}" required${type === 'password' && view !== 'login' ? ' minlength="10"' : ''}></label>`;
  let form = '';
  if (!db.online()) form = `<p class="note">${t('Accounts are not switched on in this copy. You can try everything with sample data.')}</p>`;
  else if (view === 'newpass') form = `<form data-form="newpass">${f('pass', t('New password'), 'password', 'new-password')}<p class="hint">${t('At least 10 characters')}</p><button class="main">${t('Save password')}</button></form>`;
  else if (view === 'reset') form = `<form data-form="reset">${f('mail', t('E-mail'), 'email', 'email')}<button class="main">${t('Send reset link')}</button>${btn('view', t('Back'), { v: 'login' }, 'link')}</form>`;
  else form = `<form data-form="${view}">${f('mail', t('E-mail'), 'email', 'email')}${f('pass', t('Password'), 'password', view === 'signup' ? 'new-password' : 'current-password')}${view === 'signup' ? `<p class="hint">${t('At least 10 characters')}. <a href="privacy.html">${t('Privacy')}</a></p>` : ''}<button class="main">${view === 'signup' ? t('Create account') : t('Sign in')}</button><div class="foot">${view === 'signup' ? btn('view', t('I have an account'), { v: 'login' }, 'link') : btn('view', t('Create account'), { v: 'signup' }, 'link') + btn('view', t('Forgot password?'), { v: 'reset' }, 'link')}</div></form>`;
  return `<div class="entry">${STALL}<div class="ebox">${langPick()}<h1>${APP}</h1><p class="lead">${t('From order to accounts, for small food producers')}</p><p>${t('Orders and market sales tell you what to make, what it costs and what is left at the end of the month.')}</p><p class="note" role="status"${authMsg ? '' : ' hidden'}>${esc(authMsg)}</p>${form}${btn('demo', t('Try with sample data'), {}, db.online() ? '' : 'main')}<p class="hint"><a href="privacy.html">${t('Privacy')}</a>${CONTACT ? ` <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>` : ''}</p></div></div>`;
}
/* ---------- short tour: one screen for each part of the app, all the same size ---------- */
const TOUR = () => {
  const row = (a, b, c = '') => `<div class="tr"><span class="grow">${a}</span><b>${b}</b>${c}</div>`, box = '<i class="tk">✓</i>', k = v => money(v);
  return [
    ['products', t('Products'), t('Start with what you sell.'), [t('A name and a price are enough to begin.'), t('Add the recipe and you see what each piece costs and what it leaves you.'), t('Tick the allergens once.')], row(t('Bread'), k(80)) + row(t('Cost per piece'), k(32)) + row(t('Margin'), '60 %')],
    ['home', t('Dates'), t('Each market, REKO delivery or pick-up day is a date.'), [t('Orders and counter sales are kept under the date.'), t('See what to bring, what is paid and what the day earned.'), t('Past dates tidy themselves away in one box.')], `<div class="tr"><span class="cal"><b>14</b>${esc(day(today().slice(0, 5) + '03-14', { month: 'short' }).replace('.', ''))}</span><span class="grow"><strong>REKO</strong><small>17:00–17:30</small></span><b>${k(1240)}</b></div>`],
    ['orders', t('Orders'), t('They come in three ways, and land in the same list.'), [t('You write them in: tap + and then New order.'), t('From your order page: customers order, you get a message.'), t('From your own website, if it is connected.')], row('<i class="no">3</i>Kari', k(160)) + row('<i class="no">4</i>Ola', k(80)) + `<p class="hint">${t('Each order gets its own number, to use when you hand it over.')}</p>`],
    ['link', t('Your order page'), t('No website needed. Melbook makes the page for you.'), [t('Settings → Your order page: choose the address and create it.'), t('On each product: Show on my order page. On each date, under Details: accept orders.'), t('Copy the link and put it under your REKO post or on Instagram.')], `<div class="tr lk"><span class="grow">melbook/b/?${esc(slugOf(D.settings.name) || 'bakeri')}</span></div>` + row(t('How many can be ordered'), '20')],
    ['bell', t('Messages and reminders'), t('You hear about new orders, and your customers remember to come.'), [t('Turn on notifications in Settings. In the morning you also get the plan for the day.'), t('The day before, a list of customers shows up under Today.'), t('Tap E-mail or SMS: number, order and total are already written. You press send.')], `<div class="bub">Hei Kari! Bestillingsnummer: 3. Totalt: 160 kr. Vi ses i morgen!</div>`],
    ['make', t('Make'), t('The orders become your work list.'), [t('To make: how many pieces, date by date. Tick them off as you go.'), t('Shopping list: ingredients worked out from your recipes.'), t('Stock: what is in the freezer is subtracted by itself.')], row(box + t('Bread'), '12') + row('<i class="tk no0"></i>Focaccia', '8')],
    ['counter', t('Counter'), t('For what you sell on the spot.'), [t('Open the date, choose Counter and tap + for each piece sold.'), t('At the end of the day, note what is left over.'), t('Two phones can sell at the same time.')], `<div class="tr"><span class="grow">${t('Bread')}</span><span class="step"><i>−</i><b>7</b><i class="pl">+</i></span></div>` + row(t('Left over'), '2')],
    ['money', t('Money'), t('See what is really left for you.'), [t('Sales come in by themselves. You add the expenses.'), t('What pays: which products and places earn the most.'), t('Bring in the Vipps report and compare it with your sales.')], row(t('Income'), k(18400)) + row(t('Expenses'), k(7900)) + row(t('Left for you'), k(10500))],
    ...(D.settings.safety ? [['safety', t('Safety'), t('The food safety log, ready for an inspection.')
      , [t('Record temperatures and cleaning in a few taps.'), t('Read through the plan and make it match how you work.'), t('Download plan and log when someone asks for them.')], row(t('Fridge'), '3,4 °C') + row(box + t('Cleaning today'), '')]] : [])
  ];
};
function tour() {
  const L = TOUR(), i = Math.min(ui.step || 0, L.length - 1), [ic, h, lead, pts, pic] = L[i], end = i === L.length - 1;
  return `<div class="tour"><div class="tourt"><span>${i + 1} / ${L.length}</span>${btn('tourEnd', t('Skip'), {}, 'link')}</div><div class="tourb" id="tour-${i}"><div class="pic" aria-hidden="true">${pic}</div><h1 tabindex="-1">${icon(ic)}${h}</h1><p class="lead">${lead}</p><ul>${pts.map(x => `<li>${x}</li>`).join('')}</ul></div><div class="tourn"><div class="bars" aria-hidden="true">${L.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div><div class="foot">${i ? btn('tourGo', t('Back'), { d: -1 }) : ''}${btn(end ? 'tourEnd' : 'tourGo', end ? t('Get started') : t('Next'), { d: 1 }, 'main')}</div></div></div>`;
}
const setup = () => `<div class="setup">${langPick()}<h1>${t('What is your business called?')}</h1><form data-form="setup"><label><span>${t('Business name')}</span><input id="s_name" required maxlength="80"></label><label><span>${t('Your name')}</span><input id="s_person" maxlength="80"></label><label><span>${t('VAT in your prices (%)')}</span><input id="s_vat" inputmode="decimal" value="0"></label><p class="hint">${t('Leave 0 if you are not VAT registered.')}</p><label class="chk"><input type="checkbox" id="s_safe" checked><span>${t('I keep a food safety log (internkontroll)')}</span></label><button class="main">${t('Get started')}</button></form></div>`;

/* ---------- drawing: only what changed is touched, so typing is never interrupted ---------- */
function morph(a, b) {
  const x = [...a.childNodes], y = [...b.childNodes];
  y.forEach((q, i) => {
    const p = x[i]; if (!p) { a.append(q); return }
    if (p.nodeType !== q.nodeType || p.nodeName !== q.nodeName || (p.nodeType === 1 && (p.id !== q.id || p.getAttribute('type') !== q.getAttribute('type')))) { p.replaceWith(q); return }
    if (p.nodeType !== 1) { if (p.nodeValue !== q.nodeValue) p.nodeValue = q.nodeValue; return }
    for (const { name } of [...p.attributes]) if (!q.hasAttribute(name) && !(p.nodeName === 'DETAILS' && name === 'open')) p.removeAttribute(name);
    for (const { name, value } of [...q.attributes]) if (p.getAttribute(name) !== value) p.setAttribute(name, value);
    if (p.nodeName === 'INPUT') { if (p.type === 'checkbox') p.checked = q.hasAttribute('checked'); else if (p !== document.activeElement && p.type !== 'file' && q.hasAttribute('value') && p.value !== q.getAttribute('value')) p.value = q.getAttribute('value') }
    else if (p.nodeName === 'TEXTAREA') { if (p !== document.activeElement && p.value !== q.value) p.value = q.value; return }
    morph(p, q);
    if (p.nodeName === 'SELECT') p.value = q.value;
  });
  x.slice(y.length).forEach(p => p.remove());
}
const ST = { ok: 'Saved', saving: 'Saving…', offline: 'No connection: saved on this device', error: 'Not saved to your account yet', full: 'This device is full: download a backup', demo: 'Sample data', local: 'Saved on this device' };
let open = false;
function render() {
  D = db.snapshot(); let h; const root = $('#app'); applyTheme(open && db.ready() ? D.settings.theme : null);
  if (!open) h = entry(); else if (!db.ready()) h = setup(); else if (D.settings.tour) h = tour();
  else {
    const V = { home, orders, make, products, money: moneyTab, safety, settings }; if (!V[ui.tab] || (ui.tab === 'safety' && !D.settings.safety)) ui.tab = 'home';
    let body; try { body = V[ui.tab]() } catch (e) { console.error(e); body = empty(t('This screen could not open'), t('Your data is safe. Go back to the start and try again.'), btn('tab', t('Today'), { v: 'home' }, 'main')) }
    const g = logo(), tabs = [['home', 'Today'], ['orders', 'Orders'], ['make', 'Make'], ['products', 'Products'], ['money', 'Money'], ...(D.settings.safety ? [['safety', 'Safety']] : [])];
    h = `<header><div class="brand">${g ? `<img src="${g}" alt="" class="${(D.settings.theme || {}).tile ? 'tile' : ''}">` : ''}<div><strong>${esc(D.settings.name)}</strong><small class="st-${db.status}" role="status">${t(ST[db.status] || 'Saved')}</small></div></div><button type="button" class="gear" data-a="tab" data-v="settings" aria-label="${t('Settings')}">${icon('gear')}</button></header><nav aria-label="${APP}">${tabs.map(([k, l]) => `<button type="button" class="n-${k}" data-a="tab" data-v="${k}"${ui.tab === k ? ' aria-current="page"' : ''}>${icon(k)}<span>${t(l)}</span></button>`).join('')}</nav><main id="main-${ui.tab}${ui.sel}">${body}</main>${sheet()}`;
  }
  const n1 = document.createElement('div'); n1.innerHTML = h + `<div class="toast" role="status"${toast ? '' : ' hidden'}><span>${esc(toast)}</span>${undo ? btn('undo', t('Undo')) : ''}</div>`; morph(root, n1);
  document.title = open && D.settings.name ? D.settings.name : APP;
}

/* ---------- actions ---------- */
const copy = async s => { try { await navigator.clipboard.writeText(s); say(t('Copied.')) } catch { say(t('Could not copy here.')) } render() };
function download(name, data, type) {
  if (self !== top) { say(t('Downloads work in the installed app, not in this preview.')); return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' };
const listText = e => { const N = C.eventNeed(e, D); return [`${e.name || ''}, ${day(e.date)}${e.time ? ' ' + e.time : ''}${e.place ? ', ' + e.place : ''}`, '', t('To bring') + ':', ...D.product.filter(p => N[p.id]).map(p => `${num(N[p.id])} ${p.name}`), '', t('Orders') + ':', ...C.eventOrders(e, D).sort((a, b) => (a.no || 1e9) - (b.no || 1e9)).map(o => `${o.no ? o.no + '. ' : ''}${o.name || t('Unnamed')}: ${(o.items || []).filter(i => n(i.qty)).map(i => i.qty + ' ' + iname(i)).join(', ')} = ${money(C.orderTotal(o))} (${o.paid ? t('paid') : t('not paid')})${o.note ? ', ' + o.note : ''}`)].join('\n') };
function dropAuthUi() { open = false; view = 'login'; ui.sel = ''; ui.open = ''; draft = {} }
function startDemo(fresh) { db.open('demo'); if (fresh || !db.ready() || db.settings().dv !== 2) { db.forget(); db.open('demo'); const x = demo(); db.addMany(x.records, x.settings) } open = true; ui.sel = ''; ui.tab = 'home'; ui.sub = {}; scrollTo(0, 0); lock() }
const lock = () => { D = db.snapshot(); C.lockCosts(D).forEach(x => db.patch('event', x.id, { costs: x.costs })) };

const goEvent = (id, v) => { ui.tab = 'orders'; ui.sel = id; ui.open = ''; ui.q = ''; ui.unpaid = v === 'unpaid'; ui.sub.ev = v === 'counter' ? 'counter' : 'orders'; scrollTo(0, 0) };
const nextDate = () => (D.event.filter(e => e.date && e.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0] || {}).id;
const A = {
  goEvent: d => { goEvent(d.id, d.v); if (d.v === 'new') A.newOrder() }, sheet: () => { ui.sheet = !ui.sheet }, undo: () => { if (undo) { const u = undo; u.forEach(([k, id, v]) => db.put(k, id, v)); if (u.sel) ui.sel = u.sel } undo = null; toast = '' }, span: d => { ui.span = d.v },
  quickOrder: () => { const id = nextDate(); if (id) { goEvent(id); A.newOrder() } else A.newEvent() }, quickSell: () => { const id = nextDate(); id ? goEvent(id, 'counter') : A.newEvent() }, quickMoney: () => { A.tab({ v: 'money' }); ui.sub.money = 'month'; ui.m = today().slice(0, 7); A.addMoney({ v: 'out' }) }, quickStock: () => { A.tab({ v: 'make' }); ui.sub.make = 'stock' }, quickTemp: () => { A.tab({ v: 'safety' }); ui.sub.safe = 'today' },
  look: d => db.patch('settings', 'main', { theme: { ...(D.settings.theme || {}), ...PRESETS[d.v] } }), delLogo: () => db.del('settings', 'logo'), relock: () => { db.patch('event', ui.sel, { costs: undefined }); D = db.snapshot(); C.lockCosts(D).filter(x => x.id === ui.sel).forEach(x => db.patch('event', x.id, { costs: x.costs })); say(t('Recalculated with current costs.')) },
  addAdj: d => { const o = db.get('order', d.id); db.patch('order', d.id, { adjs: [...(o.adjs || []), { t: 'discount', d: '', kr: '' }] }) }, delAdj: d => { const o = db.get('order', d.id); db.patch('order', d.id, { adjs: o.adjs.filter((_, i) => i !== +d.i) }) },
  copyExp: () => { const p = C.addMonths(ui.m, -1), L = D.money.filter(x => x.t === 'out' && (x.date || '').startsWith(p)); if (!L.length) return say(t('Last month has no expenses.')); const end = +C.addDays(C.addMonths(ui.m, 1) + '-01', -1).slice(8); L.forEach(x => db.put('money', uid(), { ...x, date: ui.m + '-' + String(Math.min(+x.date.slice(8), end)).padStart(2, '0') })) }, delPay: () => D.pay.filter(p => (p.date || '').startsWith(ui.m)).forEach(p => db.del('pay', p.id)),
  tab: d => { if (d.v === 'settings') { if (bread) bread.key = ''; loadBread(); loadSites(); loadCopies(); pushState() } ui.tab = d.v; ui.sel = ''; ui.open = ''; ui.q = ''; scrollTo(0, 0) }, sub: d => { ui.sub[d.key] = d.v; ui.open = '' }, open: d => { ui.sel = d.id; ui.open = ''; ui.q = ''; ui.unpaid = false; ui.sub.ev = 'orders'; scrollTo(0, 0) }, close: () => { ui.sel = ''; scrollTo(0, 0) }, lang: d => { setLang(d.v); pushLang() }, view: d => { view = d.v; authMsg = '' },
  newEvent: () => { ui.tab = 'orders'; ui.open = ''; const id = uid(); db.put('event', id, { name: '', date: '', time: '', place: '', deadline: '', plan: {}, extra: [] }); ui.sel = id; ui.sub.ev = 'details' },
  keep: () => { }, doneTodo: d => db.del('todo', d.id), allTodo: () => { ui.todo = true }, quiet: () => { ui.quiet = true }, pushOn, pushOff, pushTest: async () => { const { error } = await db.sb.functions.invoke('push', { body: { t: 'test' } }); if (error) throw error; say(t('Sent. It arrives in a moment.')) }, past: () => { ui.past = !ui.past }, delEvent: d => { const id = d.id || ui.sel; D.order.filter(o => o.ev === id).forEach(o => db.del('order', o.id)); D.sale.filter(o => o.ev === id).forEach(o => db.del('sale', o.id)); db.del('event', id); ui.sel = '' },
  newOrder: () => { const id = uid(); db.put('order', id, { ...(db.isDemo() ? { no: Math.max(0, ...D.order.map(o => o.no || 0)) + 1 } : {}), ev: ui.sel, name: '', contact: '', note: '', paid: false, done: false, items: [], adjs: [] }); ui.open = id; ui.q = ''; ui.unpaid = false }, toggle: d => { ui.open = ui.open === d.id ? '' : d.id }, delOrder: d => db.del('order', d.id),
  item: d => { const o = db.get('order', d.o), L = structuredClone(o.items || []); let it = L.find(i => i.ref === d.id); if (!it) { it = { ref: d.id, qty: '0', kr: String((prod(d.id) || {}).sell ?? '') }; L.push(it) } it.qty = String(Math.max(0, n(it.qty) + n(d.d))); db.patch('order', d.o, { items: L.filter(i => n(i.qty) > 0) }) },
  // Each phone keeps its own tally, so two people can sell at the same stall without overwriting each other.
  sold: d => tally(d, 'q'), left: d => tally(d, 'un'),
  addExtra: () => { const e = db.get('event', ui.sel); db.patch('event', ui.sel, { extra: [...(e.extra || []), { d: '', kr: '' }] }) }, delExtra: d => { const e = db.get('event', ui.sel); db.patch('event', ui.sel, { extra: e.extra.filter((_, i) => i !== +d.i) }) }, copyList: () => copy(listText(db.get('event', ui.sel))),
  done: d => { const x = db.get('done', d.id); if (x) db.del('done', d.id); else db.put('done', d.id, { v: 1 }) },
  move: d => { const q = n(draft.mv_qty); if (!draft.mv_ref || !(q > 0)) return say(t('Choose a product and a quantity.')); db.put('move', uid(), { ref: draft.mv_ref, qty: String(q), date: draft.mv_date || today(), t: d.v }); delete draft.mv_qty }, delMove: d => db.del('move', d.id),
  newProduct: () => { ui.tab = 'products'; const id = uid(); db.put('product', id, { name: '', sell: '', yield: '1', min: '', items: [], packs: [], mat: '', full: '', steps: '', al: {} }); ui.sel = id },
  delProduct: () => { const id = ui.sel, used = D.order.some(o => (o.items || []).some(i => i.ref === id)) || D.sale.some(s => s.ref === id) || D.move.some(m => m.ref === id); if (used) db.patch('product', id, { off: true }); else { db.del('product', id); ui.sel = '' } }, unhide: () => db.patch('product', ui.sel, { off: false }),
  addRow: d => { const p = db.get('product', ui.sel); db.patch('product', ui.sel, { [d.v]: [...(p[d.v] || []), { ref: '', qty: d.v === 'packs' ? '1' : '' }] }) }, delRow: d => { const p = db.get('product', ui.sel); db.patch('product', ui.sel, { [d.v]: p[d.v].filter((_, i) => i !== +d.i) }) },
  addPart: d => db.put(d.v, uid(), d.v === 'ingredient' ? { name: '', price: '', qty: '1', unit: 'kg', al: {} } : { name: '', price: '', qty: '' }), delPart: d => { const u = D.product.filter(p => (p[d.v === 'ingredient' ? 'items' : 'packs'] || []).some(x => x.ref === d.id)); if (u.length) return say(`${t('Used in')} ${u.map(p => p.name).join(', ')}. ${t('Remove it there first.')}`); db.del(d.v, d.id) },
  month: d => { ui.m = C.addMonths(ui.m, +d.d) }, year: d => { ui.y += +d.d }, goMonth: d => { ui.m = d.v; ui.sub.money = 'month'; scrollTo(0, 0) }, addMoney: d => db.put('money', uid(), { date: today().startsWith(ui.m) ? today() : ui.m + '-01', t: d.v, d: '', a: '', ...(d.v === 'out' ? { c: 'other' } : {}) }), delMoney: d => db.del('money', d.id), estOff: () => db.patch('settings', 'main', { est: false }), addAsset: () => db.put('asset', uid(), { n: '', cost: '', yrs: '5', from: today().slice(0, 7) }), delAsset: d => db.del('asset', d.id),
  temp: d => {
    const u = D.settings.units.find(x => x.id === d.id), v = String(draft['t_' + d.id] ?? '').trim(), act = (draft['a_' + d.id] || '').trim(); if (!/\d/.test(v)) return say(t('Type a temperature.')); const ok = C.tempOk(u.k, v), x = String(C.readTemp(u.k, v)), w = D.settings.initials || '';
    if (!ok && !act) return say(t('Write what you did before you record it.')); db.put('log', uid(), { t: 'temp', d: today(), h: clock(), u: u.id, un: u.n, k: u.k, v: x, ok, act, w }); if (!ok) db.put('log', uid(), { t: 'dev', d: today(), h: clock(), what: `${t('Temperature')} ${u.n}: ${x} °C`, why: '', act, prev: '', w }); delete draft['t_' + d.id]; delete draft['a_' + d.id]
  },
  log: () => {
    const k = ui.log, g = q => String(draft['l_' + q] ?? '').trim(), x = { t: k, d: today(), h: clock(), w: D.settings.initials || '' }; Object.keys(draft).filter(q => q.startsWith('l_') && q !== 'l_ok').forEach(q => x[q.slice(2)] = g(q.slice(2)));
    if (!(x.what || x.p || x.s) || (k === 'heat' && !/\d/.test(x.v || ''))) return say(t('Fill in the first field.'));
    if (k === 'cool') x.ok = C.coolOk(x, n(D.settings.coolMax)); if (k === 'heat') x.ok = n(x.v) >= 75; if (k === 'goods') x.ok = !!draft.l_ok; db.put('log', uid(), x);
    if (x.ok === false) db.put('log', uid(), { t: 'dev', d: x.d, h: x.h, what: `${k === 'cool' ? t('Cooling took too long') : k === 'heat' ? t('Reheating too low') : t('Goods received') + ' ' + t('not ok')}: ${x.p || x.s}`, why: '', act: '', prev: '', w: x.w }); Object.keys(draft).filter(q => q.startsWith('l_')).forEach(q => delete draft[q])
  }, delLog: d => db.del('log', d.id),
  copyAl: () => copy(shown().map(p => `${p.name}: ${C.productAllergens(p, D).all.map(t).join(', ') || t('none')}${p.alOk ? '' : ' (' + t('not checked') + ')'}`).join('\n')), planReset: d => { const P = structuredClone(D.settings.plan || {}); delete P[d.v]; db.patch('settings', 'main', { plan: P }) }, dossier: () => download(`internkontroll-${today()}.html`, dossier(), 'text/html'),
  link: async d => { await db.approveLink(d.id); say(t('Connected. New orders arrive by themselves.')); sites = await db.links() }, unlink: async d => { await db.removeLink(d.id); sites = await db.links() },
  addUnit: () => db.patch('settings', 'main', { units: [...D.settings.units, { id: uid(), n: '', k: 'chill' }] }), delUnit: d => db.patch('settings', 'main', { units: D.settings.units.filter((_, i) => i !== +d.i) }),
  remind: d => { const o = db.get('order', d.id), r = reach(o), m = reminder(o, db.get('event', o.ev)), q = encodeURIComponent; db.patch('order', o.id, { rem: today() }); location.href = d.v === 'sms' ? `sms:${r.tel}?&body=${q(m.body)}` : `mailto:${q(r.mail)}?subject=${q(m.subject)}&body=${q(m.body.replace(/\n/g, '\r\n'))}` }, remDone: d => db.patch('event', d.id, { rem: true }),
  makeShop: async () => { const s = slugOf(draft.slug ?? D.settings.name); if (s.length < 3) return say(t('Use at least 3 letters.')); const r = await db.claimShop(s); if (r) return say(r === 'taken' ? t('That address is taken. Try another.') : t('Something went wrong. Check the connection and try again.')); if (!D.product.some(p => p.web)) shown().filter(p => n(p.sell) > 0).forEach(p => db.patch('product', p.id, { web: true })); db.patch('settings', 'main', { shop: { ...shop(), slug: s, on: true } }); draft = {}; say(t('Your page is ready.')) },
  liveShop: async d => { await db.liveShop(!!d.v); db.patch('settings', 'main', { shop: { ...shop(), on: !!d.v } }) }, copyShop: async () => { try { await navigator.clipboard.writeText(shopUrl()); say(t('Copied.')) } catch { say(t('Could not copy here.')) } }, delPhoto: () => { const p = db.get('product', ui.sel); db.delPhoto(p.photo); db.patch('product', p.id, { photo: '' }) },
  tourGo: d => { ui.step = Math.max(0, (ui.step || 0) + +d.d); scrollTo(0, 0) }, tourEnd: () => { db.patch('settings', 'main', { tour: false }); ui.step = 0; ui.tab = 'home'; scrollTo(0, 0) }, tourShow: () => { db.patch('settings', 'main', { tour: true }); ui.step = 0; scrollTo(0, 0) },
  breadNew: async () => { try { const x = await db.planLink('new'); bread = { on: true, key: x.key } } catch { say(t('Something went wrong. Check the connection and try again.')) } }, breadDel: async () => { await db.planLink('del'); bread = { on: false } }, breadCopy: async () => { try { await navigator.clipboard.writeText(bread.key); say(t('Copied.')) } catch { say(t('Could not copy here.')) } },
  copies: () => { ui.copies = !ui.copies }, copyLink: async d => { await db.copyLink(d.id, !!d.v); loadSites() }, copyGet: async d => download(`${APP.toLowerCase()}-${d.d}.json`, JSON.stringify(await db.copy(d.d)), 'application/json'), copyBack: async d => { const k = db.restore(await db.copy(d.d)); lock(); say(`${k} ${t('records imported.')}`) },
  backup: () => download(`${APP.toLowerCase()}-${today()}.json`, db.backup(), 'application/json'),
  csv: () => download(`orders-${today()}.csv`, '\ufeff' + [['Date', 'Name', 'Customer', 'Phone or e-mail', 'Product', 'Quantity', 'Price', 'Paid', 'Note'].map(t), ...D.order.flatMap(o => { const e = D.event.find(q => q.id === o.ev) || {}; return (o.items || []).map(i => [e.date, e.name, o.name, o.contact, iname(i), i.qty, i.kr, o.paid ? 1 : 0, o.note]) })].map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv'),
  clean12: () => { const lim = C.addDays(today(), -365), old = new Set(D.event.filter(e => e.date && e.date < lim).map(e => e.id)); let k = 0; D.order.filter(o => old.has(o.ev) && (o.name || o.contact || o.note)).forEach(o => { db.patch('order', o.id, { name: '', contact: '', mail: '', note: '' }); k++ }); say(`${k} ${t('orders cleaned.')}`) },
  demo: () => startDemo(), demoReset: () => startDemo(true),
  signout: async () => { if (db.isDemo()) { db.flush(); dropAuthUi(); return } await db.sync(); if (db.pending()) return say(t('Some changes are not in your account yet. Connect to the internet before you sign out.')); await pushOff().catch(() => { }); db.forget(); dropAuthUi(); await db.sb.auth.signOut({ scope: 'local' }) },
  wipe: async () => { if ((draft.wipe || '').trim().toUpperCase() !== t('DELETE')) return say(t('This deletes everything for good. Type DELETE to confirm.')); try { await db.wipePhotos() } catch { } const { error } = await db.sb.rpc('delete_account'); if (error) return say(t('Something went wrong. Check the connection and try again.')); db.forget(); dropAuthUi(); authMsg = t('Your account and data are deleted.'); await db.sb.auth.signOut({ scope: 'local' }) }
};
function tally(d, k) { const id = `${ui.sel}~${d.id}~${db.device}`, s = db.get('sale', id) || { ev: ui.sel, ref: d.id, q: 0, un: 0 }, tot = (C.counter(db.get('event', ui.sel), D)[d.id] || {})[k] || 0; if (n(d.d) < 0 && tot <= 0) return; db.put('sale', id, { ...s, [k]: n(s[k]) + n(d.d), kr: s.kr ?? String((prod(d.id) || {}).sell ?? '') }) }
// Deleting is one tap and comes with Undo. Whole dates and customer details ask first.
const CONFIRM = ['delEvent', 'copyBack', 'clean12', 'delPay', 'unlink', 'breadDel'], UNDO = ['delEvent', 'delOrder', 'delMove', 'delProduct', 'doneTodo', 'delPart', 'delMoney', 'delAsset', 'delLog', 'delExtra', 'delAdj', 'delRow', 'delUnit', 'delLogo', 'planReset'];
const MOVE = ['tab', 'sub', 'open', 'close', 'goEvent', 'month', 'year', 'goMonth', 'newEvent', 'newProduct', 'quickOrder', 'quickSell', 'quickMoney', 'quickStock', 'quickTemp', 'span'], calm = matchMedia('(prefers-reduced-motion:reduce)');
function show(a) { if (!MOVE.includes(a) || !document.startViewTransition || calm.matches) return render(); document.documentElement.dataset.dir = a === 'close' ? 'back' : ['tab', 'sub', 'span'].includes(a) ? 'fade' : 'on'; let ok = 0; const go = () => { if (!ok) { ok = 1; render() } }; setTimeout(go, 350); try { document.startViewTransition(go) } catch { go() } }
document.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a]'); if (!b || b.type === 'checkbox') return; const d = b.dataset, was = ask; ask = '';
  if (CONFIRM.includes(d.a) && d.key && was !== d.key) { ask = d.key; render(); return }
  if (d.a !== 'sheet' && ui.sheet) ui.sheet = false;
  const before = UNDO.includes(d.a) ? new Map(db.KINDS.flatMap(k => db.all(k).map(x => [k + '|' + x.id, [k, x.id, x]]))) : null, keep = { sel: ui.sel };
  const r = A[d.a]?.({ ...d });
  if (before) { const L = [...before.values()].filter(([k, id, x]) => db.get(k, id) !== x); if (L.length) { say(t('Removed.'), L); if (keep.sel && !ui.sel) undo.sel = keep.sel } }
  show(d.a); if (r instanceof Promise) { await r.catch(() => say(t('Something went wrong. Check the connection and try again.'))); render() } saveUi();
});
function edit(x, v) {
  const { k, id, p } = x.dataset; if (!k) return false;
  if (k === 'ui') { if (p === 'lang') { setLang(v); saveUi(); pushLang() } else { ui[p] = v; if (p === 'log') draft = {} } } else if (k === '_') draft[p] = v;
  else if (k === 'settings') { const c = db.get('settings', 'main') || {}, top = p.split('.')[0]; if (p.includes('.') && c[top] === undefined) db.patch('settings', 'main', { [top]: structuredClone(db.settings()[top] ?? {}) }); db.setPath(k, id, p, v) }
  else if (db.get(k, id) || k === 'clean') db.setPath(k, id, p, v); return true;
}
document.addEventListener('input', e => { const x = e.target; if (x.type === 'checkbox' || x.type === 'file') return; if (edit(x, x.value)) render() });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) { ui.sheet = false; render() } });
document.addEventListener('change', async e => {
  const x = e.target;
  if (x.dataset.map !== undefined) { if (x.value) { mapProduct(x.dataset.map, x.dataset.name, x.value); render() } return }
  if (x.type === 'checkbox') { if (x.dataset.a === 'done') A.done({ ...x.dataset }); else if (!edit(x, x.checked)) return; render() }
  if (x.id === 'photo' && x.files[0]) { const id = ui.sel, old = db.get('product', id).photo; try { const u = await db.addPhoto(id, await readPhoto(x.files[0])); db.patch('product', id, { photo: u }); if (old) db.delPhoto(old) } catch { say(t('The photo could not be saved. Check the connection, or try another picture.')) } x.value = ''; render() }
  if (x.id === 'logo' && x.files[0]) { try { db.put('settings', 'logo', { img: await readLogo(x.files[0]) }) } catch { say(t('That picture could not be read. Try a PNG or JPG.')) } x.value = ''; render() }
  if (x.id === 'vfile' && x.files[0]) {
    try { const b = await x.files[0].arrayBuffer(); let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { s = new TextDecoder('windows-1252').decode(b) } const R = C.fromVipps(s), k = R.rows.filter(r => !db.get('pay', r.id)).length; R.rows.forEach(({ id, date, a, f }) => db.put('pay', id, { date, a, f })); ui.m = R.rows.map(r => r.date).sort().at(-1).slice(0, 7); say(`${k} ${t('new payments read.')}${Object.keys(R.skipped).length ? ` ${t('Not payments, skipped:')} ${Object.entries(R.skipped).map(([q, c]) => c + ' ' + q).join(', ')}.` : ''}`) } catch { say(t('That file is not a Vipps report in CSV format.')) } x.value = ''; render();
  }
  if (x.id === 'file' && x.files[0]) {
    try { const B = JSON.parse(await x.files[0].text()); let k; if (B.app) k = db.restore(B); else { const R = C.fromGestionale(B); db.addMany(R.records, Object.fromEntries(Object.entries(R.settings).filter(([, v]) => v !== undefined && v !== ''))); k = R.records.length } lock(); say(`${k} ${t('records imported.')}`) } catch { say(t('That file is not a backup I can read.')) } x.value = ''; render();
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.form, v = i => ($('#' + i) || {}).value || '', go = e.target.querySelector('.main');
  if (f === 'todo') { const x = v('td_text').trim(); if (x) { db.put('todo', uid(), { text: x, date: v('td_date') }); $('#td_text').value = ''; if (v('td_date') > C.addDays(today(), 7)) say(t('Saved. It shows up here a week before.')) } render(); return }
  if (f === 'setup') { db.patch('settings', 'main', { name: v('s_name').trim(), person: v('s_person').trim(), initials: v('s_person').split(/\s+/).map(w => w[0] || '').join('').toUpperCase(), vat: v('s_vat') || '0', safety: $('#s_safe').checked, tour: true }); ui.step = 0; ui.tab = 'home'; render(); return }
  if (!db.sb) return; go.disabled = true; authMsg = ''; const back = location.origin + location.pathname, bad = x => /not confirmed/i.test(x.message) ? t('Confirm your e-mail first: open the link we sent you.') : /invalid login/i.test(x.message) ? t('Wrong e-mail or password.') : x.status === 429 ? t('Too many attempts. Wait a little and try again.') : /password/i.test(x.message) ? t('Choose a password with at least 10 characters.') : t('Something went wrong. Check the connection and try again.');
  try {
    if (f === 'login') { const { error } = await db.sb.auth.signInWithPassword({ email: v('mail'), password: v('pass') }); if (error) authMsg = bad(error) }
    if (f === 'signup') { if (v('pass').length < 10) authMsg = t('Choose a password with at least 10 characters.'); else { const { data, error } = await db.sb.auth.signUp({ email: v('mail'), password: v('pass'), options: { emailRedirectTo: back } }); authMsg = error ? bad(error) : data.session ? '' : t('Check your e-mail and open the link to finish.') } }
    if (f === 'reset') { const { error } = await db.sb.auth.resetPasswordForEmail(v('mail'), { redirectTo: back }); authMsg = error && error.status === 429 ? bad(error) : t('If the address has an account, a link is on its way.') }
    if (f === 'newpass') { const { error } = await db.sb.auth.updateUser({ password: v('pass') }); if (error) authMsg = bad(error); else { const { data } = await db.sb.auth.getSession(); view = 'login'; enter(data.session); say(t('Password changed.')) } }
  } catch { authMsg = t('Something went wrong. Check the connection and try again.') }
  if (go.isConnected) go.disabled = false; render();
});
let who = '';
function enter(s) { if (!s || !s.user || (open && who === s.user.id && !db.isDemo())) return; who = s.user.id; db.open(who); open = true; authMsg = ''; ui.sel = ''; const first = !db.ready(); if (first) { open = false; authMsg = t('Saving…') } db.sync().finally(() => { if (who === s.user.id) { authMsg = first && db.status !== 'ok' && !db.ready() ? t('Something went wrong. Check the connection and try again.') : ''; open = !authMsg; if (open) { scrollTo(0, 0); lock(); loadSites(); loadCopies(); pushState() } render() } }); render() }
db.onChange((k, L) => { if (k === 'web') say(`${t('New order from the website')}: ${L.map(x => x || t('Unnamed')).join(', ')}`); if (open) render() });
if (db.sb) db.sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  if (ev === 'PASSWORD_RECOVERY') { open = false; view = 'newpass'; render(); return }
  if ((ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN') && s && view !== 'newpass') enter(s);
  if (ev === 'SIGNED_OUT') { who = ''; if (open && !db.isDemo()) { db.flush(); dropAuthUi() } render() }
}, 0));
// A shown preview opens straight in the sample; the real app opens on the sign-in screen.
if (document.documentElement.dataset.start === 'demo') startDemo();
render();
if ('serviceWorker' in navigator && self === top && location.protocol.startsWith('http')) {
  // A new version takes over when you come back to the app and nothing is half written.
  const had = !!navigator.serviceWorker.controller; let fresh = false, reg;
  navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = had });
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (fresh && !Object.values(draft).some(Boolean)) { fresh = false; db.flush(); location.reload() } else reg?.update().catch(() => { }) });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r }).catch(() => { });
}
