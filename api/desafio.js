// GOLIRA - avisa a matilha que o ADM aprovou um desafio novo. Sai uma única vez por desafio (avisado_em).
// Só o ADM do grupo consegue disparar; o servidor confere tudo no banco.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURTO = { treino: 'treinos', agua: 'dias na meta de água', junk: 'dias sem junk' };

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
    if (!UUID.test(id)) return erro(400, 'Desafio inválido.');

    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
    const db = async (path, opt) => {
      const o = opt || {};
      const r = await fetch(url + '/rest/v1/' + path, Object.assign({}, o, { headers: Object.assign({}, headers, o.headers) }));
      if (!r.ok) throw new Error(path.split('?')[0] + ': ' + r.status);
      return r.status === 204 ? null : r.json();
    };

    const [eu] = await db('profiles?select=is_admin,group_id&id=eq.' + user.id);
    if (!eu || !eu.is_admin || !eu.group_id) return erro(403, 'Só o ADM avisa a matilha.');

    // marca como avisado e só segue se foi a primeira vez (e se o desafio é do grupo dele)
    const [c] = await db('challenges?id=eq.' + id + '&group_id=eq.' + eu.group_id + '&status=eq.ativo&avisado_em=is.null', {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ avisado_em: new Date().toISOString() }),
    });
    if (!c) return res.status(200).json({ enviado: 0 });

    const membros = (await db('profiles?select=id&group_id=eq.' + eu.group_id + '&id=neq.' + user.id)).map((m) => m.id);
    if (!membros.length) return res.status(200).json({ enviado: 0 });
    const lista = '(' + membros.join(',') + ')';
    const [prefs, subs] = await Promise.all([
      db('notification_prefs?select=user_id&challenges=is.false&user_id=in.' + lista),
      db('push_subscriptions?select=endpoint,p256dh,auth,user_id&user_id=in.' + lista),
    ]);
    const mudos = new Set(prefs.map((p) => p.user_id));
    const alvos = subs.filter((s) => !mudos.has(s.user_id));

    const webpush = require('web-push');
    webpush.setVapidDetails('https://github.com/Vargasvinii/golira', e.VAPID_PUBLIC_KEY, e.VAPID_PRIVATE_KEY);
    const corpo = c.kind === 'coletivo'
      ? c.title + ': a matilha precisa de ' + c.target + ' ' + (CURTO[c.metric] || '') + ' em 7 dias. Cada um conta!'
      : c.title + ': ' + c.target + ' ' + (CURTO[c.metric] || '') + ' em 7 dias. Bora entrar? Toca em TÔ DENTRO no Mural.';
    const aviso = JSON.stringify({ title: 'Desafio novo na selva ' + c.badge, body: corpo, tag: 'desafio-' + c.id });
    let enviado = 0;
    await Promise.all(alvos.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, aviso, { TTL: 6 * 3600 });
        enviado++;
      } catch (err) {
        // aparelho que desinstalou ou bloqueou: apaga a inscrição
        if (err.statusCode === 404 || err.statusCode === 410) await db('push_subscriptions?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' }).catch(() => {});
      }
    }));
    return res.status(200).json({ enviado });
  } catch (err) {
    console.error('desafio', err.message);
    return erro(500, 'Falha ao avisar.');
  }
};
