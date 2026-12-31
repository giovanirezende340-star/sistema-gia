/* G.ia (LM) — Visão Geral: recebimento por onda ao vivo, início/fim automático, excedente além do romaneio e XPT estimado.
 * Só leitura. Fontes: romaneio importado (GIA_CENTRAL.overviewModel), viagens do SPX lidas pela extensão (GIA_DESC.merged → giaFm/lmDescarga).
 * Grava um resumo por onda em giaFm/ondas/<dia>/<onda> (inicio, fim, previstoRomaneio, pedidosSPX, recebido, excedente, ritmoPorHora).
 * Regras: a onda vem do ROMANEIO (LH prevista), não do nome da viagem; cada LH conta só para a sua onda; nunca mostra 0 quando a fonte não foi lida. */
(function (global) {
  'use strict';
  if (global.GIA_ONDAS) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var hm = function (u) { return u > 0 ? new Date(u * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var dm = function (u) { return u > 0 ? new Date(u * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var ddmm = function (u) { return u > 0 ? new Date(u * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TZ }) : ''; };
  var compact = function (s) { return String(s || '').toUpperCase().replace(/\s/g, ''); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var role = function () { var u = curUser(); return u ? String(u.role || '').toUpperCase() : ''; };
  var canSee = function () { var r = role(); return !!r && !isMesa() && r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; };
  var canManual = function () { var r = role(); return !isMesa() && (r === 'ADMIN' || r === 'LIDER' || r === 'LÍDER' || r === 'SUPERVISOR'); };
  /* login de outro hub, ou romaneio que um login de outro hub carregou neste PC: não grava nada nos dados de Campo Grande */
  var outroHub = function () { var c = global.GIA_CENTRAL; return !!(c && c.outroHub && c.outroHub()); };
  var romDeFora = function (id) { try { return !!(db.turnos[id] && db.turnos[id].deOutroHub); } catch (_) { return false; } };
  var D = function () { return global.GIA_DESC; };
  var C = function () { return global.GIA_CENTRAL; };
  var V = function () { return global.GIA_VIZ; };
  /* dia do romaneio (vira à 00h, igual aos cards); o dia operacional das carretas vira às 20h e só vale na aba Descarregamento */
  function diaRom() { return typeof giaDayKey === 'function' ? giaDayKey() : D().opDayNow(); }
  var S = { fb: {}, day: '', unsub: null, samples: {}, wrote: {}, busy: false, ui: { open: {} }, tot: {}, totW: {}, totBound: false, last: null };

  /* ---------- total de pedidos da LH (campo do SPX a confirmar; a extensão manda oq = campos numéricos de pedido/pacote) ---------- */
  var PREF = ['order_quantity', 'total_order_quantity', 'order_total_quantity', 'order_count', 'order_num', 'order_total', 'order_sum', 'total_orders', 'expect_order_quantity', 'parcel_quantity', 'package_quantity', 'order_loaded_quantity'];
  function ptot(v) {
    var q = v && v.oq; if (!q) return null; var ped = v.ped || 0;
    for (var pass = 0; pass < 2; pass++) for (var i = 0; i < PREF.length; i++) { var k = (pass ? 'h_' : '') + PREF[i]; if (q[k] > 0 && q[k] >= ped) return { n: q[k], k: k }; }
    return null;
  }
  /* pacotes (pedidos) da carreta: maior total já visto (nunca diminui); carreta fechada = pendentes */
  function pacotesDe(v) { var p = ptot(v), m = S.tot[compact(v.n)] || 0, t = Math.max(m, p ? p.n : 0), ped = v.ped || 0; if (!(v.d1 > 0) && !(v.d0 > 0) && !(v.desc > 0) && ped > t) t = ped; return t > 0 ? t : null; }
  function spxOnda(v) { var m = /_HUB_(AM0?\d|PM\d*)/i.exec(v.nome || ''), d = /^(\d{4})(\d{2})(\d{2})/.exec(v.nome || ''); return (m ? m[1].toUpperCase() : '—') + (d ? ' ' + d[3] + '/' + d[2] : ''); }
  var ORIG = function (v) { return String(v.orig || '').replace(/^SoC[_-]?\w{2}[_-]/i, '').replace(/_/g, ' ').slice(0, 24); };

  /* ---------- uma LH ---------- */
  /* total de pedidos da LH guardado na 1ª leitura e nunca reduzido (giaFm/lhTotais/<LH>):
   * carreta ainda fechada => pedidos pendentes = total da carreta. Assim a LH não "some" da conta quando termina de descarregar. */
  function totalLH(v, pt, apur) {
    var k = compact(v.n), cand = pt ? pt.n : 0, ped = v.ped || 0;
    if (!apur && !(v.d0 > 0) && !(v.desc > 0) && ped > cand) cand = ped;
    var mem = S.tot[k] || 0;
    if (cand > mem) { S.tot[k] = cand; guardarTotal(k, cand); mem = cand; }
    return mem > 0 ? mem : null;
  }
  function guardarTotal(k, n) {
    var db = fbdb(); if (!db || !canSee() || isMesa() || outroHub()) return; var agora = Date.now();
    if (agora - (S.totW[k] || 0) < 60000) return; S.totW[k] = agora;
    var ym = new Date().toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);
    try { db.ref('giaFm/lhTotais/' + ym + '/' + k).transaction(function (cur) { return cur && cur.n >= n ? undefined : { n: n, at: Math.floor(agora / 1000) }; }); } catch (_) {}
  }
  function bindTotais() {
    var db = fbdb(); if (!db || !canSee() || S.totBound) return; S.totBound = true;
    var hoje = new Date(), ym = hoje.toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7), y = +ym.slice(0, 4), m = +ym.slice(5, 7), ant = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
    [ym, ant].forEach(function (mes) { db.ref('giaFm/lhTotais/' + mes).on('value', function (sn) { var x = sn.val() || {}; Object.keys(x).forEach(function (k) { var n = x[k] && x[k].n; if (n > (S.tot[k] || 0)) S.tot[k] = n; }); }, function () {}); });
  }

  function lhInfo(v, agora, prev) {
    var c = D().carreta(v, agora), pt = ptot(v), ped = v.ped || 0, tpi = v.tpi || 0;
    var apur = !!(v.st >= 90 || v.d1 > 0 || (v.esp > 0 && v.desc >= v.esp && ped === 0));
    var tot = totalLH(v, pt, apur), est = false, rec = null;
    if (tot != null) rec = apur ? tot : Math.max(0, tot - ped);
    else if (apur && prev > 0) { rec = prev; est = true; }
    pt = tot != null ? { n: tot, k: pt ? pt.k : 'primeira leitura (pendente da carreta fechada)' } : null;
    var st = apur ? 'Descarregada ✓' : c.sit === 'Descarregando' ? 'Descarregando ' + (v.desc || 0) + '/' + (v.esp || '—') + ' TOs' : c.sit === 'Aguardando' ? 'No pátio' : 'A caminho';
    var chave = apur ? 'ok' : c.sit === 'Descarregando' ? 'desc' : c.sit === 'Aguardando' ? 'patio' : 'rota';
    return { v: v, c: c, pt: pt ? pt.n : null, ptk: pt ? pt.k : '', ped: ped, tpi: tpi, rec: rec, est: est, apur: apur, st: st, k: chave, esp: v.esp || 0, desc: v.desc || 0 };
  }

  /* ---------- modelo ---------- */
  function model() {
    if (!D() || !C()) return null;
    var om = C().overviewModel(), m = D().merged(), agora = Math.floor(Date.now() / 1000), day = diaRom();
    var trips = {}; m.trips.forEach(function (v) { trips[compact(v.n)] = v; });
    var usados = {}, ondas = [], IDX = { AM1: 0, AM2: 1, PM: 2 }, dia0 = Date.parse(day + 'T00:00:00-04:00') / 1000, noRom = {};
    om.waves.forEach(function (w) { if (w.loaded) w.lhs.forEach(function (lh) { noRom[compact(lh.id)] = 1; }); });
    var ondaNome = function (v) { var m = /_HUB_(AM|PM)0?(\d?)/i.exec(v.nome || ''); return !m ? '' : /pm/i.test(m[1]) ? 'PM' : m[2] === '2' ? 'AM2' : 'AM1'; };
    /* carreta de outro dia/onda que só deixou sobra neste romaneio: a sobra já está no hub (backlog); a carreta inteira NÃO entra de novo na conta */
    var ehAntiga = function (i, w) {
      if (i.apur && D().antiga(i.c, day)) return true;                    // chegou antes de ontem e já foi descarregada (regra única com a aba Descarregamento)
      var n = ondaNome(i.v), antes = (n && IDX[n] < IDX[w.id]) || (i.v.d1 > 0 && i.v.d1 < D().win(day)[0]);
      return !!antes && i.apur && i.pt > 0 && i.prev < i.pt * 0.5;        // descarregada antes desta onda e só deixou uma parte menor aqui
    };
    om.waves.forEach(function (w) {
      var o = { id: w.id, loaded: !!w.loaded, w: w, romaneio: w.expected || 0, lhs: [], faltaLeitura: [], finalizado: !!w.finalized };
      (w.loaded ? w.lhs : []).forEach(function (lh) {
        var k = compact(lh.id), v = trips[k]; usados[k] = 1;
        if (!v) { if (/backlog/i.test(lh.id)) { o.backlogRom = (o.backlogRom || 0) + (lh.expected || 0); return; } o.faltaLeitura.push(lh.id); return; }
        var i = lhInfo(v, agora, lh.expected || 0); i.prev = lh.expected || 0; i.lhId = lh.id;
        if (ehAntiga(i, w)) { o.antigas = (o.antigas || 0) + 1; (o.sobraLH = o.sobraLH || {})[k] = 1; o.sobra = (o.sobra || 0) + i.prev; return; }   // no planejado continua LH, como na dashboard; só a carreta inteira não é somada de novo
        o.lhs.push(i);
      });
      /* o romaneio não trouxe a LH das carretas de hoje: usa as carretas do dia e da onda pelo nome da viagem no SPX */
      if (w.loaded && !o.lhs.length && !o.faltaLeitura.length && !w.lhs.some(function (lh) { return !/backlog/i.test(lh.id); })) m.trips.forEach(function (v) {
        var k = compact(v.n); if (usados[k] || noRom[k] || ondaNome(v) !== w.id) return;
        if (/^XPT[_-]/i.test(v.orig || '') || /^FM\b/i.test(v.orig || '') || /LH INTERNO/i.test(v.mot || '') || v.placa === 'AAA1234') return;
        var i = lhInfo(v, agora, 0); if (i.c.dia !== day) return; i.prev = 0; i.lhId = v.n; i.porNome = 1; usados[k] = 1; o.porNome = 1; o.lhs.push(i);
      });
      var comRec = o.lhs.filter(function (i) { return i.rec != null; }), comPt = o.lhs.filter(function (i) { return i.pt != null; });
      o.parcial = comRec.length < o.lhs.length || o.faltaLeitura.length > 0;
      o.est = o.lhs.some(function (i) { return i.est; });
      o.pedSPX = comRec.length ? comRec.reduce(function (t, i) { return t + (i.pt != null ? i.pt : i.prev); }, 0) : null;
      o.rec = comRec.length ? comRec.reduce(function (t, i) { return t + i.rec; }, 0) : null;
      o.falta = o.pedSPX != null ? Math.max(0, o.pedSPX - o.rec) : null;
      o.exc = comPt.length ? comPt.reduce(function (t, i) { return t + Math.max(0, i.pt - (i.prev || 0)); }, 0) : null;
      if (o.porNome) o.exc = null;
      o.excParcial = comPt.length < o.lhs.length;
      o.tosEsp = o.lhs.reduce(function (t, i) { return t + i.esp; }, 0); o.tosRec = o.lhs.reduce(function (t, i) { return t + (i.apur ? i.esp : i.desc); }, 0);
      o.tosFalta = Math.max(0, o.tosEsp - o.tosRec);
      var d0 = o.lhs.filter(function (i) { return i.v.d0 > 0; }).sort(function (a, b) { return a.v.d0 - b.v.d0; })[0];
      var rem = (S.fb[w.id] || {}).inicio;
      if (rem && rem.regra === 'manual') o.inicio = { hora: rem.hora, regra: 'manual', lh: rem.lh || '', ops: rem.ops || '', nome: rem.nome || '' };
      else if (d0) o.inicio = { hora: d0.v.d0, regra: 'unseal', lh: d0.v.n, ops: d0.v.ab ? d0.v.ab.o : '', nome: d0.v.ab ? d0.v.ab.n : '' };
      else if (rem && rem.hora && rem.hora >= D().limiteDia(day)) o.inicio = rem;
      else o.inicio = null;
      var tudo = o.lhs.length > 0 && o.lhs.every(function (i) { return i.apur; });
      var fimHora = tudo ? Math.max.apply(null, o.lhs.map(function (i) { return i.v.d1 || 0; })) : 0;
      o.concluida = !!(o.loaded && ((tudo && !o.faltaLeitura.length) || o.finalizado));
      o.fim = o.concluida ? { hora: fimHora || ((S.fb[w.id] || {}).fim || {}).hora || 0, regra: o.finalizado && !tudo ? 'manual' : 'lhs_concluidas' } : null;
      o.status = !o.loaded ? 'Sem romaneio' : o.concluida ? 'Concluída' : (o.inicio ? 'Em produção' : 'Aguardando');
      o.pctSPX = o.pedSPX ? Math.min(100, o.rec / o.pedSPX * 100) : null;
      o.pctRom = o.rec != null && o.romaneio ? o.rec / o.romaneio * 100 : null;
      o.ritmo = ritmo(w.id, o);
      o.prev = o.ritmo > 0 && o.falta > 0 ? agora + o.falta / o.ritmo * 3600 : 0;
      ondas.push(o);
    });
    /* ondas simultâneas: PM (ou outra) começou antes do fim da anterior */
    ondas.forEach(function (o, i) { o.antes = ''; for (var j = 0; j < i; j++) { var p = ondas[j]; if (o.inicio && p.inicio && !p.concluida && p.loaded) o.antes = p.id; else if (o.inicio && p.inicio && p.fim && p.fim.hora > o.inicio.hora) o.antes = p.id; } });
    /* No pátio SEM romaneio: carreta de entrada que não está em nenhuma onda carregada (nem XPT/FM/LH interno) */
    var sem = [];
    m.trips.forEach(function (v) {
      if (usados[compact(v.n)]) return;
      if (/^XPT[_-]/i.test(v.orig || '') || /^FM\b/i.test(v.orig || '') || /LH INTERNO/i.test(v.mot || '') || v.placa === 'AAA1234') return;
      var i = lhInfo(v, agora, 0); if (i.k === 'patio' || i.k === 'desc') sem.push(i);
    });
    sem.sort(function (a, b) { return (a.c.cheg || 9e15) - (b.c.cheg || 9e15); });
    var semPed = sem.reduce(function (t, i) { return t + (i.k === 'patio' ? (i.pt != null ? i.pt : i.ped) : 0); }, 0);
    var patioRom = 0, descRom = 0, patioN = 0;
    ondas.forEach(function (o) { o.lhs.forEach(function (i) { if (i.k === 'patio') { patioRom += (i.pt != null ? i.pt : i.ped); patioN++; } else if (i.k === 'desc') descRom += i.ped; }); });
    var emDesc = descRom + sem.reduce(function (t, i) { return t + (i.k === 'desc' ? i.ped : 0); }, 0);
    /* resultado do dia: total RT × soma das ondas + sem onda */
    var rtB = om.hm ? om.hm.total : null;
    /* onda concluída cujas LHs descarregaram antes de o total ser guardado: recebido real ≈ RT do dia − o que as outras ondas já receberam */
    var semTot = ondas.filter(function (o) { return o.loaded && o.est && o.concluida; });
    if (rtB != null && semTot.length === 1) {
      var o1 = semTot[0], outras = ondas.reduce(function (t, o) { return o === o1 ? t : t + (o.rec || 0); }, 0), semRec = sem.reduce(function (t, i) { return t + (i.rec || 0); }, 0);
      var real = rtB - outras - semRec;
      if (real > o1.romaneio * 0.8) { o1.rec = real; o1.pedSPX = real; o1.falta = 0; o1.exc = Math.max(0, real - o1.romaneio); o1.excParcial = true; o1.viaRT = true; o1.pctRom = o1.rec / o1.romaneio * 100; o1.pctSPX = 100; }
    }
    ondas.forEach(function (o) { if (o.loaded && o.rec != null) { o.recRom = Math.min(o.rec, o.romaneio || o.rec); o.recFora = Math.max(0, o.rec - (o.romaneio || 0)); } });
    var somaOndas = ondas.reduce(function (t, o) { return t + (o.rec || 0); }, 0);
    var comLeitura = ondas.some(function (o) { return o.rec != null; });
    return { om: om, m: m, agora: agora, day: day, ondas: ondas, sem: sem, semPed: semPed, patioRom: patioRom, patioN: patioN, emDesc: emDesc, rt: rtB, somaOndas: somaOndas, comLeitura: comLeitura,
      excTotal: ondas.some(function (o) { return o.exc != null; }) ? ondas.reduce(function (t, o) { return t + (o.exc || 0); }, 0) : null, romTotal: ondas.reduce(function (t, o) { return t + (o.romaneio || 0); }, 0), pedTotal: comLeitura ? ondas.reduce(function (t, o) { return t + (o.pedSPX || 0); }, 0) : null };
  }

  function ritmo(id, o) {
    var a = S.samples[id] || [], agora = Math.floor(Date.now() / 1000);
    if (o.rec == null) return 0;
    var u = a[a.length - 1]; if (!u || u[1] !== o.rec || agora - u[0] > 100) { a.push([agora, o.rec]); S.samples[id] = a = a.filter(function (x) { return agora - x[0] <= 3600; }).slice(-60); }
    var ult = a[a.length - 1], base = null;
    for (var i = 0; i < a.length; i++) { if (ult[0] - a[i][0] <= 900) { base = a[i]; break; } }
    if (!base || ult[0] - base[0] < 300 || ult[1] <= base[1]) return 0;
    return Math.round((ult[1] - base[1]) / ((ult[0] - base[0]) / 3600));
  }


  /* ---------- tela ---------- */
  var COR = { AM1: '#38bdf8', AM2: '#a78bfa', PM: '#f59e0b' };
  var chip = function (t, c) { return '<span class="fm-chip ' + (c || 'on') + '">' + esc(t) + '</span>'; };
  var stCls = { 'Em produção': 'sync', 'Concluída': 'on', 'Aguardando': 'wait', 'Sem romaneio': 'wait' };
  function bar(pct, cor) { return '<div style="background:rgba(148,163,184,.2);border-radius:8px;height:10px;margin:6px 0"><div style="width:' + (pct == null ? 0 : Math.max(0, Math.min(100, pct))) + '%;background:' + cor + ';height:10px;border-radius:8px"></div></div>'; }
  var pctT = function (p) { return p == null ? '—' : p.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; };
  function dur(sec) { sec = Math.max(0, Math.round(sec)); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? h + 'h' + String(m).padStart(2, '0') : m + ' min'; }

  /* recebido da onda: ligado pelos BRs/LH do RT; sem isso, pela hora do bipe dentro do período da onda (nunca o total do dia inteiro) */
  function rtOnda(rv, jw) { return rv && rv.source !== 'rt' && rv.source !== 'solo' ? rv.value : jw && jw.rt != null ? jw.rt : null; }
  function cwave(cm, id) { var ws = (cm && cm.waves) || []; for (var i = 0; i < ws.length; i++) if (ws[i].id === id) return ws[i]; return null; }
  function expedido(w) { if (!w || !w.routesExpected) return '—'; return w.releaseUnknownRoutes ? (w.releaseKnown ? '≥ ' + nf(w.releaseKnown) : '—') : nf(w.releaseKnown); }
  function etapa(t, v, sub, cor) { return '<div class="fm-kpi" style="border-top:3px solid ' + cor + '"><small>' + t + '</small><b>' + v + '</b><span>' + sub + '</span></div>'; }
  /* ---------- recebido por onda pela HORA do bipe (tarefas RT e backlog) ---------- */
  /* Início da BIPAGEM da onda (separa o recebido entre as ondas). Não é o lacre: a carreta do PM é aberta de madrugada, mas até as 6h o hub ainda bipa AM1/AM2.
   * 1) onda iniciada na mão; 2) PM: 1ª hora com tarefa RT ligada ao PM pelos BRs/LH; 3) PM: o lacre, nunca antes das 6h; 4) AM: o lacre. */
  var PM_MIN_H = 6;
  function bipIni(M, cm, o) {
    if (!o.inicio || !o.inicio.hora) return Infinity;
    if (o.inicio.regra === 'manual' || o.id !== 'PM') return o.inicio.hora;
    var d0 = Date.parse(M.day + 'T00:00:00-04:00') / 1000, piso = d0 + PM_MIN_H * 3600, at = cm && cm.attr;
    if (at && (at.mode === 'lh' || at.mode === 'brrt') && at.by && at.by.PM && at.by.PM.total > 0) for (var h = PM_MIN_H; h < 24; h++) if (at.by.PM.h[h] > 0) return d0 + h * 3600;
    return Math.max(piso, o.inicio.hora);
  }
  function janelas(M, cm, bk) {
    var d0 = Date.parse(M.day + 'T00:00:00-04:00') / 1000, out = {};
    var ld = M.ondas.filter(function (o) { return o.loaded; }).map(function (o) { return { o: o, ini: bipIni(M, cm, o) }; }).sort(function (a, b) { return a.ini - b.ini; });
    if (!ld.length) return out;
    /* 1º lacre de carreta que não está em nenhum romaneio de hoje: dali em diante o bipe é do AM de amanhã, não do PM */
    var am = Infinity; try { D().merged().trips.forEach(function (v) { if (v.d0 > 0 && v.d0 < am && /amanhã$/.test(D().onda(v))) am = v.d0; }); } catch (_) {}
    var ultD1 = Math.max.apply(null, [0].concat(M.ondas.filter(function (o) { return o.id === 'PM'; }).map(function (o) { return o.lhs.reduce(function (t, i) { return Math.max(t, i.v.d1 || 0); }, 0); })));
    if (am < ultD1) am = ultD1;
    if (ld[0].o.id === 'AM1') ld[0].ini = -Infinity;                 // o AM1 fica com tudo desde 00h; PM/AM2 sozinhos só contam depois que a onda começa
    var hm = cm && cm.hm, team = hm && hm.team ? hm.team : null, horas = bk && bk.horas ? bk.horas : {};
    ld.forEach(function (x, i) {
      var ult = i + 1 >= ld.length, fim = ult ? (x.o.id === 'PM' ? am : Infinity) : ld[i + 1].ini, rt = 0, b = 0, temRt = !!team, depois = 0;
      for (var h = 0; h < 24; h++) {
        var meio = d0 + h * 3600 + 1800; if (ult && meio >= fim && team) depois += Number(team[h] || 0);
        if (!(meio >= x.ini && meio < fim)) continue;
        if (team) rt += Number(team[h] || 0);
        b += Number(horas[String(h).padStart(2, '0')] || horas[h] || 0);
      }
      if (i === 0 && x.ini === -Infinity && hm) rt += Number(hm.pre || 0);
      out[x.o.id] = { rt: temRt && (x.ini !== Infinity) ? rt : null, bk: x.ini !== Infinity && bk ? b : null, ate: isFinite(fim) && fim > 0 ? fim : null, amanha: depois };
    });
    return out;
  }
  /* ---------- dashboard do romaneio (números principais do arquivo que é carregado) ---------- */
  var DASH = { disponivel: /^total disponivel/, roteirizado: /^total roteirizado/, lh: /^total lh$/, backlog: /^total backlog/, spr: /^spr geral/, rotas: /^total rotas/, naoRot: /^pedidos nao roteirizados/, intercept: /^intercept/, baixoAdo: /^baixo ado/, pool: /^cenario atual do pool/, producao: /^producao$/, expedicao: /^expedicao$/, horaIni: /^hora inicial$/, horaFim: /^hora final$/ };
  var normL = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[:：]/g, '').replace(/\s+/g, ' ').trim(); };
  function numCel(c) { if (!c) return null; if (c.t === 'n' && isFinite(c.v)) return c.v; var t = String(c.w || c.v || '').trim(); if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null; var n = Number(t.replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : null; }
  function txtCel(c) { if (!c) return ''; return String(c.w != null ? c.w : c.v).trim(); }
  function lerDash(wb) {
    var X = global.XLSX, best = null;
    wb.SheetNames.forEach(function (nm) {
      var sh = wb.Sheets[nm]; if (!sh || !sh['!ref']) return;
      var rg = X.utils.decode_range(sh['!ref']), r1 = Math.min(rg.e.r, rg.s.r + 150), c1 = Math.min(rg.e.c, rg.s.c + 60), got = {}, onde = {};
      var cel = function (r, c) { return r < 0 || c < 0 ? null : sh[X.utils.encode_cell({ r: r, c: c })]; };
      for (var r = rg.s.r; r <= r1; r++) for (var c = rg.s.c; c <= c1; c++) {
        var cc = cel(r, c); if (!cc || cc.t !== 's') continue; var t = normL(cc.v);
        Object.keys(DASH).forEach(function (k) {
          if (got[k] != null || !DASH[k].test(t)) return;
          var data = k === 'producao' || k === 'expedicao', hora = k === 'horaIni' || k === 'horaFim';
          var dir = k === 'naoRot' || k === 'intercept' || k === 'baixoAdo', bx = k === 'pool';
          var viz = data || hora || dir ? [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 0]] : bx ? [[1, 0], [2, 0], [1, -1], [1, 1], [0, 1], [0, 2], [-1, 0]] : [[-1, 0], [-2, 0], [-1, -1], [-1, 1], [-2, -1], [-2, 1], [-3, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 0]];
          for (var i = 0; i < viz.length; i++) {
            var x = cel(r + viz[i][0], c + viz[i][1]); if (!x) continue;
            if (data) { var tx = txtCel(x), m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(tx); if (m) { got[k] = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); break; } if (x.t === 'n' && x.v > 40000 && x.v < 60000) { var dd = X.SSF.parse_date_code(x.v); got[k] = dd.y + '-' + String(dd.m).padStart(2, '0') + '-' + String(dd.d).padStart(2, '0'); break; } continue; }
            if (hora) { var th = txtCel(x); if (/^\d{1,2}:\d{2}/.test(th)) { got[k] = th.slice(0, 5); break; } if (x.t === 'n' && x.v >= 0 && x.v % 1) { var mm = Math.round((x.v % 1) * 1440) % 1440; got[k] = String(Math.floor(mm / 60)).padStart(2, '0') + ':' + String(mm % 60).padStart(2, '0'); break; } continue; }
            var n = numCel(x); if (n != null) { got[k] = n; onde[k] = X.utils.encode_cell({ r: r + viz[i][0], c: c + viz[i][1] }); break; }
          }
        });
      }
      /* modelo com linha pronta: título em cima e número embaixo ("PEDIDOS ROTEIRIZADOS", "BACKLOG INFORMADO PELO HUB"...) */
      var CAB = { 'pedidos disponiveis': 'disponivel', 'pedidos roteirizados': 'roteirizado', 'backlog informado pelo hub': 'backlog', rotas: 'rotas', spr: 'spr', inicio: 'horaIni', termino: 'horaFim' };
      for (var hr = rg.s.r; hr <= r1; hr++) {
        var cols = {}; for (var hc = rg.s.c; hc <= c1; hc++) { var ht = cel(hr, hc); if (ht && ht.t === 's') { var ck = CAB[normL(ht.v)]; if (ck && cols[ck] == null) cols[ck] = hc; } }
        if (cols.roteirizado == null || cols.backlog == null) continue;
        Object.keys(cols).forEach(function (k) {
          var x = cel(hr + 1, cols[k]); if (!x) return;
          if (k === 'horaIni' || k === 'horaFim') { if (x.t === 'n') { var mi = Math.round((x.v % 1) * 1440) % 1440; got[k] = String(Math.floor(mi / 60)).padStart(2, '0') + ':' + String(mi % 60).padStart(2, '0'); } return; }
          var n = numCel(x); if (n != null) got[k] = n;
        });
        if (got.disponivel != null && got.backlog != null && got.lh == null) got.lh = got.disponivel - got.backlog;
        break;
      }
      var nk = Object.keys(got).length; if (nk >= 3 && (!best || nk > best.n)) best = { n: nk, aba: nm, v: got, onde: onde };
    });
    if (!best) return null;
    var v = best.v; v.aba = best.aba; v.ok = v.disponivel != null && v.lh != null && v.backlog != null ? Math.abs(v.disponivel - v.lh - v.backlog) <= 2 : null;
    return v;
  }
  /* O romaneio tem ~340 MB de abas quando descompactado. Aqui o .xlsx é remontado só com as partes pequenas (Dashboard, textos, desenhos),
   * copiando os pedaços ainda compactados: as abas gigantes nem são abertas. Se algo sair do padrão, devolve o arquivo original. */
  function enxugarXlsx(buf) {
    try {
      var u = new Uint8Array(buf), v = new DataView(buf), e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
      if (e < 0) return buf; var n = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), dec = new TextDecoder(), partes = [], cds = [], pos = 0, k = 0;
      if (n === 0xffff || p === 0xffffffff) return buf;
      for (var i = 0; i < n; i++) {
        if (v.getUint32(p, true) !== 0x02014b50) return buf;
        var cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true), nome = dec.decode(u.subarray(p + 46, p + 46 + nl)), fim = p + 46 + nl + xl + cl;
        var fora = /pivot|xl\/media\//i.test(nome) || (/xl\/worksheets\/[^/]+\.xml$/i.test(nome) && us > 3000000);
        if (!fora) {
          var ini = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), h = new Uint8Array(30 + nl), hv = new DataView(h.buffer);
          hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, v.getUint16(p + 8, true) & ~8, true); hv.setUint16(8, v.getUint16(p + 10, true), true); hv.setUint32(14, v.getUint32(p + 16, true), true); hv.setUint32(18, cs, true); hv.setUint32(22, us, true); hv.setUint16(26, nl, true); h.set(u.subarray(p + 46, p + 46 + nl), 30);
          var cd = new Uint8Array(46 + nl), cv = new DataView(cd.buffer); cd.set(u.subarray(p, p + 46)); cd.set(u.subarray(p + 46, p + 46 + nl), 46); cv.setUint16(8, v.getUint16(p + 8, true) & ~8, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true); cv.setUint32(42, pos, true);
          partes.push(h, u.subarray(ini, ini + cs)); cds.push(cd); pos += h.length + cs; k++;
        }
        p = fim;
      }
      var tc = cds.reduce(function (t, c) { return t + c.length; }, 0), out = new Uint8Array(pos + tc + 22), o = 0; partes.concat(cds).forEach(function (b) { out.set(b, o); o += b.length; });
      var f = new DataView(out.buffer, o); f.setUint32(0, 0x06054b50, true); f.setUint16(8, k, true); f.setUint16(10, k, true); f.setUint32(12, tc, true); f.setUint32(16, pos, true);
      return out.buffer;
    } catch (_) { return buf; }
  }
  /* A leitura da dashboard roda FORA da tela (worker) e só nas primeiras linhas de cada aba: no celular, abrir a planilha inteira na tela congelava a página. */
  function lerDashArquivo(file) {
    return new Promise(function (res, rej) {
      var regs = '{' + Object.keys(DASH).map(function (k) { return k + ':' + DASH[k].toString(); }).join(',') + '}';
      var src = "var global=self;importScripts('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');var DASH=" + regs + ';var normL=' + normL.toString() + ';' + numCel.toString() + ';' + txtCel.toString() + ';' + lerDash.toString() + ';' + lerFormas.toString() + ';' + enxugarXlsx.toString() +
        ";onmessage=function(e){try{var wb=XLSX.read(new Uint8Array(enxugarXlsx(e.data)),{type:'array',cellDates:false,sheetRows:151,cellFormula:false,cellHTML:false,bookFiles:true}),d=lerDash(wb),R=Object.assign({},DASH);['producao','expedicao','horaIni','horaFim'].forEach(function(k){delete R[k]});var f=lerFormas(wb,R),n=0;Object.keys(f).forEach(function(k){n++;if(!d&&n>=2)d={aba:'caixas de texto'}});if(d){Object.keys(f).forEach(function(k){if(d[k]==null)d[k]=f[k]});d.ok=d.disponivel!=null&&d.lh!=null&&d.backlog!=null?Math.abs(d.disponivel-d.lh-d.backlog)<=2:null}postMessage({ok:1,d:d})}catch(x){postMessage({ok:0,e:String(x&&x.message||x)})}};";
      var url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url), fim = function (f, v) { clearTimeout(tm); try { w.terminate(); } catch (_) {} URL.revokeObjectURL(url); f(v); };
      var tm = setTimeout(function () { fim(rej, new Error('tempo esgotado')); }, 120000);
      w.onmessage = function (e) { if (e.data && e.data.ok) fim(res, e.data.d); else fim(rej, new Error(e.data && e.data.e || 'falha')); };
      w.onerror = function (e) { fim(rej, new Error(e && e.message || 'falha')); };
      file.arrayBuffer().then(function (buf) { w.postMessage(buf, [buf]); }, function (e) { fim(rej, e); });
    });
  }
  /* Números que estão em caixas de texto/formas (não em células): usa a posição de cada caixa no desenho e casa cada título com o número mais perto. */
  function lerFormas(wb, regs) {
    var out = {}, F = wb.files || {}, dec = new TextDecoder('utf-8');
    var un = function (t) { return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&'); };
    var num = function (t) { t = String(t).trim(); if (!/^-?\d{1,3}(\.\d{3})+$|^-?\d+([.,]\d+)?$/.test(t)) return null; var v = /^-?\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t.replace(',', '.')); return isFinite(v) ? Math.round(v) : null; };
    var melhor = 0;
    Object.keys(F).forEach(function (k) {
      if (!/xl\/drawings\/[^/]*\.xml$/i.test(k)) return;
      var c = F[k] && F[k].content; if (!c) return; var xml = dec.decode(c instanceof Uint8Array ? c : new Uint8Array(c));
      var cx = [], m, re = /<(?:\w+:)?sp[\s>][\s\S]*?<\/(?:\w+:)?sp>/g;
      while ((m = re.exec(xml))) {
        var t = m[0], off = /<a:off x="(-?\d+)" y="(-?\d+)"/.exec(t), ext = /<a:ext cx="(\d+)" cy="(\d+)"/.exec(t), linhas = t.split(/<\/a:p>/).map(function (p) { return un((p.match(/<a:t>[^<]*<\/a:t>/g) || []).map(function (x) { return x.slice(5, -6); }).join('')).trim(); }).filter(Boolean);
        if (!linhas.length || !off) continue; var w = ext ? +ext[1] : 0, h = ext ? +ext[2] : 0;
        linhas.forEach(function (tx, i) { cx.push({ t: tx, n: num(tx), x: +off[1] + w / 2, y: +off[2] + h * (i + 0.5) / linhas.length }); });
      }
      var got = {}, usado = [];
      Object.keys(regs).forEach(function (key) {
        cx.forEach(function (L) {
          if (got[key] != null || L.n != null) return; var tx = normL(L.t), junto = /^(.*?)\s*(-?\d[\d.,]*)$/.exec(String(L.t).trim());
          if (junto && regs[key].test(normL(junto[1])) && num(junto[2]) != null) { got[key] = num(junto[2]); return; }
          if (!regs[key].test(tx)) return; var b = null, bd = Infinity;
          cx.forEach(function (N) { if (N.n == null || usado.indexOf(N) >= 0) return; var dx = Math.abs(N.x - L.x), dy = Math.abs(N.y - L.y), d = dx + dy; if (d < bd && d < 1800000) { bd = d; b = N; } });
          if (b) { got[key] = b.n; usado.push(b); }
        });
      });
      var q = Object.keys(got).length; if (q > melhor) { melhor = q; out = got; }
    });
    return out;
  }
  /* Lê ao escolher o arquivo; grava só DEPOIS que o romaneio entrou, na onda e no dia em que ele entrou (quem chama é a importação).
   * Antes gravava no clique: cancelar ou falhar deixava os números de um arquivo na onda de outro, para todos os PCs. */
  var dashArq = null;
  function dashAviso(txt, ruim) {
    var i = $('file-romaneio'); if (!i) return; var b = $('gia-dash-aviso');
    if (!b) { b = doc.createElement('div'); b.id = 'gia-dash-aviso'; b.style.cssText = 'margin-top:10px;font-size:13px;padding:8px 12px;border-radius:8px'; var h = i.closest('div'); h.parentNode.insertBefore(b, h.nextSibling); }
    b.textContent = txt; b.style.background = ruim ? 'rgba(245,158,11,.12)' : 'rgba(56,189,248,.12)'; b.style.border = '1px solid ' + (ruim ? 'rgba(245,158,11,.5)' : 'rgba(56,189,248,.5)');
  }
  function lerEscolhido(file) {
    var me = { file: file }; dashArq = me; dashAviso('Procurando os números da dashboard no arquivo…');
    me.p = lerDashArquivo(file).then(function (d) {
      if (dashArq !== me) return d;
      if (!d) dashAviso('Este arquivo não traz os números da dashboard em células (no Excel eles podem ter saído como gráfico ou imagem). O romaneio carrega normalmente; depois digite os números no quadro "Planejado (fixo)" da Visão Geral do Dia.', true);
      else {
        dashAviso('Dashboard lida: ' + [['disponivel', 'disponível'], ['roteirizado', 'roteirizado'], ['lh', 'LH'], ['backlog', 'backlog'], ['spr', 'SPR'], ['rotas', 'rotas']].filter(function (x) { return d[x[0]] != null; }).map(function (x) { return x[1] + ' ' + nf(d[x[0]]); }).join(' · ') + (d.expedicao ? ' · expedição ' + d.expedicao.split('-').reverse().join('/') : '') + '. Agora clique em "Carregar Arquivo".');
        try { if (global.GIA_ROMSTASH && d.expedicao) global.GIA_ROMSTASH.sugerirDia(d.expedicao); } catch (_) {}
      }
      return d;
    }).catch(function (e) { if (dashArq === me) dashAviso('Não consegui ler a dashboard deste arquivo (' + (e && e.message || e) + '). O romaneio ainda pode ser carregado.', true); return null; });
    return me;
  }
  function gravarDash(file, shift, dia) {
    var me = dashArq && dashArq.file === file ? dashArq : lerEscolhido(file);
    return me.p.then(function (d) {
      var k = dia + '_' + shift, velho = (S.dash || {})[k];
      if (!d && velho && velho.aba === 'manual') return;              // arquivo sem dashboard não apaga o que foi digitado
      d = Object.assign({}, d || { aba: '' }, { arquivo: String(file.name || '').slice(0, 80), at: new Date().toISOString(), onda: shift });   // sem dashboard: os números do arquivo anterior desta onda deixam de valer
      try { localStorage.setItem('giaRomDash_' + k, JSON.stringify(d)); } catch (_) {}
      S.dash = S.dash || {}; S.dash[k] = d;
      /* quem não envia romaneio (outro hub, curso...) não troca o planejado dos outros PCs: os números ficam só neste */
      var pode = global.GIA_CENTRAL && global.GIA_CENTRAL.podeEnviarRomaneio && global.GIA_CENTRAL.podeEnviarRomaneio();
      var db = pode ? fbdb() : null; if (db) { try { db.ref('giaFm/romDash/' + dia + '/' + shift).set(d); } catch (_) {} }
      try { render(); } catch (_) {}
    });
  }
  /* No Android o filtro por extensão deixa o romaneio "apagado" (não dá para tocar nele). No celular aceita qualquer arquivo; o leitor confere o conteúdo. */
  function liberarArquivo() { var i = $('file-romaneio'); if (i && i.hasAttribute('accept') && (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (global.matchMedia && matchMedia('(pointer:coarse)').matches))) i.removeAttribute('accept'); }
  liberarArquivo(); setTimeout(liberarArquivo, 1500);
  doc.addEventListener('change', function (e) {
    var t = e.target; if (!t || t.id !== 'file-romaneio' || !t.files || !t.files[0] || /\.(csv|tsv|txt)$/i.test(t.files[0].name || '')) return;
    lerEscolhido(t.files[0]);
  }, true);
  function bindDash(day) {
    var db = fbdb(); if (!db || S.dashDay === day) return; S.dashDay = day; S.dash = S.dash || {};
    if (S.dashOff) { try { S.dashOff(); } catch (_) {} }
    var ref = db.ref('giaFm/romDash/' + day), fn = function (sn) { var o = sn.val() || {}; Object.keys(o).forEach(function (k) { S.dash[day + '_' + k] = o[k]; }); };
    ref.on('value', fn, function () {}); S.dashOff = function () { ref.off('value', fn); };
  }
  function dashBruta(day, id) { var k = day + '_' + id; if (S.dash && S.dash[k]) return S.dash[k]; try { var x = localStorage.getItem('giaRomDash_' + k); return x ? JSON.parse(x) : null; } catch (_) { return null; } }
  /* Duas ondas com a mesma dashboard = números de um arquivo gravados na onda errada. Fica com eles a onda cujo romaneio tem a quantidade
   * mais perto do roteirizado; a outra usa a contagem dos próprios BRs. Nada é apagado. Devolve a onda dona, ou '' se não há troca. */
  function dashTrocada(M, id) {
    var d = dashBruta(M.day, id), dono = ''; if (!d || d.roteirizado == null || d.disponivel == null) return '';
    var dist = function (i) { var o = M.ondas.filter(function (x) { return x.id === i; })[0]; return o && o.loaded && o.romaneio ? Math.abs(o.romaneio - d.roteirizado) : null; }, meu = dist(id);
    if (meu == null) return '';
    ['AM1', 'AM2', 'PM'].forEach(function (j) {
      if (j === id) return; var e = dashBruta(M.day, j), x = dist(j);
      if (e && x != null && x < meu && ['disponivel', 'roteirizado', 'lh', 'backlog'].every(function (k) { return e[k] === d[k]; })) dono = j;
    });
    return dono;
  }
  function dashDe(M, id) { return dashTrocada(M, id) ? null : dashBruta(M.day, id); }
  /* OFF fica fora do romaneio só no sábado PM e no domingo inteiro: aí o excedente da carreta é XPT + OFF; nos outros dias é XPT */
  function excRotulo(o, dsh) {
    var dia = (dsh && dsh.producao) || null; if (!dia) return 'XPT';
    var wd = new Date(dia + 'T12:00:00-04:00').getUTCDay();
    return wd === 0 || (wd === 6 && /^PM/i.test(o.id)) ? 'XPT + OFF' : 'XPT';
  }
  var DCAMPOS = [['disponivel', 'Total disponível'], ['roteirizado', 'Total roteirizado'], ['lh', 'Total LH'], ['backlog', 'Total backlog'], ['spr', 'SPR geral'], ['rotas', 'Total rotas'], ['naoRot', 'Não roteirizados'], ['intercept', 'Intercept/Erro ordem'], ['baixoAdo', 'Baixo ADO'], ['pool', 'Cenário do pool'], ['producao', 'Produção (dd/mm/aaaa)'], ['expedicao', 'Expedição (dd/mm/aaaa)'], ['horaIni', 'Hora inicial (hh:mm)'], ['horaFim', 'Hora final (hh:mm)']];
  function dashForm(M, id, d) {
    d = d || {};
    var v = function (k) { var x = d[k]; if (x == null) return ''; if (k === 'producao' || k === 'expedicao') return String(x).split('-').reverse().join('/'); return String(x); };
    return '<details style="margin-top:6px"' + (d.disponivel == null ? ' open' : '') + '><summary style="cursor:pointer;font-size:12px">' + (d.disponivel == null ? 'Preencher os números da dashboard do romaneio ' + esc(id) : 'Corrigir os números') + '</summary><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;margin-top:6px">' +
      DCAMPOS.filter(function (c) { return c[0] === 'backlog' || c[0] === 'roteirizado'; }).map(function (c) { return '<label style="font-size:11px;color:var(--text-muted)">' + c[1] + '<input data-dash="' + esc(id) + '" data-k="' + c[0] + '" value="' + esc(v(c[0])) + '" style="width:100%;padding:4px;border-radius:6px;border:1px solid rgba(148,163,184,.4);background:transparent;color:inherit"></label>'; }).join('') +
      '</div><button class="btn btn-primary btn-sm" style="margin-top:6px" onclick="GIA_ONDAS.salvarDashManual(\'' + esc(id) + '\')">Salvar números do romaneio ' + esc(id) + '</button></details>';
  }
  function salvarDashManual(id) {
    if (outroHub()) { alert('O seu login é de outro hub. O planejado de Campo Grande não pode ser alterado por ele.'); return; }
    var M = S.last; if (!M) return;
    var d = {}, ok = 0;
    doc.querySelectorAll('input[data-dash="' + id + '"]').forEach(function (inp) {
      var k = inp.getAttribute('data-k'), t = String(inp.value || '').trim(); if (!t) return;
      if (k === 'producao' || k === 'expedicao') { var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); if (m) d[k] = m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
      else if (k === 'horaIni' || k === 'horaFim') { if (/^\d{1,2}:\d{2}$/.test(t)) d[k] = t.padStart(5, '0'); }
      else { var n = Number(t.replace(/\./g, '').replace(',', '.')); if (isFinite(n)) { d[k] = n; ok++; } }
    });
    if (!ok) { alert('Preencha pelo menos um número.'); return; }
    d = Object.assign({}, dashDe(M, id) || {}, d);                    // corrige só o que foi digitado; o resto do arquivo continua
    d.ok = d.disponivel != null && d.lh != null && d.backlog != null ? Math.abs(d.disponivel - d.lh - d.backlog) <= 2 : null;
    d.arquivo = 'digitado no G.ia'; d.aba = 'manual'; d.at = new Date().toISOString(); d.onda = id;
    S.dash = S.dash || {}; S.dash[M.day + '_' + id] = d;
    try { localStorage.setItem('giaRomDash_' + M.day + '_' + id, JSON.stringify(d)); } catch (_) {}
    var db = fbdb(); if (db) { try { db.ref('giaFm/romDash/' + M.day + '/' + id).set(d); } catch (_) {} }
    if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
    try { render(); } catch (_) {}
  }
  /* ---------- planejado (fixo, do romaneio/dashboard) × realizado (ao vivo) ---------- */

  /* ===== XPT: previsão que aprende dia a dia × bipado × falta (sempre com quem bipou) =====
     Real = total das carretas (SPX) − LH do romaneio (dashboard). Antes das carretas: LH da dashboard × taxa histórica de XPT
     (mesma onda e mesmo dia da semana; sem histórico suficiente, últimos 14 dias da onda). A previsão feita fica gravada em
     giaFm/xptPrev/<dia>/<onda> (1ª vez) para medir o erro depois. Histórico: giaFm/ondas (excedente por onda) + giaFm/romDash (LH). */
  function excOnda(M, o) { var d = dashDe(M, o.id); return d && d.lh != null && o.pedSPX != null && !o.parcial ? Math.max(0, o.pedSPX - d.lh) : o.exc; }
  var XH = { day: '', on: null, dash: null, prev: null, busy: false };
  function xptHistLoad(day) {
    var db = fbdb(); if (!db || XH.busy || XH.day === day) return; XH.busy = true; XH.day = day;
    var a = db.ref('giaFm/ondas').orderByKey().endAt(day).limitToLast(36).once('value'), b = db.ref('giaFm/romDash').orderByKey().endAt(day).limitToLast(36).once('value'), c = db.ref('giaFm/xptPrev').orderByKey().endAt(day).limitToLast(36).once('value');
    Promise.all([a, b, c]).then(function (r) { XH.on = r[0].val() || {}; XH.dash = r[1].val() || {}; XH.prev = r[2].val() || {}; XH.busy = false; try { render(); } catch (_) {} }).catch(function () { XH.busy = false; XH.day = ''; });
  }
  var wdOf = function (day) { return new Date(day + 'T12:00:00-04:00').getUTCDay(); };
  var WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function med(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function xptAmostras(hoje) {
    var out = [];
    Object.keys(XH.on || {}).sort().forEach(function (day) {
      if (day >= hoje) return; var od = XH.on[day] || {};
      Object.keys(od).forEach(function (id) {
        var x = od[id] || {}, exc = Number(x.excedente), ped = Number(x.pedidosSPX); if (!(exc >= 0) || !(ped > 0)) return;
        var dsh = XH.dash && XH.dash[day] && XH.dash[day][id], lh = dsh && dsh.lh != null ? Number(dsh.lh) : (ped - exc);
        if (!(lh > 0)) return; out.push({ day: day, id: id, wd: wdOf(day), exc: exc, lh: lh, r: exc / lh });
      });
    });
    return out;
  }
  function xptPrevisao(hoje, id, base) {
    var am = xptAmostras(hoje), wd = wdOf(hoje);
    var mesma = am.filter(function (x) { return x.id === id && x.wd === wd; }).slice(-4), ond = am.filter(function (x) { return x.id === id; }).slice(-14), todos = am.slice(-14);
    var usa = mesma.length >= 2 ? { a: mesma, como: 'mesma onda, ' + WD[wd] + ' (' + mesma.length + ' dias)' } : ond.length >= 2 ? { a: ond, como: 'mesma onda, últimos ' + ond.length + ' dias' } : todos.length >= 2 ? { a: todos, como: 'todas as ondas, últimos ' + todos.length + ' registros' } : null;
    if (!usa || !(base > 0)) return { est: null, n: am.length, como: 'aprendendo: ainda sem histórico suficiente' };
    var r = med(usa.a.map(function (x) { return x.r; }));
    return { est: Math.round(base * r), r: r, n: usa.a.length, como: usa.como };
  }
  function janOndas(M) {
    var d0 = Date.parse(M.day + 'T00:00:00-04:00') / 1000, ld = M.ondas.filter(function (o) { return o.loaded; }).map(function (o) { return { id: o.id, ini: bipIni(M, M.om, o) }; }).sort(function (a, b) { return a.ini - b.ini; });
    if (ld.length && ld[0].id !== 'PM') ld[0].ini = d0; var w = {}; ld.forEach(function (x, i) { w[x.id] = [x.ini, i + 1 < ld.length ? ld[i + 1].ini : d0 + 30 * 3600]; }); return w;
  }

  /* XPT no piso: (1) já em TO mas TO ainda não expedida (por cidade e quem bipou) · (2) sem TO, na pool do SPX (por cidade, leitura da extensão a cada 15 min) */
  function xptPiso(M) {
    var tos = (D().merged().xpt || []).filter(function (t) { return t.q > 0 && !(t.f > 0); });
    var cid = function (t) { return String(t.dest || t.cod || '—').replace(/^XPT_MS_/, ''); };
    var porC = {}, porOp = {}; tos.forEach(function (t) { var c = cid(t); porC[c] = porC[c] || { q: 0, n: 0 }; porC[c].q += t.q; porC[c].n++; var o = t.op || 'sem operador'; porOp[o] = (porOp[o] || 0) + t.q; });
    var emTo = tos.reduce(function (a, t) { return a + t.q; }, 0);
    var P = poolPiso(), p = P && P.p, semTo = P ? P.semTo : null;
    var semC = p ? Object.keys(p.estacao || {}).filter(function (k) { return P.porEst[k]; }).sort(function (a, b) { return P.porEst[b] - P.porEst[a]; }) : [];
    var hora = P && P.velha ? '' : p && p.at ? new Date(Date.parse(p.at)).toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }) : '';
    var chip = function (t) { return '<span class="fm-chip wait" style="margin:2px">' + t + '</span>'; };
    return '<div class="fm-glass" style="margin-top:10px"><div class="fm-gt"><span>XPT que está no piso agora</span><span style="font-size:13px">total ' + (semTo == null ? '≈ ' : '') + '<b>' + nf(emTo + (semTo || 0)) + '</b></span></div>' +
      '<div class="fm-gridc2">' +
      '<div><div style="font-weight:700;margin-bottom:4px">Em TO, ainda não expedida · ' + nf(emTo) + ' pacotes em ' + nf(tos.length) + ' TOs</div>' +
        (tos.length ? '<div>' + Object.keys(porC).sort(function (a, b) { return porC[b].q - porC[a].q; }).map(function (c) { return chip(esc(c) + ' ' + nf(porC[c].q) + ' (' + porC[c].n + ' TOs)'); }).join('') + '</div>' +
        '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px">TOs abertas e quem bipou</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>TO</th><th>Cidade</th><th>Pacotes</th><th>Status</th><th>Colocou na TO</th><th>Criada</th></tr></thead><tbody>' + tos.slice().sort(function (a, b) { return a.c - b.c; }).map(function (t) { return '<tr><td>' + esc(t.to) + '</td><td>' + esc(cid(t)) + '</td><td>' + nf(t.q) + '</td><td>' + esc(t.stn || t.st || '—') + '</td><td>' + esc(t.op || '—') + '</td><td>' + dm(t.c) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '<small style="color:var(--text-muted)">Nenhuma TO de XPT aberta.</small>') + '</div>' +
      '<div><div style="font-weight:700;margin-bottom:4px">Sem TO (na pool do SPX) · ' + (semTo == null ? '—' : nf(semTo)) + ' pacotes</div>' +
        (p ? (semC.length ? '<div>' + semC.map(function (k) { return chip(esc(k.replace(/^XPT_MS_/, '')) + ' ' + nf(P.porEst[k])); }).join('') + '</div>' : '<small style="color:var(--text-muted)">' + (semTo == null ? 'Aguardando a lista de recebidos no hub.' : 'Nenhum XPT sem TO no hub.') + '</small>') + (P.caminho ? '<div style="font-size:12px;color:var(--text-muted);margin-top:4px">Mais ' + nf(P.caminho) + ' da lista ainda não chegaram ao hub, fora desta conta.</div>' : '') + '<div style="font-size:12px;color:var(--text-muted);margin-top:4px">' + (P.velha ? 'leitura de ' + esc(P.quando) + (P.virou ? ' · ' + nf(P.virou) + ' já em TO depois dela' : '') : 'leitura da pool às ' + esc(hora) + ' (a extensão relê a cada 15 min)') + '</div>' : '<small style="color:var(--text-muted)">Aguardando a leitura da pool pela extensão.</small>') + '</div>' +
      '</div></div>';
  }
  /* previsto, já em TO e falta de cada onda: uma conta só, usada pela tabela abaixo e pelo alto da tela do XPT */
  function xptLinhas(M) {
    if (!D() || !D().merged) return [];
    xptHistLoad(M.day);
    var tos = (D().merged().xpt || []).filter(function (t) { return t.q > 0; }), w = janOndas(M), d0 = Date.parse(M.day + 'T00:00:00-04:00') / 1000;
    return M.ondas.filter(function (o) { return o.loaded; }).map(function (o) {
      var dsh = dashDe(M, o.id), base = dsh && dsh.lh != null ? dsh.lh : o.romaneio, real = excOnda(M, o), pv = xptPrevisao(M.day, o.id, base);
      var jw = w[o.id] || [0, 0], bip = 0, ops = {}, exps = {};
      tos.forEach(function (t) { if (t.c >= jw[0] && t.c < jw[1]) { bip += t.q || 0; var k = t.op || 'sem operador'; ops[k] = (ops[k] || 0) + (t.q || 0); if (t.f > 0) { var e = t.ex || 'não informado pelo SPX'; exps[e] = (exps[e] || 0) + (t.q || 0); } } });
      var salvo = XH.prev && XH.prev[M.day] && XH.prev[M.day][o.id];
      if (!salvo && XH.on && pv.est != null && o.pedSPX == null) { try { var db = fbdb(); if (db && !isMesa() && !outroHub() && !romDeFora(o.id)) db.ref('giaFm/xptPrev/' + M.day + '/' + o.id).transaction(function (cur) { return cur || { est: pv.est, r: Math.round(pv.r * 10000) / 10000, base: base, como: pv.como, at: Math.floor(Date.now() / 1000) }; }); XH.prev = XH.prev || {}; (XH.prev[M.day] = XH.prev[M.day] || {})[o.id] = { est: pv.est, como: pv.como }; salvo = XH.prev[M.day][o.id]; } catch (_) {} }
      var alvo = real != null ? real : (salvo && salvo.est != null ? salvo.est : pv.est);
      return { o: o, base: base, real: real, pv: pv, salvo: salvo, alvo: alvo, bip: bip, falta: alvo != null ? Math.max(0, alvo - bip) : null, ops: ops, exps: exps, rot: excRotulo(o, dsh) };
    });
  }
  /* para o gia-xpt.js. est = só estimativa; parcial = falta ler carreta; dia que já passou sai do histórico guardado (giaFm/ondas) */
  function xptModelo(day) {
    var M = S.last; if (!M) return null;
    if (!day || day === M.day) return { ondas: xptLinhas(M).map(function (l) { var d = dashDe(M, l.o.id); return { id: l.o.id, alvo: l.alvo, est: l.real == null, parcial: l.real != null && !!(l.o.parcial || (l.o.excParcial && !(d && d.lh != null))), bip: l.bip, base: l.base, carretas: l.o.pedSPX, rot: l.rot }; }) };
    xptHistLoad(M.day); var od = (XH.on || {})[day] || {};
    return { ondas: Object.keys(od).filter(function (id) { return od[id] && od[id].excedente != null; }).map(function (id) { var x = od[id], d = XH.dash && XH.dash[day] && XH.dash[day][id]; return { id: id, alvo: Number(x.excedente), est: false, parcial: false, bip: null, base: d && d.lh != null ? d.lh : null, carretas: x.pedidosSPX == null ? null : x.pedidosSPX, rot: excRotulo({ id: id }, d) }; }) };
  }
  function xptBloco(M) {
    var linhas = xptLinhas(M), tos = D() && D().merged ? (D().merged().xpt || []).filter(function (t) { return t.q > 0; }) : [], d0 = Date.parse(M.day + 'T00:00:00-04:00') / 1000;
    if (!linhas.length) return '';
    var ops = {}; linhas.forEach(function (l) { Object.keys(l.ops).forEach(function (k) { ops[k] = (ops[k] || 0) + l.ops[k]; }); });
    var opsL = Object.keys(ops).map(function (k) { return [k, ops[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var exT = {}; linhas.forEach(function (l) { Object.keys(l.exps).forEach(function (k) { exT[k] = (exT[k] || 0) + l.exps[k]; }); }); var exL = Object.keys(exT).map(function (k) { return [k, exT[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var ontem = tos.filter(function (t) { return t.c < d0 && t.f >= d0; }).reduce(function (a, t) { return a + (t.q || 0); }, 0);
    var erros = [];
    Object.keys(XH.prev || {}).forEach(function (day) { if (day >= M.day) return; Object.keys(XH.prev[day] || {}).forEach(function (id) { var p = XH.prev[day][id], r = XH.on && XH.on[day] && XH.on[day][id]; if (p && p.est != null && r && r.excedente != null) erros.push({ day: day, id: id, est: p.est, real: r.excedente, e: r.excedente ? Math.abs(p.est - r.excedente) / r.excedente * 100 : 0 }); }); });
    erros.sort(function (a, b) { return a.day < b.day ? 1 : -1; });
    var nAm = xptAmostras(M.day).length;
    var row = function (l) {
      var o = l.o, pre = l.salvo && l.salvo.est != null ? l.salvo.est : l.pv.est, como = l.salvo && l.salvo.como ? l.salvo.como : l.pv.como;
      return '<tr><td><b>' + esc(o.id) + '</b> <small style="color:var(--text-muted)">' + esc(o.status) + '</small></td>' +
        '<td><b style="font-size:15px">' + (l.real == null ? '—' : nf(l.real)) + '</b><br><small style="color:var(--text-muted)">' + (l.real == null ? 'carretas ainda não lidas' : 'carretas ' + nf(o.pedSPX) + ' − romaneio ' + nf(l.base) + ' · ' + esc(l.rot)) + '</small></td>' +
        '<td style="color:#22c55e"><b>' + nf(l.bip) + '</b>' + (l.real ? '<br><small style="color:var(--text-muted)">' + nf(Math.min(100, l.bip / l.real * 100)) + '% do previsto</small>' : '') + '</td>' +
        '<td style="color:' + (l.falta ? '#f59e0b' : '#22c55e') + '"><b>' + (l.falta == null ? '—' : (l.real == null ? '≈ ' : '') + nf(l.falta)) + '</b>' + (l.real != null && l.bip > l.real ? '<br><small style="color:#38bdf8">+' + nf(l.bip - l.real) + ' acima do previsto</small>' : '') + '</td>' +
        '<td>' + (pre == null ? '<small style="color:var(--text-muted)">aprendendo</small>' : '≈ ' + nf(pre) + '<br><small style="color:var(--text-muted)">' + esc(como || '') + '</small>') + '</td>' +
        '<td>' + (pre != null && l.real != null && l.real > 0 ? nf(Math.abs(pre - l.real) / l.real * 100) + '%' : '—') + '</td></tr>';
    };
    var tR = linhas.some(function (l) { return l.real != null; }) ? linhas.reduce(function (a, l) { return a + (l.real || 0); }, 0) : null, tB = linhas.reduce(function (a, l) { return a + l.bip; }, 0);
    var tot = '<tr style="border-top:2px solid rgba(255,255,255,.15)"><td><b>Dia</b></td><td><b style="font-size:15px">' + (tR == null ? '—' : nf(tR)) + '</b></td><td style="color:#22c55e"><b>' + nf(tB) + '</b>' + (tR ? '<br><small style="color:var(--text-muted)">' + nf(Math.min(100, tB / tR * 100)) + '%</small>' : '') + '</td><td style="color:#f59e0b"><b>' + (tR == null ? '—' : nf(Math.max(0, tR - tB))) + '</b></td><td></td><td></td></tr>';
    return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt"><span>XPT — previsto (carretas − romaneio) × já nas TOs × falta</span><span class="fm-chip ' + (nAm >= 4 ? 'on' : 'wait') + '">aprendendo · ' + nAm + ' registros</span></div>' +
      '<div style="overflow:auto"><table class="data-table"><thead><tr><th>Onda</th><th>XPT previsto (fixo)</th><th>Já nas TOs</th><th>Falta pôr na TO</th><th>Estimativa antes das carretas</th><th>Erro da estimativa</th></tr></thead><tbody>' + linhas.map(row).join('') + tot + '</tbody></table></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin:6px 0">XPT previsto = soma de todas as carretas da onda no SPX − LH do romaneio (dashboard): o que não está no romaneio é XPT; o resto é normal. Já nas TOs = pacotes de XPT colocados em TO no período da onda (vai somando ao vivo). A estimativa antes das carretas aprende com os dias anteriores. XPT de ontem que saiu hoje: ' + nf(ontem) + ' (fora da conta). A previsão usa a taxa de XPT dos dias anteriores e fica gravada para medir o erro.</div>' +
      (opsL.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:13px">Quem colocou o XPT na TO hoje (' + opsL.length + ')</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>OPS e nome</th><th>Pacotes de XPT</th></tr></thead><tbody>' + opsL.map(function (x) { return '<tr><td>' + esc(x[0]) + '</td><td>' + nf(x[1]) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '') +
      (exL.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:13px">Quem expediu o XPT hoje (' + exL.length + ')</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>OPS e nome</th><th>Pacotes expedidos</th></tr></thead><tbody>' + exL.map(function (x) { return '<tr><td>' + esc(x[0]) + '</td><td>' + nf(x[1]) + '</td></tr>'; }).join('') + '</tbody></table></div><small style="color:var(--text-muted)">Quem despachou a TO no SPX (campo de atribuição da TO). Vem da extensão 1.9.44; antes dela aparece "não informado pelo SPX".</small></details>' : '') +
      (erros.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:13px">Como a previsão foi nos últimos dias</summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>Dia</th><th>Onda</th><th>Previsto</th><th>Real</th><th>Erro</th></tr></thead><tbody>' + erros.slice(0, 21).map(function (x) { return '<tr><td>' + esc(x.day.slice(8, 10) + '/' + x.day.slice(5, 7)) + ' ' + WD[wdOf(x.day)] + '</td><td>' + esc(x.id) + '</td><td>' + nf(x.est) + '</td><td>' + nf(x.real) + '</td><td style="color:' + (x.e <= 15 ? '#22c55e' : x.e <= 30 ? '#f59e0b' : '#fb7185') + '">' + nf(x.e) + '%</td></tr>'; }).join('') + '</tbody></table></div></details>' : '') +
      xptPiso(M) + '</div>';
  }
  function cartao(o, M, cm, bk, jan) {
    var cor = COR[o.id] || '#38bdf8';
    if (!o.loaded) return '<div class="fm-glass"><div class="fm-gt"><span>Onda ' + esc(o.id) + '</span>' + chip('Sem romaneio', 'wait') + '</div><div style="color:var(--text-muted);font-size:13px;padding:10px 0">Aguardando o romaneio desta onda. As carretas e a previsão aparecem quando o arquivo for carregado.</div></div>';
    var semLeitura = o.rec == null, emProd = o.status === 'Em produção', dsh = dashDe(M, o.id), bkPrev = dsh && dsh.backlog != null ? dsh.backlog : (o.backlogRom || 0);
    var live = emProd ? ' style="animation:giaPulse 1.4s ease-in-out infinite"' : '';
    var w = cwave(cm, o.id), rv = cm && cm.recv ? cm.recv[o.id] : null, jw = jan && jan[o.id];
    var rt = rtOnda(rv, jw);
    var bkN = jw && jw.bk != null ? jw.bk : (emProd && bk ? bk.n : null), recebido = rt != null || bkN ? (rt || 0) + (bkN || 0) : null;
    var piso = !semLeitura && rt != null ? Math.max(0, o.rec - rt) : null;
    var ok = o.lhs.filter(function (i) { return i.apur; }).length, pend = o.lhs.length - ok + o.faltaLeitura.length;
    var funil = '<div class="fm-kpis" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin:4px 0">' +
      etapa('1 · Na carreta (a descarregar)', semLeitura ? '—' : nf(o.falta), nf(o.tosFalta) + ' TOs de ' + nf(o.tosEsp) + ' · ' + pend + ' carreta(s) pendente(s)', '#f59e0b') +
      etapa('2 · Descarregado (a receber)', semLeitura ? '—' : (o.est ? '≈ ' : '') + nf(o.rec), (semLeitura ? 'aguardando a 1ª leitura das carretas' : 'de ' + nf(o.pedSPX) + ' nas carretas (' + pctT(o.pctSPX) + ')' + (piso != null ? ' · no piso ≈ ' + nf(piso) + ' aguardando bipagem' : '') + (o.parcial ? ' · parcial' : '')), '#38bdf8') +
      etapa('3 · Recebido (produção do dia)', recebido == null ? '—' : nf(recebido), 'Tarefas RT ' + (rt == null ? '—' : nf(rt)) + ' · Backlog ' + (bkN == null ? '—' : nf(bkN) + (bkParado(bk) ? ' (leitura parada desde ' + new Date(bkParado(bk).desde).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) + ')' : '')) + (bkPrev ? ' de ' + nf(bkPrev) + ' previstos' : '') + ' · pela hora do bipe', '#22c55e') +
      etapa('4 · Expedido', expedido(w), w ? 'rotas validadas ' + nf(w.routesValidated) + ' / ' + nf(w.routesExpected) : 'sem dados de rotas', '#a78bfa') + '</div>';
    var pctRec = recebido != null && o.romaneio ? recebido / o.romaneio * 100 : null;
    var excR = excRotulo(o, dsh), exc = dsh && dsh.lh != null && o.pedSPX != null && !o.parcial ? Math.max(0, o.pedSPX - dsh.lh) : o.exc;
    var aTrab = o.pedSPX != null ? o.pedSPX + (bkPrev || 0) + (o.sobra || 0) : null;
    var dashHtml = dsh ? '<div style="font-size:12px;line-height:1.7;margin:2px 0 8px;padding:6px 8px;border:1px solid rgba(148,163,184,.25);border-radius:8px">' +
      '<b>Romaneio (dashboard do arquivo)</b>' + (dsh.producao ? ' · produção ' + esc(dsh.producao.split('-').reverse().join('/')) : '') + (dsh.expedicao ? ' · expedição ' + esc(dsh.expedicao.split('-').reverse().join('/')) : '') + (dsh.horaIni ? ' · roteirização ' + esc(dsh.horaIni) + (dsh.horaFim ? '–' + esc(dsh.horaFim) : '') : '') + '<br>' +
      'Total disponível <b>' + nf(dsh.disponivel) + '</b> = LH <b>' + nf(dsh.lh) + '</b> + backlog <b>' + nf(dsh.backlog) + '</b>' + (dsh.ok === false ? ' <span style="color:#fca5a5">(não fecha)</span>' : '') +
      ' · roteirizado <b>' + nf(dsh.roteirizado) + '</b>' + (dsh.naoRot != null ? ' · não roteirizados ' + nf(dsh.naoRot) + (dsh.intercept != null ? ' (Intercept/Erro ' + nf(dsh.intercept) + (dsh.baixoAdo != null ? ' · Baixo ADO ' + nf(dsh.baixoAdo) : '') + ')' : '') : '') +
      (dsh.rotas != null ? ' · ' + nf(dsh.rotas) + ' rotas' : '') + (dsh.spr != null ? ' · SPR ' + nf(dsh.spr) : '') + (dsh.pool != null ? ' · pool ' + nf(dsh.pool) : '') + '</div>' : '';
    var carretas = o.lhs.slice().sort(function (a, b) { return (a.apur ? 1 : 0) - (b.apur ? 1 : 0); }).map(function (i) {
      var c = i.apur ? '#22c55e' : '#f59e0b', sit = i.apur ? 'OK · descarregada' : 'Pendente · ' + (i.k === 'desc' ? 'descarregando ' + nf(i.desc) + '/' + (i.esp ? nf(i.esp) : '—') + ' TOs' : i.k === 'patio' ? 'no pátio' : 'a caminho');
      return '<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + c + ';margin-right:6px"></span><b>' + esc(i.v.n) + '</b><br><small style="color:var(--text-muted)">' + esc(ORIG(i.v)) + ' · SPX: ' + esc(spxOnda(i.v)) + '</small></td><td style="color:' + c + ';font-weight:600">' + esc(sit) + (i.k === 'desc' && i.v.ab ? '<br><small style="font-weight:400">' + esc(i.v.ab.o) + '</small>' : '') + '</td><td>' + (i.pt != null ? nf(i.rec) + ' / ' + nf(i.pt) : i.est ? '≈ ' + nf(i.rec) : '<small>aguardando leitura</small>') + '</td><td><small>' + nf(i.prev) + '</small></td></tr>';
    }).join('') + o.faltaLeitura.map(function (id) { return '<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#f59e0b;margin-right:6px"></span><b>' + esc(String(id)) + '</b></td><td colspan="3" style="color:#f59e0b;font-weight:600">Pendente · sem leitura do SPX</td></tr>'; }).join('');
    var nota = (o.antigas ? '<div style="font-size:12px;color:#fcd34d;margin:2px 0 6px">' + nf(o.antigas) + ' carreta(s) de dias/ondas anteriores deixaram ' + nf(o.sobra) + ' pacotes neste romaneio: já estão no hub, então conto só esses pacotes, não a carreta inteira.</div>' : '') +
      (o.porNome ? '<div style="font-size:12px;color:var(--text-muted);margin:2px 0 6px">O romaneio não informou a LH das carretas de hoje: usei as carretas do dia com ' + esc(o.id) + ' no nome da viagem do SPX.</div>' : !o.lhs.length && o.antigas ? '<div style="font-size:12px;color:var(--text-muted);margin:2px 0 6px">Nenhuma carreta de hoje lida ainda para esta onda.</div>' : '');
    return '<div class="fm-glass" style="min-width:0;max-width:100%" data-onda="' + esc(o.id) + '"><div class="fm-gt"><span style="font-size:16px"><b>Onda ' + esc(o.id) + '</b></span><span' + live + '>' + chip(o.status, stCls[o.status]) + '</span></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin:2px 0 8px">' + (o.inicio && o.inicio.hora < Date.parse(M.day + 'T00:00:00-04:00') / 1000 - 6 * 3600 ? 'início do dia (a carreta ' + esc(String(o.inicio.lh || '')) + ' teve o lacre aberto em ' + dm(o.inicio.hora) + ', antes da onda)' : o.inicio ? 'início ' + dm(o.inicio.hora) + ' (' + (o.inicio.regra === 'manual' ? 'manual' + (o.inicio.nome ? ' · ' + esc(o.inicio.nome) : '') : o.inicio.regra === '100br' ? '100 BRs' : 'lacre aberto ' + esc(String(o.inicio.lh))) + ')' : 'ainda não começou') + (o.fim && o.fim.hora ? ' · descarga terminou ' + dm(o.fim.hora) : '') + (jan && jan[o.id] && jan[o.id].ate ? ' · recebimento até ' + dm(jan[o.id].ate) + ' (início da onda seguinte)' : '') + (o.antes ? ' · <b style="color:#fcd34d">' + esc(o.id) + ' começou antes do fim do ' + esc(o.antes) + '</b>' : '') + ' · romaneio ' + nf(o.romaneio) + (aTrab != null ? ' · <b>a trabalhar ' + nf(aTrab) + '</b> (carretas ' + nf(o.pedSPX) + ' + backlog ' + nf(bkPrev) + (o.sobra ? ' + já no hub ' + nf(o.sobra) : '') + ')' : '') + '</div>' +
      nota + funil +
      '<div style="font-size:12px">Descarga × total das carretas: <b>' + pctT(o.pctSPX) + '</b></div>' + bar(o.pctSPX, '#38bdf8') +
      '<div style="font-size:12px">Recebido × romaneio (' + nf(o.romaneio) + '): <b>' + pctT(pctRec) + '</b></div>' + bar(pctRec, '#22c55e') +
      '<div style="font-size:12px;line-height:1.7;margin-top:4px">Excedente das carretas (' + excR + '): <b style="color:#fcd34d">' + (exc == null ? '—' : (o.excParcial && !dsh ? '≈ ' : '') + nf(exc)) + '</b> <small style="color:var(--text-muted)">' + (dsh && dsh.lh != null ? 'total das carretas ' + nf(o.pedSPX) + ' − LH do romaneio ' + nf(dsh.lh) : 'carretas − romaneio por LH') + (excR === 'XPT' ? ' · OFF entra no romaneio hoje' : ' · sábado PM/domingo: OFF fica fora do romaneio') + '</small><br>' +
      'Ritmo de descarga (15 min): <b>' + (o.ritmo ? nf(o.ritmo) + ' pac/h' : '—') + '</b>' + (o.prev ? ' · fim da descarga previsto <b>' + hm(o.prev) + '</b> (~' + dur(o.prev - M.agora) + ')' : '') + '</div>' +
      '<details style="margin-top:8px"' + (S.ui.open[o.id] !== false ? ' open' : '') + ' ontoggle="GIA_ONDAS.tog(\'' + esc(o.id) + '\',this.open)"><summary style="cursor:pointer;font-size:13px"><b>Carretas da onda</b> · <span style="color:#22c55e">' + ok + ' OK</span> · <span style="color:#f59e0b">' + pend + ' pendente(s)</span></summary><div style="overflow:auto"><table class="data-table"><thead><tr><th>LH · origem</th><th>Carga / descarga</th><th>Descarregado / total</th><th>Romaneio</th></tr></thead><tbody>' + (carretas || '<tr><td colspan="4">Este romaneio não tem LH identificada.</td></tr>') + '</tbody></table></div></details>' +
      (canManual() && !o.inicio && !o.concluida ? '<div style="margin-top:8px"><button class="btn btn-secondary btn-sm" onclick="GIA_ONDAS.iniciar(\'' + esc(o.id) + '\')">Iniciar onda (manual)</button></div>' : '') + '</div>';
  }
  /* XPT de hoje (TOs criadas desde 00:00 de Campo Grande) — compara só com o excedente das LHs de hoje */
  function xptHoje() { var day = diaRom(), ini = Date.parse(day + 'T00:00:00-04:00') / 1000, x = D().merged().xpt || [], h = 0, o = 0, n = 0, fech = 0, piso = 0; x.forEach(function (k) { if (k.c >= ini) { h += k.q || 0; if (k.q > 0) { n++; if (k.f > 0) fech++; } } else if (!(k.f > 0)) piso += k.q || 0; else if (k.f >= ini) o += k.q || 0; }); return { hoje: h, ontem: o, pisoAntes: piso, ini: ini, tos: n, tosFechadas: fech }; }
  function xptReal() { var r = D() && D().xptReal ? D().xptReal() : null, x = xptHoje(); if (!r) return { v: x.hoje, txt: x.tos + ' TOs de hoje' }; var v = r.saidas != null ? Math.max(r.saidas, r.tos) : r.tos; return { v: v, txt: r.nTos + ' TOs de hoje que já saíram (' + nf(r.tos) + ' pac.)' + (r.saidas != null ? ' · viagens de saída SPX ' + nf(r.saidas) : '') }; }
  function xptLinha(M) { if (M.excTotal == null) return ''; var h = xptHoje().hoje; return '<br>XPT de hoje separado ' + nf(h) + ' · a separar ≈ ' + nf(Math.max(0, M.excTotal - h)); }
  function xptSeparado(M) { var x = D().merged().xpt || []; return x.reduce(function (t, k) { return t + (k.q || 0); }, 0); }

  function fonteChip(nome, ms) {
    if (!ms) return '<span class="fm-chip wait">' + esc(nome) + ': sem leitura</span>';
    var s = Math.round((Date.now() - ms) / 1000), txt = s < 90 ? s + ' s' : Math.round(s / 60) + ' min';
    return '<span class="fm-chip ' + (s > 300 ? 'wait' : 'on') + '">' + esc(nome) + ': há ' + txt + '</span>';
  }
  function frescor() {
    var ct = C().central || {}, rtAt = 0;
    Object.keys(ct.hourly || {}).forEach(function (k) { var x = ct.hourly[k]; if (x && Date.parse(x.capturedAt) > rtAt) rtAt = Date.parse(x.capturedAt); });
    if (ct.hourlyLocal && Date.parse(ct.hourlyLocal.capturedAt) > rtAt) rtAt = Date.parse(ct.hourlyLocal.capturedAt);
    var h = D().health(); return fonteChip('Recebimento RT', rtAt) + ' ' + fonteChip('LHs', h.desde || 0);
  }

  /* cada bloco na aba da sua categoria (antes ficava tudo na Visão Geral) */
  var LUG = { desc: 'view-descarga', xpt: 'view-xpt', inv: 'view-inventario', num: 'view-romaneio' };
  function lugar(k) { var v = $(LUG[k]); if (!v) return null; var e = $('gia-od-' + k); if (!e) { e = doc.createElement('div'); e.id = 'gia-od-' + k; e.setAttribute('data-gia-no-translate', ''); e.style.marginTop = '14px'; v.appendChild(e); } return v.classList.contains('active') ? e : null; }
  function render() {
    var M; try { M = model(); } catch (e) { console.warn('[GIA-ONDAS]', e); return; }
    if (!M) return;
    renderM(M);
  }
  function renderM(M) {
    var cm = null; try { cm = C().overviewModel(); } catch (_) {}
    var bk = bipStats(), jan = janelas(M, cm, bk); try { bindDash(M.day); } catch (_) {}
    var ord = { 'Em produção': 0, 'Aguardando': 1, 'Concluída': 2, 'Sem romaneio': 3 };
    var ondas = M.ondas.slice().sort(function (a, b) { return (ord[a.status] || 0) - (ord[b.status] || 0); }).filter(function (o) { return o.loaded; });
    var por = {
      desc: function () { return '<details class="gia-ondas-det"' + (S.ui.open._det ? ' open' : '') + ' ontoggle="GIA_ONDAS.tog(\'_det\',this.open)"><summary style="cursor:pointer;font-size:14px;font-weight:700;padding:10px 0">Ondas × carretas: detalhe por onda, conciliação e diagnóstico</summary><div class="fm-main"><div style="margin-bottom:8px">' + frescor() + '</div>' +
        '<div style="font-size:12px;color:var(--text-muted);margin:0 0 8px">Etapas: <b style="color:#f59e0b">Na carreta</b> → <b style="color:#38bdf8">Descarregado</b> (tirado da carreta, ainda não bipado) → <b style="color:#22c55e">Recebido</b> (bipado pelos auxiliares: tarefas RT + backlog) → <b style="color:#a78bfa">Expedido</b>.</div>' +
        '<div class="fm-gridc2">' + ondas.map(function (o) { return cartao(o, M, cm, bk, jan); }).join('') + '</div>' + conciliacao(M, cm, jan) + semRomaneio(M) + diag(M) + '</div></details>'; },
      xpt: function () { return '<div class="fm-main">' + xptBloco(M) + '</div>'; },
      inv: function () { return global.GIA_INV && global.GIA_INV.state.sub === 'backlog' ? '<div class="fm-main">' + backlogCard(M, bk) + '</div>' : ''; },
      num: function () { return !canManual() || !ondas.length ? '' : '<div class="panel-box"><div class="panel-title"><span>Números da dashboard</span></div>' + ondas.map(function (o) { return dashForm(M, o.id, dashDe(M, o.id) || { disponivel: 0 }).replace('Corrigir os números', 'Corrigir backlog e roteirizados · ' + esc(o.id)); }).join('') + '</div>'; }
    };
    var foco = doc.activeElement, digitando = foco && foco.getAttribute && foco.getAttribute('data-dash');
    Object.keys(por).forEach(function (k) { var e = lugar(k); if (!e || !canSee() || (k === 'num' && digitando)) return; var h; try { h = por[k](); } catch (x) { h = '<div class="fm-glass" style="color:#fca5a5">Bloco com erro: ' + esc(x && x.message || x) + '</div>'; } if (e.__h !== h) { e.innerHTML = h; e.__h = h; } });
    persistir(M);
  }

  /* conciliação: recebido real (SPX/RT) = do romaneio + fora do romaneio (XPT previsto + outros). XPT feito = pacotes em TOs de XPT criadas hoje. */
  function conciliacao(M, cm, jan) {
    var ld = M.ondas.filter(function (o) { return o.loaded; }); if (!ld.length) return '';
    var xr = xptReal();
    var linhas = ld.map(function (o) {
      var dsh = dashDe(M, o.id), bkP = dsh && dsh.backlog != null ? dsh.backlog : (o.backlogRom || 0), jw = jan && jan[o.id], w = cwave(cm, o.id);
      var rv = cm && cm.recv ? cm.recv[o.id] : null, rt = rtOnda(rv, jw), bk = jw && jw.bk != null ? jw.bk : null;
      var rec = rt != null || bk != null ? (rt || 0) + (bk || 0) : null, aT = o.pedSPX != null ? o.pedSPX + bkP : null;
      return '<tr><td><b>' + esc(o.id) + '</b> <small style="color:var(--text-muted)">' + esc(o.status) + '</small></td><td>' + nf(o.romaneio) + '</td><td>' + (o.pedSPX == null ? '—' : nf(o.pedSPX)) + '</td><td>' + nf(bkP) + '</td><td><b>' + (aT == null ? '—' : nf(aT)) + '</b></td>' +
        '<td>' + (o.rec == null ? '—' : (o.est || o.viaRT ? '≈ ' : '') + nf(o.rec)) + ' <small>(' + pctT(o.pctSPX) + ')</small></td>' +
        '<td style="color:#22c55e"><b>' + (rec == null ? '—' : nf(rec)) + '</b> <small>' + (rec != null && o.romaneio ? '(' + pctT(rec / o.romaneio * 100) + ')' : '') + '<br>RT ' + (rt == null ? '—' : nf(rt)) + ' · backlog ' + (bk == null ? '—' : nf(bk)) + '</small></td>' +
        '<td style="color:#a78bfa">' + expedido(w) + '</td><td style="color:#fcd34d">' + (excOnda(M, o) == null ? '—' : (o.excParcial && !dashDe(M, o.id) ? '≈ ' : '') + nf(excOnda(M, o))) + '</td></tr>';
    }).join('');
    var somaDesc = ld.reduce(function (t, o) { return t + (o.rec || 0); }, 0), somaCar = ld.reduce(function (t, o) { return t + (o.pedSPX || 0); }, 0);
    return '<div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt"><span>Romaneio × carretas × XPT</span>' + chip('≈ = estimado', 'wait') + '</div>' +
      '<div class="fm-kpis" style="margin:6px 0">' +
      '<div class="fm-kpi"><small>Romaneio (roteirizado)</small><b>' + nf(M.romTotal) + '</b><span>' + ld.map(function (o) { return esc(o.id); }).join(' + ') + '</span></div>' +
      '<div class="fm-kpi"><small>Total nas carretas (SPX)</small><b>' + (somaCar ? nf(somaCar) : '—') + '</b><span>descarregado ' + nf(somaDesc) + (somaCar ? ' (' + pctT(somaDesc / somaCar * 100) + ')' : '') + '</span></div>' +
      '<div class="fm-kpi warn"><small>Fora do romaneio nas carretas</small><b>' + (M.excTotal == null ? '—' : nf(M.excTotal)) + '</b><span>total das carretas − romaneio (XPT + OFF + próxima onda + sem rota)</span></div>' +
      '<div class="fm-kpi ok"><small>' + (cm && cm.hm && cm.hm.lista ? 'Recebido (lista de pedidos)' : 'Recebido (tarefas RT)') + '</small><b>' + (M.rt == null ? '—' : nf(M.rt)) + '</b><span>bipado pelos auxiliares hoje</span></div>' +
      '<div class="fm-kpi"><small>XPT expedido hoje (TOs)</small><b>' + nf(xr.v) + '</b><span>' + esc(xr.txt) + '</span></div></div>' +
      poolKpis() +
      '<div style="overflow:auto"><table class="data-table"><thead><tr><th>Onda</th><th>Romaneio</th><th>Total nas carretas</th><th>Backlog</th><th>A trabalhar<br><small>carretas + backlog</small></th><th>Descarregado</th><th>Recebido<br><small>pela hora do bipe</small></th><th>Expedido</th><th>Excedente (XPT)</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Descarregado = pacotes das TOs já tiradas das carretas (ainda não bipados). Recebido = só o que os auxiliares bipam. XPT de ontem que saiu hoje (' + nf(xptHoje().ontem || 0) + ') e XPT de outros dias que continua no piso (' + nf(xptHoje().pisoAntes || 0) + ') não entram nessa conta.</div></div>';
  }
  /* O que está no piso não some na virada do dia (regra do Giovani, 25/12/2026): sem leitura hoje, vale a do último dia que teve, com a data na tela.
   * Um dia por vez, até 7 para trás, e só enquanto hoje não tem leitura: não abre o nó inteiro. pega(nó) devolve a leitura ou null; pronto(leitura, dia). */
  function ultimaLeitura(no, day, pega, pronto) {
    var db = fbdb(), n = 0; if (!db) return;
    (function volta() {
      if (++n > 7) return pronto(null, '');
      var dia = new Date(Date.parse(day + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
      db.ref('giaFm/' + no + '/' + dia).once('value').then(function (sn) { return pega(sn.val() || {}); }).catch(function () { return null; }).then(function (v) { if (v) pronto(v, dia); else volta(); });
    })();
  }
  function maisNova(o, vale) { var b = null; Object.keys(o).forEach(function (k) { var x = o[k]; if (x && vale(x) && (!b || Date.parse(x.at || 0) > Date.parse(b.at || 0))) b = x; }); return b; }
  var dataHora = function (iso) { var t = Date.parse(iso); return t ? new Date(t).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(', ', ' às ') : '—'; };
  /* pool do hub para quem mostra piso: a de hoje ou a última lida. semTo = XPT sem TO; na leitura de outro dia, sai dela o que já virou TO depois, para não contar o pacote duas vezes */
  function poolPiso() {
    poolBind(); var p = S.pool || S.poolAntes; if (!p) return null;
    var velha = !S.pool, t0 = (Date.parse(p.at) || 0) / 1000, virou = 0;
    if (velha) try { (D().merged().xpt || []).forEach(function (t) { if (t.c > t0) virou += t.q || 0; }); } catch (_) {}
    /* a lista de roteirizar traz também o que ainda vem do SoC. No piso só conta o que o SPX já marcou como recebido no hub (28/12/2026: 107 de 1.631) */
    var H = xptHub(p), hub = H ? H.n : null;
    return { p: p, velha: velha, quando: velha ? dataHora(p.at) : '', semTo: hub == null ? null : Math.max(0, hub - virou), virou: virou, porEst: H ? H.est : {}, caminho: hub == null ? null : Math.max(0, Number(p.xpt || 0) - hub) };
  }
  /* XPT da lista já recebido no hub = BRs de outra estação menos os não recebidos (giaFm/lmPoolBR/<dia>/{outrohub,naoRecebido}). Relê no máximo a cada 30 min; guarda só a contagem.
   * Lista cortada ou de outra leitura: null, e a tela mostra "—" */
  var XHUB = { at: '', lido: 0, busy: false, v: null };
  function xptHub(p) {
    if (!Number(p.xpt || 0)) return { n: 0, est: {} };
    if (p.xptHub != null) return { n: Number(p.xptHub) || 0, est: p.xptEst || {} };      // extensão 1.9.76 já manda a conta: não baixa as listas
    var db = fbdb(), dia = p.at ? new Date(Date.parse(p.at)).toLocaleDateString('en-CA', { timeZone: TZ }) : '';
    if (db && dia && !XHUB.busy && XHUB.at !== p.at && Date.now() - XHUB.lido > 30 * 60000) {
      XHUB.busy = true; XHUB.lido = Date.now();
      Promise.all(['outrohub', 'naoRecebido'].map(function (k) { return db.ref('giaFm/lmPoolBR/' + dia + '/' + k).once('value').then(function (s) { return s.val(); }); })).then(function (r) {
        var o = r[0], n = r[1]; XHUB.busy = false;
        if (!o || !n || o.cortado || n.cortado || o.at !== n.at) { XHUB.v = null; XHUB.lido = Date.now() - 28 * 60000; return; }      // a extensão está gravando ou a lista não coube: tenta em 2 min
        var fora = new Set(String(n.br || '').split(',').map(function (x) { return x.split('|')[0]; })), v = { n: 0, est: {}, dia: dia };
        String(o.br || '').split(',').forEach(function (x) { var a = x.split('|'); if (!a[0] || !/^XPT/i.test(a[1] || '') || fora.has(a[0])) return; v.n++; v.est[a[1]] = (v.est[a[1]] || 0) + 1; });
        XHUB.at = o.at; XHUB.v = v;
      }).catch(function () { XHUB.busy = false; });
    }
    return XHUB.v && XHUB.v.dia === dia ? XHUB.v : null;
  }
  /* ---------- romaneio × conferência das mesas ----------
   * Cada BR do romaneio, uma vez: achado (a rota foi conferida e ele não está entre faltantes nem retirados), faltou, ou rota ainda sem conferência lida.
   * É a leitura mais completa do backlog: o registro de bipes do recebimento lê BR por BR e perde o que sai antes de ser consultado.
   * Fonte: giaFm/lmAud/<dia>/r e giaFm/lmAudBR/<dia>, só com a Visão Geral ou o Descarregamento abertos, a cada 3 min (era 10; a extensão grava a cada 1 min). Sem permissão ou sem leitura: null. */
  var MZ = { day: '', at: 0, busy: false, r: null, b: null, k: null, v: null };
  function leMesa() {
    var db = fbdb(), day = new Date().toLocaleDateString('en-CA', { timeZone: TZ }); if (MZ.day !== day) MZ = { day: day, at: 0, busy: false, r: null, b: null, k: null, v: null };
    if (!db || !canSee() || MZ.busy || Date.now() - MZ.at < 180000) return;
    if (!['view-dashboard', 'view-descarga'].some(function (i) { var e = $(i); return e && e.classList.contains('active'); })) return;
    var M = MZ; M.busy = true; M.at = Date.now();
    Promise.all(['giaFm/lmAud/' + day + '/r', 'giaFm/lmAudBR/' + day].map(function (p) { return db.ref(p).once('value').then(function (s) { return s.val(); }); })).then(function (r) { M.busy = false; M.r = r[0]; M.b = r[1]; M.v = null; }).catch(function () { M.busy = false; });
  }
  function mesaDe(id) {
    leMesa(); if (!MZ.r) return null;
    var T = {}; try { T = (typeof giaDayInput === 'function' ? giaDayInput().turnos : global.GIA_INV_ROM().turnos) || {}; } catch (_) {}
    var ids = ['AM1', 'AM2', 'PM'], k = ids.map(function (i) { return (T[i] || {}).pacotes; });
    if (!MZ.v || !MZ.k || k.some(function (x, i) { return x !== MZ.k[i]; })) {
      var visto = new Set(), rep = global.GIA_ROM_REPETIDO || {}, fora = {}; MZ.k = k; MZ.v = {};
      Object.keys(MZ.b || {}).forEach(function (at) { var a = MZ.b[at] || {}, s = fora[at] = new Set(); [a.f, a.c, a.x].forEach(function (l) { String(l || '').split(',').forEach(function (x) { if (x) s.add(compact(x.split('|')[0])); }); }); });
      ids.forEach(function (i, n) {
        if (rep[i] || !k[n] || !k[n].length) return; var o = MZ.v[i] = { rot: { ok: 0, falta: 0, resto: 0 }, bk: { ok: 0, falta: 0, resto: 0 } };
        k[n].forEach(function (p) {
          var b = compact(p.spxTn); if (!b || visto.has(b)) return; visto.add(b);
          var at = compact(p.at), r = MZ.r[at], f = fora[at], q = !r || Number(r.s) !== 4 || !f ? 'resto' : f.has(b) ? 'falta' : 'ok';
          o.rot[q]++; if (/backlog/i.test(p.lhTrip || '')) o.bk[q]++;
        });
      });
    }
    var v = MZ.v[id]; return v && v.rot.ok + v.rot.falta ? v : null;
  }
  /* backlog da onda: a leitura mais completa das duas, nunca a soma delas (é o mesmo pacote visto duas vezes) */
  /* onda conferida nas mesas e sem backlog em rota: o bipe daquela hora é de outra onda ou de pacote sem rota, não conta nela */
  function bkMelhor(bip, mz) { var m = mz && mz.bk.ok + mz.bk.falta + mz.bk.resto ? mz.bk.ok : null; if (mz && m == null) return null; return m != null && m >= (bip || 0) ? { n: m, f: 'mesa' } : bip != null ? { n: bip, f: 'bipe' } : null; }
  function poolBind() {
    var db = fbdb(), day = S.day; if (!db || !day || S.poolDay === day) return; S.poolDay = day; S.pool = null;
    if (S.poolOff) { try { S.poolOff(); } catch (_) {} }
    var r = db.ref('giaFm/lmPool/' + day), sim = function () { return true; }, f = function (sn) {
      S.pool = maisNova(sn.val() || {}, sim);
      if (S.pool) S.poolAntes = null;
      else if (S.poolBusca !== day) { S.poolBusca = day; ultimaLeitura('lmPool', day, function (o) { return maisNova(o, sim); }, function (v) { if (S.poolDay === day && !S.pool) S.poolAntes = v; }); }
    };
    r.on('value', f, function () {}); S.poolOff = function () { r.off('value', f); };
  }
  function poolKpis() {
    var P = poolPiso(), p = P && P.p;
    if (!p) return '<div style="font-size:12px;color:var(--text-muted);margin:4px 0 8px">XPT previsto e OFF na pool: aguardando a 1ª leitura da pool pela extensão 1.9.40 (a cada 15 min).</div>';
    var xs = Object.keys(P.porEst).sort(function (a, b) { return P.porEst[b] - P.porEst[a]; }).map(function (k) { return esc(k.replace(/^XPT_MS_/, '')) + ' ' + nf(P.porEst[k]); }).join(' · ');
    var hora = P.velha ? dataHora(p.at) : new Date(Date.parse(p.at)).toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' });
    return (P.velha ? avisoPiso(P.quando) : '') + '<div class="fm-kpis" style="margin:0 0 8px">' +
      '<div class="fm-kpi warn"><small>XPT sem TO, já no hub</small><b>' + nf(P.semTo) + '</b><span>' + (xs || (P.semTo == null ? 'aguardando a lista de recebidos no hub' : 'nenhum XPT sem TO no hub')) + (P.caminho ? ' · mais ' + nf(P.caminho) + ' ainda não chegaram' : '') + (P.virou ? ' · ' + nf(P.virou) + ' já em TO depois dessa leitura' : '') + '</span></div>' +
      '<div class="fm-kpi"><small>OFF na pool (endereço comercial)</small><b>' + nf(p.off != null ? p.off : (p.endereco || {}).Office || 0) + '</b><span>BRs na aba Inventário › OFF</span></div>' +
      '<div class="fm-kpi"><small>Pool total</small><b>' + nf(p.total) + '</b><span>' + (P.velha ? 'lido em ' : 'leitura das ') + hora + (p.completo === false ? ' (parcial)' : '') + '</span></div></div>';
  }
  function avisoPiso(q) { return '<div style="font-size:12px;color:#fcd34d;margin:4px 0 6px">Ficou no piso, lido em ' + esc(q) + '. Hoje ainda não houve leitura; o número continua aqui até a próxima.</div>'; }
  function semRomaneio(M) {
    if (!M.sem.length) return '';
    var linhas = M.sem.map(function (i) { return '<tr><td><b>' + esc(i.v.n) + '</b><br><small style="color:var(--text-muted)">' + esc(ORIG(i.v)) + ' · SPX: ' + esc(spxOnda(i.v)) + '</small></td><td>' + esc(i.st) + '</td><td>' + dm(i.c.cheg) + '</td><td>' + nf(i.esp) + '</td><td>' + (i.pt != null ? nf(i.pt) : nf(i.ped) + ' <small>pend.</small>') + '</td></tr>'; }).join('');
    return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt"><span>No pátio sem romaneio · ' + M.sem.length + ' carreta(s) · ' + nf(M.semPed) + ' pedidos</span>' + chip('aguardando romaneio (provável próxima onda)', 'wait') + '</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>LH · origem</th><th>Situação</th><th>Chegou</th><th>TOs</th><th>Pedidos</th></tr></thead><tbody>' + linhas + '</tbody></table></div><div style="font-size:12px;color:var(--text-muted);margin-top:6px">Quando um romaneio novo trouxer essas LHs, elas passam sozinhas para a onda dele.</div></div>';
  }
  function diag(M) {
    var ks = {}, ex = null; M.m.trips.forEach(function (v) { if (v.oq) { Object.keys(v.oq).forEach(function (k) { ks[k] = 1; }); if (!ex) ex = v; } });
    var usado = ''; M.ondas.forEach(function (o) { o.lhs.forEach(function (i) { if (i.ptk) usado = i.ptk; }); });
    return '<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12px;color:var(--text-muted)">Como esses números são lidos (diagnóstico)</summary><div style="font-size:12px;color:var(--text-muted);line-height:1.7;padding:8px 0">Total de pedidos da LH: ' + (usado ? 'campo <b>' + esc(usado) + '</b> do SPX' : '<b style="color:#fcd34d">ainda não lido</b> (extensão 1.9.37 precisa estar no PC do LM)') + '. Recebido = total − pedidos pendentes (order_inbound_quantity). Campos de pedido vistos: ' + (Object.keys(ks).length ? esc(Object.keys(ks).join(', ')) : 'nenhum ainda') + (ex ? '<br>Exemplo ' + esc(ex.n.slice(-6)) + ': ' + esc(JSON.stringify(ex.oq)) : '') + '<br>Início da onda: lacre aberto (Unseal) da primeira LH, ou botão manual. A regra dos 100 BRs seguidos entra quando a leitura por BR existir. Fim: todas as LHs apuradas (ou "Finalizar recebimento").</div></details>';
  }

  /* ---------- Firebase: ondas/<dia>/<onda> ---------- */
  function bind(day) {
    var db = fbdb(); if (!db || !canSee() || S.day === day) return; S.day = day;
    if (S.unsub) { try { S.unsub(); } catch (_) {} }
    var ref = db.ref('giaFm/ondas/' + day), fn = function (sn) { S.fb = sn.val() || {}; };
    ref.on('value', fn, function () {}); S.unsub = function () { ref.off('value', fn); };
  }
  /* bipes vermelhos (backlog/já na AT) e verdes "atribuído" capturados pela extensão nos PCs do recebimento */
  function bindBip(day) {
    var db = fbdb(); if (!db || !canSee() || S.bipDay === day) return; S.bipDay = day; S.bip = null;
    if (S.bipOff) { try { S.bipOff(); } catch (_) {} }
    var ref = db.ref('giaLive/bipEvents/' + day), fn = function (sn) { S.bip = sn.val() || {}; };
    ref.on('value', fn, function () { S.bip = null; }); S.bipOff = function () { ref.off('value', fn); };
  }
  /* dois PCs lendo o mesmo romaneio: o que acabou de ligar começa a conferir do zero, e a leitura mais nova apagava os bipes já provados (30/12/2026: 914 virou 0).
   * Vale quem já conferiu mais BRs; empate, a mais nova. Romaneio diferente, a mais nova, como sempre foi */
  function bkVence(x, b) { var p = x.rom, q = b.rom, t = Date.parse(x.at || 0) > Date.parse(b.at || 0); return p && q && p.n === q.n && p.conf != null && q.conf != null && p.conf !== q.conf ? p.conf > q.conf : t; }
  function bindBk(day) {
    var db = fbdb(); if (!db || !canSee() || S.bkDay === day) return; S.bkDay = day; S.bk = null; S.bkLista = null; S.bkHoje = null;
    if (S.bkOff) { try { S.bkOff(); } catch (_) {} }
    var ref = db.ref('giaFm/lmBacklog/' + day), fn = function (sn) { var o = sn.val() || {}, b = null; S.bkLista = Object.keys(o).map(function (k) { return o[k]; }).filter(function (x) { return x && x.semLog && x.naVolta != null; }).sort(function (a, c) { return Date.parse(c.at || 0) - Date.parse(a.at || 0); })[0] || null; Object.keys(o).forEach(function (k) { var x = o[k]; if (x && (x.bipados != null) && (!b || bkVence(x, b))) b = x; }); S.bk = b;
      /* o que falta sair (BRs no hub em rotas pendentes) é piso: sem leitura hoje, fica a última. Os bipes são movimento do dia e zeram. */
      var temN = function (x) { return x.naVolta != null; }; S.bkHoje = maisNova(o, temN);
      if (S.bkHoje) S.bkAntes = null;
      else if (S.bkBusca !== day) { S.bkBusca = day; ultimaLeitura('lmBacklog', day, function (v) { return maisNova(v, temN); }, function (v) { if (S.bkDay === day && !S.bkHoje) S.bkAntes = v; }); } };
    ref.on('value', fn, function () {}); S.bkOff = function () { ref.off('value', fn); };
  }
  /* backlog que está no piso agora: { n, ats, at, velha, quando } ou null (nunca zero sem leitura) */
  function bkPiso() { var x = S.bkHoje || S.bkAntes; return x ? { n: x.noHub != null ? x.noHub : x.naVolta, ats: x.ats, at: Date.parse(x.at) || 0, velha: !S.bkHoje, quando: dataHora(x.at) } : null; }
  function bipStats() {
    var k = S.bk;
    if (k && k.bipados != null) return { n: k.bipados, naa: 0, ops: k.porOp || {}, horas: k.porHora || {}, ult: Date.parse(k.at || 0) || 0, spx: k };
    var ev = S.bip; if (ev == null || ((S.bkLista || (!S.bkHoje && S.bkAntes && S.bkAntes.semLog)) && !Object.keys(ev).length)) return null;      // sem acesso ao registro e sem bipe capturado: não há leitura, e não é zero
    var br = {}, aa = {}, ops = {}, horas = {}, ult = 0;
    Object.keys(ev).forEach(function (k) { var e = ev[k] || {}, b = e.br || k; var t = Date.parse(e.at || 0) || +String(k).split('_')[0] || 0;
      if (e.kind === 'AUTO_ADD') { aa[b] = 1; return; }
      if (e.kind !== 'RED_ALREADY_IN_AT' || br[b]) return; br[b] = t; if (t > ult) ult = t;
      var o = (e.ops || 'sem OPS') + (e.name ? ' · ' + e.name : ''); ops[o] = (ops[o] || 0) + 1;
      var hh = new Date(t).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit' }); horas[hh] = (horas[hh] || 0) + 1; });
    return { n: Object.keys(br).length, naa: Object.keys(aa).length, ops: ops, horas: horas, ult: ult };
  }
  /* conferência do backlog parada (aprovado pelo Giovani em 28/12/2026): leitura do SPX sem gravar há mais de 20 min com BR ainda na fila.
   * O número de bipados então é parcial: a tela diz desde quando e não o trata como total. */
  var BK_PARADO_MS = 20 * 60000;
  function bkParado(st) {
    var k = st && st.spx; if (!k || !k.at) return null;
    var t = Date.parse(k.at) || 0, fila = (k.naVolta || 0) - (k.conferidos || 0);
    return t && Date.now() - t > BK_PARADO_MS && fila > 0 ? { desde: t, conf: k.conferidos || 0, naVolta: k.naVolta || 0, volta: k.volta || 1 } : null;
  }
  function avisoBkParado(p) {
    if (!p) return '';
    var h = new Date(p.desde).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
    return '<div style="padding:8px 10px;border-radius:10px;margin:6px 0;background:rgba(245,158,11,.14);color:#fcd34d;font-size:12px;line-height:1.5">A conferência do backlog está parada desde ' + h + ' (volta ' + nf(p.volta) + ', ' + nf(p.conf) + ' de ' + nf(p.naVolta) + ' BRs conferidos). O número de bipados é só do que foi conferido até lá, não o total. Ela volta sozinha quando o PC do LM voltar a ler.</div>';
  }
  function backlogCard(M, st) {
    var prev = 0;
    try { C().overviewModel().waves.forEach(function (w) { (w.lhs || []).forEach(function (l) { if (/backlog/i.test(l.id)) prev += l.expected || 0; }); }); } catch (_) {}
    var head = '<div class="fm-glass" style="margin:12px 0"><div class="fm-gt"><span>Backlog — recebimento ao vivo (bipe vermelho)</span>' + chip('extensão nos PCs do recebimento', 'sync') + '</div>';
    var L = S.bkLista;
    /* login sem acesso ao registro de bipes: mostra o que ele vê (BRs nas rotas pendentes) e diz o que falta. Não é "bipado" e não troca o nome do cartão. */
    if (L && !(st && (st.spx || st.n || st.naa))) return head.replace('extensão nos PCs do recebimento', 'rotas pendentes no SPX') + '<div class="fm-kpis"><div class="fm-kpi"><small>Backlog bipado hoje</small><b>—</b><span>o login ligado ao SPX não tem acesso ao registro de bipes</span></div><div class="fm-kpi warn"><small>Pacotes no hub em rotas pendentes</small><b>' + nf(L.naVolta) + '</b><span>' + nf(L.ats) + ' rotas das últimas 48 h · lido às ' + new Date(L.at).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) + '</span></div></div></div>';
    var B = bkPiso();
    if (B && B.velha) head += avisoPiso(B.quando) + '<div class="fm-kpis"><div class="fm-kpi warn"><small>Pacotes no hub em rotas pendentes</small><b>' + nf(B.n) + '</b><span>' + (B.ats ? nf(B.ats) + ' rotas · ' : '') + 'lido em ' + esc(B.quando) + '</span></div></div>';
    if (st == null) return head + '<div style="font-size:13px;color:var(--text-muted)">Carregando…</div></div>';
    var ops = st.ops, horas = st.horas, ult = st.ult;
    if (st.spx) {
      var k = st.spx, hs = Object.keys(horas).sort(), mx = Math.max.apply(null, hs.map(function (h) { return horas[h]; }).concat([1])), tp = Object.keys(ops).sort(function (a, b) { return ops[b] - ops[a]; }).slice(0, 10);
      var hora = function (iso) { return iso ? new Date(iso).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
      var pctC = k.naVolta ? k.conferidos / k.naVolta * 100 : null;
      var prevDash = 0, temDash = false; M.ondas.forEach(function (o) { if (!o.loaded) return; var d = dashDe(M, o.id); if (d && d.backlog != null) { prevDash += d.backlog; temDash = true; } });
      var prevD = temDash ? prevDash : prev, fontePrev = temDash ? 'dashboard do romaneio' : 'linhas BACKLOG do romaneio';
      return head.replace('extensão nos PCs do recebimento', 'conferência no SPX · ' + (k.ok === false ? 'erro' : 'volta ' + (k.volta || 1))) + avisoBkParado(bkParado(st)) +
        (k.ok === false ? '<div style="font-size:12px;color:#fca5a5;margin-bottom:6px">Última tentativa com erro: ' + esc(k.msg || '') + ' (mantidos os números já conferidos)</div>' : '') +
        '<div class="fm-kpis">' +
        '<div class="fm-kpi ok"><small>Backlog bipado hoje</small><b>' + nf(k.bipados) + '</b><span>de ' + (prevD ? nf(prevD) + ' de backlog previsto (' + fontePrev + ') · ' + pctT(k.bipados / prevD * 100) : '—') + '</span></div>' +
        '<div class="fm-kpi warn"><small>Backlog ainda a bipar</small><b>' + (prevD ? '≈ ' + nf(Math.max(0, prevD - k.bipados)) : '—') + '</b><span>previsto − bipado</span></div>' +
        '<div class="fm-kpi"><small>Conferência desta volta</small><b>' + pctT(pctC) + '</b><span>' + nf(k.conferidos) + ' de ' + nf(k.naVolta) + ' BRs em ATs pendentes no SPX (lista maior que o backlog: inclui o que ficou de outros dias) · atualizado ' + hora(k.at) + (k.ultimaVoltaMin ? ' · última volta levou ' + dur(k.ultimaVoltaMin * 60) : '') + '</span></div></div>' + bar(pctC, '#38bdf8') +
        (hs.length ? '<div style="display:flex;gap:4px;align-items:flex-end;height:70px;margin:10px 0 4px">' + hs.map(function (h) { return '<div title="' + esc(h) + 'h: ' + horas[h] + '" style="flex:1;min-width:14px;background:#22d3c5;border-radius:4px 4px 0 0;height:' + Math.max(4, horas[h] / mx * 66) + 'px"></div>'; }).join('') + '</div><div style="display:flex;gap:4px;font-size:11px;color:var(--text-muted)">' + hs.map(function (h) { return '<span style="flex:1;min-width:14px;text-align:center">' + esc(h) + 'h</span>'; }).join('') + '</div>' : '') +
        (tp.length ? '<div style="overflow:auto;margin-top:8px"><table class="data-table"><thead><tr><th>Operador</th><th>Backlog bipado</th></tr></thead><tbody>' + tp.map(function (o) { return '<tr><td>' + esc(o.replace(/^_(ops\d+)_/i, '[$1] ')) + '</td><td>' + nf(ops[o]) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Não é ao vivo: a extensão (1 PC do LM) confere BR por BR no SPX o registro do bipe vermelho ("A ordem já está na AT" / "já recebido"). O gráfico usa a hora real do bipe. BR já bipado sai da fila, então cada volta fica mais rápida.</div></div>';
    }
    var n = st.n, naa = st.naa;
    if (!n && !naa) return head + '<div style="font-size:14px">Nenhum bipe vermelho capturado hoje' + (prev ? ' · backlog previsto no romaneio: <b>' + nf(prev) + '</b>' : '') + '.</div><div style="font-size:12px;color:var(--text-muted);margin-top:4px">O SPX não soma o backlog na produção (o pacote já está numa AT), por isso ele não aparece nas tarefas RT. A contagem vem da extensão G.ia nos PCs do recebimento, com a tela Recebimento aberta: cada bipe vermelho "A ordem já está na AT" vira um BR de backlog recebido.</div></div>';
    var hoje = Object.keys(horas).sort(), max = Math.max.apply(null, hoje.map(function (h) { return horas[h]; }).concat([1]));
    var topo = Object.keys(ops).sort(function (a, b) { return ops[b] - ops[a]; }).slice(0, 10);
    return head + '<div class="fm-kpis">' +
      '<div class="fm-kpi ok"><small>Backlog bipado hoje (BRs únicos)</small><b>' + nf(n) + '</b><span>' + (prev ? 'de ' + nf(prev) + ' previstos no romaneio (' + pctT(n / prev * 100) + ')' : 'sem previsão de backlog no romaneio') + '</span></div>' +
      '<div class="fm-kpi"><small>Ritmo da última hora</small><b>' + nf(horas[hoje[hoje.length - 1]] || 0) + '</b><span>BRs às ' + esc(hoje[hoje.length - 1] || '—') + 'h · último bipe ' + (ult ? new Date(ult).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—') + '</span></div>' +
      '<div class="fm-kpi warn"><small>Verde "atribuído" (auto-add)</small><b>' + nf(naa) + '</b><span>indicador; não entra na produção</span></div></div>' +
      '<div style="display:flex;gap:4px;align-items:flex-end;height:70px;margin:10px 0 4px">' + hoje.map(function (h) { return '<div title="' + esc(h) + 'h: ' + horas[h] + '" style="flex:1;min-width:14px;background:#22d3c5;border-radius:4px 4px 0 0;height:' + Math.max(4, horas[h] / max * 66) + 'px"></div>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:4px;font-size:11px;color:var(--text-muted)">' + hoje.map(function (h) { return '<span style="flex:1;min-width:14px;text-align:center">' + esc(h) + '</span>'; }).join('') + '</div>' +
      '<div style="overflow:auto;margin-top:8px"><table class="data-table"><thead><tr><th>Operador</th><th>Backlog bipado</th></tr></thead><tbody>' + topo.map(function (o) { return '<tr><td>' + esc(o) + '</td><td>' + nf(ops[o]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Conta cada BR uma vez no dia (bipe repetido do mesmo BR não soma). Vem só dos PCs com a extensão G.ia aberta na tela Recebimento.</div></div>';
  }
  function persistir(M) {
    var db = fbdb(); if (!db || !canSee() || isMesa() || outroHub()) return; var agora = Date.now();
    M.ondas.forEach(function (o) {
      if (!o.loaded || o.rec == null || romDeFora(o.id)) return;
      if (agora - (S.wrote[o.id] || 0) < 120000) return; S.wrote[o.id] = agora;
      var rem = S.fb[o.id] || {}, d = { previstoRomaneio: o.romaneio, pedidosSPX: o.pedSPX, recebido: o.rec, excedente: excOnda(M, o), excedenteLinhas: o.exc, ritmoPorHora: o.ritmo || 0, at: Math.floor(agora / 1000), am: (S.samples[o.id] || []).slice(-30) };
      if (o.inicio && !(rem.inicio && rem.inicio.regra === 'manual')) d.inicio = { hora: o.inicio.hora, regra: o.inicio.regra, lh: o.inicio.lh || '', ops: o.inicio.ops || '', nome: o.inicio.nome || '' };
      if (o.fim && o.fim.hora) d.fim = o.fim;
      try { db.ref('giaFm/ondas/' + M.day + '/' + o.id).update(d); } catch (_) {}
    });
  }
  function iniciar(id) {
    if (!canManual() || outroHub()) return; var db = fbdb(), u = curUser(); if (!db) return;
    if (!global.confirm('Marcar o início da onda ' + id + ' agora? Fica registrado no log (quem e hora).')) return;
    var agora = Math.floor(Date.now() / 1000), d = { hora: agora, regra: 'manual', lh: '', ops: String((u && (u.username || u.name)) || ''), nome: String((u && (u.name || u.username)) || '') };
    db.ref('giaFm/ondas/' + (diaRom()) + '/' + id + '/inicio').set(d);
    db.ref('giaFm/ondas/' + (diaRom()) + '/' + id + '/log/' + agora).set({ acao: 'iniciar', quem: d.nome, hora: agora });
    render();
  }

  /* ---------- montagem no topo da Visão Geral ---------- */
  function inject() {
    var view = $('view-dashboard'); if (!view) return;
    if (!canSee()) return;
    try { if (D()) bind(diaRom()); bindBip(new Date().toLocaleDateString('en-CA', { timeZone: TZ })); bindBk(new Date().toLocaleDateString('en-CA', { timeZone: TZ })); } catch (_) {}
  }
  /* números dos cards AM1/AM2/PM: backlog e roteirizados da dashboard do romaneio + recebido pela hora do bipe */
  /* Meta fixa da onda = o romaneio (regra do Giovani, 28/12/2026): começa com os 40 mil e o feito sobe até eles, contando a mesma coisa dos dois lados.
   * Feito = roteirizados das carretas já recebidos + backlog do romaneio já lido. O XPT fica de fora dos dois. Carreta ainda descarregando entra na proporção do que já desceu (≈).
   * lendo = parte do backlog ainda sem leitura: não é falta, e a tela precisa dizer isso.
   * falta (mesas) ou sem (conferido no SPX e sem bipe): sempre da mesma leitura que deu o feito, senão a soma não fecha (29/12/2026: faltavam 238 e a tela dizia 623). */
  function feitoDe(o, bm, mz, ro, bip) {
    if (o.rec == null || bip == null) return null;
    var est = false, car = (o.sobra || 0), tudo = car;
    o.lhs.forEach(function (i) { tudo += i.prev || 0; if (i.apur) car += i.prev || 0; else if (i.rec > 0 && i.pt > 0) { car += (i.prev || 0) * i.rec / i.pt; est = true; } });
    var desc = car; if (bip < o.rec) { car = car * bip / o.rec; est = true; }      // descarregado não é recebido: só vale o que já teve bipe (≈, porque o bipe traz o XPT junto)
    var rot = mz ? mz.bk.ok + mz.bk.falta + mz.bk.resto : o.backlogRom || 0, bk = bm ? Math.min(bm.n, rot) : 0;      // bipe de backlog que não entrou em rota não é feito desta meta (PM de 28/12: 6 bipes, 0 no romaneio)
    return { n: Math.round(car + bk), car: Math.round(car), desc: Math.round(desc), carMeta: tudo, bk: bk, bkMeta: rot, est: est, falta: mz && bm && bm.f === 'mesa' ? mz.bk.falta : null, sem: ro && bm && bm.f === 'bipe' ? Math.max(0, (ro.conf || 0) - bk) : null, lendo: !rot ? 0 : mz && bm && bm.f === 'mesa' ? mz.bk.resto : ro ? Math.max(0, ro.n - (ro.conf || 0)) : Math.max(0, rot - bk) };
  }
  /* extensão 1.9.75: rom = { n, bip, conf } das linhas BACKLOG do romaneio, BR por BR (a lista não encolhe quando o pacote sai). Vem num total só:
   * usa quando uma única onda carregada tem backlog; com mais de uma, segue a divisão pela hora do bipe */
  function bkRom(M, bk, o) {
    var r = bk && bk.spx && bk.spx.rom, po = r && r.o && r.o[o.id]; if (po && po.n > 0 && po.bip != null) return po;      // extensão 1.9.76: por onda
    var com = M.ondas.filter(function (x) { return x.loaded && x.backlogRom > 0; });
    return r && r.n > 0 && r.bip != null && com.length === 1 && com[0] === o ? r : null;
  }
  /* Recebido = bipe de chegada, nunca a carreta só descarregada (30/12/2026: duas carretas descarregadas, 14.104 na tela e 6.299 bipados).
   * Cada onda fica com o bipe dela até o total das carretas dela; o que passar cobre outra onda que esteja com menos (carreta do PM bipada antes das 6h).
   * Sem leitura do bipe no dia: null, e a tela mostra "—". */
  function bipados(M, cm, jan) {
    var l = M.ondas.filter(function (o) { return o.loaded; }).map(function (o) { return { id: o.id, rec: o.rec, rt: rtOnda(cm && cm.recv ? cm.recv[o.id] : null, jan[o.id]) }; }), out = {}, sobra = 0;
    var leu = l.some(function (x) { return x.rt != null; });
    l.forEach(function (x) { if (x.rec == null) return; out[x.id] = x.rec === 0 ? 0 : leu ? Math.min(x.rec, x.rt || 0) : null; sobra += Math.max(0, (x.rt || 0) - x.rec); });
    if (leu) l.forEach(function (x) { if (x.rec == null) return; var q = Math.min(sobra, x.rec - out[x.id]); out[x.id] += q; sobra -= q; });
    return out;
  }
  function cards(cm) {
    var M = S.last || model(), out = {}; if (!M) return out;
    try { bindDash(M.day); } catch (_) {}
    var bk = bipStats(), jan = janelas(M, cm, bk), bip = bipados(M, cm, jan);
    M.ondas.forEach(function (o) {
      if (!o.loaded) return;
      var d = dashDe(M, o.id) || {}, rv = cm && cm.recv ? cm.recv[o.id] : null, jw = jan[o.id];
      var rt = rtOnda(rv, jw), ro = bkRom(M, bk, o), b = ro ? ro.bip : jw && jw.bk != null ? jw.bk : null, mz = mesaDe(o.id);
      out[o.id] = { roteirizado: d.roteirizado != null ? d.roteirizado : (o.romaneio || null), rotArq: d.roteirizado != null, dashDe: dashTrocada(M, o.id),
        disponivel: d.disponivel != null ? d.disponivel : null, lh: d.lh != null ? d.lh : (o.romaneio ? Math.max(0, o.romaneio - (o.backlogRom || 0)) : null), lhArq: d.lh != null, rt: rt, bk: b,
        bipDesde: o.id === 'PM' && isFinite(bipIni(M, cm, o)) ? bipIni(M, cm, o) : null, amanha: jw ? jw.amanha : 0, fim: o.finalizado, comecou: rt != null || b != null, conf: bk && bk.spx && bk.spx.naVolta ? bk.spx.conferidos / bk.spx.naVolta * 100 : null,
        backlog: d.backlog != null ? d.backlog : (o.backlogRom || null), bkArq: d.backlog != null,
        recebido: o.rec != null ? bip[o.id] : null, descarregado: o.rec != null ? Math.round(o.rec) : null, carretas: o.pedSPX != null ? o.pedSPX : null, bkParado: bkParado(bk),
        carrOk: o.pedSPX != null && !o.parcial && o.lhs.every(function (i) { return i.pt != null; }), sobra: o.sobra || 0, nLh: o.lhs.length + o.faltaLeitura.length, okLh: o.lhs.filter(function (i) { return i.apur; }).length, mesa: mz, bkM: bkMelhor(b, mz), bkRom: ro, feito: feitoDe(o, bkMelhor(b, mz), mz, ro, bip[o.id]) };                       // só o que veio nas carretas (backlog bipado NÃO entra: o romaneio já o inclui)
    });
    return out;
  }
  function recvOnda(id) { var M = S.last; if (!M) return null; for (var i = 0; i < M.ondas.length; i++) { var o = M.ondas[i]; if (o.id === id) return o.rec == null ? null : { value: o.rec, est: o.est, parcial: o.parcial, lhs: o.lhs }; } return null; }
  setInterval(function () { try { if (D() && C() && typeof C().overviewModel === 'function') { bindTotais(); S.last = model(); } } catch (_) {} }, 5000);
  function depressa() { if (typeof global.openView !== 'function' || global.openView.__ond) return; var p0 = global.openView, w = function () { var r = p0.apply(this, arguments); try { if (canSee()) render(); } catch (_) {} return r; }; w.__ond = true; Object.keys(p0).forEach(function (k) { w[k] = p0[k]; }); global.openView = w; }
  setTimeout(depressa, 4000);
  setInterval(function () { try { inject(); var v = ['view-dashboard', 'view-descarga', 'view-xpt', 'view-inventario', 'view-romaneio'].some(function (i) { var e = $(i); return e && e.classList.contains('active'); }); if (v && D() && C() && typeof C().overviewModel === 'function') render(); } catch (e) { console.warn('[GIA-ONDAS]', e); } }, 5000);
  setTimeout(function () { try { inject(); } catch (_) {} }, 3000);

  global.GIA_ONDAS = { lhKey: compact, rotuloExc: function (o, M) { return excRotulo(o, dashDe(M, o.id)); }, pacotesDe: pacotesDe, bipStats: bipStats, bindPool: poolBind, poolPiso: poolPiso, bkPiso: bkPiso, mesaAt: function () { return MZ.at; }, cards: cards, salvarDashManual: salvarDashManual, gravarDash: gravarDash, recvOnda: recvOnda, xptHoje: xptHoje, xptModelo: xptModelo, model: model, render: render, iniciar: iniciar, tog: function (id, o) { S.ui.open[id] = !!o; }, ptot: ptot, state: S, xptPrevisto: function () { var M = S.last; if (!M || M.rt == null) return null; var rom = M.ondas.reduce(function (t, o) { return t + (o.recRom || 0); }, 0); return Math.max(0, M.rt - rom); }, xptReal: xptReal };

})(typeof window !== 'undefined' ? window : globalThis);
