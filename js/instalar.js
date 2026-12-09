// GOLIRA - instalar na tela inicial: passo a passo por aparelho, botão de instalar no Android,
// aviso pra quem abre pelo navegador interno (Instagram etc.) e lembrete discreto na aba Hoje.
(function () {
  'use strict';
  const G = window.GOLIRA;
  if (!G) return;

  const UA = navigator.userAgent || '';
  const OK = 'golira-instalar-ok';   // já adicionou (ou instalou) neste navegador
  const OFF = 'golira-instalar-off'; // dispensou o lembrete de vez

  const ler = (k) => { try { return localStorage.getItem(k) === '1'; } catch (e) { return false; } };
  const gravar = (k) => { try { localStorage.setItem(k, '1'); } catch (e) { /* ignora */ } };

  // ---------------- detecção ----------------
  const ios = () => /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = () => /Android/i.test(UA);
  const standalone = () => {
    try { if (window.matchMedia && matchMedia('(display-mode: standalone)').matches) return true; } catch (e) { /* ok */ }
    return navigator.standalone === true;
  };
  const REGEX_INTERNO = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|MicroMessenger|; wv\)/i;
  const interno = () => REGEX_INTERNO.test(UA);
  function nomeInterno() {
    if (/Instagram/i.test(UA)) return 'do Instagram';
    if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(UA)) return 'do Facebook';
    if (/Messenger/i.test(UA)) return 'do Messenger';
    if (/TikTok|musical_ly|Bytedance/i.test(UA)) return 'do TikTok';
    if (/Snapchat/i.test(UA)) return 'do Snapchat';
    if (/LinkedInApp/i.test(UA)) return 'do LinkedIn';
    return 'de outro app';
  }

  // o Chrome do Android avisa que dá pra instalar com um toque; guardamos o aviso pra usar depois
  let evt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evt = e; });
  window.addEventListener('appinstalled', () => { evt = null; gravar(OK); document.querySelectorAll('.inst-banner').forEach((b) => b.remove()); });

  const instalavel = () => !standalone() && !interno() && (ios() || android() || !!evt);
  const lembreteAtivo = () => instalavel() && !ler(OK) && !ler(OFF);

  // ---------------- peças de HTML ----------------
  const ICON_SHARE = '<svg class="inst-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15V3m0 0L8 7m4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const lista = (itens) => '<ol class="inst-steps">' + itens.map((t, i) => '<li><span class="inst-n">' + (i + 1) + '</span><div>' + t + '</div></li>').join('') + '</ol>';

  function beneficios() {
    return '<ul class="inst-perks"><li>Abre em tela cheia, sem a barra do navegador</li>' +
      '<li>Ícone na tela inicial, sem digitar o link</li>' +
      '<li>Libera as notificações do Gorilão' + (ios() ? ' (no iPhone só funcionam com o app instalado)' : '') + '</li></ul>';
  }

  function passos() {
    if (ios()) {
      return lista([
        'Toque em <strong>Compartilhar</strong> ' + ICON_SHARE + ' na barra do Safari (o quadradinho com a seta pra cima).',
        'Role a lista e toque em <strong>Adicionar à Tela de Início</strong>.',
        'Toque em <strong>Adicionar</strong>, no canto de cima.',
        'Abra o GOLIRA pelo ícone novo e entre com o Google de novo (só nessa primeira vez).',
      ]) + '<p class="inst-hint">Precisa ser no Safari. Se a opção não aparecer, abra este link direto no Safari.</p>';
    }
    if (evt) {
      return '<p class="inst-lead">É só um toque: o botão abaixo instala o Gorilão no seu aparelho.</p>';
    }
    return lista([
      'Toque no menu <strong>⋮</strong> do navegador (canto de cima, à direita).',
      'Toque em <strong>Instalar app</strong> (ou <strong>Adicionar à tela inicial</strong>).',
      'Confirme em <strong>Instalar</strong> e pronto.',
    ]);
  }

  function blocoLink() {
    return '<div class="inst-url"><input type="text" readonly value="' + G.esc(location.origin) + '" aria-label="Link do GOLIRA"><button type="button" class="btn-ghost" data-inst="copiar">Copiar link</button></div>';
  }

  function intentChrome() {
    return android() ? '<a class="btn-ghost inst-chrome" href="intent://' + G.esc(location.host) + '/#Intent;scheme=https;package=com.android.chrome;end">Abrir no Chrome</a>' : '';
  }

  const textoInterno = () => 'Você abriu o GOLIRA no navegador ' + nomeInterno() + '. O Google bloqueia o login por aqui, e dá pra instalar o app só pelo Chrome ou Safari. Toque nos <strong>⋯</strong> (ou <strong>⋮</strong>) no canto da tela e escolha <strong>Abrir no navegador</strong>.';

  // ---------------- cartão de instalação (cadastro e modal) ----------------
  function cartaoHtml() {
    if (interno()) {
      return '<p class="ob-sub">' + textoInterno() + '</p>' + intentChrome() + blocoLink();
    }
    return '<p class="ob-sub">Fica com cara de app de verdade e o Gorilão consegue te avisar na hora certa.</p>' + beneficios() + passos();
  }

  // O que o botão principal faz e como ele se chama
  function acaoPrincipal() {
    if (interno()) {
      return { label: 'Copiar link', run: async () => { const i = document.querySelector('.inst-url input'); const ok = i ? await copiar(i) : false; G.toast(ok ? 'Link copiado. Cole no Chrome ou no Safari.' : 'Segure o link e copie.'); return 'ficar'; } };
    }
    if (evt) {
      return {
        label: 'Instalar o Gorilão',
        run: async () => {
          const e = evt;
          try {
            e.prompt();
            const r = await e.userChoice;
            evt = null;
            if (r && r.outcome === 'accepted') { gravar(OK); return 'fechar'; }
          } catch (x) { evt = null; }
          return 'ficar';
        },
      };
    }
    return { label: 'Já adicionei', run: async () => { gravar(OK); return 'fechar'; } };
  }

  async function copiar(inp) {
    let ok = false;
    try { await navigator.clipboard.writeText(inp.value); ok = true; } catch (e) { /* tenta o jeito antigo */ }
    if (!ok) { try { inp.focus(); inp.select(); inp.setSelectionRange(0, 999); ok = document.execCommand('copy'); } catch (e) { /* ok */ } }
    return ok;
  }

  // ---------------- lembrete na aba Hoje ----------------
  function bannerHtml() {
    return '<div class="card-box inst-banner" id="instBanner">' +
      '<div class="card-header-flex"><span class="card-title-text">Gorilão na tela inicial</span><span class="card-tag">App</span></div>' +
      '<div class="card-body"><p>Instale o GOLIRA: abre em tela cheia e libera as notificações.</p></div>' +
      '<div class="row-btns"><button class="btn-action" type="button" data-inst="como">Como instalar</button>' +
      '<button class="btn-ghost" type="button" data-inst="off">Não mostrar mais</button></div></div>';
  }

  const modalRoot = () => document.getElementById('modalRoot');

  function abrirModal() {
    const root = modalRoot();
    if (!root) return;
    const a = acaoPrincipal();
    root.innerHTML =
      '<div class="modal-overlay" data-inst="fundo"><div class="modal-card" role="dialog" aria-label="Instalar o app">' +
        '<div class="modal-header"><span class="modal-title">Instalar o Gorilão</span><button class="modal-close" type="button" data-inst="fechar" aria-label="Fechar">✕</button></div>' +
        '<div class="inst-modal">' + cartaoHtml() + '</div>' +
        '<button class="btn-action" type="button" data-inst="acao">' + a.label + '</button>' +
      '</div></div>';
  }
  const fecharModal = () => { const r = modalRoot(); if (r) r.innerHTML = ''; };
  const tirarBanner = () => document.querySelectorAll('.inst-banner').forEach((b) => b.remove());

  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-inst]');
    if (!b) return;
    const a = b.dataset.inst;
    if (a === 'fundo') { if (ev.target === b) fecharModal(); return; }
    if (a === 'como') abrirModal();
    else if (a === 'fechar') fecharModal();
    else if (a === 'off') { gravar(OFF); tirarBanner(); }
    else if (a === 'copiar') {
      const i = b.parentElement.querySelector('input');
      const ok = i ? await copiar(i) : false;
      b.textContent = ok ? 'Copiado!' : 'Segure o link e copie';
      setTimeout(() => { b.textContent = 'Copiar link'; }, 2200);
    } else if (a === 'acao') {
      const r = await acaoPrincipal().run();
      if (r === 'fechar') { fecharModal(); tirarBanner(); }
      else if (!interno()) abrirModal(); // o botão do Chrome já foi usado: mostra o passo a passo manual
    }
  });

  // encaixa o lembrete depois do cartão do treino na aba Hoje
  const hojeOriginal = G.hojeCard;
  G.hojeCard = async function () {
    let base = '';
    try { base = hojeOriginal ? await hojeOriginal() : ''; } catch (e) { base = ''; }
    return (base || '') + (lembreteAtivo() ? bannerHtml() : '');
  };

  // ---------------- tela de login: navegador interno ----------------
  let forcado = false;
  function avisoLogin() {
    const btn = document.getElementById('googleBtn');
    if (!btn || document.getElementById('instWarn')) return;
    const w = document.createElement('div');
    w.className = 'inst-warn';
    w.id = 'instWarn';
    w.setAttribute('role', 'alert');
    w.innerHTML = '<strong>Abra no Chrome ou no Safari</strong><p>' + textoInterno() + '</p>' + intentChrome() + blocoLink() +
      '<button class="btn-link" type="button" data-inst-force="1">Tentar entrar mesmo assim</button>';
    btn.parentNode.insertBefore(w, btn);
  }

  if (interno()) {
    avisoLogin();
    // o Google barra o login nesses navegadores: em vez de cair numa página de erro, mostramos o caminho certo
    document.addEventListener('click', (ev) => {
      const f = ev.target.closest('[data-inst-force]');
      if (f) { forcado = true; const g = document.getElementById('googleBtn'); if (g) g.click(); return; }
      if (forcado || !ev.target.closest('#googleBtn')) return;
      ev.stopImmediatePropagation();
      ev.preventDefault();
      const e = document.getElementById('loginError');
      if (e) e.textContent = 'Abra o link no Chrome ou no Safari pra entrar (veja o aviso acima).';
      const w = document.getElementById('instWarn');
      if (w && w.scrollIntoView) w.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, true);
  }

  // ---------------- o que o cadastro usa ----------------
  G.instalar = {
    mostrarNoCadastro: () => !standalone() && (interno() || instalavel()),
    cartaoHtml,
    acaoPrincipal,
    marcarFeito: () => gravar(OK),
    interno,
  };
})();
