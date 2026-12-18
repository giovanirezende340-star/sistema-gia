/* G.ia — Reportes IA (FM). SOMA ao sistema: não altera dados nem funções existentes.
 * Só envia ao Worker (Cloudflare) o pedido + o login; quem lê o banco, sanitiza, calcula e fala com o Claude é o Worker. Nenhuma chave aqui. */
(function (global) {
  'use strict';
  if (global.GIA_REPORTES) return;
  var URL_KEY = 'gia_reportes_url_v1', S = { sel: '', stations: {}, started: false, busy: false, text: '', info: '', period: 'hoje', format: 'whatsapp', mode: '' };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var workerUrl = function () { try { return (global.GIA_REPORTES_URL || localStorage.getItem(URL_KEY) || '').trim(); } catch (_) { return ''; } };
  var me = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var allowed = function () { var u = me(); return !!(u && (u.role === 'ADMIN' || u.role === 'GESTOR')); };       // por ora só Admin e Gestor (o Worker confere de novo)

  function bindStations() {
    if (S.started || typeof firebase === 'undefined') return; S.started = true;
    try { firebase.database().ref('giaFmStations').on('value', function (sn) { S.stations = sn.val() || {}; if (!S.sel) S.sel = Object.keys(S.stations)[0] || ''; if (active()) render(); }); } catch (_) {}
  }
  var active = function () { var s = $('view-reportes-ia'); return !!(s && s.classList.contains('active')); };

  async function generate(mode) {
    var url = workerUrl(); if (!url) { S.info = 'Informe o endereço do serviço de reportes (veja "Configurar" abaixo).'; return render(); }
    var prompt = ($('rpt-free') && $('rpt-free').value || '').trim();
    if (mode === 'livre' && !prompt) mode = 'fechamento';                      // "Gerar reporte" sem texto = Fechamento de Turno (não pede para escrever)
    if ((mode === 'livre' || mode === 'estudo') && !prompt) { S.info = mode === 'estudo' ? 'Descreva o cenário no campo de comando (o que quer mudar e por quê).' : 'Escreva o que você quer no campo de comando.'; return render(); }
    S.busy = true; S.mode = mode; S.info = 'Gerando o reporte…'; S.text = ''; render();
    try {
      var token = await firebase.auth().currentUser.getIdToken();
      var r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ station: S.sel, period: S.period, mode: mode, prompt: prompt, format: S.format }) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.ok) { S.info = (j && j.erro) || ('Falha (' + r.status + ')'); }
      else if (!j.texto) { S.info = 'A IA não devolveu texto. Tente de novo.'; }
      else { S.text = j.texto || ''; S.info = 'Dia ' + (j.periodo || '') + ' · gerado às ' + new Date(j.geradoEm || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Campo_Grande' }) + ' · números calculados pelo sistema, texto escrito pela IA — confira antes de enviar.'; }
    } catch (e) { S.info = 'Não consegui falar com o serviço de reportes.'; }
    S.busy = false; render();
  }

  function render() {
    var root = $('rpt-root'); if (!root) return;
    if (!allowed()) { root.innerHTML = '<div class="card" style="padding:16px">Reportes IA está liberado só para Administrador e Gestor.</div>'; return; }
    var keep = $('rpt-free') ? $('rpt-free').value : '';
    var opts = Object.keys(S.stations).map(function (x) { return '<option value="' + esc(x) + '"' + (x === S.sel ? ' selected' : '') + '>' + esc((S.stations[x] && S.stations[x].name) || x) + '</option>'; }).join('');
    var per = [['turno', 'Turno atual'], ['6h', 'Últimas 6h'], ['hoje', 'Hoje'], ['ontem', 'Ontem']].map(function (p) { return '<option value="' + p[0] + '"' + (S.period === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('');
    var dis = S.busy ? ' disabled' : '';
    var btn = function (m, t, d) { return '<button class="btn" data-rpt="' + m + '"' + dis + ' style="text-align:left;padding:12px 14px"><b>' + t + '</b><br><small style="opacity:.75">' + d + '</small></button>'; };
    root.innerHTML = '<div style="padding:4px 2px"><h2 style="margin:0 0 4px">Reportes IA <small style="font-size:12px;opacity:.7">(First Mile)</small></h2>' +
      '<small style="color:var(--text-muted)">Os números são calculados pelo sistema; a IA só escreve e interpreta. Dados pessoais nunca são enviados.</small>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0"><select id="rpt-st">' + opts + '</select><select id="rpt-per">' + per + '</select>' +
      '<select id="rpt-fmt"><option value="whatsapp"' + (S.format === 'whatsapp' ? ' selected' : '') + '>Formato WhatsApp (curto)</option><option value="executivo"' + (S.format === 'executivo' ? ' selected' : '') + '>Formato executivo (e-mail/reunião)</option></select></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:12px">' + btn('fechamento', 'Fechamento de Turno', 'volume, metas e pendências') + btn('gargalos', 'Análise de Gargalos', 'queda de ritmo, acúmulo e atraso') + btn('bastao', 'Passagem de Bastão', 'pendências e prioridades do próximo turno') + btn('estudo', 'Estudar mudança de processo', 'descreva o cenário abaixo; recebe um norte comparando opções') + '</div>' +
      '<textarea id="rpt-free" rows="3" placeholder="Pergunte ou peça um reporte específico… ex.: compare o desempenho dos destinos e destaque as cargas com atraso" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px">' + esc(keep) + '</textarea>' +
      '<div style="margin:8px 0"><button class="btn" data-rpt="livre"' + dis + '>Gerar reporte</button></div>' +
      '<div id="rpt-info" style="margin:6px 0;font-size:12px;opacity:.8">' + esc(S.info) + '</div>' +
      (S.text ? '<div class="card" style="padding:14px;white-space:pre-wrap;line-height:1.5" id="rpt-out">' + esc(S.text) + '</div><div style="margin-top:8px"><button class="btn" id="rpt-copy">Copiar reporte</button> <span id="rpt-ok" style="font-size:12px"></span></div>' : '') +
      '<details style="margin-top:14px"><summary style="cursor:pointer;opacity:.7">Configurar</summary><div style="padding:8px 0"><label style="font-size:12px">Endereço do serviço de reportes (Cloudflare Worker)</label><input id="rpt-url" value="' + esc(workerUrl()) + '" placeholder="https://gia-reportes.SEU-USUARIO.workers.dev" style="width:100%;box-sizing:border-box;padding:8px"></div></details></div>';
    root.querySelectorAll('[data-rpt]').forEach(function (b) { b.onclick = function () { generate(b.getAttribute('data-rpt')); }; });
    var st = $('rpt-st'); if (st) st.onchange = function () { S.sel = st.value; };
    var pe = $('rpt-per'); if (pe) pe.onchange = function () { S.period = pe.value; };
    var fm = $('rpt-fmt'); if (fm) fm.onchange = function () { S.format = fm.value; };
    var u = $('rpt-url'); if (u) u.onchange = function () { try { localStorage.setItem(URL_KEY, u.value.trim()); } catch (_) {} S.info = 'Endereço salvo neste navegador.'; render(); };
    var cp = $('rpt-copy'); if (cp) cp.onclick = function () {
      var done = function (ok) { var o = $('rpt-ok'); if (o) o.textContent = ok ? 'Copiado!' : 'Não consegui copiar; selecione o texto.'; };
      try { navigator.clipboard.writeText(S.text).then(function () { done(true); }, function () { done(false); }); } catch (_) { done(false); }
    };
  }

  function inject() {
    if (!allowed()) return;
    if (!$('view-reportes-ia')) { var holder = document.querySelector('.content-scroll') || ($('view-fm') && $('view-fm').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-reportes-ia" class="view-section"><div id="rpt-root"></div></section>'); }
    var g = $('fm-nav-group'), sub = g && g.querySelector('.nav-sub');
    if (sub && !sub.querySelector('[data-fm-view="view-reportes-ia"]')) {
      var b = document.createElement('button'); b.className = 'nav-item'; b.setAttribute('data-fm-view', 'view-reportes-ia'); b.setAttribute('onclick', "openView('view-reportes-ia','FM / Reportes IA',this)"); b.textContent = 'Reportes IA';
      var ref = sub.querySelector('[data-fm-view="view-radar"]') || sub.querySelector('[data-fm-view="view-fm-ritmo"]'); if (ref && ref.nextSibling) sub.insertBefore(b, ref.nextSibling); else sub.appendChild(b);
    }
    if (typeof global.openView === 'function' && !global.openView.__rpt) {
      var prev = global.openView; var w = function (v) { var r = prev.apply(this, arguments); if (v === 'view-reportes-ia') { try { bindStations(); render(); } catch (e) { console.warn('[GIA-RPT]', e); } } return r; };
      w.__rpt = true; Object.keys(prev).forEach(function (k) { try { w[k] = prev[k]; } catch (_) {} }); w.__fm = prev.__fm; w.__radar = prev.__radar; global.openView = w;
    }
  }
  if (typeof document !== 'undefined') {
    setTimeout(function () { try { inject(); } catch (_) {} }, 3000);
    setInterval(function () { try { if (!$('view-reportes-ia') || !document.querySelector('#fm-nav-group [data-fm-view="view-reportes-ia"]')) inject(); } catch (_) {} }, 4000);
  }
  global.GIA_REPORTES = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
