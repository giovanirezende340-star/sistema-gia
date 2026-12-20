/* G.ia (LM) — abas "Descarregamento" (carretas/LH) e "XPT expedido" (TOs de XPT por cidade).
 * SOMA ao sistema; só LÊ o que a extensão grava (leitura do SPX, somente leitura). Dados no Firebase (giaFm/...):
 *   lmDescarga/<dia>/<pc>   viagens[] (carretas do hub 5838), xpt[] (TOs de destino XPT), outros{} (demais destinos, só totais)
 *   lmApiEstado/<dia>/<pc>  saúde da leitura (+ desc.leuEm: hora da última leitura das carretas)
 * Horários: o SPX manda unix; tudo é mostrado em America/Campo_Grande. Valor 0/-1 = "ainda sem informação" (— / aguardando), nunca zero. */
(function (global) {
  'use strict';
  if (global.GIA_DESC) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var S = { day: '', boundKey: '', nodes: {}, estados: {}, unsubs: [], corte: Number(localStorage.getItem('giaDescCorte') || 20), openCity: {}, sort: 'hora' };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var cgParts = function (ms) { var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; }); return p; };
  var cgDate = function (ms) { var p = cgParts(ms); return p.year + '-' + p.month + '-' + p.day; };
  var hm = function (u) { return u > 0 ? new Date(u * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var dm = function (u) { if (!(u > 0)) return '—'; var p = cgParts(u * 1000); return (cgDate(u * 1000) === cgDate(Date.now()) ? '' : p.day + '/' + p.month + ' ') + p.hour + ':' + p.minute; };
  var dur = function (sec) { if (!(sec > 0)) return '—'; var m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min'; };
  var addDays = function (d, n) { var t = new Date(d + 'T12:00:00-04:00'); t.setUTCDate(t.getUTCDate() + n); return cgDate(t.getTime()); };
  var dayStartUnix = function (d, hour) { return Math.floor(new Date(d + 'T' + String(hour).padStart(2, '0') + ':00:00-04:00').getTime() / 1000); };
  /* dia operacional: das 'corte' h de ontem até as 'corte' h de hoje (AM1 começa à noite; PM termina no fim da tarde). Ajustável na tela. */
  var opDayNow = function () { return cgDate(Date.now() + (24 - S.corte) * 3600 * 1000); };
  var win = function (d) { return [dayStartUnix(addDays(d, -1), S.corte), dayStartUnix(d, S.corte)]; };

  /* ---------- Firebase ---------- */
  function bind() {
    var d = fbdb(); if (!d) return;
    var day = S.day || opDayNow(), key = day + '|' + S.corte;
    if (S.boundKey === day) return;
    S.unsubs.forEach(function (u) { try { u(); } catch (_) {} }); S.unsubs = []; S.nodes = {}; S.estados = {}; S.boundKey = day;
    [addDays(day, -1), day, addDays(day, 1)].forEach(function (n) {
      var r1 = d.ref('giaFm/lmDescarga/' + n), h1 = r1.on('value', function (sn) { S.nodes[n] = sn.val() || {}; renderAll(); }, function () {}); S.unsubs.push(function () { r1.off('value', h1); });
      var r2 = d.ref('giaFm/lmApiEstado/' + n), h2 = r2.on('value', function (sn) { S.estados[n] = sn.val() || {}; renderAll(); }, function () {}); S.unsubs.push(function () { r2.off('value', h2); });
    });
  }

  /* ---------- dados: junta as janelas, uma carreta/TO só (a leitura mais nova vence) ---------- */
  function merged() {
    var trips = {}, xpt = {}, outros = null, vazios = null, at = 0;
    Object.keys(S.nodes).forEach(function (n) { var devs = S.nodes[n] || {}; Object.keys(devs).forEach(function (pc) {
      var v = devs[pc]; if (!v) return; var t = Date.parse(v.at || 0) || 0;
      (v.viagens || []).forEach(function (x) { if (!trips[x.n] || t >= trips[x.n].__t) { x.__t = t; trips[x.n] = x; } });
      (v.xpt || []).forEach(function (x) { if (!xpt[x.to] || t >= xpt[x.to].__t) { x.__t = t; xpt[x.to] = x; } });
      if (t >= at) { at = t; outros = v.outros || null; vazios = v.vazios || null; }
    }); });
    return { trips: Object.keys(trips).map(function (k) { return trips[k]; }), xpt: Object.keys(xpt).map(function (k) { return xpt[k]; }), outros: outros, vazios: vazios, at: at };
  }
  function health() {
    var best = null;
    Object.keys(S.estados).forEach(function (n) { Object.keys(S.estados[n] || {}).forEach(function (pc) { var v = S.estados[n][pc]; if (v && v.at && (!best || Date.parse(v.at) > Date.parse(best.at))) best = v; }); });
    if (!best) return { ok: false, parado: true, desde: 0, msg: 'Sem leitura do SPX ainda (extensão do LM sem sinal).' };
    var leu = best.desc && best.desc.leuEm ? Date.parse(best.desc.leuEm) : Date.parse(best.at), age = Date.now() - leu;
    if (best.estado && best.estado.ok === false) return { ok: false, parado: true, desde: leu, msg: 'Dados parados desde ' + hm(leu / 1000) + ' — ' + (best.estado.tipo === 'SESSAO' ? 'a sessão do SPX caiu' : best.estado.tipo === 'ESTACAO' ? 'o SPX está em outra estação' : 'erro de leitura') + '.' };
    if (age > 6 * 60000) return { ok: false, parado: true, desde: leu, msg: 'Dados parados desde ' + hm(leu / 1000) + ' — sem leitura nova do SPX há ' + Math.round(age / 60000) + ' min.' };
    return { ok: true, parado: false, desde: leu, msg: 'Lido do SPX às ' + hm(leu / 1000) + ' (há ' + Math.round(age / 1000) + ' s) · atualiza a cada ~2 min' };
  }

  /* ---------- carreta ---------- */
  function onda(v) {
    var n = v.nome || '';
    if (/_HUB_AM0?1\b|_AM01/i.test(n)) return 'AM1';
    if (/_HUB_AM0?2\b|_AM02/i.test(n)) return 'AM2';
    if (/PM2/i.test(n)) return 'PM2';
    if (/PM1|PM101/i.test(n)) return 'PM';
    var c = String(v.cpt || '').toUpperCase();
    if (c === 'AM') return 'AM';
    if (c.indexOf('PM') === 0) return c === 'PM2' ? 'PM2' : 'PM';
    var o = String(v.orig || '');
    if (/^XPT/i.test(o)) return 'XPT (devolução)';
    if (/^FM\b/i.test(o) || /LH INTERNO/i.test(v.mot || '')) return 'FM → LM (interno)';
    return 'Avulsa';
  }
  var ORD = ['AM1', 'AM2', 'AM', 'PM', 'PM2', 'FM → LM (interno)', 'XPT (devolução)', 'Avulsa'];
  /* dia operacional = data no começo do nome da viagem (ex.: 20261220F0_… = dia 20; a AM1 chega na noite anterior) */
  function opdia(v) { var m = /^(\d{4})(\d{2})(\d{2})/.exec(v.nome || ''); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
  function carreta(v, agora) {
    var cands = [v.fila, v.d0].filter(function (t) { return t > 0; });
    var inicio = cands.length ? Math.min.apply(null, cands) : 0, fim = v.d1 > 0 ? v.d1 : 0;
    var dec = inicio ? (fim || agora) - inicio : 0, ritmo = inicio && v.desc && dec > 0 ? v.desc / (dec / 3600) : 0;
    var prev = !fim && ritmo && v.esp > v.desc ? agora + ((v.esp - v.desc) / ritmo) * 3600 : 0;
    var ref = v.ata || v.sta || v.eta || inicio || 0;
    var op = /^\[ops?\s*\d+\]/i.test(v.op || '') ? v.op : (v.op === 'sistema' || !v.op ? 'sistema' : v.op);
    return { v: v, lh: v.n, onda: onda(v), inicio: inicio, fim: fim, dec: dec, ritmo: Math.round(ritmo), prev: prev, ref: ref, op: op,
      espera: inicio && v.ata ? inicio - v.ata : (!inicio && v.ata ? agora - v.ata : 0),
      sit: fim ? 'Finalizada' : (inicio || v.desc > 0) ? 'Descarregando' : v.ata ? 'No pátio' : 'Na estrada', dia: opdia(v) };
  }
  function resumo(cs) {
    var ini = cs.map(function (c) { return c.inicio; }).filter(Boolean), todas = cs.length && cs.every(function (c) { return c.fim; });
    var i = ini.length ? Math.min.apply(null, ini) : 0, f = todas ? Math.max.apply(null, cs.map(function (c) { return c.fim; })) : 0;
    var n = function (s) { return cs.filter(function (c) { return c.sit === s; }).length; }, sum = function (k) { return cs.reduce(function (a, c) { return a + (c.v[k] || 0); }, 0); };
    return { n: cs.length, inicio: i, fim: f, total: i && f ? f - i : 0, andamento: !todas, esp: sum('esp'), desc: sum('desc'), ped: sum('ped'), prob: sum('prob'), estrada: n('Na estrada'), patio: n('No pátio'), descarregando: n('Descarregando'), fin: n('Finalizada') };
  }

  /* ---------- Descarregamento ---------- */
  function renderDescarga() {
    var root = $('desc-root'); if (!root) return;
    var day = S.day || opDayNow(), w = win(day), agora = Math.floor(Date.now() / 1000), h = health(), m = merged();
    var all = m.trips.map(function (t) { return carreta(t, agora); });
    var isHoje = function (c) { return c.dia ? c.dia === day : (c.ref >= w[0] && c.ref < w[1]); };
    var hoje = all.filter(isHoje);
    var outroDia = all.filter(function (c) { return !isHoje(c) && !c.fim && (c.dia ? c.dia < day : c.ref < w[0]); });
    var fins = hoje.filter(function (c) { return c.fim && c.dec > 0; }), media = fins.length ? fins.reduce(function (a, c) { return a + c.dec; }, 0) / fins.length : 0;
    var ondas = {}; hoje.forEach(function (c) { (ondas[c.onda] = ondas[c.onda] || []).push(c); });
    var nomes = Object.keys(ondas).sort(function (a, b) { return ORD.indexOf(a) - ORD.indexOf(b); });
    var tot = resumo(hoje);
    var chip = function (n, l, col) { return '<span style="display:inline-flex;gap:6px;align-items:baseline;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.07);margin:0 6px 6px 0"><strong style="font-size:18px;color:' + col + '">' + n + '</strong><small>' + l + '</small></span>'; };
    var card = function (nome, r) {
      return '<div class="panel-box" style="flex:1;min-width:300px"><div class="panel-title"><span>' + esc(nome) + '</span><span style="font-size:12px;color:var(--text-muted)">' + (r.andamento ? 'em andamento' : 'concluída') + '</span></div>' +
        chip(r.n, r.n === 1 ? 'carreta' : 'carretas', '#e2e8f0') + chip(r.estrada, 'na estrada', '#94a3b8') + chip(r.patio, 'no pátio', '#f59e0b') + chip(r.descarregando, 'descarregando', '#38bdf8') + chip(r.fin, 'finalizadas', '#22c55e') +
        '<div style="font-size:13px;line-height:1.7">TOs: <b>' + r.desc + '</b> descarregados de <b>' + r.esp + '</b> esperados' + (r.prob ? ' · <span style="color:#fca5a5">' + r.prob + ' com problema</span>' : '') + (r.ped ? ' · pedidos ' + r.ped : '') + '<br>Início: <b>' + dm(r.inicio) + '</b> (1º lacre/docagem) · Fim: <b>' + (r.fim ? dm(r.fim) : 'em andamento') + '</b> · Tempo total: <b>' + (r.total ? dur(r.total) : '—') + '</b></div></div>';
    };
    var linha = function (c) {
      var v = c.v, cor = 'transparent';
      if (c.sit === 'Descarregando') cor = media && c.dec > media * 1.15 ? '#f59e0b' : '#22c55e';
      else if (c.sit === 'Finalizada') cor = media && c.dec > media * 1.15 ? '#f59e0b' : '#22c55e';
      else if (c.sit === 'No pátio') cor = c.espera > 3600 ? '#ef4444' : '#f59e0b';
      var cron = c.sit === 'Finalizada' ? 'total ' + dur(c.dec) : c.sit === 'Descarregando' ? '<b>' + dur(c.dec) + '</b> ao vivo' : c.sit === 'No pátio' ? 'parada ' + dur(c.espera) : '—';
      var chegada = v.ata ? 'real ' + dm(v.ata) : (v.sta ? 'prev. ' + dm(v.sta) : '—');
      var previsao = c.sit === 'Na estrada' ? (v.eta ? dm(v.eta) + (v.pont ? ' · ' + esc(v.pontd || v.pont) : '') : 'aguardando') : '—';
      var doca = (v.fila ? 'fila ' + hm(v.fila) : '—') + (v.doca ? '<br><small>' + esc(v.doca) + '</small>' : '');
      return '<tr style="border-left:3px solid ' + cor + '"><td><b>' + esc(c.lh) + '</b></td><td>' + esc(v.orig || '—') + '</td><td>' + esc(v.placa || '—') + '<br><small>' + esc(v.veic || '') + '</small></td><td>' + esc(v.mot || '—') + '</td><td><small>' + esc(c.op) + '</small></td>' +
        '<td>' + chegada + '</td><td>' + previsao + '</td><td>' + doca + '</td><td>' + dm(v.d0) + '</td><td>' + dm(v.d1) + '</td>' +
        '<td><b>' + (v.esp ? v.desc + '/' + v.esp : (v.desc || '—')) + '</b>' + (v.prob ? '<br><small style="color:#fca5a5">' + v.prob + ' c/ problema</small>' : '') + '</td><td>' + (v.ped || '—') + '</td><td><small>' + esc(v.vol || '—') + '</small></td>' +
        '<td><b>' + c.sit + '</b></td><td>' + cron + '</td><td>' + (c.ritmo ? c.ritmo + ' TOs/h' : '—') + '</td><td>' + (c.prev ? hm(c.prev) : '—') + '</td><td>' + (c.sit === 'Na estrada' ? '—' : c.espera > 0 ? dur(c.espera) : '—') + '</td></tr>';
    };
    var thead = '<thead><tr><th>LH</th><th>Origem</th><th>Placa / veículo</th><th>Motorista</th><th>Registrado por</th><th>Chegada</th><th>Previsão</th><th>Docagem</th><th>Lacre aberto</th><th>Fim da descarga</th><th>TOs desc./esp.</th><th>Pedidos</th><th>Volume</th><th>Situação</th><th>Tempo</th><th>Ritmo</th><th>Prev. término</th><th>Espera no pátio</th></tr></thead>';
    var secoes = nomes.map(function (nm) {
      var cs = ondas[nm].slice().sort(function (a, b) { return (a.inicio || a.ref) - (b.inicio || b.ref); });
      return '<div class="panel-box" style="margin-top:12px"><div class="panel-title"><span>Onda ' + esc(nm) + ' · ' + cs.length + ' carretas</span></div><div style="overflow:auto"><table>' + thead + '<tbody>' + cs.map(linha).join('') + '</tbody></table></div></div>';
    }).join('');
    var pend = outroDia.length ? '<div class="panel-box" style="margin-top:12px"><div class="panel-title"><span>Pendente de outro dia (não entra nos totais de hoje)</span></div><div style="overflow:auto"><table>' + thead + '<tbody>' + outroDia.map(linha).join('') + '</tbody></table></div></div>' : '';
    root.innerHTML =
      '<div class="panel-box"><div class="panel-title"><span>Descarregamento</span><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="font-size:12px">Dia <input type="date" value="' + esc(day) + '" onchange="GIA_DESC.setDay(this.value)" class="form-control" style="width:auto;display:inline-block"></label>' +
      '<label style="font-size:12px">Dia operacional vira às <select class="form-control" style="width:auto;display:inline-block" onchange="GIA_DESC.setCorte(this.value)">' + [18, 20, 22].map(function (x) { return '<option value="' + x + '"' + (S.corte === x ? ' selected' : '') + '>' + x + ':00</option>'; }).join('') + '</select></label>' +
      '<button class="btn btn-secondary btn-sm" onclick="GIA_DESC.csvDesc()">Exportar CSV</button></span></div>' +
      '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:' + (h.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.16)') + ';color:' + (h.ok ? '#86efac' : '#fca5a5') + '">' + esc(h.msg) + '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">Dia operacional ' + esc(day) + ': carretas que chegam de ' + dm(w[0]) + ' até ' + dm(w[1]) + ' (Campo Grande). Horários convertidos do SPX; "—" = ainda sem informação.</div>' +
      '<div' + (h.parado ? ' style="opacity:.45"' : '') + '>' +
      (hoje.length ? '<div style="display:flex;gap:12px;flex-wrap:wrap">' + (nomes.length > 1 ? card('Total do dia', tot) : '') + nomes.map(function (nm) { return card('Onda ' + nm, resumo(ondas[nm])); }).join('') + '</div>' : '<div style="color:var(--text-muted);padding:10px">Nenhuma carreta neste dia operacional.</div>') +
      secoes + pend + '</div></div>';
  }

  /* ---------- XPT expedido ---------- */
  var cidade = function (t) { return String(t.dest || '').replace(/^XPT[_-]MS[_-]/i, '').replace(/^XPT[_-]/i, '').replace(/_\d+$/, '').replace(/_/g, ' '); };
  function renderXpt() {
    var root = $('xpt-root'); if (!root) return;
    var day = S.day || opDayNow(), w = win(day), h = health(), m = merged();
    var tos = m.xpt.filter(function (t) { return t.c >= w[0] && t.c < w[1]; });
    var cs = {};
    tos.forEach(function (t) { var k = t.cod || t.dest; var c = cs[k] || (cs[k] = { nome: cidade(t), cod: t.cod, pac: 0, tos: [], st: {}, ini: 0, fim: 0, aberto: false }); c.pac += t.q || 0; c.tos.push(t); var s = t.stn || t.st || '—'; c.st[s] = (c.st[s] || 0) + 1; if (t.q > 0 && t.c && (!c.ini || t.c < c.ini)) c.ini = t.c; if (t.f > c.fim) c.fim = t.f; if (!(t.f > 0)) c.aberto = true; });
    var lista = Object.keys(cs).map(function (k) { return cs[k]; }).sort(function (a, b) { return b.pac - a.pac; });
    var ini = lista.map(function (c) { return c.ini; }).filter(Boolean), iniOp = ini.length ? Math.min.apply(null, ini) : 0, aberto = lista.some(function (c) { return c.aberto; });
    var fimOp = !aberto && lista.length ? Math.max.apply(null, lista.map(function (c) { return c.fim; })) : 0;
    var pacTot = lista.reduce(function (a, c) { return a + c.pac; }, 0);
    var stChips = function (st) { return Object.keys(st).map(function (k) { return '<span style="padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.08);font-size:11px;margin-right:4px">' + esc(k) + ' · ' + st[k] + '</span>'; }).join(''); };
    var cards = lista.map(function (c) {
      var key = c.cod || c.nome, open = !!S.openCity[key];
      var det = open ? '<div style="overflow:auto;margin-top:8px"><table><thead><tr><th>TO</th><th>Pacotes</th><th>Status</th><th>Operador</th><th>Criado</th><th>Concluído</th></tr></thead><tbody>' + c.tos.slice().sort(function (a, b) { return a.c - b.c; }).map(function (t) { return '<tr><td>' + esc(t.to) + '</td><td>' + (t.q || '—') + '</td><td>' + esc(t.stn || t.st || '—') + '</td><td><small>' + esc(t.op || '—') + '</small></td><td>' + dm(t.c) + '</td><td>' + dm(t.f) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
      return '<div class="panel-box" style="min-width:290px;flex:1;cursor:pointer" onclick="GIA_DESC.toggleCity(\'' + esc(key).replace(/'/g, '') + '\')"><div class="panel-title"><span>' + esc(c.nome) + ' · ' + esc(c.cod || '') + '</span><span style="font-size:12px;color:var(--text-muted)">' + (open ? '▲' : '▼ ver TOs') + '</span></div>' +
        '<div style="font-size:26px;font-weight:700">' + c.pac + ' <small style="font-size:12px;font-weight:400;color:var(--text-muted)">pacotes</small></div><div style="margin:4px 0">' + c.tos.length + ' TOs · ' + stChips(c.st) + '</div>' +
        '<div style="font-size:13px">Início <b>' + dm(c.ini) + '</b> · Fim <b>' + (c.aberto ? 'em andamento' : dm(c.fim)) + '</b> · Tempo <b>' + (c.ini && c.fim && !c.aberto ? dur(c.fim - c.ini) : '—') + '</b></div>' + det + '</div>';
    }).join('');
    var outros = m.outros ? Object.keys(m.outros).sort(function (a, b) { return m.outros[b].q - m.outros[a].q; }).slice(0, 8).map(function (k) { return esc(k) + ': ' + m.outros[k].tos + ' TOs / ' + m.outros[k].q + ' pac.'; }).join(' · ') : '';
    root.innerHTML =
      '<div class="panel-box"><div class="panel-title"><span>XPT expedido</span><span style="display:flex;gap:8px;align-items:center"><label style="font-size:12px">Dia <input type="date" value="' + esc(day) + '" onchange="GIA_DESC.setDay(this.value)" class="form-control" style="width:auto;display:inline-block"></label><button class="btn btn-secondary btn-sm" onclick="GIA_DESC.csvXpt()">Exportar CSV</button></span></div>' +
      '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:' + (h.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.16)') + ';color:' + (h.ok ? '#86efac' : '#fca5a5') + '">' + esc(h.msg) + '</div>' +
      '<div' + (h.parado ? ' style="opacity:.45"' : '') + '>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">' + [['Pacotes XPT expedidos', pacTot], ['TOs de XPT', tos.length], ['Cidades', lista.length], ['Início da operação', dm(iniOp)], ['Fim da operação', lista.length ? (aberto ? 'em andamento' : dm(fimOp)) : '—'], ['Tempo total', iniOp && fimOp ? dur(fimOp - iniOp) : '—']].map(function (x) { return '<div class="stat-card" style="min-width:140px"><div style="font-size:11px;color:var(--text-muted)">' + x[0] + '</div><div style="font-size:22px;font-weight:700">' + x[1] + '</div></div>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap">' + (cards || '<div style="color:var(--text-muted);padding:10px">Nenhum TO de XPT neste dia operacional.</div>') + '</div>' +
      (outros ? '<div style="margin-top:12px;font-size:12px;color:var(--text-muted)">Outros destinos (só totais): ' + outros + '</div>' : '') +
      (m.vazios && Object.keys(m.vazios).length ? '<div style="margin-top:8px;font-size:12px;color:var(--text-muted)">' + Object.keys(m.vazios).reduce(function (a, k) { return a + m.vazios[k]; }, 0) + ' TOs de XPT criados vazios (0 pacotes, status Created) não entram nos cards.</div>' : '') +
      '<div style="margin-top:12px;padding:8px 12px;border-radius:10px;background:rgba(245,158,11,.12);color:#fcd34d;font-size:12px">Limite do SPX: ele <b>não informa o destino do pacote na entrada</b>. Esta aba mostra o XPT <b>separado e expedido</b> (pelos TOs), não o "XPT dentro da carreta". O XPT recebido e ainda sem TO só aparece depois, no Parcel Sweeper ou no backlog. Início da operação = primeiro TO de XPT com pacotes (menor hora de criação); fim = conclusão do último TO.</div></div></div>';
  }

  /* ---------- exportar ---------- */
  function csv(name, rows) {
    var t = '\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
    var a = doc.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); a.download = name; doc.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }
  var full = function (u) { return u > 0 ? new Date(u * 1000).toLocaleString('pt-BR', { timeZone: TZ }) : ''; };

  var API = {
    setDay: function (v) { if (v) { S.day = v; S.boundKey = ''; bind(); renderAll(); } },
    setCorte: function (v) { S.corte = Number(v) || 20; try { localStorage.setItem('giaDescCorte', String(S.corte)); } catch (_) {} renderAll(); },
    toggleCity: function (k) { S.openCity[k] = !S.openCity[k]; renderXpt(); },
    csvDesc: function () {
      var day = S.day || opDayNow(), w = win(day), ag = Math.floor(Date.now() / 1000), rows = [['LH', 'Onda', 'Origem', 'Placa', 'Veículo', 'Motorista', 'Registrado por', 'Chegada prevista', 'Chegada real', 'Fila', 'Doca', 'Lacre aberto', 'Fim da descarga', 'TOs descarregados', 'TOs esperados', 'Com problema', 'Pedidos', 'Volume', 'Situação', 'Tempo de descarga', 'Espera no pátio']];
      merged().trips.map(function (t) { return carreta(t, ag); }).filter(function (c) { return c.dia ? c.dia === day : (c.ref >= w[0] && c.ref < w[1]); }).forEach(function (c) { var v = c.v; rows.push([c.lh, c.onda, v.orig, v.placa, v.veic, v.mot, c.op, full(v.sta), full(v.ata), full(v.fila), v.doca, full(v.d0), full(v.d1), v.desc, v.esp, v.prob, v.ped, v.vol, c.sit, dur(c.dec), dur(c.espera)]); });
      csv('descarregamento-' + day + '.csv', rows);
    },
    csvXpt: function () {
      var day = S.day || opDayNow(), w = win(day), rows = [['Cidade', 'Código', 'TO', 'Pacotes', 'Status', 'Operador', 'Criado', 'Concluído']];
      merged().xpt.filter(function (t) { return t.c >= w[0] && t.c < w[1]; }).forEach(function (t) { rows.push([cidade(t), t.cod, t.to, t.q, t.stn || t.st, t.op, full(t.c), full(t.f)]); });
      csv('xpt-expedido-' + day + '.csv', rows);
    },
    state: S, merged: merged, carreta: carreta, onda: onda, opdia: opdia, resumo: resumo, health: health, win: win, opDayNow: opDayNow
  };
  global.GIA_DESC = API;

  function renderAll() { try { var a = $('view-descarga'); if (a && a.classList.contains('active')) renderDescarga(); var b = $('view-xpt'); if (b && b.classList.contains('active')) renderXpt(); } catch (e) { console.warn('[GIA-DESC]', e); } }

  /* ---------- integração (só adiciona seções e botões; não altera o que existe) ---------- */
  function canSee() { var u = curUser(); if (!u || isMesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  var VIEWS = [{ id: 'view-descarga', root: 'desc-root', label: 'Descarregamento', title: 'Torre de Controle / Descarregamento', nav: 'data-desc-nav', render: renderDescarga }, { id: 'view-xpt', root: 'xpt-root', label: 'XPT expedido', title: 'Torre de Controle / XPT expedido', nav: 'data-xpt-nav', render: renderXpt }];
  function inject() {
    var anchor = doc.querySelector('.nav-item[onclick*="view-recebimento"]'), prev = anchor;
    VIEWS.forEach(function (V) {
      if (!$(V.id)) { var holder = doc.querySelector('.content-scroll') || ($('view-auditoria-alertas') && $('view-auditoria-alertas').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="' + V.id + '" class="view-section"><div id="' + V.root + '"></div></section>'); }
      var btn = doc.querySelector('[' + V.nav + ']');
      if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute(V.nav, '1'); btn.setAttribute('onclick', "openView('" + V.id + "','" + V.title + "',this)"); btn.textContent = V.label; prev.parentNode.insertBefore(btn, prev.nextSibling); }
      if (btn) { prev = btn; btn.style.display = canSee() ? '' : 'none'; }
    });
    if (typeof global.openView === 'function' && !global.openView.__desc) {
      var p0 = global.openView, w = function (v) { var r = p0.apply(this, arguments); if (v === 'view-descarga' || v === 'view-xpt') { try { bind(); renderAll(); } catch (e) { console.warn('[GIA-DESC]', e); } } return r; };
      w.__desc = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function tick() { try { inject(); } catch (_) {} try { if (fbdb() && canSee()) { if (!S.day && S.boundKey && S.boundKey !== opDayNow()) S.boundKey = ''; bind(); } } catch (_) {} }
  setInterval(tick, 5000); setTimeout(tick, 2600);
  setInterval(renderAll, 15000);                    // cronômetros ao vivo
})(typeof window !== 'undefined' ? window : globalThis);
