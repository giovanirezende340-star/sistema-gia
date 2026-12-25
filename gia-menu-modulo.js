/* G.ia — um menu lateral só, igual em todos os módulos. Dentro de um módulo a barra da esquerda mostra as abas dele e, em cima, "Módulos" para voltar.
 *
 * Mesma barra, letra, cor e ícone de linha do menu geral. O botão de tracinhos continua recolhendo (gia-icons.js): recolhida, fica um ícone por aba.
 * No celular é a mesma barra, na gaveta que os tracinhos de cima abrem.
 *
 * De onde vêm as abas:
 *   módulo que desenha o próprio menu na tela (GIA_VIZ.side, classe .fm-side): as sub-abas dele; a coluna da tela some por CSS.
 *   os outros: os botões do grupo no menu geral.
 * Clicar aqui clica no botão original. O menu geral só é escondido por CSS, nunca removido: outras partes do G.ia usam os botões dele.
 * Tela que não é de módulo (Configurações) continua no menu geral.
 *
 * Módulo novo: uma linha em MODULOS. botao = tela que tem botão no grupo dele; raiz = onde ele desenha, se tiver menu próprio. */
(function (global) {
  'use strict';
  var doc = global.document; if (!doc || global.GIA_MENU_MODULO) return;
  var MODULOS = [
    { botao: 'view-dashboard' },                                    // Produtividade
    { botao: 'view-inventario', raiz: 'inv-root' },
    { botao: 'view-auditoria', raiz: 'aud-root' },
    { grupo: 'fm-nav-group' }
  ];
  var S = { mod: null, geral: false, html: '' };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var limpo = function (t) { return String(t || '').replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F▾]/gu, '').trim(); };
  var visivel = function (b) { return global.getComputedStyle(b).display !== 'none'; };
  var botao = function (v) { return global.GIA_MODULOS ? global.GIA_MODULOS.botao(v) : doc.querySelector('.nav-item[onclick*="\'' + v + '\'"]'); };
  var grupoDe = function (v) { var b = botao(v); return b && b.closest('.nav-group'); };
  var icone = function (t) { return global.GIA_ICONES ? global.GIA_ICONES.para(t) : ''; };

  var CSS = '#gm-menu{display:none;flex-direction:column;padding:12px 10px;flex:1 0 auto}' +
    '#app-shell.gm-on:not(.mesa-only) #gm-menu{display:flex}#app-shell.gm-on #mainSidebar .nav-menu{display:none !important}' +
    '#gm-menu button{width:100%;background:transparent;border:0;color:var(--text-main);font:inherit;font-size:13.5px;font-weight:600;text-align:left;cursor:pointer;padding:9px 12px;border-radius:8px;display:flex;align-items:center;gap:8px;margin-bottom:2px}' +
    '#gm-menu button:hover{background:rgba(56,189,248,.08)}#gm-menu button.on{background:rgba(56,189,248,.14);color:var(--primary)}#gm-menu button:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}' +
    '#gm-menu svg{flex-shrink:0;display:block}#gm-menu .gm-volta{color:var(--text-main)}' +
    '#gm-menu .gm-nome{padding:10px 12px 6px;font-size:15px;font-weight:700}#gm-menu .gm-sep{padding:12px 12px 4px;font-size:11.5px;color:var(--text-muted)}' +
    /* "Módulos" e o nome ficam presos no alto quando a lista rola */
    '#gm-menu .gm-topo{position:sticky;top:0;z-index:2;margin:-12px -10px 0;padding:12px 10px 0;background:var(--bg-sidebar)}' +
    '#gm-menu i{margin-left:auto;background:#ef4444;color:#fff;border-radius:999px;font-style:normal;font-size:11px;font-weight:800;padding:1px 7px}' +
    /* no menu geral, módulo é porta de entrada: um clique abre, sem lista por baixo */
    '#mainSidebar .nav-parent[data-gm]+.nav-sub{display:none !important}#mainSidebar .nav-parent[data-gm]>span:last-child{font-size:0}#mainSidebar .nav-parent[data-gm]>span:last-child::after{content:"\\203A";font-size:18px;line-height:1;color:var(--text-muted)}' +
    '.gm-raiz>.fm-main>.fm-layout>.fm-side.fm-side.fm-side{display:none !important}.gm-raiz>.fm-main>.fm-layout{grid-template-columns:minmax(0,1fr) !important}' +
    '@media (min-width:821px){.gia-side-min #gm-menu{padding:12px 8px}.gia-side-min #gm-menu .gm-topo{margin:-12px -8px 0;padding:12px 8px 0}.gia-side-min #gm-menu button{justify-content:center;padding:10px 0;position:relative}.gia-side-min #gm-menu span,.gia-side-min #gm-menu .gm-nome{display:none}' +
    '.gia-side-min #gm-menu .gm-sep{font-size:0;padding:0;margin:7px 8px;border-top:1px solid var(--border)}.gia-side-min #gm-menu i{position:absolute;top:2px;right:2px;padding:0 5px;font-size:10px}}';

  function grupo(m) { return m.grupo ? $(m.grupo) : grupoDe(m.botao); }
  /* a tela aberta. Uma tela encaixada dentro de um módulo também fica ativa: vale a de fora, que vem primeiro na página */
  function aberta() { var s = $('app-shell'); return s && !s.classList.contains('mesa-only') ? doc.querySelector('.view-section.active') : null; }
  function atual() {
    var v = aberta(), g = v && grupoDe(v.id); if (!g) return null;
    var m = MODULOS.filter(function (x) { return grupo(x) === g; })[0]; return m && itens(m, v.id).length ? m : null;
  }
  /* abas do módulo: { sep } ou { t, n, on, el } */
  function itens(m, v) {
    var r = m.raiz && $(m.raiz), lado = r && v === m.botao && r.querySelector('.fm-side');
    if (lado) return [].map.call(lado.children, function (x) {
      if (x.tagName !== 'BUTTON') return { sep: x.textContent.trim() };
      var b = x.querySelector('b'), n = x.querySelector('i'); return { t: limpo((b || x).textContent), n: n ? n.textContent : '', on: x.classList.contains('on'), el: x };
    });
    var g = grupo(m), l = g ? [].filter.call(g.querySelectorAll('.nav-item'), visivel) : [], minhas = l.filter(function (b) { return b === botao(v) || (b.getAttribute('onclick') || '').indexOf("'" + v + "'") >= 0; });
    return l.map(function (b) { return { t: limpo(b.textContent), on: minhas.indexOf(b) >= 0 && (minhas.length === 1 || b.classList.contains('active')), el: b }; });
  }
  function pinta() {
    var s = $('app-shell'), lado = $('mainSidebar'), nav = lado && lado.querySelector('.nav-menu'); if (!s || !nav) return;
    MODULOS.forEach(function (x) { var g = grupo(x), p = g && g.querySelector('.nav-parent'); if (p && !p.hasAttribute('data-gm')) p.setAttribute('data-gm', ''); });
    var v = aberta(), m = atual(), l = m ? itens(m, v.id) : [];
    if (m !== S.mod) { S.mod = m; S.geral = false; }
    var caixa = $('gm-menu');
    if (!caixa) { caixa = doc.createElement('nav'); caixa.id = 'gm-menu'; caixa.setAttribute('data-gia-no-translate', ''); caixa.setAttribute('aria-label', 'Menu do módulo'); caixa.addEventListener('click', clique); lado.insertBefore(caixa, nav); }
    MODULOS.forEach(function (x) { var r = x.raiz && $(x.raiz); if (r) r.classList.toggle('gm-raiz', x === m); });
    s.classList.toggle('gm-on', !!m && !S.geral);
    var nome = m ? limpo((grupo(m).querySelector('.nav-parent > span') || {}).textContent) : '';
    var h = !m ? '' : '<div class="gm-topo"><button type="button" class="gm-volta" data-volta title="Módulos">' + (global.GIA_ICONES ? global.GIA_ICONES.svg('modulos') : '‹') + '<span>Módulos</span></button><div class="gm-nome">' + esc(nome) + '</div></div>' + l.map(function (x, i) {
      return x.el ? '<button type="button" class="' + (x.on ? 'on' : '') + '" data-i="' + i + '" title="' + esc(x.t) + '"' + (x.on ? ' aria-current="page"' : '') + '>' + icone(x.t) + '<span>' + esc(x.t) + '</span>' + (x.n ? '<i>' + esc(x.n) + '</i>' : '') + '</button>' : '<div class="gm-sep">' + esc(x.sep) + '</div>'; }).join('');
    if (h === S.html) return;
    var f = doc.activeElement && caixa.contains(doc.activeElement) ? doc.activeElement.getAttribute('data-i') : null;
    caixa.innerHTML = S.html = h; if (f != null) { var b = caixa.querySelector('[data-i="' + f + '"]'); if (b) b.focus(); }
  }
  function fechaGaveta() { var s = $('app-shell'); if (s) s.classList.remove('gia-mob-open'); }
  function clique(e) {
    var b = e.target.closest('button'), v = aberta(); if (!b || !S.mod || !v) return;
    if (b.hasAttribute('data-volta')) { S.geral = true; pinta(); $('mainSidebar').scrollTop = 0; var p = [].find.call(doc.querySelectorAll('#mainSidebar .nav-parent'), function (x) { return x.getClientRects().length; }); if (p) p.focus(); return; }
    var x = itens(S.mod, v.id)[+b.getAttribute('data-i')]; if (x && x.el) { x.el.click(); var c = doc.querySelector('.content-scroll'); if (c) c.scrollTop = 0; } fechaGaveta(); pinta();
  }
  /* clique no nome de um módulo, no menu geral: entra nele. No que já está aberto, só volta ao menu dele, sem trocar de tela */
  doc.addEventListener('click', function (e) {
    var p = e.target && e.target.closest && e.target.closest('.nav-parent[data-gm]'); if (!p) return;
    e.preventDefault(); e.stopPropagation(); S.geral = false;
    var g = p.closest('.nav-group'), v = aberta(), dentro = v && grupoDe(v.id) === g, b = [].filter.call(g.querySelectorAll('.nav-item'), visivel)[0];
    if (!dentro && b) { b.click(); fechaGaveta(); } pinta();
  }, true);
  /* no celular, abrir a gaveta mostra sempre o menu de onde a pessoa está */
  doc.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('#gia-mob-burger')) { S.geral = false; pinta(); } }, true);

  /* olha só a tela que abre ou fecha, o botão marcado no menu e o módulo se redesenhar */
  var olho = typeof MutationObserver === 'function' ? new MutationObserver(function () { try { pinta(); } catch (er) { console.warn('[GIA-MENU]', er); } }) : null;
  var olhoNovo = olho && new MutationObserver(function () { try { inicia(); } catch (_) {} });                  // tela criada na hora de abrir, como o Histórico por data
  function vigia(el, op) { if (olho && el && !el.__gm) { el.__gm = true; olho.observe(el, op); } }
  function inicia() {
    if (!$('gm-css')) { var st = doc.createElement('style'); st.id = 'gm-css'; st.textContent = CSS; doc.head.appendChild(st); }
    var casa = doc.querySelector('.content-scroll'); if (olhoNovo && casa && !casa.__gm) { casa.__gm = true; olhoNovo.observe(casa, { childList: true }); }
    [].forEach.call(doc.querySelectorAll('.view-section'), function (v) { vigia(v, { attributes: true, attributeFilter: ['class'] }); });
    vigia(doc.querySelector('#mainSidebar .nav-menu'), { attributes: true, attributeFilter: ['class'], subtree: true });
    MODULOS.forEach(function (m) { if (m.raiz) vigia($(m.raiz), { childList: true }); });
    pinta();
  }
  global.GIA_MENU_MODULO = { pinta: pinta };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', inicia); else inicia();
  setInterval(function () { try { inicia(); } catch (er) { console.warn('[GIA-MENU]', er); } }, 2000);      // telas e botões entram na página uns segundos depois do início
})(typeof window !== 'undefined' ? window : this);
