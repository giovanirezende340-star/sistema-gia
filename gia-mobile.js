/* G.ia — (1) layout para celular (≤ 820 px): menu em gaveta, cabeçalho de 1 linha, barra inferior, sem rolagem lateral.
 *         (2) aviso de solicitação de acesso para ADMIN: fica na tela até ser clicado e leva para Usuários & Acessos.
 * Só soma ao sistema; o desktop não muda. */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc || global.__giaMobile) return; global.__giaMobile = true;
  var BP = 820;
  var mq = global.matchMedia ? global.matchMedia('(max-width:' + BP + 'px)') : { matches: false, addListener: function () {} };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------------- (1) celular ---------------- */
  /* o véu fica escondido sempre; fora do celular ele abria uma faixa vazia embaixo das telas curtas */
  var css = '#gia-mob-veil{display:none}@media (max-width:' + BP + 'px){' +
    'html,body{max-width:100vw;overflow-x:hidden}' +
    'body{height:100dvh}' +
    '#app-shell{grid-template-columns:1fr !important;height:100dvh}' +
    '#app-shell aside.sidebar{position:fixed;top:0;left:0;bottom:0;width:min(84vw,300px);z-index:1001;transform:translateX(-105%);transition:transform .22s ease;box-shadow:0 0 40px rgba(0,0,0,.5)}' +
    '#app-shell.gia-mob-open aside.sidebar{transform:none}' +
    '#gia-mob-veil{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:1000}' +
    '#app-shell.gia-mob-open #gia-mob-veil{display:block}' +
    '#gia-side-toggle{display:none !important}' +
    '.gia-side-min aside.sidebar .nav-sub{display:flex !important}' +
    '.main-area{min-width:0;height:100dvh}' +
    'header.topbar{flex-wrap:nowrap !important;min-height:52px;padding:6px 10px !important;gap:8px !important}' +
    'header.topbar .breadcrumb{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px}' +
    'header.topbar .topbar-right{flex-wrap:nowrap !important;gap:6px !important}' +
    'header.topbar .sync-pill,header.topbar .user-chip,#btn-toggle-mesa{display:none !important}' +
    'header.topbar .btn-sm{padding:8px 10px;min-height:40px}' +
    '#gia-mob-burger{display:flex !important}' +
    '.content-scroll{padding:10px 10px 84px !important;overflow-x:hidden}' +
    '.content-scroll table{font-size:12px}' +
    '.day-table-scroll,.fm-glass>div[style*="overflow"],.panel-box{max-width:100%;overflow-x:auto}' +
    '.fm-kpis,.gia-kpis,.day-kpis,.kpi-grid,.kpi-row{grid-template-columns:repeat(2,minmax(0,1fr)) !important}' +
    '.fm-gridc2,.day-wave-grid,.gia-live-grid,.day-difference-grid{grid-template-columns:1fr !important}' +
    '.fm-kpi b,.day-kpi strong,.kpi-card .val{font-size:22px !important}' +
    '.fm-glass,.day-panel,.panel-box,.kpi-card{padding:12px !important}' +
    'input,select,textarea{font-size:16px !important}' +
    'button,.nav-item,.nav-parent{min-height:40px}' +
    '[style*="min-width:230px"],[style*="min-width:260px"]{min-width:0 !important}' +
    '#gia-mob-nav{display:flex !important}' +
    '.fm-layout{display:block !important}.fm-layout>*:first-child{display:flex !important;flex-wrap:nowrap;overflow-x:auto;gap:6px;margin-bottom:10px;max-width:100%}.fm-layout>*:first-child button{white-space:nowrap;flex-shrink:0}' +
    '}' +
    '#gia-mob-burger{display:none;align-items:center;justify-content:center;width:40px;height:40px;border-radius:10px;border:1px solid var(--border,#1e2a44);background:var(--bg-input,#0f172a);color:var(--text-main,#e2e8f0);flex-shrink:0;cursor:pointer}' +
    '#gia-mob-nav{display:none;position:fixed;left:0;right:0;bottom:0;z-index:999;background:var(--bg-sidebar,#0b1220);border-top:1px solid var(--border,#1e2a44);padding:4px 4px calc(4px + env(safe-area-inset-bottom))}' +
    '#gia-mob-nav button{flex:1;background:none;border:0;color:var(--text-muted,#94a3b8);font:inherit;font-size:11px;padding:6px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer}' +
    '#gia-mob-nav button.on{color:var(--primary,#38bdf8);font-weight:700}' +
    '#gia-acc-stack{position:fixed;top:12px;right:12px;z-index:2000;display:flex;flex-direction:column;gap:8px;max-width:min(92vw,380px)}' +
    '.gia-acc-toast{cursor:pointer;padding:12px 14px;border-radius:12px;background:#1e293b;border:1px solid #38bdf8;box-shadow:0 10px 30px rgba(0,0,0,.45);color:#e2e8f0;font-size:14px;line-height:1.35;animation:giaAccIn .25s ease}' +
    '.gia-acc-toast b{color:#7dd3fc}' +
    '.gia-acc-toast small{display:block;color:#94a3b8;margin-top:4px}' +
    '@keyframes giaAccIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}' +
    '#gia-acc-badge{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#ef4444;color:#fff;font-size:11px;font-weight:800;margin-left:6px}';

  /* i = desenho do ícone de traço, no padrão do menu (gia-icons.js). Sem emoji em menu: decisão do Giovani, 25/12/2026. */
  var NAV = [
    { t: 'Visão Geral', i: 'M4 20V10M10 20V4M16 20v-7M22 20H2', view: 'view-dashboard', txt: 'Visão Geral do Dia' },
    { t: 'Recebimento', i: 'M12 3v11M8 10l4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', view: 'view-recebimento', txt: 'Recebimento (Meta & Ritmo)' },
    { t: 'Descarga', i: 'M2 6h11v10H2zM13 9h4l3 3v4h-7M4.7 17.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M14.7 17.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0', view: 'view-descarga', txt: 'Descarregamento' },
    { t: 'Rotas', i: 'M6 19a2 2 0 1 0 0-4a2 2 0 0 0 0 4M18 9a2 2 0 1 0 0-4a2 2 0 0 0 0 4M8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7', view: 'view-rotas', txt: 'Rotas & Gaiolas (P-XX)' }
  ];
  /* quem não tem uma das quatro telas acima ganha, no lugar, o atalho de uma tela que ele abre */
  var RESERVA = [
    { t: 'Inventário', i: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8', view: 'view-inventario', txt: 'Inventário' },
    { t: 'Auditoria', i: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4', view: 'view-auditoria', txt: 'Gestão de Auditoria' },
    { t: 'Erros', i: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM7.5 7.5h.01', view: 'view-erros', txt: 'Erros de Sorting e Etiqueta' },
    { t: 'Ritmo FM', i: 'M2 6h11v10H2zM13 9h4l3 3v4h-7M4.7 17.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0M14.7 17.5a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0', view: 'view-fm-ritmo', txt: 'Ritmo (Recebimento & Carregamento)' },
    { t: 'Romaneio', i: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z', view: 'view-romaneio', txt: 'Importar / Exportar Dia' },
    { t: 'Estudos', i: 'M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z', view: 'view-estudos', txt: 'Estudos & Assistente' }
  ];
  function atalhos() {
    var F = global.GIA_FM, pode = function (x) { return !F || !F.podeVer || F.podeVer(x.view); }, a = NAV.filter(pode);
    return a.length === NAV.length ? NAV : a.concat(RESERVA.filter(function (x) { return pode(x) && $(x.view); })).slice(0, 4);
  }
  function shell() { return $('app-shell'); }
  function navItem(x) { var txt = x.txt, all = doc.querySelectorAll('#mainSidebar .nav-item'); for (var i = 0; i < all.length; i++) if (all[i].textContent.trim() === txt) return all[i]; return global.GIA_MODULOS ? global.GIA_MODULOS.botao(x.view) : null; }      // quem tem só uma sub-aba vê o nome dela no botão
  function setOpen(v) { var s = shell(); if (s) s.classList.toggle('gia-mob-open', !!v); }
  function ensureMobile() {
    var s = shell(); if (!s) return;
    if (!$('gia-mob-veil')) { var veil = doc.createElement('div'); veil.id = 'gia-mob-veil'; veil.addEventListener('click', function () { setOpen(false); }); s.appendChild(veil); }
    var top = doc.querySelector('header.topbar');
    if (top && !$('gia-mob-burger')) {
      var b = doc.createElement('button'); b.id = 'gia-mob-burger'; b.type = 'button'; b.setAttribute('aria-label', 'Abrir o menu');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
      b.addEventListener('click', function () { setOpen(!s.classList.contains('gia-mob-open')); });
      top.insertBefore(b, top.firstChild);
    }
    var lista = atalhos(), chave = lista.map(function (x) { return x.view; }).join(), velho = $('gia-mob-nav');
    if (velho && velho.getAttribute('data-k') !== chave) velho.remove();      // outra pessoa entrou neste aparelho, ou a tela dela acabou de carregar
    if (!$('gia-mob-nav') && !s.classList.contains('mesa-only')) {
      var n = doc.createElement('nav'); n.id = 'gia-mob-nav'; n.setAttribute('data-k', chave);
      n.innerHTML = lista.map(function (x, i) { return '<button type="button" data-i="' + i + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + x.i + '"/></svg>' + esc(x.t) + '</button>'; }).join('');
      n.addEventListener('click', function (e) { var bt = e.target.closest('button'); if (!bt) return; var it = navItem(lista[+bt.getAttribute('data-i')]); if (it) it.click(); setOpen(false); });
      doc.body.appendChild(n);
    }
    var nav = $('gia-mob-nav');
    if (nav) {
      nav.style.visibility = s.classList.contains('mesa-only') || getComputedStyle(s).display === 'none' ? 'hidden' : '';
      var act = doc.querySelector('#mainSidebar .nav-item.active');
      nav.querySelectorAll('button').forEach(function (bt) { bt.classList.toggle('on', !!act && navItem(lista[+bt.getAttribute('data-i')]) === act); });
    }
  }
  /* fecha a gaveta ao escolher uma tela */
  doc.addEventListener('click', function (e) { if (!mq.matches) return; var it = e.target && e.target.closest && e.target.closest('#mainSidebar .nav-item'); if (it) setTimeout(function () { setOpen(false); }, 50); }, true);

  /* ---------------- (2) aviso de solicitação de acesso e de nova senha ---------------- */
  var A = { bound: false, boundRst: false, reqs: {}, resets: {}, seenKey: '' };
  var user = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isAdmin = function () { var u = user(); return !!u && String(u.role || '').toUpperCase() === 'ADMIN'; };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  function seen() { var u = user(); var k = 'giaAccSeen_' + (u ? (u.id || u.username || 'admin') : 'x'); A.seenKey = k; try { return JSON.parse(global.localStorage.getItem(k) || '{}'); } catch (_) { return {}; } }
  function markSeen(id) { var s = seen(); s[id] = Date.now(); try { global.localStorage.setItem(A.seenKey, JSON.stringify(s)); } catch (_) {} }
  function bindAccess() {
    if (!isAdmin()) return; var db = fbdb(); if (!db) return;
    if (!A.bound) { A.bound = true; db.ref('giaAccess/requests').on('value', function (sn) { A.reqs = sn.val() || {}; renderAccess(); }, function () { A.bound = false; }); }
    if (!A.boundRst) { A.boundRst = true; db.ref('giaAccess/resets').on('value', function (sn) { A.resets = sn.val() || {}; renderAccess(); }, function () { A.boundRst = false; }); }
  }
  function abrirAprovacao(id) {
    markSeen(id);
    var btn = $('menu-users-btn');
    if (btn) { var grp = btn.closest('.nav-sub'); if (grp) grp.classList.remove('collapsed'); btn.click(); }
    setOpen(false);
    /* toque no aviso já abre a janela do pedido; a lista pode levar um instante para carregar */
    if (id) { var n = 0, t = setInterval(function () { var bt = doc.querySelector('[data-fm-appr="' + id + '"],[data-fm-rst="' + id + '"]'); if (bt || ++n > 20) clearInterval(t); if (bt) bt.click(); }, 300); }
    else setTimeout(function () { var el = $('fm-access-panel'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.outline = '2px solid #38bdf8'; } }, 600);
    renderAccess();
  }
  function renderAccess() {
    var stack = $('gia-acc-stack');
    if (!isAdmin()) { if (stack) stack.innerHTML = ''; return; }
    var u = user() || {}, s = seen();
    /* admin com alcance de todos os hubs é avisado de todos; só o admin preso a um hub vê apenas o dele. Pedido de senha não traz o hub: avisa sempre. */
    var soMeuHub = u.hubScope === 'HUB' && u.hubKey;
    var lista = function (o, senha) { return Object.keys(o).map(function (k) { return Object.assign({}, o[k], { id: (o[k] && o[k].id) || k, senha: senha }); }); };
    var pend = lista(A.reqs, false).concat(lista(A.resets, true))
      .filter(function (r) { return String(r.status || '').toUpperCase() === 'PENDENTE' && (!soMeuHub || !r.hubKey || r.hubKey === u.hubKey); })
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    var badgeHost = $('menu-users-btn');
    if (badgeHost) { var bd = $('gia-acc-badge'); if (pend.length) { if (!bd) { bd = doc.createElement('span'); bd.id = 'gia-acc-badge'; badgeHost.appendChild(bd); } bd.textContent = pend.length; } else if (bd) bd.remove(); }
    /* na própria tela de aprovação o aviso só cobriria os botões; no celular mostra um por vez */
    var naTela = $('view-usuarios') && $('view-usuarios').classList.contains('active');
    var show = naTela ? [] : pend.filter(function (r) { return !s[r.id]; });
    if (!stack) { stack = doc.createElement('div'); stack.id = 'gia-acc-stack'; doc.body.appendChild(stack); }
    var vis = show.slice(0, mq.matches ? 1 : 3), mais = show.length - vis.length;
    var h = vis.map(function (r) { return '<div class="gia-acc-toast" data-id="' + esc(r.id) + '">' + (r.senha ? '🔑 <b>Pedido de nova senha</b>' : '🔔 <b>Nova solicitação de acesso</b>') + '<br>' + esc(r.nome || '—') + (r.ops ? ' (' + esc(r.ops) + ')' : '') + (r.opsAccess ? ' · ' + esc(r.opsAccess) : '') + '<small>Toque para abrir Usuários & Acessos e ' + (r.senha ? 'gerar a senha' : 'aprovar') + ' ou recusar</small></div>'; }).join('') +
      (mais > 0 ? '<div class="gia-acc-toast" data-id="__mais">🔔 + ' + mais + ' pedido(s) pendente(s)</div>' : '');
    if (stack.__h !== h) { stack.innerHTML = h; stack.__h = h; }
  }
  doc.addEventListener('click', function (e) { var t = e.target && e.target.closest && e.target.closest('.gia-acc-toast'); if (!t) return; var id = t.getAttribute('data-id'); if (id === '__mais') { var s = seen(); Object.keys(A.reqs).concat(Object.keys(A.resets)).forEach(function (k) { if (!s[k]) markSeen(k); }); abrirAprovacao(''); } else abrirAprovacao(id); });

  function init() {
    if (!$('gia-mobile-css')) { var st = doc.createElement('style'); st.id = 'gia-mobile-css'; st.textContent = css; doc.head.appendChild(st); }
    try { ensureMobile(); } catch (_) {}
    try { bindAccess(); renderAccess(); } catch (_) {}
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
  setInterval(init, 3000);
})(typeof window !== 'undefined' ? window : this);
