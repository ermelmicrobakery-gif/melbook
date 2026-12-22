// Each business can use its own logo, colours and fonts. Whatever is picked, text stays readable:
// colours are nudged lighter or darker until they stand out enough from what is behind them.
export const FONTS = { Figtree: 'figtree', 'Instrument Sans': 'instrument-sans', 'DM Sans': 'dm-sans', Nunito: 'nunito', Outfit: 'outfit', Antonio: 'antonio', Lora: 'lora', Fraunces: 'fraunces', 'Playfair Display': 'playfair-display', Caveat: 'caveat' };
export const TEXT_FONTS = ['Figtree', 'Instrument Sans', 'DM Sans', 'Nunito', 'Outfit', 'Lora'];
export const BASE = { main: '#1746c7', accent: '#ffc93c', bg: '#ffffff', head: 'Figtree', text: 'Figtree' };
export const PRESETS = { Torg: BASE, Basilikum: { main: '#2e6a3a', accent: '#ddaa30', bg: '#f5efe4', head: 'Antonio', text: 'Instrument Sans' }, Tomat: { main: '#b8322a', accent: '#f2c14e', bg: '#ffffff', head: 'Outfit', text: 'DM Sans' }, Skorpe: { main: '#7a4320', accent: '#f0b35b', bg: '#fbf6ef', head: 'Fraunces', text: 'Figtree' }, Fjord: { main: '#0f5c66', accent: '#ff9b71', bg: '#ffffff', head: 'Nunito', text: 'Nunito' }, Lyng: { main: '#8a2f66', accent: '#f6b7c6', bg: '#ffffff', head: 'Playfair Display', text: 'Lora' } };
const hex = (c, d) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : d, rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), out = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return out(x.map((v, i) => v + (y[i] - v) * k)) };
const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) };
export const best = (bg, d = '#121a33') => contrast(bg, '#ffffff') >= 4.5 || contrast(bg, '#ffffff') >= contrast(bg, d) ? '#ffffff' : d;
export const fit = (c, bg, min) => { const to = lum(bg) > .18 ? '#000000' : '#ffffff'; for (let k = 0; k <= 1; k += .04) { const x = mix(c, to, k); if (contrast(x, bg) >= min) return x } return to };
export function tokens(t0) {
  const t = { main: hex(t0?.main, BASE.main), accent: hex(t0?.accent, BASE.accent), bg: hex(t0?.bg, BASE.bg) };
  // The page background is always light in the light theme; a dark pick is softened to a pale tint.
  const L = lum(t.bg) > .6 ? t.bg : mix(t.bg, '#ffffff', .9), N = mix('#101216', t.main, .1), inkL = mix('#101216', t.main, .12), inkN = mix('#f4f5f7', t.main, .04), pair = (a, b) => `light-dark(${a},${b})`;
  const bl = fit(t.main, mix(L, t.main, .08), 4.5), bn = fit(t.main, mix(N, '#ffffff', .07), 4.5), hd = best(t.main);
  return { '--awn': t.main, '--hd': hd, '--hd2': fit(mix(t.main, hd, .82), t.main, 4.5), '--flag': fit(t.accent, t.main, 3), '--sun': t.accent, '--suni': best(t.accent), '--bg': pair(L, N), '--soft': pair(mix(L, t.main, .08), mix(N, '#ffffff', .07)), '--ink': pair(inkL, inkN), '--mute': pair(fit(mix(inkL, L, .4), mix(L, t.main, .08), 4.5), fit(mix(inkN, N, .3), mix(N, '#ffffff', .07), 4.5)), '--rule': pair(mix(L, inkL, .16), mix(N, '#ffffff', .18)), '--blue': pair(bl, bn), '--on': pair(best(bl), best(bn, '#101216')), '--sunbg': pair(mix(L, t.accent, .24), mix(N, t.accent, .2)), '--head': `"${FONTS[t0?.head] ? t0.head : BASE.head}"`, '--text': `"${FONTS[t0?.text] ? t0.text : BASE.text}"` };
}
let last = '';
export function applyTheme(t) {
  const k = JSON.stringify(t || {}); if (k === last) return; last = k; const T = tokens(t); Object.entries(T).forEach(([p, v]) => document.documentElement.style.setProperty(p, v));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', T['--awn']);
}
// Shrinks any picture to a small one that travels with the account.
export async function readLogo(file) {
  const url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file) }), im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url });
  const w = im.naturalWidth || 400, h = im.naturalHeight || 400;
  for (const size of [480, 360, 260, 180, 120]) { const k = Math.min(1, size / w, size / 2 / h) || 1, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); for (const x of [c.toDataURL('image/png'), c.toDataURL('image/webp', .85)]) if (x.length < 50000 && x.length > 100) return x }
  throw new Error('logo');
}
// A product photo for the order page: at most 900 px, saved as a small file.
export async function readPhoto(file) {
  const im = await createImageBitmap(file), k = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  for (const q of [.82, .65, .45, .3]) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (b && b.size < 380000) return b }
  throw new Error('photo');
}
export const isLogo = s => typeof s === 'string' && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length < 55000;
