// Records live on the device first and are sent to the account when there is a connection,
// so the app keeps working at a market with no signal. The newest change to a record wins.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { uid } from './core.js';

export const KINDS = ['settings', 'ingredient', 'packaging', 'product', 'event', 'order', 'sale', 'move', 'done', 'money', 'asset', 'log', 'clean', 'pay', 'todo'];
const BASE = { labor: '250', over: '10', target: '60', vat: '0', tax: '0', goal: '', est: true, fee: '0', cur: 'NOK', safety: true, coolMax: '120', units: [{ id: 'u1', n: 'Kjøleskap', k: 'chill' }, { id: 'u2', n: 'Fryser', k: 'freeze' }] };
const mem = {};
export const ls = {
  get: k => { try { const v = localStorage.getItem(k); return v === null ? (mem[k] ?? null) : v } catch { return mem[k] ?? null } },
  set: (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); return true } catch { return false } },
  del: k => { delete mem[k]; try { localStorage.removeItem(k) } catch { } }
};
export const device = ls.get('tk-device') || (() => { const d = uid(); ls.set('tk-device', d); return d })();
export const online = () => !!(SUPABASE_URL && SUPABASE_KEY);
export const sb = online() && globalThis.supabase ? globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

let live = null, user = null, maps = {}, dirty = {}, cursor = 0, version = 1, saveT, pushT, busy = false, again = false, listener = () => { };
export let status = 'local';
const setStatus = s => { if (s !== status) { status = s; listener('status') } };
const key = () => 'tk-data-' + user;
const reset = () => { maps = Object.fromEntries(KINDS.map(k => [k, new Map()])); dirty = {}; cursor = 0 };
reset();

export const onChange = f => { listener = f };
export const isDemo = () => user === 'demo';
export const pending = () => Object.keys(dirty).length;
export const get = (k, id) => maps[k].get(id);
export const all = k => [...maps[k].values()];
export const settings = () => Object.assign({}, BASE, maps.settings.get('main'));
export const ready = () => !!(maps.settings.get('main') || {}).name;
export function snapshot() { const D = { settings: settings() }; KINDS.forEach(k => { if (k !== 'settings') D[k] = all(k) }); return D }

function persist() {
  clearTimeout(saveT); saveT = 0; if (!user) return true;
  const ok = ls.set(key(), JSON.stringify({ cursor, dirty: Object.keys(dirty), rows: KINDS.map(k => [k, all(k)]) }));
  try { if (!ok && localStorage) setStatus('full') } catch { }
  return ok;
}
export const flush = () => { if (saveT) persist() };
const touch = (k, id) => { if (user !== 'demo') dirty[k + '|' + id] = version++; clearTimeout(saveT); saveT = setTimeout(persist, 250); if (sb && user !== 'demo') { setStatus('saving'); clearTimeout(pushT); pushT = setTimeout(sync, 900) } };
export function put(k, id, data) { maps[k].set(id, Object.assign({}, data, { id })); touch(k, id) }
export const patch = (k, id, d) => { const o = Object.assign({}, maps[k].get(id), d); Object.keys(o).forEach(q => o[q] === undefined && delete o[q]); put(k, id, o) };
export function del(k, id) { if (maps[k].delete(id)) touch(k, id) }
export function setPath(k, id, path, v) {
  const o = structuredClone(maps[k].get(id) || {}), p = path.split('.'); let q = o;
  for (const s of p.slice(0, -1)) { if (s === '__proto__' || s === 'constructor') return; q = q[s] ?? (q[s] = {}) }
  q[p.at(-1)] = v; put(k, id, o);
}

export function open(u) {
  persist(); user = u; reset();
  try { const c = JSON.parse(ls.get(key()) || 'null'); if (c) { cursor = c.rows.length < KINDS.length ? 0 : c.cursor || 0; (c.dirty || []).forEach(d => dirty[d] = version++); c.rows.forEach(([k, L]) => L.forEach(r => maps[k]?.set(r.id, r))) } } catch { reset() }
  if (live) { sb.removeChannel(live); live = null }
  // The server says when something changed, so website orders and other phones show up at once.
  if (sb && u !== 'demo') { let w; live = sb.channel('mine-' + u).on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: 'user_id=eq.' + u }, () => { clearTimeout(w); w = setTimeout(sync, 350) }).subscribe() }
  status = u === 'demo' ? 'demo' : navigator.onLine === false ? 'offline' : 'saving';
}
export function forget() { if (live) { sb.removeChannel(live); live = null }  clearTimeout(saveT); saveT = 0; clearTimeout(pushT); if (user) ls.del(key()); user = null; reset() }

