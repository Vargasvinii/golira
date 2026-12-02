// GOLIRA - DESAFIOS (v12): meta coletiva da matilha + desafio pessoal ("TÔ DENTRO").
// O Gorilão sugere (banco de ideias abaixo), só o ADM aprova com um toque. Prêmio: selo no perfil.
// O progresso vem do banco (funções desafios_do_grupo e desafios_fechar), nunca do aparelho.
(function () {
  'use strict';
  const G = window.GOLIRA;
  if (!G) return;
  const esc = G.esc;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const DURACAO = 7; // dias, contando o de hoje

  const UNID = { treino: 'treinos', agua: 'dias na meta de água', junk: 'dias sem junk' };

  // Ideias do Gorilão. "alvo" pode depender do tamanho da matilha.
  const BANCO = {
    coletivo: [
      { metric: 'treino', badge: '🦍', title: 'Matilha em peso', desc: 'Cada treino de cada gorila soma. Bateu a meta, quem treinou leva o selo.', alvo: (n) => Math.max(6, n * 2) },
      { metric: 'treino', badge: '🔥', title: 'Selva em chamas', desc: 'Semana pra provar que a matilha não é só figurinha no Mural.', alvo: (n) => Math.max(8, Math.round(n * 2.5)) },
      { metric: 'agua', badge: '💧', title: 'Rio da matilha', desc: 'Cada dia batendo a meta de água de cada um enche o rio.', alvo: (n) => Math.max(8, n * 3) },
    ],
    pessoal: [
      { metric: 'agua', badge: '💧', title: 'Cinco dias no azul', desc: 'Bata a meta de água em 5 dos 7 dias.', alvo: () => 5 },
      { metric: 'treino', badge: '💪', title: 'Três treinos, zero desculpa', desc: 'Treine 3 dias nessa semana. Vale treino concluído ou o check de treino.', alvo: () => 3 },
      { metric: 'junk', badge: '🥦', title: 'Cinco dias sem junk', desc: 'Conta o dia fechado com algum registro seu no app e sem marcar junk.', alvo: () => 5 },
      { metric: 'treino', badge: '🏆', title: 'Quatro treinos na selva', desc: 'Quatro dias de treino em sete. Quem faz, leva.', alvo: () => 4 },
    ],
  };

  const D = { ok: false, list: [], badges: [], off: 0, busy: false };

  const isMissing = (e) => !!e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883' ||
    /schema cache|does not exist|Could not find/i.test(e.message || ''));
  const brHoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const addDias = (iso, n) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * DAY_MS).toISOString().slice(0, 10);
  const diasEntre = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / DAY_MS);

  // ------------------------------------------------------------------
  // Dados
  // ------------------------------------------------------------------
  // fechar=true também dá os selos e encerra o que venceu (feito ao abrir o Mural e de tempos em tempos)
  G.desafiosLoad = async function (fechar) {
    const sb = G.sb;
    if (fechar) { try { await sb.rpc('desafios_fechar'); } catch (e) { /* segue */ } }
    const [a, b] = await Promise.all([
      Promise.resolve(sb.rpc('desafios_do_grupo')).catch((e) => ({ error: e })),
      Promise.resolve(sb.rpc('group_badges')).catch((e) => ({ error: e })),
    ]);
    if (a.error) {
      D.ok = false; D.list = []; D.badges = [];
      return;
    }
    D.ok = true;
    D.list = a.data || [];
    D.badges = (b && !b.error && b.data) || [];
  };

  // ------------------------------------------------------------------
  // Sugestão do Gorilão (uma por vez, o ADM aprova)
  // ------------------------------------------------------------------
  function sugestao(nMembros) {
    const tem = (k) => D.list.some((c) => c.kind === k);
    if (tem('coletivo') && tem('pessoal')) return null;
    const semana = Math.floor(Date.now() / (7 * DAY_MS));
    const kind = !tem('coletivo') && !tem('pessoal') ? (semana % 2 ? 'pessoal' : 'coletivo') : (tem('coletivo') ? 'pessoal' : 'coletivo');
    const banco = BANCO[kind];
    const it = banco[(semana + D.off) % banco.length];
    return Object.assign({ kind }, it, { target: it.alvo(nMembros) });
  }

  // ------------------------------------------------------------------
  // Visual
  // ------------------------------------------------------------------
  function falta(c) {
    const n = diasEntre(brHoje(), c.ends_on) + 1;
    return n <= 1 ? 'último dia' : 'faltam ' + n + ' dias';
  }

  function barra(v, alvo, feito) {
    const pct = Math.max(0, Math.min(100, Math.round((v / alvo) * 100)));
    return '<div class="dz-bar' + (feito ? ' done' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="' + alvo + '" aria-valuenow="' + Math.min(v, alvo) + '"><i style="width:' + pct + '%"></i></div>';
  }

  function itemHtml(c, adm) {
    const col = c.kind === 'coletivo';
    const valor = col ? c.total : c.meus;
    const feito = valor >= c.target;
    let corpo;
    if (col) {
      corpo = barra(c.total, c.target, feito) +
        '<div class="dz-line"><span>' + Math.min(c.total, 999) + ' / ' + c.target + ' ' + UNID[c.metric] + ' da matilha</span><span>' + (c.meus ? 'você: ' + c.meus : 'você ainda não somou') + '</span></div>';
    } else if (!c.dentro) {
      corpo = '<div class="dz-line"><span>' + (c.participantes ? c.participantes + (c.participantes === 1 ? ' gorila na briga' : ' gorilas na briga') : 'Ninguém entrou ainda')
        + '</span><button class="btn-action btn-small" type="button" data-dz="entrar" data-id="' + c.id + '">TÔ DENTRO 🦍</button></div>';
    } else {
      corpo = barra(c.meus, c.target, feito) +
        '<div class="dz-line"><span>' + Math.min(c.meus, 999) + ' / ' + c.target + ' ' + UNID[c.metric] + '</span><span>' + c.participantes + ' na briga · ' + c.cumpriram + ' já cumpriu' + (c.cumpriram === 1 ? '' : 'ram') + '</span></div>';
    }
    return '<div class="dz-item' + (feito ? ' feito' : '') + '">' +
      '<div class="dz-top"><strong>' + esc(c.badge) + ' ' + esc(c.title) + '</strong><span class="card-tag">' + (col ? 'matilha' : 'pessoal') + '</span></div>' +
      (c.description ? '<p class="muted">' + esc(c.description) + '</p>' : '') + corpo +
      '<div class="dz-foot"><span class="muted">' + falta(c) + (feito ? ' · ✅ meta batida, selo a caminho' : '') + '</span>' +
      (adm ? '<button class="btn-link danger" type="button" data-dz="encerrar" data-id="' + c.id + '">Encerrar</button>' : '') + '</div></div>';
  }

  G.desafiosHtml = function (nMembros) {
    if (!D.ok) return '';
    const adm = !!(G.profile && G.profile.is_admin);
    const sug = adm ? sugestao(nMembros || 1) : null;
    if (!D.list.length && !sug) return '';
    let h = '<section class="card-box desafios"><div class="card-header-flex"><span class="card-title-text">DESAFIOS</span><span class="card-tag">semana</span></div>';
    h += D.list.map((c) => itemHtml(c, adm)).join('');
    if (sug) {
      h += '<div class="dz-sug"><div class="dz-top"><strong>🦍 O Gorilão sugere</strong><span class="card-tag">' + (sug.kind === 'coletivo' ? 'matilha' : 'pessoal') + '</span></div>' +
        '<p><strong>' + esc(sug.badge) + ' ' + esc(sug.title) + '</strong> · ' + sug.target + ' ' + UNID[sug.metric] + ' em ' + DURACAO + ' dias</p>' +
        '<p class="muted">' + esc(sug.desc) + '</p>' +
        '<div class="row-btns"><button class="btn-action btn-small" type="button" data-dz="aprovar">Aprovar</button>' +
        '<button class="btn-ghost btn-small" type="button" data-dz="outra">Outra ideia</button></div></div>';
    }
    return h + '</section>';
  };

  G.desafiosBadgesHtml = function (userId) {
    const meus = D.badges.filter((b) => b.user_id === userId);
    if (!meus.length) return '';
    return '<div class="prof-badges" aria-label="Selos">' + meus.slice(0, 12).map((b) =>
      '<span class="prof-badge" title="' + esc(b.title) + '">' + esc(b.badge) + '</span>').join('') + '</div>';
  };

  // ------------------------------------------------------------------
  // Ações. Devolve true se o botão era dos desafios (o Mural então se atualiza).
  // ------------------------------------------------------------------
// avisa a matilha por notificação (o servidor só deixa o ADM disparar, uma vez por desafio); se falhar, o desafio segue valendo
  async function avisarMatilha(id) {
    if (!id) return;
    try {
      const ses = await G.sb.auth.getSession();
      const token = ses.data && ses.data.session ? ses.data.session.access_token : '';
      await fetch('/api/desafio', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ id }) });
    } catch (e) { /* silencioso */ }
  }

  G.desafiosAct = async function (acao, id, nMembros) {
    if (D.busy) return true;
    D.busy = true;
    try {
      const sb = G.sb;
      if (acao === 'outra') { D.off++; return true; }
      if (acao === 'aprovar') {
        const s = sugestao(nMembros || 1);
        if (!s) return true;
        const hoje = brHoje();
        const r = await sb.from('challenges').insert({
          kind: s.kind, metric: s.metric, title: s.title, description: s.desc, badge: s.badge,
          target: s.target, starts_on: hoje, ends_on: addDias(hoje, DURACAO - 1),
        }).select('id').single();
        if (r.error) { G.toast && G.toast('Não consegui criar o desafio: ' + r.error.message); return true; }
        D.off = 0;
        avisarMatilha(r.data && r.data.id);
        G.toast && G.toast('Desafio no ar! Bora, matilha.');
      } else if (acao === 'entrar') {
        const r = await sb.from('challenge_members').insert({ challenge_id: id });
        if (r.error && r.error.code !== '23505') { G.toast && G.toast('Não consegui entrar agora.'); return true; }
        G.toast && G.toast('Tá dentro! 🦍');
      } else if (acao === 'encerrar') {
        if (!window.confirm('Encerrar esse desafio pra toda a matilha?')) return true;
        const r = await sb.from('challenges').delete().eq('id', id);
        if (r.error) { G.toast && G.toast('Não deu pra encerrar.'); return true; }
      } else return false;
      await G.desafiosLoad(true);
      return true;
    } finally { D.busy = false; }
  };
})();
