const ALLOWED_PRODUCTS = new Set(['Bonnet noir', 'Bonnet gris', 'Bonnet anthracite']);
const STATUSES = ['À confirmer', 'Confirmée', 'En préparation', 'Expédiée', 'Terminée', 'Annulée'];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}
function isAdmin(request, env) {
  return Boolean(env.ADMIN_PASSWORD) &&
    request.headers.get('authorization') === 'Bearer ' + env.ADMIN_PASSWORD;
}
async function handleApi(request, env, url) {
  if (url.pathname === '/api/health' || url.pathname === '/healthz') {
    try {
      await env.DB.prepare('SELECT 1').first();
      return url.pathname === '/healthz' ? new Response('ok') : json({ ok: true });
    } catch {
      return url.pathname === '/healthz'
        ? new Response('Database not configured', { status: 503 })
        : json({ ok: false, error: 'Database not configured' }, 503);
    }
  }

  if (url.pathname === '/api/orders' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const { name, phone, email, address, items, total, notes } = body || {};
    if (!name || !phone || !Array.isArray(items) || !items.length) {
      return json({ error: 'Informations obligatoires manquantes.' }, 400);
    }
    if (items.some(i => !ALLOWED_PRODUCTS.has(i.name) || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 10)) {
      return json({ error: 'Commande invalide.' }, 400);
    }
    const calculated = items.reduce((sum, item) => sum + item.qty * 30, 0);
    if (Number(total) !== calculated) return json({ error: 'Total invalide.' }, 400);
    try {
      const result = await env.DB.prepare(
        "INSERT INTO orders (name, phone, email, address, items, total, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'À confirmer')"
      ).bind(String(name).slice(0,100), String(phone).slice(0,30), String(email || '').slice(0,200),
        String(address || '').slice(0,1000), JSON.stringify(items), calculated, String(notes || '').slice(0,2000)).run();
      return json({ ok: true, orderId: result.meta.last_row_id, createdAt: new Date().toISOString() }, 201);
    } catch (error) {
      console.error('Order insert failed', error);
      return json({ error: 'Impossible d’enregistrer la commande. Réessaie plus tard.' }, 500);
    }
  }

  if (url.pathname === '/api/admin/login' && request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Requête invalide.' }, 400); }
    if (!env.ADMIN_PASSWORD || body?.password !== env.ADMIN_PASSWORD) return json({ error: 'Code incorrect.' }, 401);
    return json({ ok: true, token: env.ADMIN_PASSWORD });
  }

  if (url.pathname.startsWith('/api/admin/')) {
    if (!isAdmin(request, env)) return json({ error: 'Accès refusé.' }, 401);
    try {
      if (url.pathname === '/api/admin/orders' && request.method === 'GET') {
        const result = await env.DB.prepare(
          'SELECT id, name, phone, email, address, items, total, notes, status, created_at FROM orders ORDER BY created_at DESC'
        ).all();
        return json((result.results || []).map(row => ({ ...row, items: JSON.parse(row.items || '[]') })));
      }
      const match = url.pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
      if (match && request.method === 'PATCH') {
        let body;
        try { body = await request.json(); } catch { return json({ error: 'Requête invalide.' }, 400); }
        if (!STATUSES.includes(body?.status)) return json({ error: 'Statut invalide.' }, 400);
        const result = await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?').bind(body.status, Number(match[1])).run();
        if (!result.meta.changes) return json({ error: 'Commande introuvable.' }, 404);
        return json({ ok: true });
      }
      if (match && request.method === 'DELETE') {
        const result = await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(Number(match[1])).run();
        if (!result.meta.changes) return json({ error: 'Commande introuvable.' }, 404);
        return json({ ok: true });
      }
    } catch (error) {
      console.error('Admin API failed', error);
      return json({ error: 'Erreur serveur.' }, 500);
    }
  }
  return json({ error: 'Route introuvable.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') {
      if (!env.DB) return json({ error: 'La base D1 doit être connectée (binding DB).' }, 503);
      return handleApi(request, env, url);
    }
    if (url.pathname === '/admin') {
      return env.ASSETS.fetch(new Request(new URL('/admin.html', request.url), request));
    }
    return env.ASSETS.fetch(request);
  }
};
