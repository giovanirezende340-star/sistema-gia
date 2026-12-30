/* G.ia — Radar (nível 1: regras + projeção, sem modelo de IA externo).
 * SOMA ao sistema: não altera dados nem funções existentes. Só LÊ giaFmDay/<estação>/<dia> (gravado pela extensão, somente leitura do SPX).
 * Motor puro: GIA_RADAR.evaluate(dados, config, agoraMs) -> { alerts, proj, kpis }. Os limites são valores iniciais e podem ser ajustados na tela. */
(function (global) {
  'use strict';
  if (global.GIA_RADAR) return;
  var CFG_KEY = 'gia_radar_cfg_v1';
  var DEFAULTS = { staleMin: 5, rateDropPct: 40, idleOpMin: 20, loadingMaxMin: 60, unloadWaitMin: 30, opLowPct: 50, shiftEndHour: 24, minHoursForRate: 2, queueWaitMin: 60, unloadMaxMin: 240, sortOpenMin: 90, dockIdleMin: 30, stallMin: 30 };
  var TZ = 'America/Campo_Grande';

  function loadCfg() { try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (_) { return Object.assign({}, DEFAULTS); } }
  function saveCfg(p) { var c = Object.assign(loadCfg(), p); try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (_) {} return c; }

  function localParts(ms) {
    var f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ms));
    var h = 0, m = 0; f.forEach(function (p) { if (p.type === 'hour') h = Number(p.value) % 24; if (p.type === 'minute') m = Number(p.value); });
    return { h: h, m: m };
  }
  var sevRank = { crit: 0, warn: 1, info: 2 };
  function fmtMin(m) { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min'; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); var n = s.length; return !n ? 0 : (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2); }

  /* ritmo por hora: média das horas completas anteriores x ritmo estimado da hora corrente */
  function rateInfo(byHour, now, cfg) {
    var lp = localParts(now), hNow = lp.h, minNow = lp.m;
    var arr = Array.isArray(byHour) ? byHour : [];
    var full = []; for (var h = 0; h < hNow; h++) if (Number(arr[h]) > 0) full.push(Number(arr[h]));
    var cur = Number(arr[hNow] || 0);
    var curRate = minNow >= 15 ? cur / (minNow / 60) : null;
    var avg = full.length ? full.reduce(function (a, b) { return a + b; }, 0) / full.length : 0;
    var last2 = full.slice(-2); var recent = last2.length ? last2.reduce(function (a, b) { return a + b; }, 0) / last2.length : 0;
    return { avg: avg, recent: recent, cur: cur, curRate: curRate, fullHours: full.length, hNow: hNow, minNow: minNow };
  }

  function evaluate(d, cfgIn, now) {
    var cfg = Object.assign({}, DEFAULTS, cfgIn || {});
    now = now || Date.now();
    var alerts = [], proj = {}, kpis = {};
    var A = function (sev, area, id, title, detail, hint) { alerts.push({ sev: sev, area: area, id: id, title: title, detail: detail || '', hint: hint || '' }); };
    if (!d) return { alerts: [{ sev: 'warn', area: 'Dados', id: 'nodata', title: 'Sem dados do dia', detail: 'Nenhum dado do FM foi recebido ainda hoje.', hint: 'Confira se a extensão está aberta no SPX do FM e logada.' }], proj: proj, kpis: kpis };

    /* 1) frescor dos dados */
    var upd = d.updatedAt ? Date.parse(d.updatedAt) : 0;
    if (upd) {
      var age = (now - upd) / 60000; kpis.dataAgeMin = Math.round(age);
      if (age > cfg.staleMin) A(age > cfg.staleMin * 3 ? 'crit' : 'warn', 'Dados', 'stale', 'Dados sem atualizar há ' + fmtMin(age), 'Última leitura do SPX às ' + new Date(upd).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) + '.', 'Verifique se o PC da extensão está ligado, com o SPX aberto e logado.');
    }
    if (d.apiErrors && d.apiErrors.length) A('warn', 'Dados', 'apierr', 'Leitura parcial do SPX', d.apiErrors.join(' · '), 'Alguns blocos (viagens/docas) podem estar desatualizados.');

    /* 2) ritmo do time (recebimento e carregamento) + projeção */
    var lp = localParts(now);
    var hoursLeft = lp.h >= 10 ? Math.max(0, cfg.shiftEndHour - lp.h - lp.m / 60) : 0;
    [['receiving', 'Recebimento', d.receiving, d.receiving && d.receiving.total, d.receiving && d.receiving.teamByHour],
     ['packing', 'Carregamento (TOs)', d.packing, d.packing && d.packing.total, d.packing && d.packing.teamByHour]].forEach(function (x) {
      var key = x[0], name = x[1], total = Number(x[3] || 0), r = rateInfo(x[4], now, cfg);
      if (!total && !r.fullHours) return;
      var base = r.recent || r.avg;
      proj[key] = { name: name, total: total, avg: Math.round(r.avg), recent: Math.round(r.recent), curRate: r.curRate == null ? null : Math.round(r.curRate), hoursLeft: Math.round(hoursLeft * 10) / 10, projected: Math.round(total + base * hoursLeft), fullHours: r.fullHours };
      if (r.fullHours >= cfg.minHoursForRate && r.curRate != null && r.avg > 0 && r.curRate < r.avg * (1 - cfg.rateDropPct / 100)) {
        var drop = Math.round((1 - r.curRate / r.avg) * 100);
        A(drop >= 60 ? 'crit' : 'warn', name, 'rate_' + key, name + ': ritmo ' + drop + '% abaixo da média', 'Hora atual no ritmo de ~' + Math.round(r.curRate) + '/h contra média de ~' + Math.round(r.avg) + '/h nas horas anteriores.', 'Veja se falta carreta para descarregar, operador parado ou doca bloqueada.');
      }
    });

    /* 3) operadores: parados e muito abaixo dos colegas */
    var ops = (d.packing && d.packing.operators) || [];
    ops.forEach(function (o) {
      if (!o.lastAt) return; var idle = (now - o.lastAt) / 60000;
      if (idle > cfg.idleOpMin && idle < 180 && o.tos >= 3) A('warn', 'Carregamento (TOs)', 'idle_' + o.o, (o.n || o.o) + ' sem criar TO há ' + fmtMin(idle), 'Último TO às ' + new Date(o.lastAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) + ' (' + o.tos + ' TOs no dia).', 'Pode estar parado, em pausa ou esperando carga.');
    });
    [['Recebimento', (d.receiving && d.receiving.operators) || []], ['Carregamento (TOs)', ops]].forEach(function (g) {
      var rows = g[1].map(function (o) { var hrs = Object.keys(o.h || {}).length || 1; return { o: o, rate: o.total / hrs }; }).filter(function (r) { return r.o.total > 0; });
      if (rows.length < 3) return; var med = median(rows.map(function (r) { return r.rate; })); if (!med) return;
      rows.forEach(function (r) { if (r.rate < med * cfg.opLowPct / 100) A('info', g[0], 'low_' + g[0] + r.o.o, (r.o.n || r.o.o) + ': ritmo bem abaixo do time (' + g[0] + ')', '~' + Math.round(r.rate) + '/h ativa contra mediana de ~' + Math.round(med) + '/h.', 'Conferir se é função diferente, pouco tempo no posto ou dificuldade.'); });
    });

    /* 4) carregamentos demorados e descarga esperando */
    Object.keys(d.loads || {}).forEach(function (k) {
      var L = d.loads[k]; if (L.status !== 'CARREGANDO' || !L.firstCreate) return; var min = (now - L.firstCreate) / 60000;
      if (min > cfg.loadingMaxMin) A(min > cfg.loadingMaxMin * 1.5 ? 'crit' : 'warn', 'Carregamento', 'load_' + k, 'Carga ' + (L.lh || L.dest || k) + ' carregando há ' + fmtMin(min), (L.tos || 0) + ' TOs / ' + (L.qty || 0) + ' pacotes até agora' + (L.dest ? ' · destino ' + L.dest : '') + '.', 'Veja se falta embalar/alocar ou se o motorista está esperando.');
    });
    (d.trips || []).forEach(function (t) {
      if (t.dir === 'DESCARGA' && t.arrivedAt && t.status !== 50 && !(Number(t.inbound) > 0)) {
        var min = (now - t.arrivedAt) / 60000;
        if (min > cfg.unloadWaitMin) A(min > cfg.unloadWaitMin * 2 ? 'crit' : 'warn', 'Descarga', 'unl_' + t.trip, 'Viagem ' + t.trip + ' chegou há ' + fmtMin(min) + ' sem descarga registrada', (t.driver ? 'Motorista ' + t.driver + '. ' : '') + (t.pre ? 'Origem ' + t.pre + '.' : ''), 'Verifique doca livre e equipe de recebimento.');
      }
    });

    /* 4b) fila de motoristas, descarga, separação, docas e operação parada */
    var shiftStart = d.shiftStart || 0;
    var waitingQ = (d.queue || []).filter(function (x) { return x.at && (!shiftStart || x.at >= shiftStart); });
    waitingQ.forEach(function (x) { var min = (now - x.at) / 60000;
      if (min > cfg.queueWaitMin && min < 24 * 60) A(min > cfg.queueWaitMin * 2 ? 'crit' : 'warn', 'Fila de motoristas', 'queue_' + x.id, x.name + ' na fila há ' + fmtMin(min), (x.veh ? x.veh + '. ' : '') + (x.lh ? 'Viagem ' + x.lh + '.' : ''), 'Confira se já pode entrar na doca ou se aguarda o carregamento terminar.'); });
    var hv = d.handovers;
    if (hv) { (hv.items || []).forEach(function (x) {
      if (x.st !== 3 && x.at && (now - x.at) / 60000 > cfg.unloadMaxMin) A('warn', 'Descarga', 'hvopen_' + x.driver, 'Descarga de ' + x.driver + ' aberta há ' + fmtMin((now - x.at) / 60000), x.qty + ' pacotes, ' + x.act + ' recebidos.', 'Veja se faltam pacotes a bipar ou se a tarefa ficou aberta.');
      if (x.hold > 0) A(x.hold >= 20 ? 'warn' : 'info', 'Descarga', 'hold_' + x.driver + x.at, x.hold + ' pacote(s) retido(s) na descarga de ' + x.driver, 'Recebido ' + x.act + ' de ' + x.qty + '.', 'Pacotes em espera precisam de tratativa antes de fechar o dia.'); }); }
    var so = d.sorting;
    if (so) (so.recent || []).forEach(function (x) { if (!x.end && x.at && (now - x.at) / 60000 > cfg.sortOpenMin) A('warn', 'Separação', 'sort_' + x.id, 'Tarefa de separação ' + x.id + ' aberta há ' + fmtMin((now - x.at) / 60000), (x.n || '') + ': ' + (x.ord || 0) + ' pedidos, ' + (x.to || 0) + ' TOs.', 'Pode ter ficado esquecida ou o operador parou.'); });
    var dop = d.docksOps || [];
    if (dop.length) { var freeIdle = dop.filter(function (x) { return x.status === 2 && x.idleSec / 60 > cfg.dockIdleMin; }).length, waiting = dop.reduce(function (s, x) { return s + (x.waiting || 0); }, 0);
      kpis.docksFree = dop.filter(function (x) { return x.status === 2; }).length; kpis.docksTotal = dop.length;
      if (waiting > 0 && freeIdle > 0) A('warn', 'Docas', 'dock_wait', waiting + ' caminhão(ões) esperando com ' + freeIdle + ' doca(s) vazia(s)', 'Docas vazias há mais de ' + cfg.dockIdleMin + ' min.', 'Verifique se há motivo para não chamar a carreta.'); }
    var hist = d.history || [];
    if (hist.length >= 2 && (lp.h >= 14 || lp.h < 4)) { var last = hist[hist.length - 1], ref = null;
      for (var i = hist.length - 2; i >= 0; i--) { if ((last.t - hist[i].t) / 60000 >= cfg.stallMin) { ref = hist[i]; break; } }
      if (ref && (now - last.t) / 60000 < 20 && last.hv === ref.hv && last.rc === ref.rc && last.ss === ref.ss && last.pack === ref.pack && last.pkT === ref.pkT) A('warn', 'Operação', 'stall', 'Nenhum movimento há ' + fmtMin((last.t - ref.t) / 60000), 'Coleta, descarga, recebimento, separação e TOs sem mudança.', 'Pode ser intervalo, falta de carga ou problema na leitura do SPX.'); }

    /* 5) docas livres com carreta esperando */
    var docks = d.docks || [];
    if (docks.length) {
      var free = docks.filter(function (x) { return !x.status && !x.tripStatus; }).length; kpis.docksFree = free; kpis.docksTotal = docks.length;
    }
    alerts.sort(function (a, b) { return sevRank[a.sev] - sevRank[b.sev]; });
    kpis.crit = alerts.filter(function (a) { return a.sev === 'crit'; }).length;
    kpis.warn = alerts.filter(function (a) { return a.sev === 'warn'; }).length;
    return { alerts: alerts, proj: proj, kpis: kpis };
  }

  /* ---------------- tela ---------------- */
  var S = { stations: {}, sel: '', data: null, unsub: null, started: false, timer: null };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (v) { return Number(v || 0).toLocaleString('pt-BR'); };

  function db() { return global.firebase && firebase.apps && firebase.apps.length ? firebase.database() : null; }
  function dayKey() { return new Date(Date.now() - 14 * 3600000).toISOString().slice(0, 10); }   // dia de produção do FM: vira às 10h (Campo Grande)
  function bind() {
    var d = db(); if (!d || giaOutroHub()) return;
    if (!S.started) { S.started = true; d.ref('giaFmStations').on('value', function (sn) { S.stations = sn.val() || {}; if (!S.sel) { var k = Object.keys(S.stations)[0]; if (k) { S.sel = k; bind(); } } render(); }); }
    if (S.unsub) { try { S.unsub(); } catch (_) {} S.unsub = null; }
    if (!S.sel) return;
    var ref = d.ref('giaFmDay/' + S.sel + '/' + dayKey()); var h = ref.on('value', function (sn) { S.data = sn.val() || null; if (window.giaFmLimpa) S.data = window.giaFmLimpa(S.data); render(); });
    S.unsub = function () { ref.off('value', h); };
  }
  var sevName = { crit: 'Crítico', warn: 'Atenção', info: 'Observação' };
  var sevCol = { crit: '#ef4444', warn: '#f59e0b', info: '#60a5fa' };
  function render() {
    var root = $('radar-root'); if (!root) return;
    var cfg = loadCfg(), res = evaluate(S.data, cfg, Date.now()), k = res.kpis;
    var stOpts = Object.keys(S.stations).map(function (x) { return '<option value="' + esc(x) + '"' + (x === S.sel ? ' selected' : '') + '>' + esc((S.stations[x] && S.stations[x].name) || x) + '</option>'; }).join('');
    var projCards = Object.keys(res.proj).map(function (key) { var p = res.proj[key];
      return '<div class="fm-kpi"><small>' + esc(p.name) + ' — projeção ao fim do turno</small><b>' + fmt(p.projected) + '</b><span>hoje ' + fmt(p.total) + ' · média ' + fmt(p.avg) + '/h · últimas horas ' + fmt(p.recent) + '/h' + (p.hoursLeft ? ' · faltam ' + p.hoursLeft + ' h' : ' · fora do horário previsto') + '</span></div>'; }).join('');
    var list = res.alerts.length ? res.alerts.map(function (a) {
      return '<div style="border-left:4px solid ' + sevCol[a.sev] + ';background:rgba(255,255,255,.04);border-radius:8px;padding:10px 12px;margin:8px 0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="fm-chip" style="border-color:' + sevCol[a.sev] + '">' + sevName[a.sev] + '</span><b>' + esc(a.title) + '</b><small style="color:var(--text-muted)">' + esc(a.area) + '</small></div>' +
        (a.detail ? '<div style="margin-top:4px;font-size:13px">' + esc(a.detail) + '</div>' : '') + (a.hint ? '<div style="margin-top:2px;font-size:12px;color:var(--text-muted)">O que olhar: ' + esc(a.hint) + '</div>' : '') + '</div>'; }).join('')
      : '<div style="padding:14px;color:var(--text-muted)">Nenhum alerta no momento. O Radar reavalia a cada 30 segundos.</div>';
    var inp = function (key, label) { return '<label style="display:flex;flex-direction:column;font-size:12px;gap:2px">' + label + '<input type="number" data-radar-cfg="' + key + '" value="' + esc(cfg[key]) + '" style="width:110px"></label>'; };
    root.innerHTML = '<div class="panel"><div class="panel-title"><span>Radar G.ia — alertas e projeções (FM)</span></div>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><select id="radar-station">' + stOpts + '</select><small style="color:var(--text-muted)">Dia ' + esc(dayKey()) + (k.dataAgeMin != null ? ' · dados com ' + k.dataAgeMin + ' min' : '') + '</small></div>' +
      '<div class="fm-kpis"><div class="fm-kpi"><small>Críticos</small><b style="color:#ef4444">' + (k.crit || 0) + '</b></div><div class="fm-kpi"><small>Atenção</small><b style="color:#f59e0b">' + (k.warn || 0) + '</b></div>' + (k.docksTotal ? '<div class="fm-kpi"><small>Docas livres</small><b>' + k.docksFree + ' / ' + k.docksTotal + '</b></div>' : '') + projCards + '</div>' +
      '<div style="margin-top:10px">' + list + '</div>' +
      '<details style="margin-top:12px"><summary style="cursor:pointer">Ajustar limites dos alertas</summary><div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px">' +
      inp('staleMin', 'Dados parados (min)') + inp('rateDropPct', 'Queda de ritmo (%)') + inp('idleOpMin', 'Operador parado (min)') + inp('loadingMaxMin', 'Carregando demais (min)') + inp('unloadWaitMin', 'Descarga esperando (min)') + inp('opLowPct', 'Operador abaixo (% da mediana)') + inp('shiftEndHour', 'Fim do turno (hora, 24 = meia-noite)') + inp('queueWaitMin', 'Motorista na fila (min)') + inp('unloadMaxMin', 'Descarga aberta (min)') + inp('sortOpenMin', 'Separação aberta (min)') + inp('dockIdleMin', 'Doca vazia (min)') + inp('stallMin', 'Sem movimento (min)') +
      '</div><small style="color:var(--text-muted)">Valores iniciais: ajuste conforme a rotina real do hub. Ficam salvos neste navegador.</small></details></div>';
    var s = $('radar-station'); if (s) s.onchange = function () { S.sel = s.value; S.data = null; bind(); render(); };
    root.querySelectorAll('[data-radar-cfg]').forEach(function (i) { i.onchange = function () { var v = Number(i.value); if (isFinite(v) && v >= 0) { var p = {}; p[i.getAttribute('data-radar-cfg')] = v; saveCfg(p); render(); } }; });
  }

  /* ---------------- integração (só adiciona seção, botão de menu e gancho de abertura) ---------------- */
  function inject() {
    if (!$('view-radar')) { var holder = document.querySelector('.content-scroll') || ($('view-fm') && $('view-fm').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-radar" class="view-section"><div id="radar-root"></div></section>'); }
    var g = $('fm-nav-group'), sub = g && g.querySelector('.nav-sub');
    if (sub && !sub.querySelector('[data-fm-view="view-radar"]')) {
      var b = document.createElement('button'); b.className = 'nav-item'; b.setAttribute('data-fm-view', 'view-radar'); b.setAttribute('onclick', "openView('view-radar','FM / Radar G.ia',this)"); b.textContent = 'Radar G.ia (alertas)';
      var first = sub.querySelector('[data-fm-view="view-fm-ritmo"]'); if (first && first.nextSibling) sub.insertBefore(b, first.nextSibling); else sub.appendChild(b);
    }
    if (typeof global.openView === 'function' && !global.openView.__radar) {
      var prev = global.openView; var w = function (v) { var r = prev.apply(this, arguments); if (v === 'view-radar') { try { bind(); render(); } catch (e) { console.warn('[GIA-RADAR]', e); } } return r; };
      w.__radar = true; Object.keys(prev).forEach(function (k) { try { w[k] = prev[k]; } catch (_) {} }); w.__fm = prev.__fm; global.openView = w;
    }
  }
  if (typeof document !== 'undefined') {
    setInterval(function () { try { inject(); var sec = $('view-radar'); if (sec && sec.classList.contains('active')) render(); } catch (_) {} }, 30000);
    setTimeout(function () { try { inject(); } catch (_) {} }, 2500);
    setInterval(function () { try { if (!$('view-radar') || !document.querySelector('#fm-nav-group [data-fm-view="view-radar"]')) inject(); } catch (_) {} }, 3000);
  }
  global.GIA_RADAR = { evaluate: evaluate, loadCfg: loadCfg, saveCfg: saveCfg, DEFAULTS: DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
