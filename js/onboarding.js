// Cadastro em cards: uma pergunta por tela, aparece só pra quem acabou de entrar
// (sem peso e altura no perfil). As Configurações (modal) continuam servindo pra editar depois.
(function () {
  'use strict';
  const G = window.GOLIRA;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (t) => G.esc(t);

  const TAG = 'MATILHA'; // por enquanto todo mundo entra no grupo geral
  const GOALS = [
    { v: 'Ganhar massa', s: 'Hipertrofia e força' },
    { v: 'Perder gordura', s: 'Secar e definir' },
    { v: 'Saúde e constância', s: 'Criar o hábito e manter' },
    { v: 'Condicionamento', s: 'Fôlego, energia e disposição' },
  ];
  const TOTAL = 6;

  let st = null;
  let root = null;

  const num = (v) => parseFloat(String(v).replace(',', '.'));
  const fmtL = (n) => n.toFixed(2).replace(/0$/, '').replace(/\.$/, '').replace('.', ',');
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  function sugestaoAgua() {
    const w = num(st.weight);
    if (!(w >= 20 && w <= 400)) return null;
    return clamp(Math.round(w * 35 / 100) / 10, 0.5, 10);
  }

  // ---------------- cards ----------------
  function head(n, title, sub) {
    return '<div class="ob-eyebrow">' + n + ' de ' + TOTAL + '</div>' +
      '<h2 class="ob-title">' + title + '</h2>' +
      (sub ? '<p class="ob-sub">' + sub + '</p>' : '');
  }

  function stepper(id, val, unit, label) {
    return '<div class="ob-stepper" data-stepper="' + id + '">' +
      '<button type="button" class="ob-step-btn" data-dir="-1" aria-label="Diminuir">−</button>' +
      '<div class="ob-step-val"><strong id="' + id + 'Val">' + val + '</strong><span>' + unit + '</span></div>' +
      '<button type="button" class="ob-step-btn" data-dir="1" aria-label="Aumentar">+</button>' +
      '</div>' + (label ? '<p class="ob-hint">' + label + '</p>' : '');
  }

  const CARDS = [
    // 0 - nome
    () => head(1, 'Como a matilha te chama?', 'Nome ou nick. Aparece no Mural e no seu perfil.') +
      '<label class="field ob-field">Nome ou nick<input name="name" maxlength="20" autocomplete="given-name" value="' + esc(st.name) + '" placeholder="Ex.: Gorilão"></label>',

    // 1 - altura e peso
    () => head(2, 'Altura e peso', 'Servem pra sugerir sua meta de água e acompanhar sua evolução. A matilha não vê esses números.') +
      '<div class="row ob-row">' +
        '<label class="field ob-field">Altura (cm)<input name="height" type="text" inputmode="numeric" autocomplete="off" placeholder="178" value="' + esc(st.height) + '"></label>' +
        '<label class="field ob-field">Peso (kg)<input name="weight" type="text" inputmode="decimal" autocomplete="off" placeholder="82,5" value="' + esc(st.weight) + '"></label>' +
      '</div>',

    // 2 - objetivo
    () => head(3, 'Qual é o seu foco?', 'Ajuda o Gorilão a falar a sua língua. Dá pra pular e mudar depois.') +
      '<div class="ob-opts">' + GOALS.map((g) =>
        '<button type="button" class="ob-opt' + (st.goal === g.v ? ' on' : '') + '" data-goal="' + esc(g.v) + '">' +
          '<strong>' + esc(g.v) + '</strong><span>' + esc(g.s) + '</span></button>').join('') + '</div>',

    // 3 - água
    () => {
      const sug = sugestaoAgua();
      return head(4, 'Sua meta de água', 'É a base da sua sequência diária, por isso é obrigatória.') +
        stepper('water', fmtL(st.waterL), 'litros por dia',
          sug ? 'Sugestão pelo seu peso: <button type="button" class="btn-link inline" id="useSugg">' + fmtL(sug) + ' L, usar</button> (referência geral de 35 ml por kg; com condição de saúde, siga a orientação do seu médico).' : '');
    },

    // 4 - cigarro
    () => head(5, 'Você fuma?', 'Opcional. Se quiser acompanhar, o Gorilão te ajuda a diminuir sem julgamento. Só você e o Gorilão veem isso: a matilha nunca vê.') +
      '<div class="ob-opts two">' +
        '<button type="button" class="ob-opt' + (st.smoke === true ? ' on' : '') + '" data-smoke="1"><strong>Sim</strong><span>Quero acompanhar</span></button>' +
        '<button type="button" class="ob-opt' + (st.smoke === false ? ' on' : '') + '" data-smoke="0"><strong>Não</strong><span>Segue o jogo</span></button>' +
      '</div>' +
      (st.smoke === true ? '<div class="ob-smoke">' + stepper('smoke', st.smokeGoal, 'cigarros no máximo por dia', 'Dá pra ajustar a meta quando quiser.') + '</div>' : ''),

    // 5 - matilha + aceite
    () => head(6, 'Bem-vindo à <span class="ob-brand">MATILHA</span>', 'Você entra no grupo geral: é onde o Mural junta os recados de todo mundo, os desafios da semana e a sua sequência.') +
      '<label class="check-line ob-consent"><input type="checkbox" name="consent"' + (st.consent ? ' checked' : '') + '><span>Li e aceito os <a href="/termos.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>, inclusive o uso dos meus dados de saúde (peso, altura, água e, se eu informar, cigarros) pra personalizar o app.</span></label>',
  ];

  // ---------------- tela ----------------
  function mount() {
    const u = G.session && G.session.user;
    const meta = (u && u.user_metadata) || {};
    const first = String(meta.full_name || meta.name || '').trim().split(/\s+/)[0] || '';
    st = {
      step: 0, name: (G.profile && G.profile.display_name) || first, weight: '', height: '', goal: '',
      waterL: 3, waterTouched: false, smoke: null, smokeGoal: 10, consent: false, busy: false,
    };
    root = document.createElement('div');
    root.className = 'ob';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Cadastro');
    root.innerHTML =
      '<div class="ob-top"><div class="ob-prog">' + Array.from({ length: TOTAL }, () => '<i></i>').join('') + '</div></div>' +
      '<div class="ob-body"><form class="ob-card" id="obForm" novalidate></form></div>' +
      '<div class="ob-foot"><p class="error ob-err" id="obErr" role="alert"></p>' +
        '<div class="ob-btns"><button type="button" class="btn-ghost ob-back" id="obBack">Voltar</button>' +
        '<button type="button" class="btn-action btn-lg ob-next" id="obNext">Continuar</button></div></div>';
    document.body.appendChild(root);
    document.body.classList.add('ob-open');

    $('#obBack').addEventListener('click', () => go(-1));
    $('#obNext').addEventListener('click', next);
    $('#obForm').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); next(); }
    });
    render(1);
  }

  function setErr(t) { const e = $('#obErr'); if (e) e.textContent = t || ''; }

  function render(dir) {
    const form = $('#obForm');
    form.className = 'ob-card ' + (dir < 0 ? 'ob-from-left' : 'ob-from-right');
    form.innerHTML = CARDS[st.step]();
    setErr('');
    root.querySelectorAll('.ob-prog i').forEach((el, i) => el.classList.toggle('on', i <= st.step));
    $('#obBack').style.visibility = st.step === 0 ? 'hidden' : 'visible';
    syncFoot();
    bind(form);
    const first = form.querySelector('input[type=text], input:not([type])');
    if (first && st.step < 2) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { /* ok */ } }, 380);
  }

  function syncFoot() {
    const b = $('#obNext');
    if (!b) return;
    const last = st.step === TOTAL - 1;
    b.textContent = last ? 'Entrar na matilha' : st.step === 2 ? (st.goal ? 'Continuar' : 'Pular') : st.step === 4 ? (st.smoke === null ? 'Pular' : 'Continuar') : 'Continuar';
    b.disabled = st.busy || (last && !st.consent);
  }

  function bind(form) {
    form.querySelectorAll('input[name]').forEach((inp) => {
      inp.addEventListener('input', () => {
        if (inp.type === 'checkbox') st.consent = inp.checked;
        else st[inp.name] = inp.value;
        if (inp.name === 'weight' && !st.waterTouched) { const s = sugestaoAgua(); if (s) st.waterL = s; }
        syncFoot();
      });
      inp.addEventListener('change', () => { if (inp.type === 'checkbox') { st.consent = inp.checked; syncFoot(); } });
    });
    form.querySelectorAll('[data-goal]').forEach((b) => b.addEventListener('click', () => {
      st.goal = st.goal === b.dataset.goal ? '' : b.dataset.goal;
      form.querySelectorAll('[data-goal]').forEach((x) => x.classList.toggle('on', x.dataset.goal === st.goal));
      syncFoot();
    }));
    form.querySelectorAll('[data-smoke]').forEach((b) => b.addEventListener('click', () => {
      st.smoke = b.dataset.smoke === '1';
      render(1);
    }));
    form.querySelectorAll('[data-stepper]').forEach((box) => {
      const id = box.dataset.stepper;
      box.querySelectorAll('.ob-step-btn').forEach((b) => b.addEventListener('click', () => {
        const d = Number(b.dataset.dir);
        if (id === 'water') { st.waterL = clamp(Math.round((st.waterL + d * 0.25) * 100) / 100, 0.5, 10); st.waterTouched = true; $('#waterVal').textContent = fmtL(st.waterL); }
        else { st.smokeGoal = clamp(st.smokeGoal + d, 1, 100); $('#smokeVal').textContent = st.smokeGoal; }
      }));
    });
    const sg = $('#useSugg');
    if (sg) sg.addEventListener('click', () => { const s = sugestaoAgua(); if (s) { st.waterL = s; st.waterTouched = true; $('#waterVal').textContent = fmtL(s); } });
  }

  // ---------------- navegação e validação ----------------
  function validate() {
    if (st.step === 0) { if (!st.name.trim()) return 'Coloque seu nome ou nick.'; }
    if (st.step === 1) {
      const h = num(st.height), w = num(st.weight);
      if (!(h >= 80 && h <= 260)) return 'Altura deve ficar entre 80 e 260 cm.';
      if (!(w >= 20 && w <= 400)) return 'Peso deve ficar entre 20 e 400 kg.';
    }
    if (st.step === 3) { if (!(st.waterL >= 0.5 && st.waterL <= 10)) return 'Meta de água deve ficar entre 0,5 e 10 litros.'; }
    if (st.step === TOTAL - 1) { if (!st.consent) return 'Marque o aceite pra entrar na matilha.'; }
    return '';
  }

  function go(d) {
    if (st.busy || st.installing) return;
    const n = st.step + d;
    if (n < 0 || n >= TOTAL) return;
    st.step = n;
    render(d);
  }

  function next() {
    if (st.busy || st.installing) return;
    const err = validate();
    if (err) { setErr(err); return; }
    if (st.step === TOTAL - 1) { finish(); return; }
    if (st.step === 1 && !st.waterTouched) { const s = sugestaoAgua(); if (s) st.waterL = s; }
    go(1);
  }

  async function finish() {
    st.busy = true;
    syncFoot();
    setErr('');
    const sb = G.sb;
    const weight = Math.round(num(st.weight) * 10) / 10;
    const fail = (m) => { st.busy = false; syncFoot(); setErr(m); };

    const up = await sb.from('profiles').update({
      display_name: st.name.trim().slice(0, 20),
      weight_kg: weight,
      height_cm: num(st.height),
      goal: st.goal || null,
      water_goal_ml: Math.round(st.waterL * 1000),
    }).eq('id', G.session.user.id);
    if (up.error) return fail('Erro ao salvar: ' + up.error.message);

    if (G.groupTag !== TAG) {
      const g = await sb.rpc('set_group', { p_tag: G.app.normalizaTag(TAG) });
      if (g.error) return fail('Erro ao entrar na matilha: ' + g.error.message);
    }

    try {
      await sb.from('weight_logs').upsert({ weight_kg: weight, logged_on: G.hojeISO() }, { onConflict: 'user_id,logged_on' });
    } catch (e) { /* tabela de peso ainda não existe: ignora */ }

    let smokeErr = '';
    if (G.habitosSaveCfg) smokeErr = await G.habitosSaveCfg(st.smoke === true, st.smoke === true ? st.smokeGoal : null);

    await G.app.refresh();
    G.confetti && G.confetti();
    G.toast && G.toast(smokeErr ? 'Bem-vindo! Só não consegui salvar o cigarro: ' + smokeErr : 'Bem-vindo à matilha! 🦍');
    // último passo: ensinar a deixar o app na tela inicial (só se ainda não estiver instalado)
    if (G.instalar && G.instalar.mostrarNoCadastro()) { instalarStep(); return; }
    fechar();
  }

  function fechar() {
    if (!root) return;
    root.classList.add('ob-out');
    setTimeout(() => { if (root) root.remove(); root = null; document.body.classList.remove('ob-open'); }, 380);
  }

  // Cadastro já salvo: mesma tela, agora com o passo a passo de instalação
  function instalarStep() {
    const I = G.instalar;
    st.busy = false;
    st.installing = true; // o cadastro já foi salvo: Enter e Voltar não podem refazer nada
    root.querySelectorAll('.ob-prog i').forEach((el) => el.classList.add('on'));
    const form = $('#obForm');
    form.className = 'ob-card ob-from-right';
    form.innerHTML = '<div class="ob-eyebrow">Último passo</div><h2 class="ob-title">' +
      (I.interno() ? 'Abra no navegador' : 'Deixe o Gorilão na tela inicial') + '</h2>' + I.cartaoHtml();

    const a = I.acaoPrincipal();
    $('.ob-foot', root).innerHTML = '<p class="error ob-err" id="obErr" role="alert"></p>' +
      '<div class="ob-btns"><button type="button" class="btn-ghost ob-back" id="obLater">' + (I.interno() ? 'Continuar assim' : 'Depois') + '</button>' +
      '<button type="button" class="btn-action btn-lg ob-next" id="obInstall">' + a.label + '</button></div>';

    $('#obLater').addEventListener('click', fechar);
    $('#obInstall').addEventListener('click', async () => {
      const btn = $('#obInstall');
      btn.disabled = true;
      const r = await I.acaoPrincipal().run();
      if (r === 'fechar') { fechar(); return; }
      btn.disabled = false;
      // o botão do Chrome já foi usado (ou recusado): mostra o passo a passo manual
      if (!I.interno()) instalarStep();
    });
  }

  G.onboarding = function () { if (!root) mount(); };
})();