export async function sync() {
  if (!sb || !user || user === 'demo') return;
  if (busy) { again = true; return }
  busy = true; const me = user;
  try {
    for (; ;) {
      const batch = Object.entries(dirty).slice(0, 300); if (!batch.length) break;
      const rows = batch.map(([d]) => { const i = d.indexOf('|'), k = d.slice(0, i), id = d.slice(i + 1), v = maps[k].get(id); return { user_id: me, kind: k, id, data: v || {}, deleted: !v } });
      const { error } = await sb.from('records').upsert(rows, { onConflict: 'user_id,kind,id' }); if (error) throw error;
      if (user !== me) return; batch.forEach(([d, v]) => { if (dirty[d] === v) delete dirty[d] });
    }
    let from = Math.max(0, cursor - 200), changed = false; const first = !cursor, web = [];
    for (; ;) {
      const { data, error } = await sb.from('records').select('kind,id,data,deleted,rev').gt('rev', from).order('rev').limit(500); if (error) throw error;
      if (user !== me) return;
      data.forEach(r => {
        from = Number(r.rev); if (dirty[r.kind + '|' + r.id] || !maps[r.kind]) return;
        if (r.deleted) changed = maps[r.kind].delete(r.id) || changed;
        else { const v = Object.assign({}, r.data, { id: r.id }); if (JSON.stringify(maps[r.kind].get(r.id)) !== JSON.stringify(v)) { if (!first && r.kind === 'order' && v.web && !maps.order.has(r.id)) web.push(v.name); maps[r.kind].set(r.id, v); changed = true } }
      });
      cursor = Math.max(cursor, from); if (data.length < 500) break;
    }
    persist(); if (web.length) listener('web', web); else if (changed) listener('data'); setStatus(pending() ? 'saving' : 'ok');
  } catch (e) {
    if (user === me) setStatus(navigator.onLine === false || /fetch|network/i.test(e.message || '') ? 'offline' : 'error');
  } finally { busy = false; if (again || (status === 'saving' && pending())) { again = false; clearTimeout(pushT); pushT = setTimeout(sync, 300) } }
}
if (sb) {
  addEventListener('online', sync); addEventListener('offline', () => { if (user && user !== 'demo') setStatus('offline') });
  setInterval(() => { if (!document.hidden) sync() }, 30000);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); sync() } else sync() });
addEventListener('pagehide', flush);

/* ---------- website connection ---------- */
export const links = async () => { const { data, error } = await sb.from('links').select('key_hash,label,approved,copy,created_at,last_at').order('created_at'); if (error) throw error; return data };
export const approveLink = async h => { const { error } = await sb.from('links').update({ approved: true }).eq('key_hash', h); if (error) throw error };
export const removeLink = async h => { const { error } = await sb.from('links').delete().eq('key_hash', h); if (error) throw error };

// Melbread reads how many breads to make. act: state, new (gives the code once) or del.
export const planLink = async act => { const { data, error } = await sb.rpc('plan_link', { act }); if (error || data?.error) throw error || new Error(data.error); return data };
export const copyLink = async (h, copy) => { const { error } = await sb.from('links').update({ copy }).eq('key_hash', h); if (error) throw error };
export const copies = async () => { const { data, error } = await sb.rpc('my_copies'); if (error) throw error; return data };
export const copy = async d => { const { data, error } = await sb.rpc('my_copy', { d }); if (error || !data) throw error || new Error('copy'); return data };

/* ---------- order page ---------- */
export const claimShop = async slug => { const { error } = await sb.from('shops').upsert({ user_id: user, slug, live: true }); return error ? (error.code === '23505' ? 'taken' : 'error') : '' };
export const liveShop = async live => { const { error } = await sb.from('shops').update({ live }).eq('user_id', user); if (error) throw error };
const photoPath = u => decodeURIComponent(String(u || '').split('/public/photos/')[1] || '');
export const addPhoto = async (id, blob) => { const path = `${user}/${uid()}${uid()}.jpg`, { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }); if (error) throw error; return sb.storage.from('photos').getPublicUrl(path).data.publicUrl };
export const delPhoto = u => { const p = photoPath(u); return p ? sb.storage.from('photos').remove([p]).catch(() => { }) : null };
export const wipePhotos = async () => { const { data } = await sb.storage.from('photos').list(user, { limit: 1000 }); if (data?.length) await sb.storage.from('photos').remove(data.map(f => `${user}/${f.name}`)) };

/* ---------- backup ---------- */
export const backup = () => JSON.stringify({ app: 'melbook', v: 1, at: new Date().toISOString(), rows: KINDS.map(k => [k, all(k)]) });
export function restore(B) {
  if (!B || !['melbook', 'torgklar'].includes(B.app) || !Array.isArray(B.rows)) throw new Error('format');
  let c = 0; B.rows.forEach(([k, L]) => { if (maps[k] && Array.isArray(L)) L.forEach(r => { if (r && typeof r === 'object' && r.id) { put(k, String(r.id).slice(0, 120), r); c++ } }) }); return c;
}
export function addMany(rows, set) { rows.forEach(r => { if (maps[r.kind]) put(r.kind, r.id.slice(0, 120), r.data) }); if (set) patch('settings', 'main', set) }
