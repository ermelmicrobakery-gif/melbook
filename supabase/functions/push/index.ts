// Notifications. The app asks for the public key or a test; site-orders tells about a new order; the clock asks for the morning summary.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
const URL_ = Deno.env.get('SUPABASE_URL')!, SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } });
const HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
type Row = { kind: string; id: string; data: Record<string, any> };
const W = {
  nb: { test: 'Varslene virker.', order: 'Ny bestilling', today: 'I dag', tom: 'I morgen', ords: (n: number) => n === 1 ? '1 bestilling' : n + ' bestillinger', unpaid: (n: number) => n + ' ikke betalt', make: 'Lag', closes: 'Bestillinger stenger kl. 10' },
  en: { test: 'Notifications work.', order: 'New order', today: 'Today', tom: 'Tomorrow', ords: (n: number) => n === 1 ? '1 order' : n + ' orders', unpaid: (n: number) => n + ' not paid', make: 'Make', closes: 'Orders close at 10:00' },
  it: { test: 'Le notifiche funzionano.', order: 'Nuovo ordine', today: 'Oggi', tom: 'Domani', ords: (n: number) => n === 1 ? '1 ordine' : n + ' ordini', unpaid: (n: number) => n + ' da incassare', make: 'Da fare', closes: 'Gli ordini chiudono alle 10' }
};
async function key() {
  let { data, error } = await db.rpc('push_key', { new_pub: null, new_priv: null }); if (error) throw error;
  if (!data) { const k = webpush.generateVAPIDKeys(); ({ data, error } = await db.rpc('push_key', { new_pub: k.publicKey, new_priv: k.privateKey })); if (error) throw error }
  return data as { pub: string; priv: string };
}
async function send(uid: string, make: (l: typeof W.nb) => { title: string; body: string; tag: string } | null) {
  const { data: L, error } = await db.from('push_devices').select('*').eq('user_id', uid).limit(10); if (error) throw error;
  if (!L.length) return 0; const k = await key(); let n = 0;
  for (const d of L) {
    const m = make(W[d.lang as 'nb' | 'en' | 'it'] || W.nb); if (!m) continue;
    try {
      const u = new URL(d.endpoint); if (u.protocol !== 'https:' || !HOSTS.some(h => h.test(u.hostname))) throw { statusCode: 410 };
      const r = webpush.generateRequestDetails({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(m), { TTL: 43200, urgency: 'high', vapidDetails: { subject: 'https://ermelmicrobakery-gif.github.io/melbook/', publicKey: k.pub, privateKey: k.priv } });
      const a = await fetch(r.endpoint, { method: 'POST', headers: Object.fromEntries(Object.entries(r.headers).filter(([h]) => h.toLowerCase() !== 'content-length').map(([h, v]) => [h, String(v)])), body: r.body as unknown as BodyInit });
      if (a.ok) n++; else { console.error('push', a.status, (await a.text()).slice(0, 200)); if (a.status === 404 || a.status === 410) throw { statusCode: 410 } }
    } catch (e) { if ((e as any)?.statusCode === 410) await db.from('push_devices').delete().eq('endpoint', d.endpoint); else console.error('push', String(e)) }
  }
  return n;
}
const oslo = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'short' }).format(d);
const num = (v: unknown) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
export function digest(R: Row[], today: string, tom: string, l: typeof W.nb) {
  const of = (k: string) => R.filter(r => r.kind === k), P = Object.fromEntries(of('product').map(p => [p.id, String(p.data.name || '').trim()])), out: string[] = [];
  for (const [day, word] of [[today, l.today], [tom, l.tom]]) for (const e of of('event').filter(e => e.data.date === day)) {
    const O = of('order').filter(o => o.data.ev === e.id), due = O.filter(o => !o.data.paid && (o.data.items || []).some((i: any) => num(i.qty))).length, time = String(e.data.time || '').split('·')[0].trim(), need: Record<string, number> = {};
    O.forEach(o => (o.data.items || []).forEach((i: any) => { const q = P[i.ref] || i.name; if (q) need[q] = (need[q] || 0) + num(i.qty) })); Object.entries(e.data.plan || {}).forEach(([r, q]) => { if (P[r] && num(q)) need[P[r]] = (need[P[r]] || 0) + num(q) });
    out.push(`${word}: ${e.data.name || ''}${time ? ' ' + time : ''}, ${l.ords(O.length)}${due ? ', ' + l.unpaid(due) : ''}`);
    if (day === tom) { if (e.data.site && e.data.pub !== false) out.push(l.closes); const N = Object.entries(need).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]); if (N.length) out.push(`${l.make}: ${N.slice(0, 6).map(([p, q]) => `${q} ${p}`).join(', ')}${N.length > 6 ? ' …' : ''}`) }
  }
  of('todo').filter(x => x.data.date && x.data.date <= today).slice(0, 4).forEach(x => out.push(String(x.data.text)));
  return out.length ? { title: out[0], body: out.slice(1).join('\n'), tag: 'morning' } : null;
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const b = await req.json().catch(() => ({})), token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
    if (b.t === 'key') return json({ key: (await key()).pub });
    if (b.t === 'test') { const { data } = await db.auth.getUser(token); if (!data?.user) return json({ error: 'sign in' }, 401); return json({ sent: await send(data.user.id, l => ({ title: 'Melbook', body: l.test, tag: 'test' })) }) }
    if (b.t === 'order') {
      if (token !== SERVICE) return json({ error: 'no' }, 403);
      return json({ sent: await send(String(b.uid), l => ({ title: `${l.order}: ${String(b.name || '').slice(0, 60)}`, body: String(b.text || '').slice(0, 240), tag: 'order-' + b.id })) });
    }
    // Open to anyone, but harmless: it only runs at eight in the morning and at most once a day for each account.
    if (b.t === 'morning') {
      const now = oslo(new Date()), today = now.slice(0, 10), tom = oslo(new Date(Date.now() + 864e5)).slice(0, 10); if (now.slice(11, 13) !== '08') return json({ skipped: true });
      const { data: L } = await db.from('push_devices').select('user_id'); let n = 0;
      for (const uid of new Set((L || []).map(x => x.user_id as string))) {
        const { data: mine } = await db.rpc('digest_claim', { uid, d: today }); if (!mine) continue;
        const R: Row[] = []; for (let i = 0; ; i += 1000) { const { data, error } = await db.from('records').select('kind,id,data').eq('user_id', uid).eq('deleted', false).in('kind', ['event', 'order', 'product', 'todo']).order('kind').order('id').range(i, i + 999); if (error) throw error; R.push(...data as Row[]); if (data.length < 1000) break }
        n += await send(uid, l => digest(R, today, tom, l));
      }
      return json({ sent: n });
    }
    return json({ error: 'unknown' }, 400);
  } catch (e) { console.error(String((e as any)?.message || e)); return json({ error: 'try again' }, 500) }
});
