/* G.ia (LM) — abas "Descarregamento" (carretas/LH) e "XPT expedido" (TOs de XPT por cidade).
 * SOMA ao sistema; só LÊ o que a extensão grava (leitura do SPX, somente leitura). Dados no Firebase (giaFm/...):
 *   lmDescarga/<dia>/<pc>   viagens[] (carretas do hub 5838), xpt[] (TOs de destino XPT), outros{} (demais destinos, só totais)
 *   lmNoPiso/{xpt,est}      TOs de XPT de qualquer dia que ainda não saíram, sem data (extensão 1.9.66)
 *   lmApiEstado/<dia>/<pc>  saúde da leitura (+ desc.leuEm: hora da última leitura das carretas)
 * Horários: o SPX manda unix; tudo é mostrado em America/Campo_Grande. Valor 0/-1 = "ainda sem informação" (— / aguardando), nunca zero. */
(function (global) {
  'use strict';
  if (global.GIA_DESC) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var S = { day: '', boundKey: '', nodes: {}, np: null, npAt: 0, estados: {}, unsubs: [], corte: Number(localStorage.getItem('giaDescCorte') || 20), openCity: {}, sort: 'hora' };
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
    [['xpt', function (v) { S.np = v; }], ['est', function (v) { S.npAt = v && Date.parse(v.at) || 0; }]].forEach(function (x) { var r = d.ref('giaFm/lmNoPiso/' + x[0]), h = r.on('value', function (sn) { x[1](sn.val()); renderAll(); }, function () {}); S.unsubs.push(function () { r.off('value', h); }); });
    [addDays(day, -1), day, addDays(day, 1)].forEach(function (n) {
      var r1 = d.ref('giaFm/lmDescarga/' + n), h1 = r1.on('value', function (sn) { S.nodes[n] = sn.val() || {}; renderAll(); }, function () {}); S.unsubs.push(function () { r1.off('value', h1); });
      var r2 = d.ref('giaFm/lmApiEstado/' + n), h2 = r2.on('value', function (sn) { S.estados[n] = sn.val() || {}; renderAll(); }, function () {}); S.unsubs.push(function () { r2.off('value', h2); });
    });
  }

  /* ---------- dados: junta as janelas, uma carreta/TO só (a leitura mais nova vence) ---------- */
  /* TO de XPT: no SPX, complete_time é a hora em que a TO foi FECHADA (Packed), não a saída. Saiu = status 4 ou mais (Transporting, Received...). Conferido em 25/12/2026.
   * Aqui t.fech = hora em que fechou e t.f = saída (0 = ainda no piso); quem lê o XPT usa t.f. O SPX não dá a hora da saída: vale a hora em que a extensão viu sair (t.s) e, sem ela, a do fechamento.
   * TO de outro dia continua valendo até sair: vem de lmNoPiso, com só os pacotes que ainda estão no hub. */
  var saiuTO = function (t) { return t.st == null || t.st === '' || !isFinite(Number(t.st)) ? t.fech > 0 : Number(t.st) >= 4; };
  function acertaXpt(xpt) {
    var np = S.np || {}, l = np.l || [], sai = np.sai || [], tem = {}, ids;
    l.forEach(function (t) { tem[t.to] = 1; var a = xpt[t.to]; if (!a || !(a.__t > S.npAt)) xpt[t.to] = Object.assign({}, t, { __t: S.npAt }); else if (t.q < a.q) xpt[t.to] = Object.assign({}, a, { q: t.q }); });
    sai.forEach(function (t) { xpt[t.to] = Object.assign({}, xpt[t.to] || t, { st: Number((xpt[t.to] || {}).st) >= 4 ? xpt[t.to].st : '4', s: t.s, __t: S.npAt }); });
    ids = Object.keys(xpt);
    return ids.map(function (k) {
      var t = Object.assign({}, xpt[k]); t.fech = t.f || 0;
      var foi = saiuTO(t) || (String(t.st) === '2' && S.npAt > t.__t && !tem[k]);                                     // fechada antes e fora da lista do que ficou: já saiu
      t.f = foi ? t.s || t.fech || t.c : 0; return t;
    });
  }
  /* a conta do XPT num lugar só: o que saiu hoje, de qualquer dia, e o que está em TO no piso, de hoje e de outros dias */
  function xptConta() {
    var d0 = dayStartUnix(cgDate(Date.now()), 0), o = { d0: d0, saiu: [], abertas: [], saiuHoje: 0, hoje: 0, antes: 0, emTo: 0 };
    merged().xpt.forEach(function (t) { if (!(t.q > 0)) return; if (t.f > 0) { if (t.f >= d0) { o.saiu.push(t); o.saiuHoje += t.q; } } else { o.abertas.push(t); o.emTo += t.q; o[t.c >= d0 ? 'hoje' : 'antes'] += t.q; } });
    o.abertas.sort(function (a, b) { return a.c - b.c; }); return o;
  }
  function merged() {
    var trips = {}, xpt = {}, saidas = {}, saiDiag = '', outros = null, vazios = null, at = 0;
    Object.keys(S.nodes).forEach(function (n) { var devs = S.nodes[n] || {}; Object.keys(devs).forEach(function (pc) {
      var v = devs[pc]; if (!v) return; var t = Date.parse(v.at || 0) || 0;
      (v.viagens || []).forEach(function (x) { if (!trips[x.n] || t >= trips[x.n].__t) { x.__t = t; trips[x.n] = x; } });
      (v.saidas || []).forEach(function (x) { if (!saidas[x.n] || t >= saidas[x.n].__t) { x.__t = t; saidas[x.n] = x; } });
      (v.xpt || []).forEach(function (x) { if (!xpt[x.to] || t >= xpt[x.to].__t) { x.__t = t; xpt[x.to] = x; } });
      if (t >= at) { at = t; saiDiag = v.saiDiag || ''; outros = v.outros || null; vazios = v.vazios || null; }
    }); });
    return { saidas: Object.keys(saidas).map(function (k) { return saidas[k]; }), saiDiag: saiDiag, trips: Object.keys(trips).map(function (k) { return trips[k]; }), xpt: acertaXpt(xpt), outros: outros, vazios: vazios, at: at };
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
  /* onda: só pelo fim do Nome da viagem (_HUB_AM01 → AM1, _HUB_AM02 → AM2, _HUB_PM101 → PM1, _PM2 → PM2); sem isso, "Ad-hoc / XPT / LH interno" */
  var OUTRAS = 'Ad-hoc / XPT / LH interno';
  /* onda do ROMANEIO (mesma regra da Visão Geral): LH prevista no romaneio importado manda; o nome da viagem do SPX vira só etiqueta */
  var ROM = { at: 0, map: {} };
  function ondaRomaneio(v) {
    var agora = Date.now();
    if (agora - ROM.at > 10000) { ROM.at = agora; ROM.map = {}; try { var C = global.GIA_CENTRAL; if (C && C.overviewModel) C.overviewModel().waves.forEach(function (w) { if (w.loaded) (w.lhs || []).forEach(function (lh) { ROM.map[String(lh.id || '').toUpperCase().replace(/\s/g, '')] = w.id; }); }); } catch (_) {} }
    return ROM.map[String(v.n || '').toUpperCase().replace(/\s/g, '')] || '';
  }
  /* Regra da onda: a LH está no romaneio de hoje = é daquela onda. O romaneio do PM (último do dia) já foi carregado e a LH não está em nenhum = vai ser roteirizada para amanhã. */
  function onda(v) {
    var r = ondaRomaneio(v); if (r) return r;
    var sx = ondaSpx(v), temPM = Object.keys(ROM.map).some(function (k) { return ROM.map[k] === 'PM' && /^LT/.test(k); });
    if (!temPM || sx === OUTRAS || (S.day && S.day !== opDayNow())) return sx;
    var d0 = dayStartUnix(cgDate(Date.now()), 0), t = v.ata || v.eta || v.sta || 0;
    if (v.ata && v.ata < d0 + 6 * 3600) return sx;                              // já estava no hub antes do PM: não é de amanhã
    return /^PM/.test(sx) && !(t && t < d0 + 27 * 3600) ? 'PM amanhã' : 'AM amanhã';
  }
  function ondaSpx(v) {
    var n = v.nome || '';
    if (/_HUB_AM0?1\b|_AM01/i.test(n)) return 'AM1';
    if (/_HUB_AM0?2\b|_AM02/i.test(n)) return 'AM2';
    if (/PM2/i.test(n)) return 'PM2';
    if (/PM101|_PM1\b|_HUB_PM1/i.test(n)) return 'PM1';
    return OUTRAS;
  }
  var ORD = ['AM1', 'AM2', 'PM', 'PM1', 'PM2', 'AM amanhã', 'PM amanhã', OUTRAS];
  /* dia operacional da carreta = data no começo do nome da viagem (20261220F0_… = dia 20; a AM1 chega na noite anterior) */
  function opdia(v) { var m = /^(\d{4})(\d{2})(\d{2})/.exec(v.nome || ''); return m ? m[1] + '-' + m[2] + '-' + m[3] : ''; }
  function carreta(v, agora) {
    var fim = v.d1 > 0 ? v.d1 : 0, lacre = v.d0 > 0 ? v.d0 : 0, cheg = v.ata > 0 ? v.ata : 0;
    /* status 50 = parada numa estação, que pode ser o próprio SoC: sem saída de lá (o_atd) nem chegada aqui (ata), a carreta ainda não veio (visto em 28/12/2026) */
    var sit = fim ? 'Finalizada' : (lacre || v.st === 60) ? 'Descarregando' : (cheg || (v.st === 50 && v.o_atd > 0)) ? 'Aguardando' : ((v.st >= 40 && v.st !== 50) || v.o_atd > 0) ? 'Na estrada' : 'Carregando no SoC';
    var dec = lacre ? (fim || agora) - lacre : 0;                                   // tempo de descarga (ao vivo enquanto não termina)
    var ritmo = 0, pg = v.pg || [];                                                   // TOs/h: últimos ~15 min; poucas leituras → TOs ÷ tempo
    if (sit === 'Descarregando') { var ult = pg[pg.length - 1], base = null; for (var i = 0; i < pg.length; i++) { if (ult && ult[0] - pg[i][0] <= 900) { base = pg[i]; break; } } if (base && ult && ult[0] - base[0] >= 300 && ult[1] > base[1]) ritmo = (ult[1] - base[1]) / ((ult[0] - base[0]) / 3600); else if (dec > 0 && v.desc > 0) ritmo = v.desc / (dec / 3600); }
    var falta = Math.max(0, (v.esp || 0) - (v.desc || 0)), prev = sit === 'Descarregando' && ritmo > 0 && falta > 0 ? agora + (falta / ritmo) * 3600 : 0;
    if (sit === 'Finalizada' && dec > 0 && v.desc > 0) ritmo = v.desc / (dec / 3600);
    return { v: v, lh: v.n, onda: onda(v), dia: opdia(v), sit: sit, lacre: lacre, fim: fim, cheg: cheg, dec: dec, ritmo: Math.round(ritmo), prev: prev, falta: falta,
      ateLacre: lacre && cheg ? lacre - cheg : 0, total: fim && cheg ? fim - cheg : 0, espera: cheg && !lacre ? agora - cheg : 0, inicio: lacre, ref: cheg || v.sta || v.eta || 0 };
  }
  /* Regra das carretas: vale a data em que CHEGOU no hub, hoje ou ontem. Mais antiga que isso e já descarregada sai; mais antiga e ainda no pátio/descarregando fica, em vermelho. */
  function limiteDia(day) { return Date.parse(day + 'T00:00:00-04:00') / 1000 - 86400; }
  function chegou(c) { return c.cheg || c.lacre || c.fim || 0; }
  function antiga(c, day) { var q = chegou(c); return q ? q < limiteDia(day) : !!(c.dia && c.dia < ontemDe(day)); }
  function ontemDe(day) { return new Date(Date.parse(day + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10); }
  function resumo(cs) {
    var ini = cs.map(function (c) { return c.lacre; }).filter(Boolean), todas = cs.length && cs.every(function (c) { return c.fim; });
    var i = ini.length ? Math.min.apply(null, ini) : 0, f = todas ? Math.max.apply(null, cs.map(function (c) { return c.fim; })) : 0;
    var n = function (st) { return cs.filter(function (c) { return c.sit === st; }).length; }, sum = function (k) { return cs.reduce(function (a, c) { return a + (c.v[k] || 0); }, 0); };
    return { n: cs.length, inicio: i, fim: f, total: i && f ? f - i : 0, andamento: !todas, esp: sum('esp'), desc: sum('desc'), ped: sum('ped'), prob: sum('prob'), estrada: n('Na estrada'), soc: n('Carregando no SoC'), patio: n('Aguardando'), descarregando: n('Descarregando'), fin: n('Finalizada') };
  }
  var clock = function (sec) { sec = Math.max(0, sec | 0); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  var live = function (t0) { return '<b class="gia-live" data-t0="' + t0 + '">' + clock(Math.floor(Date.now() / 1000) - t0) + '</b>'; };
  var tabela = function (cols, rows, vazio) { return rows.length ? '<div style="overflow:auto"><table class="data-table"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<div style="padding:10px;color:var(--text-muted)">' + vazio + '</div>'; };
  var tag = function (c) { return c.dia && c.dia < (S.day || opDayNow()) ? ' <span style="font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(148,163,184,.2)">herdada de ' + c.dia.slice(8) + '/' + c.dia.slice(5, 7) + '</span>' : ''; };
  var cab = function (c) { var sx = ondaSpx(c.v), rom = ondaRomaneio(c.v); return '<b>' + esc(c.lh) + '</b>' + tag(c) + '<br><small>' + esc(c.onda) + (rom ? ' (romaneio)' + (sx !== OUTRAS && sx !== rom ? ' · SPX ' + esc(sx) : '') : ' · sem romaneio') + ' · ' + esc(c.v.orig || '—') + '</small>'; };
  var vol = function (v) { return esc(v.vol || '—'); };
  var curto = function (n) { var p = String(n || '').trim().split(/\s+/); return p.length <= 3 ? p.join(' ') : p[0] + ' ' + p.slice(1, -1).map(function (x) { return x[0] + '.'; }).join(' ') + ' ' + p[p.length - 1]; };
  var opTxt = function (o) { return o ? esc(o.o) + ' · ' + esc(curto(o.n)) : ''; };
  var NAOREG = '—<br><small>operador não registrado</small>';

  /* ---------- Descarregamento ---------- */
  /* listas únicas de carretas: a aba e o card da Visão Geral usam exatamente a mesma conta */
  function listas(d) {
    var day = d || opDayNow(), w = win(day), agora = Math.floor(Date.now() / 1000), m = merged();
    var all = m.trips.filter(function (t) { return !(/^XPT[_-]/i.test(t.orig || '') || /^FM\b/i.test(t.orig || '') || /LH INTERNO/i.test(t.mot || '') || t.placa === 'AAA1234'); }).map(function (t) { return carreta(t, agora); });   // devolução XPT e FM/LM são inventário, não carreta
    /* Descarregadas: fim da descarga dentro do dia operacional (D-1 20:00 → D 20:00). Só carreta que chegou hoje ou ontem; antiga só se ainda Aguardando/Descarregando (em vermelho). */
    var finsDia = all.filter(function (c) { return c.fim && c.fim >= w[0] && c.fim < w[1]; }), finsAntigas = finsDia.filter(function (c) { return antiga(c, day); });
    var fins = finsDia.filter(function (c) { return !antiga(c, day); }).sort(function (a, b) { return b.fim - a.fim; });
    var ativas = all.filter(function (c) { return !c.fim; });
    var deHoje = function (c) { return c.dia ? c.dia >= ontemDe(day) : (c.ref >= w[0] && c.ref < w[1]); };
    var ativasOk = ativas.filter(function (c) { if (c.sit === 'Carregando no SoC') return false; return deHoje(c) || c.sit === 'Aguardando' || c.sit === 'Descarregando'; });
    var by = function (st) { return ativasOk.filter(function (c) { return c.sit === st; }); };
    var desc = by('Descarregando').sort(function (a, b) { return a.lacre - b.lacre; }), patio = by('Aguardando').sort(function (a, b) { return (a.cheg || 9e15) - (b.cheg || 9e15); });
    var estrada = by('Na estrada').sort(function (a, b) { return (a.v.eta || a.v.sta || 9e15) - (b.v.eta || b.v.sta || 9e15); });
    return { fins: fins, finsAntigas: finsAntigas, desc: desc, patio: patio, estrada: estrada };
  }
  function renderDescarga() {
    var root = $('desc-root'); if (!root) return;
    var day = S.day || opDayNow(), w = win(day), agora = Math.floor(Date.now() / 1000), h = health(), m = merged();
    var L = listas(day), fins = L.fins, finsAntigas = L.finsAntigas, desc = L.desc, patio = L.patio, estrada = L.estrada;
    var cnt = function (t, n, cor) { var cls = cor === '#22c55e' ? 'ok' : cor === '#f59e0b' ? 'warn' : ''; return global.GIA_VIZ.kpi(t, n, '', cls); };
    var faixa = '<div class="fm-kpis">' + cnt('Descarregadas no dia', fins.length, '#22c55e') + cnt('Descarregando agora', desc.length, '#38bdf8') + cnt('Aguardando descarga', patio.length, '#f59e0b') + cnt('Na estrada', estrada.length, '#94a3b8') + '</div>';
    var box = function (titulo, n, corpo, extra) { return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt"><span>' + titulo + ' · ' + n + '</span>' + (extra || '') + '</div>' + corpo + '</div>'; };

    var pac = function (c) { var n = null; try { n = global.GIA_ONDAS && global.GIA_ONDAS.pacotesDe ? global.GIA_ONDAS.pacotesDe(c.v) : null; } catch (_) {} return n ? '<b>' + nf(n) + '</b>' : '—'; };
    var parada = function (c) { if (!antiga(c, day)) return ''; var q = chegou(c); return '<br><b style="color:#ef4444">parada desde ' + (q ? dm(q) : c.dia.slice(8) + '/' + c.dia.slice(5, 7)) + '</b>'; };
    /* 1) Descarregadas no dia */
    var medAte = 0, nAte = 0, medDec = 0, nDec = 0; fins.forEach(function (c) { if (c.ateLacre > 0) { medAte += c.ateLacre; nAte++; } if (c.dec > 0) { medDec += c.dec; nDec++; } });
    var comDec = fins.filter(function (c) { return c.dec > 0; }), rap = comDec.slice().sort(function (a, b) { return a.dec - b.dec; })[0], len = comDec.slice().sort(function (a, b) { return b.dec - a.dec; })[0];
    var b1 = tabela(['LH · onda · origem', 'Operador', 'Chegada', 'Até abrir o lacre', 'Descarga', 'Total no hub', 'TOs', 'Pacotes', 'Ritmo médio'], fins.map(function (c) {
      var ab = c.v.ab, fn = c.v.fn, opc = !ab && !fn ? NAOREG : (ab && fn && ab.o === fn.o) ? '<small>Abriu e finalizou</small><br>' + opTxt(ab) : (ab ? '<small>Abriu:</small> ' + opTxt(ab) : '<small>Abriu:</small> —') + '<br>' + (fn ? '<small>Finalizou:</small> ' + opTxt(fn) : '<small>Finalizou:</small> —');
      return '<tr><td>' + cab(c) + '</td><td style="font-size:12px">' + opc + '</td><td>' + dm(c.cheg) + '</td><td>' + (c.ateLacre > 0 ? dur(c.ateLacre) : '—') + '</td><td>' + (c.lacre ? dur(c.dec) : '—<br><small>início não registrado</small>') + '</td><td>' + (c.total ? dur(c.total) : '—') + '</td><td><b>' + (c.v.esp || c.v.desc || '—') + '</b>' + (c.v.prob ? '<br><small style="color:#fca5a5">' + c.v.prob + ' c/ problema</small>' : '') + '</td><td>' + pac(c) + '</td><td>' + (c.ritmo ? c.ritmo + ' TOs/h' : '—') + '</td></tr>'; }), 'Nenhuma carreta terminou a descarga neste dia operacional ainda.') +
      (finsAntigas.length ? '<div style="font-size:12px;color:#fcd34d;margin-top:8px">Fora da lista e das contas: ' + finsAntigas.map(function (c) { return '<b>' + esc(c.lh) + '</b> (chegou ' + dm(chegou(c)) + ')'; }).join(', ') + ', descarregada hoje mas com chegada anterior a ontem.</div>' : '') +
      (fins.length ? '<div style="font-size:12px;color:var(--text-muted);margin-top:8px">Média até abrir o lacre: <b>' + (nAte ? dur(medAte / nAte) : '—') + '</b> · média de descarga: <b>' + (nDec ? dur(medDec / nDec) : '—') + '</b> · mais rápida: <b>' + (rap ? esc(rap.lh.slice(-6)) + ' ' + dur(rap.dec) : '—') + '</b> · mais lenta: <b>' + (len ? esc(len.lh.slice(-6)) + ' ' + dur(len.dec) : '—') + '</b></div>' : '');

    /* 2) Descarregando agora (cronômetro ao vivo) */
    var b2 = tabela(['LH · onda · origem', 'Descarregando', 'Progresso (TOs)', 'Pacotes', 'Faltam', 'Tempo de descarga', 'Ritmo', 'Previsão de término', 'Até abrir o lacre'], desc.map(function (c) {
      var v = c.v, pct = v.esp ? Math.min(100, Math.round(v.desc / v.esp * 100)) : 0;
      return '<tr><td>' + cab(c) + parada(c) + '</td><td style="font-size:12px">' + (v.ab ? opTxt(v.ab) : NAOREG) + '</td><td style="min-width:170px"><b>' + v.desc + '/' + (v.esp || '—') + '</b><div style="background:rgba(148,163,184,.18);border-radius:6px;height:8px;margin-top:4px"><div style="width:' + pct + '%;background:#38bdf8;height:8px;border-radius:6px"></div></div></td><td>' + pac(c) + '</td><td>' + c.falta + ' TOs' + (v.ped ? '<br><small>' + v.ped + ' pedidos pendentes</small>' : '') + '</td><td>' + (c.lacre ? live(c.lacre) : '—') + '</td><td>' + (c.ritmo ? c.ritmo + ' TOs/h' : '—') + '</td><td>' + (c.prev ? hm(c.prev) + ' <small>(~' + dur(c.prev - agora) + ')</small>' : '—') + '</td><td>' + (c.ateLacre > 0 ? dur(c.ateLacre) : '—') + '</td></tr>'; }), 'Nenhuma carreta com o lacre aberto agora.');

    /* 3) Aguardando descarga (fila: quem chegou primeiro aparece primeiro; cor pela espera) */
    var b3 = tabela(['#', 'LH · onda · origem', 'Chegada', 'Esperando há', 'TOs', 'Pacotes', 'Pedidos pend.', 'Volume'], patio.map(function (c, i) {
      var cor = antiga(c, day) || c.espera > 7200 ? '#ef4444' : c.espera > 3600 ? '#f59e0b' : '#22c55e';
      return '<tr style="border-left:4px solid ' + cor + '"><td>' + (i + 1) + '</td><td>' + cab(c) + parada(c) + '</td><td>' + dm(c.cheg) + '</td><td style="color:' + cor + '">' + (c.cheg ? live(c.cheg) : '—') + '</td><td>' + (c.v.esp || '—') + '</td><td>' + pac(c) + '</td><td>' + (c.v.ped || '—') + '</td><td><small>' + vol(c.v) + '</small></td></tr>'; }), 'Nenhuma carreta aguardando no pátio.');
    var b3x = '<span style="font-size:12px;color:var(--text-muted)">verde até 1h · âmbar 1–2h · vermelho acima de 2h</span>';

    /* 4) Na estrada */
    var b4 = tabela(['LH · onda · origem', 'Saída do SoC', 'ETA', 'Chega em', 'TOs', 'Pacotes'], estrada.map(function (c) {
      var v = c.v, eta = v.eta || 0; return '<tr><td>' + cab(c) + '</td><td>' + dm(v.o_atd) + '</td><td>' + dm(eta) + (v.pontd || v.pont ? '<br><small>' + esc(v.pontd || v.pont) + '</small>' : '') + '</td><td>' + (eta ? (eta > agora ? dur(eta - agora) : 'atrasada ' + dur(agora - eta)) : 'aguardando') + '</td><td>' + (v.esp || '—') + '</td><td>' + pac(c) + '</td></tr>'; }), 'Nenhuma carreta na estrada.');

    /* ranking do dia: uma vez por LH, pelo operador que finalizou (ou, sem ele, o que abriu o lacre) */
    var rk = {}; fins.forEach(function (c) { var o = c.v.fn || c.v.ab; if (!o) return; var r = rk[o.o] || (rk[o.o] = { o: o.o, n: o.n, q: 0, t: 0, nt: 0 }); r.q++; if (c.dec > 0) { r.t += c.dec; r.nt++; } });
    var rank = Object.keys(rk).map(function (k) { return rk[k]; }).sort(function (a, b) { return b.q - a.q || a.t - b.t; });
    var semOp = fins.filter(function (c) { return !(c.v.fn || c.v.ab); }).length;
    var bRank = tabela(['#', 'Operador', 'Carretas descarregadas', 'Tempo médio de descarga'], rank.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.o) + ' · ' + esc(curto(r.n)) + '</td><td><b>' + r.q + '</b></td><td>' + (r.nt ? dur(r.t / r.nt) : '—') + '</td></tr>'; }), 'Sem operador registrado ainda.') + (semOp ? '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">' + semOp + ' carreta(s) sem operador registrado (a extensão não viu a mudança). Cada carreta conta uma vez.</div>' : '');
    /* por onda (esperadas, descarregadas, tempo da onda) — cada onda conta só as suas carretas */
    /* carretas do dia = as que aparecem nos blocos (descarregadas no dia + descarregando + pátio + estrada), inclusive herdadas; carreta que ainda não saiu do SoC não entra */
    var doDia = fins.concat(desc, patio, estrada), ondas = {};
    doDia.forEach(function (c) { (ondas[c.onda] = ondas[c.onda] || []).push(c); });
    var porOnda = ORD.filter(function (o) { return ondas[o]; }).map(function (nm) { var r = resumo(ondas[nm]);
      return '<div style="flex:1;min-width:230px;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.05)"><b>' + esc(nm) + '</b> <small style="color:var(--text-muted)">' + r.n + (r.n === 1 ? ' carreta' : ' carretas') + ' · ' + (r.andamento ? 'em andamento' : 'concluída') + '</small><div style="font-size:12px;line-height:1.6">TOs: <b>' + r.desc + '</b> descarregados de <b>' + r.esp + '</b> esperados<br>Primeiro lacre: <b>' + dm(r.inicio) + '</b> · Tempo da onda: <b>' + (r.total ? dur(r.total) : (r.inicio ? 'em andamento' : '—')) + '</b></div></div>'; }).join('');

    var Z = global.GIA_VIZ, tosDesc = 0, tosEsp = 0; doDia.forEach(function (c) { tosDesc += c.fim ? (c.v.esp || c.v.desc || 0) : (c.v.desc || 0); tosEsp += c.v.esp || 0; });
    /* alerta: pátio parado (carreta esperando e ninguém descarregando há mais de 15 min) */
    var ultFim = fins.reduce(function (a, c) { return Math.max(a, c.fim || 0); }, 0), parado = patio.length && !desc.length && ultFim && agora - ultFim > 900;
    var pedPatio = patio.reduce(function (a, c) { return a + (c.v.ped || 0); }, 0);
    var alerta = parado ? '<div style="padding:10px 12px;border-radius:10px;margin-bottom:10px;background:rgba(239,68,68,.22);color:#fecaca;font-weight:700">⚠ Pátio parado: nenhum lacre aberto há ' + dur(agora - ultFim) + ' · ' + patio.length + ' carreta(s) aguardando · ' + nf(pedPatio) + ' pedidos · mais antiga esperando há ' + dur(patio[0].espera) + '</div>' : '';
    var durBars = fins.filter(function (c) { return c.dec > 0; }).slice(0, 14).reverse().map(function (c) { return { l: c.lh.slice(-6), v: Math.round(c.dec / 60) }; });
    var rkBars = rank.slice(0, 10).map(function (r) { return { l: String(r.o), v: r.q }; });
    var charts = '<div class="fm-gridc2">' +
      Z.chart('Meta do dia · TOs descarregados', Z.gauges([{ l: 'TOs do dia', c: '#38bdf8', cur: tosDesc, goal: tosEsp, sub: 'dos TOs esperados', un: ' TOs' }])) +
      Z.chart('Carretas por situação', Z.donut([{ l: 'Descarregadas', v: fins.length, c: '#22c55e' }, { l: 'Descarregando', v: desc.length, c: '#38bdf8' }, { l: 'Aguardando', v: patio.length, c: '#f59e0b' }, { l: 'Na estrada', v: estrada.length, c: '#94a3b8' }], 'carretas')) +
      Z.chart('Duração da descarga por carreta (min)', Z.bars(durBars, '#38bdf8', 'min')) +
      Z.chart('Carretas descarregadas por operador', Z.bars(rkBars, '#22c55e', 'carretas')) + '</div>';
    root.innerHTML =
      '<div class="fm-main"><div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt"><span style="font-size:20px">Descarregamento</span><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="font-size:12px">Dia <input type="date" value="' + esc(day) + '" onchange="GIA_DESC.setDay(this.value)" class="form-control" style="width:auto;display:inline-block"></label>' +
      '<button class="btn btn-secondary btn-sm" onclick="GIA_DESC.csvDesc()">Exportar CSV</button></span></div></div>' +
      '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:' + (h.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.16)') + ';color:' + (h.ok ? '#86efac' : '#fca5a5') + '">' + esc(h.ok ? h.msg : (h.msg.indexOf('Dados parados') === 0 ? 'Extensão sem leitura. ' : '') + h.msg) + '</div>' +
      alerta + '<div' + (h.parado ? ' style="opacity:.45"' : '') + '>' + faixa + charts +
      (porOnda ? '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Por onda</div><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">' + porOnda + '</div></div>' : '') +
      box('1. Descarregadas no dia', fins.length, b1) + box('2. Descarregando agora', desc.length, b2) + box('3. Aguardando descarga (pátio)', patio.length, b3, b3x) + box('4. Na estrada', estrada.length, b4) + box('Ranking do dia · quem descarregou', rank.length, bRank) +
      '<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">Só Inbound com destino neste hub; canceladas nunca aparecem. Horários de Campo Grande (a tela do SPX mostra UTC). Dia operacional de ' + dm(w[0]) + ' até ' + dm(w[1]) + '. Cada bloco conta só as suas carretas.</div></div></div></div>';
  }

  /* ---------- XPT expedido ---------- */
  var cidade = function (t) { return String(t.dest || '').replace(/^XPT[_-]MS[_-]/i, '').replace(/^XPT[_-]/i, '').replace(/_\d+$/, '').replace(/_/g, ' '); };
  /* XPT do dia em duas partes (pela hora de criação da TO, Campo Grande): de ontem (PM) que saiu hoje × de hoje. Total que saiu = viagens Outbound do SPX (quando lidas). */
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var SAI_PREF = ['order_packed_quantity', 'packed_order_quantity', 'order_loaded_quantity', 'order_quantity', 'total_order_quantity', 'h_order_loaded_quantity', 'h_load_quantity'];
  function saidaQ(x) { var q = x.oq || {}; for (var i = 0; i < SAI_PREF.length; i++) if (q[SAI_PREF[i]] > 0) return { n: q[SAI_PREF[i]], k: SAI_PREF[i] }; return x.car > 0 ? { n: x.car, k: 'load_quantity' } : null; }
  function xptDia(m, tos) {
    var Z = global.GIA_VIZ, day = opDayNow(), ini = Date.parse(day + 'T00:00:00-04:00') / 1000, hoje = 0, ontem = 0;
    (m.xpt || []).forEach(function (t) { if (!(t.f >= ini)) return; if (t.c >= ini) hoje += t.q || 0; else ontem += t.q || 0; });
    var piso = xptConta(), sai = (m.saidas || []).filter(function (x) { return x.st !== 100; }), tot = 0, comQ = 0, chave = ''; sai.forEach(function (x) { var q = saidaQ(x); if (q) { tot += q.n; comQ++; chave = q.k; } });
    var temSai = sai.length > 0 && comQ > 0, prev = global.GIA_ONDAS && global.GIA_ONDAS.xptPrevisto ? global.GIA_ONDAS.xptPrevisto() : null;
    var saiu = temSai ? tot : hoje + ontem;
    var dif = temSai ? tot - (hoje + ontem) : null;
    var cards = Z.kpi('Saiu hoje (total SPX)', nf(saiu), temSai ? 'viagens de saída para XPT (' + sai.length + ') · campo ' + esc(chave) : 'viagens de saída ainda não lidas — usando as TOs' + (m.saiDiag ? ' (' + esc(m.saiDiag) + ')' : ''), temSai ? 'ok' : 'warn') +
      Z.kpi('▸ de outros dias', nf(ontem), 'TOs criadas antes das 00:00 que saíram hoje', '') + Z.kpi('▸ de hoje', nf(hoje), 'TOs criadas desde as 00:00 que já saíram', 'ok') +
      Z.kpi('Em TO, ainda no piso', nf(piso.emTo), nf(piso.antes) + ' de outros dias + ' + nf(piso.hoje) + ' de hoje', piso.emTo ? 'warn' : '') +
      Z.kpi('Fora do romaneio (recebido)', prev == null ? '—' : '≈ ' + nf(prev), 'XPT + OFF (comercial fechado) + próxima onda + sem rota', '') + Z.kpi('OFF / próxima onda / sem rota', prev == null ? '—' : '≈ ' + nf(Math.max(0, prev - saiu)), 'fora do romaneio − XPT', '');
    return '<div class="fm-kpis">' + cards + '</div>' + (dif != null && Math.abs(dif) > 0 ? '<div style="font-size:12px;color:#fcd34d;margin:-4px 0 10px">Diferença entre a viagem de saída do SPX e as TOs: ' + nf(dif) + ' pacotes (TOs ainda vazias / de outro dia / paginação).</div>' : '');
  }
  function renderXpt() {
    var root = $('xpt-root'); if (!root) return;
    var day = S.day || opDayNow(), w = win(day), h = health(), m = merged();
    var agoraE = day === opDayNow(), tos = m.xpt.filter(function (t) { return (t.c >= w[0] && t.c < w[1]) || (agoraE && t.c < w[0] && (!(t.f > 0) || t.f >= w[0])); });   // TO de outro dia fica até sair
    var cs = {};
    tos.forEach(function (t) { var k = t.cod || t.dest; var c = cs[k] || (cs[k] = { nome: cidade(t), cod: t.cod, pac: 0, tos: [], st: {}, ini: 0, fim: 0, aberto: false }); c.pac += t.q || 0; c.tos.push(t); var s = t.stn || t.st || '—'; c.st[s] = (c.st[s] || 0) + 1; if (t.q > 0 && t.c && (!c.ini || t.c < c.ini)) c.ini = t.c; if (t.f > c.fim) c.fim = t.f; if (!(t.f > 0)) c.aberto = true; });
    var lista = Object.keys(cs).map(function (k) { return cs[k]; }).sort(function (a, b) { return b.pac - a.pac; });
    var ini = lista.map(function (c) { return c.ini; }).filter(Boolean), iniOp = ini.length ? Math.min.apply(null, ini) : 0, aberto = lista.some(function (c) { return c.aberto; });
    var fimOp = !aberto && lista.length ? Math.max.apply(null, lista.map(function (c) { return c.fim; })) : 0;
    var pacTot = tos.reduce(function (a, t) { return a + (t.f > 0 ? t.q || 0 : 0); }, 0), pacPiso = tos.reduce(function (a, t) { return a + (t.f > 0 ? 0 : t.q || 0); }, 0);
    var stChips = function (st) { return Object.keys(st).map(function (k) { return '<span style="padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.08);font-size:11px;margin-right:4px">' + esc(k) + ' · ' + st[k] + '</span>'; }).join(''); };
    var cards = lista.map(function (c) {
      var key = c.cod || c.nome, open = !!S.openCity[key];
      var det = open ? '<div style="overflow:auto;margin-top:8px"><table class="data-table"><thead><tr><th>TO</th><th>Pacotes</th><th>Status</th><th>Operador</th><th>Criado</th><th>Fechada</th><th>Saída</th></tr></thead><tbody>' + c.tos.slice().sort(function (a, b) { return a.c - b.c; }).map(function (t) { return '<tr><td>' + esc(t.to) + '</td><td>' + (t.q || '—') + '</td><td>' + esc(t.stn || t.st || '—') + '</td><td><small>' + esc(t.op || '—') + '</small></td><td>' + dm(t.c) + '</td><td>' + dm(t.fech) + '</td><td>' + (t.f > 0 ? t.s ? dm(t.s) : 'sim' : 'no piso') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
      return '<div class="fm-glass" style="min-width:290px;flex:1;cursor:pointer" onclick="GIA_DESC.toggleCity(\'' + esc(key).replace(/'/g, '') + '\')"><div class="panel-title"><span>' + esc(c.nome) + ' · ' + esc(c.cod || '') + '</span><span style="font-size:12px;color:var(--text-muted)">' + (open ? '▲' : '▼ ver TOs') + '</span></div>' +
        '<div style="font-size:26px;font-weight:700">' + c.pac + ' <small style="font-size:12px;font-weight:400;color:var(--text-muted)">pacotes</small></div><div style="margin:4px 0">' + c.tos.length + ' TOs · ' + stChips(c.st) + '</div>' +
        '<div style="font-size:13px">Início <b>' + dm(c.ini) + '</b> · Fim <b>' + (c.aberto ? 'em andamento' : dm(c.fim)) + '</b> · Tempo <b>' + (c.ini && c.fim && !c.aberto ? dur(c.fim - c.ini) : '—') + '</b></div>' + det + '</div>';
    }).join('');
    var outros = m.outros ? Object.keys(m.outros).sort(function (a, b) { return m.outros[b].q - m.outros[a].q; }).slice(0, 8).map(function (k) { return esc(k) + ': ' + m.outros[k].tos + ' TOs / ' + m.outros[k].q + ' pac.'; }).join(' · ') : '';
    root.innerHTML =
      '<div class="fm-main"><div class="fm-glass"><div class="fm-gt"><span style="font-size:20px">XPT expedido</span><span style="display:flex;gap:8px;align-items:center"><label style="font-size:12px">Dia <input type="date" value="' + esc(day) + '" onchange="GIA_DESC.setDay(this.value)" class="form-control" style="width:auto;display:inline-block"></label><button class="btn btn-secondary btn-sm" onclick="GIA_DESC.csvXpt()">Exportar CSV</button></span></div>' +
      '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:' + (h.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.16)') + ';color:' + (h.ok ? '#86efac' : '#fca5a5') + '">' + esc(h.msg) + '</div>' +
      '<div' + (h.parado ? ' style="opacity:.45"' : '') + '>' +
      '<div class="fm-kpis">' + [['Pacotes XPT expedidos', pacTot], ['Em TO, ainda no piso', pacPiso], ['TOs de XPT', tos.length], ['Cidades', lista.length], ['Início da operação', dm(iniOp)], ['Fim da operação', lista.length ? (aberto ? 'em andamento' : dm(fimOp)) : '—'], ['Tempo total', iniOp && fimOp ? dur(fimOp - iniOp) : '—']].map(function (x) { return global.GIA_VIZ.kpi(x[0], x[1], '', ''); }).join('') + '</div>' + xptDia(m, tos) +
      (lista.length ? '<div class="fm-gridc2">' + global.GIA_VIZ.chart('Pacotes por cidade', global.GIA_VIZ.bars(lista.slice().sort(function (a, b) { return b.pac - a.pac; }).slice(0, 12).map(function (c) { return { l: c.nome, v: c.pac }; }), '#06b6d4', 'pacotes')) + global.GIA_VIZ.chart('TOs por cidade', global.GIA_VIZ.bars(lista.slice().sort(function (a, b) { return b.tos.length - a.tos.length; }).slice(0, 12).map(function (c) { return { l: c.nome, v: c.tos.length }; }), '#a78bfa', 'TOs')) + '</div><div style="height:12px"></div>' : '') +
      '<div style="display:flex;gap:12px;flex-wrap:wrap">' + (cards || '<div style="color:var(--text-muted);padding:10px">Nenhum TO de XPT neste dia operacional.</div>') + '</div>' +
      (outros ? '<div style="margin-top:12px;font-size:12px;color:var(--text-muted)">Outros destinos (só totais): ' + outros + '</div>' : '') +
      (m.vazios && Object.keys(m.vazios).length ? '<div style="margin-top:8px;font-size:12px;color:var(--text-muted)">' + Object.keys(m.vazios).reduce(function (a, k) { return a + m.vazios[k]; }, 0) + ' TOs de XPT criados vazios (0 pacotes, status Created) não entram nos cards.</div>' : '') +
      '<div style="margin-top:12px;padding:8px 12px;border-radius:10px;background:rgba(245,158,11,.12);color:#fcd34d;font-size:12px">Limite do SPX: ele <b>não informa o destino do pacote na entrada</b>. Esta aba mostra o XPT <b>separado e expedido</b> (pelos TOs), não o "XPT dentro da carreta". O XPT recebido e ainda sem TO só aparece depois, no Parcel Sweeper ou no backlog. Início da operação = primeiro TO de XPT com pacotes (menor hora de criação); fim = conclusão do último TO.</div></div></div></div>';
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
      var day = S.day || opDayNow(), w = win(day), ag = Math.floor(Date.now() / 1000), rows = [['LH', 'Onda', 'Origem', 'Abriu o lacre (operador)', 'Finalizou (operador)', 'Chegada', 'Lacre aberto', 'Fim da descarga', 'TOs descarregados', 'TOs esperados', 'Com problema', 'Pedidos', 'Volume', 'Situação', 'Até abrir o lacre', 'Tempo de descarga', 'Total no hub']];
      merged().trips.map(function (t) { return carreta(t, ag); }).filter(function (c) { if (c.sit === 'Carregando no SoC') return false; return c.dia ? c.dia === day : (c.ref >= w[0] && c.ref < w[1]); }).forEach(function (c) { var v = c.v; rows.push([c.lh, c.onda, v.orig, v.ab ? v.ab.o + ' ' + v.ab.n : '', v.fn ? v.fn.o + ' ' + v.fn.n : '', full(c.cheg), full(c.lacre), full(c.fim), v.desc, v.esp, v.prob, v.ped, v.vol, c.sit, dur(c.ateLacre), dur(c.dec), dur(c.total)]); });
      csv('descarregamento-' + day + '.csv', rows);
    },
    csvXpt: function () {
      var day = S.day || opDayNow(), w = win(day), rows = [['Cidade', 'Código', 'TO', 'Pacotes', 'Status', 'Operador', 'Criado', 'Fechada', 'Saiu']];
      merged().xpt.filter(function (t) { return (t.c >= w[0] && t.c < w[1]) || (day === opDayNow() && t.c < w[0] && (!(t.f > 0) || t.f >= w[0])); }).forEach(function (t) { rows.push([cidade(t), t.cod, t.to, t.q, t.stn || t.st, t.op, full(t.c), full(t.fech), t.f > 0 ? full(t.s) || 'sim' : 'não']); });
      csv('xpt-expedido-' + day + '.csv', rows);
    },
    xptReal: function () { var m = merged(), day = opDayNow(), ini = Date.parse(day + 'T00:00:00-04:00') / 1000, hoje = 0, ontem = 0, n = 0; (m.xpt || []).forEach(function (t) { if (!(t.f >= ini)) return; if (t.c >= ini) { hoje += t.q || 0; if (t.q > 0) n++; } else ontem += t.q || 0; }); var sai = (m.saidas || []).filter(function (x) { return x.st !== 100; }), tot = 0, comQ = 0; sai.forEach(function (x) { var q = saidaQ(x); if (q) { tot += q.n; comQ++; } }); return { tos: hoje, ontem: ontem, nTos: n, saidas: sai.length && comQ ? tot : null }; },
    xptConta: xptConta, listas: listas, antiga: antiga, limiteDia: limiteDia, state: S, merged: merged, carreta: carreta, onda: onda, opdia: opdia, resumo: resumo, health: health, win: win, opDayNow: opDayNow
  };
  global.GIA_DESC = API;

  function renderAll() { try { var a = $('view-descarga'); if (a && a.classList.contains('active')) renderDescarga(); var b = $('view-xpt'); if (b && b.classList.contains('active')) renderXpt(); } catch (e) { console.warn('[GIA-DESC]', e); } }

  /* ---------- integração (só adiciona seções e botões; não altera o que existe) ---------- */
  function canSee() { var u = curUser(); if (!u || isMesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  var VIEWS = [{ id: 'view-descarga', root: 'desc-root', label: 'Descarregamento', title: 'Produtividade / Descarregamento', nav: 'data-desc-nav', render: renderDescarga }, { id: 'view-xpt', root: 'xpt-root', label: 'XPT expedido', title: 'Produtividade / XPT expedido', nav: 'data-xpt-nav', render: renderXpt }];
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
  setInterval(renderAll, 15000);
  setInterval(function () { try { var n = Math.floor(Date.now() / 1000); doc.querySelectorAll('.gia-live').forEach(function (e) { e.textContent = clock(n - Number(e.getAttribute('data-t0'))); }); } catch (_) {} }, 1000);   // cronômetro corre a cada segundo
})(typeof window !== 'undefined' ? window : globalThis);
