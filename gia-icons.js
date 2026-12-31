/* G.ia — ícones profissionais no lugar dos emojis do MENU e dos TÍTULOS de painel.
   Só troca o símbolo; o texto, os botões e as funções continuam iguais. Mensagens e alertas dinâmicos não são tocados.
   Se algo falhar, o emoji original simplesmente continua aparecendo. */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc || global.__giaIconsLoaded) return; global.__giaIconsLoaded = true;
  var P = function (d) { return '<svg class="gia-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var ICONS = {
    '📊': P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    '📦': P('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>'),
    '🛡': P('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>'),
    '📁': P('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>'),
    '⚙': P('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.3 3h-4l-.3 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.3 2.7h4l.3-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>'),
    '🔔': P('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    '🚚': P('<path d="M2 6h11v10H2zM13 9h4l3 3v4h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>'),
    '✅': P('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'),
    '⚠': P('<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18h.01"/>'),
    '🚨': P('<path d="M7 18v-6a5 5 0 0 1 10 0v6M5 18h14M12 3v2M4.5 6.5l1.4 1.4M19.5 6.5l-1.4 1.4"/>'),
    '🧠': P('<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>'),
    '🎓': P('<path d="M2 9l10-5 10 5-10 5L2 9z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>'),
    '🚪': P('<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>')
  };
  /* ícones das abas dentro dos módulos: mesmo traço dos de cima. Aba nova sem linha aqui usa o ponto. */
  var ABA = {
    painel: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), vivo: P('<path d="M2 12h4l3-8 5 16 3-8h5"/>'),
    rota: P('<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/>'),
    pessoas: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>'),
    caixa: ICONS['📦'], caixax: P('<path d="M4 8h16v12H4zM2 4h20v4H2z"/><path d="M9.5 12l5 5M14.5 12l-5 5"/>'), caminhao: ICONS['🚚'],
    mesa: P('<path d="M3 9h18M5 9v10M19 9v10M8 9V5h8v4"/>'), pino: P('<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    troca: P('<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>'), alerta: ICONS['⚠'], sino: ICONS['🔔'], conferido: ICONS['✅'],
    monitor: P('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'), relogio: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
    historico: P('<path d="M4 5v4h4"/><path d="M4.5 9A8.5 8.5 0 1 1 3.5 13"/><path d="M12 8v5l3 2"/>'),
    documento: P('<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>'), etiqueta: P('<path d="M3 4h8l10 10-7 7L4 11z"/><path d="M8 8h.01"/>'),
    camadas: P('<path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/>'), predio: P('<path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6M2 21h20"/>'), loja: P('<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5"/>'),
    calendario: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'), volta: P('<path d="M9 5L4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12h-3"/>'),
    entra: P('<path d="M12 3v11M8 10l4 4 4-4M4 16v4h16v-4"/>'), sai: P('<path d="M12 14V3M8 7l4-4 4 4M4 16v4h16v-4"/>'), filtro: P('<path d="M3 5h18l-7 8v7l-4-2v-5z"/>'),
    lista: P('<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), prancheta: P('<path d="M8 5H5v16h14V5h-3"/><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M9 14l2 2 4-4"/>'),
    ritmo: P('<path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 14l4-5"/>'), radar: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/>'),
    peca: P('<path d="M9 4h6v4h5v12H4V8h5z"/><path d="M9 14h6"/>'), livro: ICONS['🧠'], mapa: P('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
    pausa: P('<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>'), modulos: P('<path d="M15 5l-7 7 7 7"/>'), ponto: P('<circle cx="12" cy="12" r="3"/>')
  };
  /* do mais específico para o mais geral: vale a primeira linha que bater */
  var POR_NOME = [[/^o que fazer/, 'lista'], [/spx x g/, 'troca'], [/^planilhas/, 'camadas'], [/^passagem de/, 'documento'], [/^opera..o do dia/, 'vivo'], [/que se repete/, 'volta'], [/avisos e corre/, 'conferido'], [/quem corrigiu/, 'pessoas'], [/antes e depois/, 'ritmo'], [/^on hold/, 'pausa'], [/quem tratou/, 'pessoas'], [/voltaram/, 'volta'], [/por motorista/, 'pessoas'], [/pendentes no piso/, 'caixa'], [/removidos da rota/, 'caixax'], [/contagens/, 'conferido'], [/avisos de/, 'sino'], [/conferindo agora/, 'relogio'], [/poucos pacotes/, 'caixa'], [/tempo por operador/, 'ritmo'], [/docagem por mesa/, 'mesa'], [/docagem/, 'relogio'], [/rotas do mobile/, 'rota'], [/rotas com falta/, 'lista'], [/xpt por cidade/, 'pino'], [/hist[oó]rico por data|vis[aã]o do m[eê]s/, 'calendario'], [/hist[oó]rico|rastreab/, 'historico'], [/conta das 3/, 'camadas'], [/vis[aã]o geral|dia em ordem/, 'painel'], [/monitor/, 'monitor'], [/mapa/, 'mapa'],
    [/mesas|docas/, 'mesa'], [/ao vivo/, 'vivo'], [/operador/, 'pessoas'], [/escala/, 'pessoas'], [/faltante|n[aã]o recebid/, 'caixax'], [/realocar|n[aã]o coube|missort/, 'troca'], [/etiqueta/, 'etiqueta'], [/salvamento/, 'conferido'],
    [/incorreto|erro|fechadas com falta/, 'alerta'], [/alerta/, 'sino'], [/devolu|reversa/, 'volta'], [/ritmo \(/, 'ritmo'], [/receb|descarreg|descarga/, 'entra'], [/carregamento/, 'sai'], [/separa/, 'filtro'], [/pend[eê]nc|detalhe/, 'lista'], [/confer[eê]ncia|tratativa/, 'prancheta'],
    [/radar/, 'radar'], [/reporte|stf/, 'documento'], [/extens/, 'peca'], [/estudo|curso|assistente/, 'livro'], [/parado/, 'pausa'], [/ve[ií]culo|em rota|fm\/lm|viage/, 'caminhao'], [/rota/, 'rota'], [/mobile|endere/, 'pino'], [/xpt/, 'troca'],
    [/backlog/, 'camadas'], [/coleta/, 'caixa'], [/off/, 'loja'], [/outro hub/, 'predio']];
  global.GIA_ICONES = { nomes: ABA, svg: function (n) { return ABA[n] || ABA.ponto; }, para: function (rotulo) { var t = String(rotulo || '').toLowerCase(), x = POR_NOME.filter(function (r) { return r[0].test(t); })[0]; return ABA[x ? x[1] : 'ponto']; } };
  var LEAD = /^\s*([\u{1F300}-\u{1FAFF}☀-➿⬀-⯿])️?\s*/u;
  var STRIPPED_DONE = false;

  // O tradutor do G.ia procura o texto exato (com emoji). Duplica as chaves sem o emoji para as traduções continuarem valendo.
  function addStrippedKeys() {
    if (STRIPPED_DONE) return; var cat = global.GIA_I18N_CATALOG; if (!cat) return; STRIPPED_DONE = true;
    Object.keys(cat).forEach(function (k) {
      var m = k.match(LEAD); if (!m) return; var plain = k.slice(m[0].length); if (!plain || cat[plain]) return;
      var v = cat[k], o = {}; Object.keys(v).forEach(function (l) { o[l] = String(v[l]).replace(LEAD, ''); }); cat[plain] = o;
    });
  }

  function swap(textNode) {
    try {
      var m = String(textNode.nodeValue || '').match(LEAD); if (!m) return;
      var svg = ICONS[m[1]]; if (!svg) return;                       // emoji sem ícone: fica como está
      var parent = textNode.parentNode; if (!parent || (parent.closest && parent.closest('.gia-ico-done'))) return;
      var span = doc.createElement('span'); span.className = 'gia-ico-done'; span.innerHTML = svg;
      span.style.cssText = 'display:inline-flex;vertical-align:-3px;margin-right:8px';
      textNode.nodeValue = String(textNode.nodeValue).slice(m[0].length);
      parent.insertBefore(span, textNode);
    } catch (_) {}
  }

  var SEL = '.nav-parent > span:first-child, .nav-item, .panel-title > span:first-child';
  function run(root) {
    addStrippedKeys();
    try {
      (root || doc).querySelectorAll(SEL).forEach(function (el) {
        var n = el.firstChild;
        // só o primeiro texto do elemento (rótulo do menu / título); botões de ação dentro do painel não entram
        if (n && n.nodeType === 3) swap(n);
      });
    } catch (_) {}
  }
  function start() {
    run(doc);
    try { new MutationObserver(function () { if (start.t) return; start.t = setTimeout(function () { start.t = 0; run(doc); }, 150); }).observe(doc.body, { childList: true, subtree: true }); } catch (_) {}
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : this);

/* G.ia — menu lateral: grupos retraídos ao abrir e botão para recolher a barra (como no SPX). Não altera nenhuma função existente. */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc || global.__giaMenuLoaded) return; global.__giaMenuLoaded = true;
  var KEY = 'giaSideMin';
  var css = '#app-shell.gia-side-min:not(.mesa-only){grid-template-columns:64px 1fr !important}' +
    '.gia-side-min aside.sidebar{overflow-x:hidden}' +
    '.gia-side-min .nav-sub,.gia-side-min .hub-selector,.gia-side-min .sidebar-header>div:not(.sidebar-logo){display:none !important}' +
    '.gia-side-min .sidebar-header{justify-content:center;padding:14px 0}' +
    '.gia-side-min .nav-parent{justify-content:center;padding-left:0;padding-right:0}' +
    '.gia-side-min .nav-parent>span:first-child{font-size:0;display:flex;justify-content:center;width:100%}' +
    '.gia-side-min .nav-parent>span:first-child .gia-ico-done{margin-right:0 !important}' +
    '.gia-side-min .nav-parent>span:last-child{display:none}' +
    '#gia-side-toggle{position:sticky;bottom:0;margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:12px;border:0;border-top:1px solid var(--border,#1e2a44);background:var(--bg-sidebar,#0b1220);color:var(--text-muted,#94a3b8);cursor:pointer;font:inherit;font-size:12px}' +
    '#gia-side-toggle:hover{color:var(--text-main,#e2e8f0)}' +
    '.gia-side-min #gia-side-toggle span{display:none}';
  function shell() { return doc.getElementById('app-shell'); }
  function get() { try { return global.localStorage.getItem(KEY) === '1'; } catch (_) { return false; } }
  function put(v) { try { global.localStorage.setItem(KEY, v ? '1' : '0'); } catch (_) {} }
  function setMin(v) { var s = shell(); if (!s) return; s.classList.toggle('gia-side-min', !!v); put(v); }

  // Grupos retraídos ao abrir: só marca uma vez cada grupo (depois o usuário abre/fecha como quiser).
  function collapseGroups() {
    doc.querySelectorAll('.nav-group').forEach(function (g) {
      if (g.getAttribute('data-gia-init')) return; g.setAttribute('data-gia-init', '1');
      var p = g.querySelector('.nav-parent'), sub = g.querySelector('.nav-sub');
      if (!p || !sub) return;
      sub.classList.add('collapsed'); p.classList.remove('active');
    });
  }
  function ensureToggle() {
    var side = doc.getElementById('mainSidebar'); if (!side || doc.getElementById('gia-side-toggle')) return;
    var b = doc.createElement('button'); b.id = 'gia-side-toggle'; b.type = 'button'; b.title = 'Recolher/abrir menu'; b.setAttribute('aria-label', 'Recolher ou abrir o menu');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Recolher menu</span>';
    b.addEventListener('click', function () { var s = shell(); setMin(!(s && s.classList.contains('gia-side-min'))); });
    side.appendChild(b);
  }
  function init() {
    if (!doc.getElementById('gia-menu-css')) { var st = doc.createElement('style'); st.id = 'gia-menu-css'; st.textContent = css; doc.head.appendChild(st); }
    ensureToggle(); collapseGroups();
    var s = shell(); if (s && !s.__giaMin) { s.__giaMin = true; if (get()) s.classList.add('gia-side-min'); }
  }
  // Com o menu recolhido, clicar no ícone de um grupo abre a barra de novo.
  doc.addEventListener('click', function (e) {
    var p = e.target && e.target.closest && e.target.closest('.nav-parent'); var s = shell();
    if (p && !p.hasAttribute('data-gm') && s && s.classList.contains('gia-side-min')) setMin(false);      // módulo entra direto, com a barra recolhida mesmo (gia-menu-modulo.js)
  }, true);
  function start() {
    init();
    try { new MutationObserver(function () { if (start.t) return; start.t = setTimeout(function () { start.t = 0; init(); }, 150); }).observe(doc.body, { childList: true, subtree: true }); } catch (_) {}
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : this);
