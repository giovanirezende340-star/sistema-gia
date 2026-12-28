/* G.ia (LM) — Modo TV do Last Mile: Recebimento e XPT numa tela só, para TV ou monitor (pedido do Giovani, 28/12/2026).
 * Mesmo jeito do Modo TV do FM: número grande, barras por hora, ranking com rolagem automática e faixa de alertas.
 * SÓ LÊ o que o G.ia já tem na memória da página (não abre leitura nova no Firebase, não grava nada):
 *   Recebimento = GIA_CENTRAL.hourlyModel() (tarefas RT do SPX; sem elas, a lista de pedidos, sem quem bipou)
 *   XPT         = GIA_DESC.merged().xpt e GIA_DESC.xptConta() (TOs de XPT; "op" = operador que o SPX mostra na TO)
 * XPT anda em blocos (a TO fecha de uma vez): na coluna do XPT não há alerta de ritmo nem de parado, só o de leitura atrasada.
 * Sem leitura = "—", nunca zero. Leitura parada há mais de 4 min aparece em vermelho no topo, e aí não sai alerta de "parado" da equipe.
 * O botão "Modo TV" fica no alto da página, só nas telas Recebimento, Descarregamento e XPT expedido, para quem abre essas telas. */
(function (global) {
  'use strict';
  if (global.GIA_LMTV) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var hhmm = function (ms) { return ms > 0 ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var horaCG = function (ms) { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date(ms))) % 24; };
  var curto = function (n) { var p = String(n || '').trim().toLowerCase().split(/\s+/).filter(function (x) { return x && ['da', 'de', 'do', 'das', 'dos', 'e'].indexOf(x) < 0; }); var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); }; return p.length <= 1 ? cap(p[0] || '—') : cap(p[0]) + ' ' + cap(p[p.length - 1]); };
  var CFG = { queda: 0.3, paradoMin: 10, minutosMin: 15, velhoMin: 4 };
  var TV = { aberto: false, timer: 0, raf: 0, rola: {}, visto: {} };
  var VIEWS = ['view-recebimento', 'view-descarga', 'view-xpt'];
  var pode = function (v) { try { return global.GIA_FM && global.GIA_FM.podeVer ? global.GIA_FM.podeVer(v) : true; } catch (_) { return false; } };
  var usuario = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var mesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  function liberado() { var u = usuario(); if (!u || mesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT' && (pode('view-recebimento') || pode('view-xpt')); }

  /* ---------- dados ---------- */
  /* Recebimento: total, por hora e por pessoa, e a hora da última leitura (a mais nova entre os PCs que gravam) */
  function recebimento() {
    var C = global.GIA_CENTRAL, m = null; try { m = C && C.hourlyModel ? C.hourlyModel() : null; } catch (_) {}
    if (!m) return null;
    var at = 0; try { Object.values(C.central.hourly || {}).forEach(function (x) { if (x && x.day === m.day) at = Math.max(at, Date.parse(x.capturedAt) || 0); }); if (m.lista) at = Math.max(at, Date.parse(m.at) || 0); } catch (_) {}
    var meta = 0; try { meta = Number(db.config.dailyGoal) || 0; } catch (_) {}
    return { total: m.total, team: m.team || [], ops: (m.operators || []).map(function (o) { return { o: o.ops, n: o.name || o.ops, total: o.total, h: o.h || [] }; }), at: at, lista: !!m.lista, semNome: !!m.lista && !(m.operators || []).length, meta: meta };
  }
  /* XPT: pacotes nas TOs de XPT criadas hoje (abertas ou fechadas); por hora pela hora em que a TO foi fechada no SPX; por pessoa pelo operador da TO */
  var opDe = function (s) { var m = /^\[(ops?\s*\d+)\]\s*(.*)$/i.exec(String(s || '').trim()); return m ? { o: m[1].replace(/^ops?\s*/i, 'Ops'), n: m[2] || m[1] } : s && s !== 'sistema' ? { o: String(s), n: String(s) } : null; };
  function xpt() {
    var G = global.GIA_DESC; if (!G || !G.merged) return null;
    if (G.state && G.state.day && G.state.day !== G.opDayNow()) return { outroDia: G.state.day };
    var h = G.health(), m = G.merged(), d0 = Math.floor(Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: TZ }) + 'T00:00:00-04:00') / 1000);
    if (!m.at && !m.xpt.length) return h.ok ? { vazio: true, h: h } : null;
    var team = Array(24).fill(0), ops = {}, total = 0, aberto = 0, tos = 0;
    m.xpt.forEach(function (t) {
      if (!(t.q > 0) || !(t.c >= d0)) return;
      total += t.q; tos++;
      var p = opDe(t.op), hr = t.fech > 0 ? horaCG(t.fech * 1000) : -1;
      if (hr >= 0) team[hr] += t.q; else aberto += t.q;
      if (p) { var r = ops[p.o] || (ops[p.o] = { o: p.o, n: p.n, total: 0, h: Array(24).fill(0) }); r.total += t.q; if (hr >= 0) r.h[hr] += t.q; }
    });
    var cta = G.xptConta();
    return { total: total, tos: tos, aberto: aberto, team: team, ops: Object.keys(ops).map(function (k) { return ops[k]; }).sort(function (a, b) { return b.total - a.total; }), saiu: cta.saiuHoje, piso: cta.emTo, at: h.desde || 0, h: h };
  }

  /* ---------- coluna de um processo (mesma conta do FM: ritmo da hora contra a média das últimas horas) ---------- */
  function coluna(titulo, cor, P, agoraH, minH, vivo, extra, soLeitura) {
    var alertas = [], status = 'ok', hrs = (P.team || []).map(function (v) { return Number(v) || 0; }), cur = hrs[agoraH] || 0, ant = [];
    for (var h = agoraH - 1; h >= 0 && ant.length < 3; h--) if (hrs[h] > 0) ant.push(hrs[h]);
    var base = ant.length ? ant.reduce(function (a, b) { return a + b; }, 0) / ant.length : 0, proj = minH >= 5 ? cur / (minH / 60) : cur, delta = null;
    if (vivo && !soLeitura && base > 0 && minH >= CFG.minutosMin) { delta = Math.round((proj / base - 1) * 100); if (proj < base * (1 - CFG.queda)) { status = 'warn'; alertas.push(titulo + ': ritmo ' + Math.abs(delta) + '% abaixo da média das últimas horas'); } }
    /* parado: o total não muda há 10 min, com produção nesta hora ou na anterior (fora da operação não acusa) */
    var k = titulo, v = TV.visto[k]; if (!v || v.t !== P.total) v = TV.visto[k] = { t: P.total, em: Date.now() };
    var emOperacao = cur > 0 || (hrs[(agoraH + 23) % 24] || 0) > 0, parado = Date.now() - v.em;
    if (vivo && !soLeitura && P.total > 0 && emOperacao && parado >= CFG.paradoMin * 60000) { status = 'bad'; alertas.push(titulo + ' parado há ' + Math.round(parado / 60000) + ' min'); }
    var linhas = (P.ops || []).map(function (r) {
      var hh = r.h || [], antes = []; for (var i = 0; i < agoraH; i++) if (Number(hh[i]) > 0) antes.push(Number(hh[i]));
      var med = antes.length ? antes.reduce(function (a, b) { return a + b; }, 0) / antes.length : 0, c = Number(hh[agoraH]) || 0, rp = minH >= 5 ? c / (minH / 60) : c, st = 'ok', tag = '';
      if (vivo && !soLeitura && med > 0 && minH >= CFG.minutosMin) { if (!c && (Number(hh[(agoraH + 23) % 24]) || 0) > 0) { st = 'bad'; tag = 'sem produção nesta hora'; } else if (rp < med * (1 - CFG.queda)) { st = 'warn'; tag = 'ritmo ↓ ' + Math.round((1 - rp / med) * 100) + '%'; } }
      return { n: curto(r.n), total: Number(r.total) || 0, cur: c, st: st, tag: tag };
    });
    var max = Math.max.apply(null, [1].concat(linhas.map(function (r) { return r.total; })));
    var linha = function (r) { return '<div class="tv-r tv-' + r.st + '"><span class="tv-n">' + esc(r.n) + (r.tag ? ' <em>' + esc(r.tag) + '</em>' : '') + '</span><span class="tv-v">' + num(r.total) + '<small>' + num(r.cur) + '/h</small></span><i style="width:' + Math.round(r.total / max * 100) + '%"></i></div>'; };
    var topo = linhas.slice(0, 3), resto = linhas.slice(3);
    var prim = hrs.findIndex(function (x) { return x > 0; }), de = prim < 0 ? Math.max(0, agoraH - 7) : Math.max(prim, agoraH - 11), barras = [];
    for (var b = de; b <= agoraH; b++) barras.push([b, hrs[b] || 0]);
    var mh = Math.max.apply(null, [1].concat(barras.map(function (x) { return x[1]; })));
    var graf = barras.map(function (x) { return '<div class="tv-b' + (x[0] === agoraH ? ' now' : '') + '"><i style="height:' + Math.max(3, Math.round(x[1] / mh * 100)) + '%"></i><small>' + x[0] + 'h</small></div>'; }).join('');
    var flag = status === 'bad' ? '<span class="tv-flag">PARADO</span>' : status === 'warn' ? '<span class="tv-flag">RITMO BAIXO</span>' : '';
    var html = '<section class="tv-col tv-s-' + status + '" style="--c:' + cor + '"><header><h2>' + esc(titulo) + '</h2>' + flag + '</header>' +
      '<div class="tv-big"><b>' + num(P.total) + '</b><span>' + num(cur) + ' na hora atual' + (delta != null ? ' · <u class="' + (delta < 0 ? 'neg' : 'pos') + '">' + (delta > 0 ? '+' : '') + delta + '%</u> vs média' : '') + (extra || '') + '</span></div>' +
      '<div class="tv-chart">' + graf + '</div><div class="tv-head">' + (topo.map(linha).join('') || '<p class="tv-empty">' + (P.semNome ? 'O SPX não informa quem bipou nesta leitura' : 'Sem produção ainda') + '</p>') + '</div>' +
      '<div class="tv-list" data-k="' + esc(titulo.replace(/\W/g, '')) + '">' + resto.map(linha).join('') + '</div></section>';
    return { html: html, alertas: alertas };
  }
  var semLeitura = function (titulo, cor, txt) { return { html: '<section class="tv-col" style="--c:' + cor + '"><header><h2>' + esc(titulo) + '</h2></header><div class="tv-big"><b>—</b><span>' + esc(txt) + '</span></div></section>', alertas: [] }; };

  /* ---------- tela ---------- */
  function desenha() {
    var root = doc.getElementById('gia-lm-tv'); if (!root) return;
    var guarda = {}; root.querySelectorAll('.tv-list').forEach(function (l) { guarda[l.dataset.k] = l.scrollTop; });
    var agora = Date.now(), agoraH = horaCG(agora), d = new Date(), minH = d.getMinutes() + d.getSeconds() / 60, velho = CFG.velhoMin * 60000, cols = [], avisos = [];
    if (pode('view-recebimento')) {
      var R = recebimento();
      if (!R) cols.push(semLeitura('Recebimento', '#38bdf8', 'sem leitura do recebimento hoje'));
      else {
        var rv = R.at && agora - R.at <= velho;
        if (R.at && !rv) avisos.push('Recebimento sem atualizar desde ' + hhmm(R.at));
        cols.push(coluna('Recebimento', '#38bdf8', R, agoraH, minH, rv, R.meta ? ' · meta do dia ' + num(R.meta) + ' (' + Math.min(999, Math.round(R.total / R.meta * 100)) + '%)' : ''));
      }
    }
    if (pode('view-xpt')) {
      var X = xpt();
      if (!X) cols.push(semLeitura('XPT', '#34d399', 'sem leitura das TOs de XPT'));
      else if (X.outroDia) cols.push(semLeitura('XPT', '#34d399', 'a tela XPT está no dia ' + X.outroDia.split('-').reverse().join('/') + '; volte para hoje para ver ao vivo'));
      else if (X.vazio) cols.push(semLeitura('XPT', '#34d399', 'nenhuma TO de XPT hoje ainda'));
      else {
        var xv = X.h && X.h.ok;
        if (!xv && X.h) avisos.push('XPT: ' + X.h.msg);
        cols.push(coluna('XPT', '#34d399', X, agoraH, minH, xv, ' · ' + num(X.tos) + ' TOs · saiu ' + num(X.saiu) + ' · no piso ' + num(X.piso) + (X.aberto ? ' · ' + num(X.aberto) + ' em TO aberta' : ''), true));
      }
    }
    var al = avisos.concat.apply(avisos, cols.map(function (c) { return c.alertas; }));
    root.querySelector('.tv-clock').textContent = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date());
    var leit = []; try { var R2 = recebimento(); if (R2 && R2.at) leit.push('recebimento ' + hhmm(R2.at)); } catch (_) {} try { var h2 = global.GIA_DESC && global.GIA_DESC.health(); if (h2 && h2.desde) leit.push('XPT ' + hhmm(h2.desde)); } catch (_) {}
    root.querySelector('.tv-sub').innerHTML = leit.length ? 'Lido do SPX: ' + esc(leit.join(' · ')) : 'Aguardando a primeira leitura';
    var ab = root.querySelector('.tv-alerts'); ab.className = 'tv-alerts' + (al.length ? ' on' : '');
    ab.innerHTML = al.length ? '<span>⚠</span><div>' + al.slice(0, 4).map(function (a) { return '<b>' + esc(a) + '</b>'; }).join('') + (al.length > 4 ? '<b>+' + (al.length - 4) + ' alertas</b>' : '') + '</div>' : '<span class="ok">✔ Operação dentro do ritmo</span>';
    var body = root.querySelector('.tv-body'); body.style.gridTemplateColumns = 'repeat(' + Math.max(1, cols.length) + ',1fr)';
    body.innerHTML = cols.map(function (c) { return c.html; }).join('') || '<p class="tv-empty" style="font-size:3vh;text-align:center;padding-top:20vh">Seu acesso não abre Recebimento nem XPT.</p>';
    root.querySelectorAll('.tv-list').forEach(function (l) { if (guarda[l.dataset.k] != null) l.scrollTop = guarda[l.dataset.k]; });
  }
  function rola() {
    if (!TV.aberto) return; var t = performance.now();
    doc.querySelectorAll('#gia-lm-tv .tv-list').forEach(function (l) {
      var k = l.dataset.k, s = TV.rola[k] || (TV.rola[k] = { w: t + 3000, ult: t }), dt = Math.min(100, t - s.ult); s.ult = t;
      var max = l.scrollHeight - l.clientHeight; if (max <= 2 || t < s.w) return;
      if (l.scrollTop >= max - 1) { l.scrollTop = 0; s.w = t + 2500; return; }
      l.scrollTop = Math.min(max, l.scrollTop + dt * 0.025);
    });
    TV.raf = requestAnimationFrame(rola);
  }
  function fecha() {
    TV.aberto = false; clearInterval(TV.timer); cancelAnimationFrame(TV.raf);
    var r = doc.getElementById('gia-lm-tv'); if (r) r.remove();
    try { if (doc.fullscreenElement) doc.exitFullscreen(); } catch (_) {}
  }
  function abre() {
    if (TV.aberto || !liberado()) return; css();
    var root = doc.createElement('div'); root.id = 'gia-lm-tv'; root.setAttribute('data-gia-no-translate', '');
    root.innerHTML = '<div class="tv-top"><div><div class="tv-title">Last Mile · Recebimento e XPT</div><div class="tv-sub"></div></div><div class="tv-clock"></div><button type="button" class="tv-x" title="Fechar (Esc)">✕</button></div><div class="tv-alerts"></div><div class="tv-body"></div>';
    doc.body.appendChild(root); TV.aberto = true; TV.rola = {};
    root.querySelector('.tv-x').onclick = fecha;
    try { if (root.requestFullscreen) root.requestFullscreen().catch(function () {}); } catch (_) {}
    desenha(); TV.timer = setInterval(function () { try { desenha(); } catch (e) { console.warn('[GIA-LMTV]', e); } }, 5000); TV.raf = requestAnimationFrame(rola);
  }
  doc.addEventListener('keydown', function (e) { if (TV.aberto && e.key === 'Escape') fecha(); });

  /* ---------- botão no alto da página ---------- */
  function botao() {
    var b = doc.getElementById('gia-lmtv-btn'), barra = doc.querySelector('.topbar-right');
    if (!b && barra) { b = doc.createElement('button'); b.id = 'gia-lmtv-btn'; b.type = 'button'; b.className = 'btn btn-secondary btn-sm'; b.title = 'Recebimento e XPT numa tela, para TV ou monitor'; b.textContent = 'Modo TV'; b.onclick = abre; barra.insertBefore(b, barra.firstChild.nextSibling); }
    if (!b) return;
    var ativa = doc.querySelector('.view-section.active'), ver = !!ativa && VIEWS.some(function (v) { return doc.getElementById(v) && doc.getElementById(v).classList.contains('active'); }) && liberado();
    if ((b.style.display !== 'none') !== ver) b.style.display = ver ? '' : 'none';
  }
  setInterval(function () { try { botao(); } catch (_) {} }, 1000);

  function css() {
    if (doc.getElementById('gia-lmtv-css')) return;
    var s = doc.createElement('style'); s.id = 'gia-lmtv-css';
    s.textContent = '#gia-lm-tv{position:fixed;inset:0;z-index:99999;background:radial-gradient(circle at 20% 0,#13203f,#070b17 70%);color:#e6f1ff;display:flex;flex-direction:column;padding:1.4vh 1.6vw;font-family:inherit;overflow:hidden}' +
      '#gia-lm-tv .tv-top{display:flex;align-items:center;justify-content:space-between;gap:2vw}#gia-lm-tv .tv-title{font-size:3.4vh;font-weight:800}#gia-lm-tv .tv-sub{font-size:1.8vh;color:#9fb3d1}' +
      '#gia-lm-tv .tv-clock{font-size:5vh;font-weight:800;margin-left:auto;font-variant-numeric:tabular-nums}#gia-lm-tv .tv-x{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:10px;width:4.4vh;height:4.4vh;font-size:2vh;cursor:pointer;opacity:.5}' +
      '#gia-lm-tv .tv-alerts{margin:1vh 0;border-radius:14px;padding:1.1vh 1.4vw;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);font-size:2.3vh;display:flex;gap:1vw;align-items:center;min-height:5vh}#gia-lm-tv .tv-alerts .ok{color:#6ee7b7;font-weight:700}' +
      '#gia-lm-tv .tv-alerts.on{background:rgba(239,68,68,.18);border-color:#ef4444}#gia-lm-tv .tv-alerts.on div{display:flex;flex-wrap:wrap;gap:.6vh 2vw}#gia-lm-tv .tv-alerts.on span{font-size:3.2vh}' +
      '#gia-lm-tv .tv-body{flex:1;min-height:0;display:grid;grid-template-columns:repeat(2,1fr);gap:1.2vw}' +
      '#gia-lm-tv .tv-col{display:flex;flex-direction:column;min-height:0;background:rgba(17,25,46,.85);border:1px solid rgba(255,255,255,.1);border-top:.6vh solid var(--c);border-radius:18px;padding:1.4vh 1vw}' +
      '#gia-lm-tv .tv-s-warn{border-color:#f59e0b;border-top-color:#f59e0b}#gia-lm-tv .tv-s-bad{border-color:#ef4444;border-top-color:#ef4444}#gia-lm-tv .tv-col header{display:flex;justify-content:space-between;align-items:center}' +
      '#gia-lm-tv h2{margin:0;font-size:3vh;color:var(--c)}#gia-lm-tv .tv-flag{background:#ef4444;color:#fff;border-radius:8px;padding:.3vh .8vw;font-size:1.6vh;font-weight:800}#gia-lm-tv .tv-s-warn .tv-flag{background:#f59e0b;color:#111}' +
      '#gia-lm-tv .tv-big b{display:block;font-size:8.5vh;line-height:1;font-variant-numeric:tabular-nums}#gia-lm-tv .tv-big span{font-size:1.9vh;color:#9fb3d1}#gia-lm-tv .neg{color:#fb7185;text-decoration:none;font-weight:800}#gia-lm-tv .pos{color:#6ee7b7;text-decoration:none;font-weight:800}' +
      '#gia-lm-tv .tv-chart{display:flex;align-items:flex-end;gap:.4vw;height:11vh;margin:1vh 0}#gia-lm-tv .tv-b{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center}' +
      '#gia-lm-tv .tv-b i{width:100%;background:var(--c);opacity:.45;border-radius:4px 4px 0 0}#gia-lm-tv .tv-b.now i{opacity:1}#gia-lm-tv .tv-b small{font-size:1.3vh;color:#9fb3d1}' +
      '#gia-lm-tv .tv-r{position:relative;display:flex;justify-content:space-between;align-items:center;gap:.6vw;padding:.9vh .7vw;margin-bottom:.6vh;border-radius:10px;background:rgba(255,255,255,.05);overflow:hidden;font-size:2.3vh}' +
      '#gia-lm-tv .tv-r i{position:absolute;left:0;bottom:0;height:.5vh;background:var(--c);opacity:.8}#gia-lm-tv .tv-n{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#gia-lm-tv .tv-n em{font-style:normal;font-size:1.5vh;font-weight:800;margin-left:.4vw}' +
      '#gia-lm-tv .tv-v{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}#gia-lm-tv .tv-v small{font-size:1.4vh;color:#9fb3d1;margin-left:.5vw;font-weight:600}' +
      '#gia-lm-tv .tv-warn{background:rgba(245,158,11,.22)}#gia-lm-tv .tv-warn em{color:#fbbf24}#gia-lm-tv .tv-bad{background:rgba(239,68,68,.28)}#gia-lm-tv .tv-bad em{color:#fecaca}' +
      '#gia-lm-tv .tv-list{flex:1;min-height:0;overflow-y:auto;margin-top:.4vh;scrollbar-width:thin}#gia-lm-tv .tv-empty{color:#9fb3d1;font-size:2vh}#gia-lm-tv .tv-big,#gia-lm-tv .tv-col header,#gia-lm-tv .tv-chart,#gia-lm-tv .tv-head{flex:none}' +
      '@media (orientation:portrait){#gia-lm-tv .tv-body{grid-template-columns:1fr!important}#gia-lm-tv .tv-chart{display:none}#gia-lm-tv .tv-big b{font-size:6vh}}' +
      '@media (max-width:760px){#gia-lm-tv .tv-body{display:block;overflow-y:auto}#gia-lm-tv .tv-col{margin-bottom:12px}#gia-lm-tv .tv-title{font-size:17px}#gia-lm-tv .tv-clock{font-size:22px}}';
    doc.head.appendChild(s);
  }

  global.GIA_LMTV = { abre: abre, fecha: fecha, recebimento: recebimento, xpt: xpt };
})(typeof window !== 'undefined' ? window : globalThis);
