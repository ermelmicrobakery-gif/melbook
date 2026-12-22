// Orders from the order pages (b/?name). public.shop_order checks everything; then the producer's phone gets a message.
const URL_ = Deno.env.get('SUPABASE_URL')!, SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } });
const call = (path: string, key: string, body?: unknown) => fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
async function tell(s: string, p: any, v: any) {
  try {
    const [o] = await (await call('/rest/v1/shops?select=user_id&slug=eq.' + encodeURIComponent(s.toLowerCase()), SERVICE)).json(); if (!o) return;
    const e = (v?.dates || []).find((d: any) => d.id === p.ev), N = Object.fromEntries((v?.products || []).map((x: any) => [x.id, x.name]));
    const text = `${e?.name || ''} ${String(e?.date || '').split('-').reverse().slice(0, 2).join('.')}: ` + p.items.slice(0, 8).map((i: any) => `${i.q} ${N[i.id] || ''}`).join(', ');
    await (await call('/functions/v1/push', SERVICE, { t: 'order', uid: o.user_id, id: String(p.i).slice(0, 60), name: p.name, text })).text();
  } catch (e) { console.error('tell', String(e)) }
}
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const text = await req.text(); if (text.length > 14000) return json({ error: 'bad' }, 413);
  let b: any; try { b = JSON.parse(text) } catch { return json({ error: 'bad' }, 400) }
  if (typeof b?.s !== 'string' || typeof b?.p !== 'object' || !Array.isArray(b?.p?.items)) return json({ error: 'bad' }, 400);
  const r = await call('/rest/v1/rpc/shop_order', ANON, { s: b.s, p: b.p }); if (!r.ok) { console.error('shop_order', r.status, (await r.text()).slice(0, 300)); return json({ error: 'try' }, 502) }
  const a = await r.json();
  if (a.ok && !a.known) (globalThis as any).EdgeRuntime?.waitUntil((async () => tell(b.s, b.p, await (await call('/rest/v1/rpc/shop_view', ANON, { s: b.s })).json()))());
  return json(a);
});
