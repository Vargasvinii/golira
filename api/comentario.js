// GOLIRA - avisa o dono da foto que chegou comentário. Um aviso por comentário, só pro dono.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const erro = (status, msg) => res.status(status).json({ error: msg });
  if (req.method !== 'POST') return erro(405, 'Use POST.');
  const e = process.env;
  const url = (e.SUPABASE_URL || e.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const anon = e.SUPABASE_ANON_KEY || e.NEXT_PUBLIC_SUPABASE_ANON_KEY || e.SUPABASE_PUBLISHABLE_KEY || e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const key = e.SUPABASE_SERVICE_ROLE_KEY || e.SUPABASE_SECRET_KEY;
  if (!url || !anon || !key || !e.VAPID_PUBLIC_KEY || !e.VAPID_PRIVATE_KEY) return erro(500, 'Notificações não configuradas.');

  try {
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('Bearer ')) return erro(401, 'Faça login de novo.');
    const u = await fetch(url + '/auth/v1/user', { headers: { Authorization: auth, apikey: anon } });
    const user = u.ok ? await u.json() : null;
    if (!user || !user.id) return erro(401, 'Faça login de novo.');

    let body = req.body || {};
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (x) { body = {}; } }
    const id = String(body.id || '');
    if (!UUID.test(id)) return erro(400, 'Comentário inválido.');

    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
    const db = async (path, opt) => {
      const o = opt || {};
      const r = await fetch(url + '/rest/v1/' + path, Object.assign({}, o, { headers: Object.assign({}, headers, o.headers) }));
      if (!r.ok) throw new Error(path.split('?')[0] + ': ' + r.status);
      return r.status === 204 ? null : r.json();
    };

    // marca como avisado e só segue se foi a primeira vez (e se o comentário é de quem chamou)
    const [c] = await db('mural_comments?id=eq.' + id + '&author_id=eq.' + user.id + '&notified_at=is.null', {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }),
    });
    if (!c) return res.status(200).json({ enviado: 0 });
    const [post] = await db('mural_posts?select=author_id&id=eq.' + c.post_id);
    if (!post || post.author_id === user.id) return res.status(200).json({ enviado: 0 });
    const [prefs] = await db('notification_prefs?select=comments&user_id=eq.' + post.author_id);
    if (prefs && prefs.comments === false) return res.status(200).json({ enviado: 0 });
    const subs = await db('push_subscriptions?select=endpoint,p256dh,auth&user_id=eq.' + post.author_id);

    const webpush = require('web-push');
    webpush.setVapidDetails('https://github.com/Vargasvinii/golira', e.VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY);
    const aviso = JSON.stringify({ title: 'Comentaram sua foto 💬', body: c.author_name + ': ' + c.content, tag: 'coment-' + c.id });
    const r = await Promise.allSettled(subs.map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, aviso, { TTL: 3600 })));
    return res.status(200).json({ enviado: r.filter((x) => x.status === 'fulfilled').length });
  } catch (err) {
    console.error('comentario', err.message);
    return erro(500, 'Falha ao avisar.');
  }
};
