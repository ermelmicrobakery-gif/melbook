// Front door for websites that send orders to Melbook.
// Every message carries the website's own random key; public.site_event checks it (hash only) and that the owner approved it.
import { recap } from 'https://cdn.jsdelivr.net/gh/ermelmicrobakery-gif/melbook@7723dfaf441dc0a597ccf1ceaa640bcd6e04134a/js/recap.js';
const URL_ = Deno.env.get('SUPABASE_URL')!, SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const call = (path: string, key: string, body?: unknown) => fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
async function tell(k: string, p: any) {
  try {
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(x => x.toString(16).padStart(2, '0')).join('');
    const [l] = await (await call('/rest/v1/links?select=user_id&approved=is.true&key_hash=eq.' + h, SERVICE)).json(); if (!l) return;
    const text = [p.mk?.name + ' ' + String(p.mk?.date || '').split('-').reverse().slice(0, 2).join('.'), (p.items || []).slice(0, 8).map((i: any) => `${i.q} ${String(i.n || '').trim()}`).join(', ')].join(': ');
    await (await call('/functions/v1/push', SERVICE, { t: 'order', uid: l.user_id, id: String(p.id).slice(0, 60), name: p.name, text })).text();
  } catch (e) { console.error('tell', String(e)) }
}
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const text = await req.text();
  if (text.length > 60000) return json({ error: 'too large' }, 413);
  let b: { k?: unknown; p?: any };
  try { b = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
  if (typeof b?.k !== 'string' || typeof b?.p !== 'object' || !b.p) return json({ error: 'bad request' }, 400);
  const r = await call('/rest/v1/rpc/site_event', ANON, { k: b.k, p: b.p });
  if (!r.ok) { console.error('site_event', r.status, (await r.text()).slice(0, 300)); return json({ error: 'try again' }, 502); }
  const a = await r.json();
  if (b.p.t === 'order' && a.ok && !a.known && String(b.p.mk?.date || '') >= new Date().toISOString().slice(0, 10)) (globalThis as any).EdgeRuntime?.waitUntil(tell(b.k, b.p));
  if (b.p.t === 'recap' && a.ok) return json({ ok: true, recap: recap(a) });
  return json(a);
});
