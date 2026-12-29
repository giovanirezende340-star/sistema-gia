/* G.ia — Reporte de turno do Inventário (LM): números do SPX travados + respostas da pessoa, e a imagem para o grupo.
 * Módulo separado: o gia-inventario.js apenas chama GIA_INV_TURNO.html(). Lê, só com a sub-aba aberta:
 *   giaFm/lmPiso/<dia>/<pc>           contagens do piso (extensão 1.9.52 ou mais nova): Total backlog
 *   giaFm/lmTurno/<dia>/<pc>          TOs para o SoC, Mobile, XPT, rota errada e não bipados (extensão 1.9.56)
 *   giaFm/lmTurnoReporte/<dia>/<turno> o reporte gravado
 *   giaFm/lmPend/tratDias/<dia> ou tratDia   quem tratou no dia, por OPS e nome (extensão 1.9.78; por dia na 1.9.80)
 *   giaFm/lmPend/{trat, tickets, ultima}, lmNoPiso/est   o que ficou em aberto. É a leitura de agora: só entra no reporte de hoje
 *   giaFm/lmAud/<dia>/r              rotas do dia: removidos, faltantes, incorretos e faltantes do Mobile · giaFm/lmPend/onhold   endereço errado
 * Botão "Puxar dados agora" (pedido do Giovani, 29/12/2026): GIA_VARR.pede('rep'); a extensão 1.9.82 relê no SPX só o que este reporte usa e responde em giaFm/lmPend/confMod/rep.
 * Única gravação: giaFm/lmTurnoReporte/<dia>/<turno>, quando a pessoa toca em Gravar, com quem gravou e a hora do servidor.
 * Cartão que nunca teve leitura fica escondido, na tela e na imagem, e aparece sozinho na primeira leitura válida (guardado neste aparelho).
 * NÚMEROS DE PISO (backlog, XPT, Mobile, rota errada, não bipados): valem os da última contagem terminada até o dia escolhido, com a data dela.
 *   Nunca somam contagens de dias diferentes. NÚMEROS DO DIA (TOs e descarte): só o que fechou no dia escolhido; zero lido é zero.
 * Ninguém digita número: depois disso, o que não foi lido sai "—". Pergunta sem resposta sai "Sem resposta", nunca "Sim". */
(function (global) {
  'use strict';
  if (global.GIA_INV_TURNO) return;
  var TZ = 'America/Campo_Grande', D = 86400000, doc = global.document, redesenha = function () {};
  var S = { dia: '', turno: '', at: 0, busy: false, lido: false, erro: '', num: null, rep: {}, rasc: {}, st: '', conflito: null, confirma: false };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var db = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var eu = function () { try { return typeof currentUser !== 'undefined' && currentUser || {}; } catch (_) { return {}; } };
  var nomeMeu = function () { var u = eu(); return String(u.name || u.id || '').slice(0, 60); };
  var dia = function (ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); };
  var dbr = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—'; };
  var ms = function (v) { return typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : Date.parse(v || 0) || 0; };
  var hora = function (v) { var t = ms(v); return t ? new Date(t).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var quando = function (v) { var t = ms(v); return t ? dbr(dia(t)).slice(0, 5) + ' às ' + hora(t) : '—'; };

  var PERG = [['eha', 'Endereço errado (EHA) tratado?'], ['avarias', 'Avarias pendentes lançadas?'], ['backlog', 'Backlog tratado física e sistemicamente?'], ['pool', 'Avarias e perdidos retirados do Pool?']];
  var END = [161, 171];      /* motivos do on hold do SPX que são endereço errado ou incompleto, os mesmos da varredura */
  var CAMPO = { passa: 60, recebe: 80, pend: 300 };
  var CID = [['aquidauana', 'Aquidauana'], ['anastacio', 'Anastácio'], ['miranda', 'Miranda'], ['bodoquena', 'Bodoquena']];
  var XPT = { AQD: 'Aquidauana', COX: 'Coxim', CSR: 'Costa Rica', SGO: 'São Gabriel', RDR: 'Ribas do Rio Pardo' };

  /* ---------- números: sempre da leitura mais nova que traz o campo ---------- */
  function recente(l, campo) { var b = null; l.forEach(function (o) { Object.keys(o || {}).forEach(function (k) { var v = o[k], t = v && v[campo] && ms(!Array.isArray(v[campo]) && v[campo].at || v.at); if (t && (!b || t > b.t)) b = { t: t, v: v[campo] }; }); }); return b; }
  /* contagens que valem no dia d: as terminadas no dia mais novo que tem contagem, até d */
  function contagens(d, pisos) {
    var c = recente(pisos, 'contagens'), l = c ? [].concat(c.v).filter(function (x) { return x && x.dia && x.dia <= d && x.st === 5 && x.bkl != null; }) : [], u = l.map(function (x) { return x.dia; }).sort().pop() || '';
    return { dia: u, at: c && c.t, l: l.filter(function (x) { return x.dia === u; }).sort(function (a, b) { return (a.fim || 0) - (b.fim || 0); }) };
  }
  /* turno = leitura do dia d (TOs); turnoCont = leitura do dia da contagem que vale (é a mesma quando houve contagem em d) */
  function monta(d, pisos, turno, turnoCont) {
    var c = contagens(d, pisos), l = c.l, n = { dia: d }, tos = recente([turno], 'tos'), p = recente([!c.dia || c.dia === d ? turno : turnoCont], 'piso'), hub = recente([turno], 'hub');
    /* regra do Giovani (28/12/2026): um BR conta uma vez. Duas contagens no mesmo dia bipam quase o mesmo piso, e só temos o total de cada uma,
     * então vale a última que terminou, nunca a soma. As outras aparecem no detalhe. */
    if (l.length) { n.bkl = l[l.length - 1].bkl; n.partes = l.map(function (x) { return nf(x.bkl); }).join(' e '); n.cont = l.length; n.bklAt = c.at; n.contDia = c.dia; n.contFim = l.map(function (x) { return x.fim || 0; }); }
    if (tos) { n.tos = tos.v.n; n.pac = tos.v.pac; n.desc = tos.v.desc; n.tosL = [].concat(tos.v.lista || []).filter(Boolean).slice(0, 12).map(function (x) { return [x.q, x.d ? 1 : 0, x.t]; }); n.tosAt = tos.t; }
    if (p) { ['mobN', 'xptN', 'rota', 'falta', 'semId', 'mobDev'].forEach(function (k) { n[k] = p.v[k] == null ? null : p.v[k]; }); n.mob = p.v.mob || {}; n.xpt = p.v.xpt || {}; n.pisoCont = p.v.contagens; n.pisoAt = p.t; if (!p.v.xptOk) { n.xptN = null; n.xpt = {}; } }      /* até a 1.9.64 o XPT saía 0 sem ter sido lido */
    if (hub && hub.v.n != null) { n.hub = hub.v.n; n.hubAt = hub.t; }
    var ult = c.dia && c.dia < d ? c.dia : '';      /* dia sem contagem: qual foi a última */
    var err = null; Object.keys(turno || {}).forEach(function (k) { var v = turno[k]; if (v && v.erroAt && ms(v.erroAt) > (tos ? tos.t : 0) && (!err || v.erroAt > err.erroAt)) err = v; });
    return { n: JSON.parse(JSON.stringify(n)), ult: ult, erro: err ? { at: err.erroAt, msg: String(err.msg || 'erro') } : null };
  }
  /* pedido do Giovani (29/12/2026): o fechamento leva o que ficou em aberto e quem tratou. x = [quem do dia, quem mais novo, trat, tickets, varredura, rotas no piso] */
  function fecha(n, d, hoje, x) {
    var q = x[0] && x[0].pes != null ? x[0] : x[1] && x[1].dia === d ? x[1] : null, f = {};
    if (q) { f.quem = String(q.pes || '').split(',').filter(Boolean).slice(0, 30).map(function (l) { var a = l.split('|'); return [a[0], a[1] || '', Number(a[4]) || 0, Number(a[2]) || 0, Number(a[3]) || 0, Number(a[6]) || 0]; }); f.quemN = q.n || 0; f.quemAt = ms(q.at); if (q.fora) f.quemFora = q.fora; }
    if (d === hoje) {
      if (x[2] && x[2].n != null) { f.trat = x[2].n; f.tratAt = ms(x[2].at); f.tratT = x[2].tipos || {}; }
      if (x[3] && x[3].dia === d && x[3].tot != null) { f.ava = x[3].tot; f.avaAt = ms(x[3].at); }
      var oh = x[6] && x[6].mot; if (oh && dia(ms(x[6].at)) === d) { f.end = END.reduce(function (t, k) { return t + (oh[k] || 0); }, 0); f.endAt = ms(x[6].at); }
      if (x[3] && x[3].ab != null) { f.tk = x[3].ab; f.tkN = x[3].dia === d ? x[3].n : null; f.tkAt = ms(x[3].at); }
      var U = x[4], P = U && U.sit; if (P && P.v != null) { f.volta = P.v; f.voltaAt = ms(U.at); }
      /* da contagem anterior, quem ainda está aqui: os que a varredura achou no hub menos os que a contagem não tinha bipado (nb), por situação */
      if (P && U.nb && U.cont && n.contDia && U.cont.dia === n.contDia && dia(ms(U.at)) === d) { f.sobra = ['h', 'r', 't'].reduce(function (t, k) { return t + (P[k] || 0) - (U.nb[k] || 0); }, 0); f.sobraAt = ms(U.at); }
      if (x[5] && x[5].pac != null) { f.piso = x[5].pac; f.pisoR = x[5].rotas; f.pisoRAt = ms(x[5].at); }
      /* no hub agora = recebido sem rota + em rota que não saiu + XPT em TO que não saiu. São situações diferentes do SPX: cada BR está numa só. Leituras com mais de 30 min entre si não se juntam */
      if (n.hub != null && f.piso != null && x[5].xpt != null && dia(f.pisoRAt) === d && Math.abs(ms(n.hubAt) - f.pisoRAt) <= 1800000) { f.agora = n.hub + f.piso + x[5].xpt; f.agoraP = [n.hub, f.piso, x[5].xpt]; f.agoraAt = Math.min(ms(n.hubAt), f.pisoRAt); }
    }
    rotas(f, x[7], x[8]);
    return Object.assign(n, JSON.parse(JSON.stringify(f)));
  }
  /* rotas conferidas do dia. Faltante que voltou para a mesma rota depois do fechamento (vo) não conta, como no aviso da Auditoria */
  function rotas(f, R, est) {
    var l = Object.keys(R || {}).map(function (k) { return R[k] || {}; }).filter(function (r) { return r.s === 4; }); if (!l.length) return;
    var so = function (L, g) { return L.reduce(function (t, r) { return t + (Number(g(r)) || 0); }, 0); }, falta = function (r) { return Math.max(0, (Number(r.m) || 0) - (Number(r.vo) || 0)); };
    var liso = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); };
    var mb = CID.map(function (c) { return [c[1], l.filter(function (r) { return liso(r.c) === c[0]; })]; }).filter(function (c) { return c[1].length; });
    f.rotN = l.length; f.nc = so(l, function (r) { return r.nc; }); f.ou = so(l, function (r) { return r.ou; }); f.rem = f.nc + f.ou; f.fal = so(l, falta); f.inc = so(l, function (r) { return r.x; });
    if (mb.length) { f.mbF = so(mb, function (c) { return so(c[1], falta); }); f.mbC = mb.map(function (c) { return [c[0], so(c[1], falta)]; }); }
    f.rotAt = ms(est && est.at) || Math.max.apply(null, l.map(function (r) { return (Number(r.t1) || 0) * 1000; }));
  }
  /* último dia com reporte gravado antes de d (até 5 dias atrás): de lá vêm as pendências que ficaram */
  function antes(le, d, n) { var x = dia(Date.parse(d + 'T12:00:00-04:00') - n * D); return le('giaFm/lmTurnoReporte/' + x).then(function (v) { return v ? { dia: x, r: v } : n >= 5 ? null : antes(le, d, n + 1); }); }
  function ficou() {
    var ts = ['T1', 'T2', 'T3'], i = ts.indexOf(S.turno), a = ts.slice(0, Math.max(0, i)).filter(function (t) { return S.rep[t]; }).pop(), v = a ? { dia: S.dia, t: a, x: S.rep[a] } : null;
    if (!v && S.antes) { a = ts.filter(function (t) { return S.antes.r[t]; }).pop(); if (a) v = { dia: S.antes.dia, t: a, x: S.antes.r[a] }; }
    var p = v && String(v.x.pend || '').trim(); return p && !/^nenhuma?\.?$/i.test(p) ? { p: p, de: dbr(v.dia).slice(0, 5) + ', ' + v.t } : null;
  }
  function carrega() {
    var d = db(), hoje = dia(Date.now()); if (!S.dia) S.dia = hoje;
    if (!d || S.busy || Date.now() - S.at < 120000) return;
    S.busy = true; var alvo = S.dia, le = function (p) { return d.ref(p).once('value').then(function (s) { return s.val(); }); };
    var seg = dia(Date.parse(alvo + 'T12:00:00-04:00') + D);      /* a leitura do dia seguinte ainda traz as contagens deste dia */
    Promise.all([le('giaFm/lmPiso/' + alvo), alvo < hoje ? le('giaFm/lmPiso/' + seg) : null, le('giaFm/lmTurno/' + alvo), le('giaFm/lmTurnoReporte/' + alvo), antes(le, alvo, 1),
      Promise.all(['lmPend/tratDias/' + alvo, 'lmPend/tratDia', 'lmPend/trat', 'lmPend/tickets', 'lmPend/ultima', 'lmNoPiso/est', 'lmPend/onhold', 'lmAud/' + alvo + '/r', 'lmAud/' + alvo + '/est'].map(function (c, i) { return i > 1 && i < 7 && alvo !== hoje ? null : le('giaFm/' + c).catch(function () { return null; }); }))]).then(function (r) {
      var u = contagens(alvo, [r[0], r[1]]).dia; return u && u < alvo ? le('giaFm/lmTurno/' + u).then(function (v) { return r.concat([v]); }) : r.concat([null]);
    }).then(function (r) {
      S.busy = false; if (alvo !== S.dia) { S.at = 0; carrega(); return; }
      var m = monta(alvo, [r[0], r[1]], r[2], r[6]); fecha(m.n, alvo, hoje, r[5]); S.ver = String(r[5][5] && r[5][5].ver || S.ver || ''); S.antes = r[4]; S.num = m.n; S.ult = m.ult; S.falha = m.erro; S.rep = r[3] || {}; S.erro = ''; S.lido = true; S.at = Date.now(); redesenha();
    }).catch(function (e) { S.busy = false; S.at = Date.now() - 90000; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'O banco recusou esta leitura. Toque em Sair e entre de novo com a sua senha; se continuar, avise o administrador.' : 'Sem conexão com o banco. Tentando de novo.'; redesenha(); });
  }

  /* ---------- rascunho: fica neste aparelho até gravar, por pessoa, dia e turno ---------- */
  var CHAVE = 'giaTurnoRasc', chave = function () { return String(eu().id || 'x') + '|' + S.dia + '|' + S.turno; };
  try { S.rasc = JSON.parse(global.localStorage.getItem(CHAVE) || '{}') || {}; } catch (_) { S.rasc = {}; }
  function guarda() { try { var lim = dia(Date.now() - 2 * D); Object.keys(S.rasc).forEach(function (k) { if (k.split('|')[1] < lim) delete S.rasc[k]; }); global.localStorage.setItem(CHAVE, JSON.stringify(S.rasc)); } catch (_) {} }
  var gravado = function () { return S.turno ? S.rep[S.turno] || null : null; };
  var resp = function (x) { return { passa: x && x.passa || '', recebe: x && x.recebe || '', pend: x && x.pend || '', resp: Object.assign({}, x && x.resp) }; };
  function ficha() { var r = S.rasc[chave()], g = gravado(); return r || (g ? resp(g) : Object.assign(resp(null), { passa: nomeMeu() })); }
  function muda(f) { var k = chave(), g = gravado(), r = S.rasc[k]; if (!r) { r = S.rasc[k] = ficha(); r.base = g ? g.at : 0; } f(r); S.st = ''; S.conflito = null; guarda(); }
  /* reporte já gravado mostra os números da hora em que foi gravado; a leitura nova só entra se a pessoa pedir */
  function numeros() { var g = gravado(), r = S.rasc[chave()]; return g && g.num && !(r && r.novo) ? g.num : S.num || {}; }
  var CONTA = ['bkl', 'tos', 'pac', 'desc', 'mobN', 'xptN', 'rota', 'falta', 'agora', 'sobra', 'trat', 'tk', 'volta', 'quemN', 'hub', 'ava', 'end', 'rem', 'fal', 'inc', 'mbF'];
  function mudouLeitura() { var g = gravado(), r = S.rasc[chave()]; return !!(g && g.num && S.num && !(r && r.novo) && CONTA.some(function (k) { return S.num[k] != null && S.num[k] !== g.num[k]; })); }

  /* cartões: [título, valor, detalhe, hora da leitura, destaque, contagem de onde veio] — os mesmos na tela e na imagem */
  function cartoes(n) {
    var x = Object.keys(n.xpt || {}).filter(function (k) { return n.xpt[k]; }).sort(function (a, b) { return n.xpt[b] - n.xpt[a]; }).map(function (k) { return (XPT[k] || (k === 'outro' ? 'Outro' : k)) + ' ' + nf(n.xpt[k]); }).join(' · ');
    var m = CID.map(function (c) { return c[1] + ' ' + nf((n.mob || {})[c[0]]); }).join(' · '), falta = n.pisoAt && n.cont > (n.pisoCont || 0) ? 'lido em ' + n.pisoCont + ' de ' + n.cont + ' contagens' : '';
    var doDia = n.dia ? ' em ' + dbr(n.dia).slice(0, 5) : ' no dia', h = (n.contFim || []).map(hora), dc = !n.contDia ? '' : (h.length > 2 ? h.length + ' contagens de ' : h.length > 1 ? 'contagens de ' : 'contagem de ') + dbr(n.contDia).slice(0, 5) + ', ' + (h.length > 2 ? 'até ' + h[h.length - 1] : h.join(' e '));      /* vai no pé do cartão, no lugar da hora da leitura */
    var sem = 'sem leitura', tl = n.tosL || [], td = tl.filter(function (k) { return k[1]; }).map(function (k) { return nf(k[0]) + ' (' + hora(k[2]) + ')'; }).join(' + ');
    var velha = n.contDia && n.dia && n.contDia < n.dia;      /* contagem de outro dia não pode parecer número de hoje (pedido do Giovani, 29/12/2026) */
    return [
      [velha ? 'Contagem de ' + dbr(n.contDia).slice(0, 5) : 'Total backlog', n.bkl, n.bkl == null ? sem : n.cont > 1 ? 'última das ' + n.cont + ' contagens do dia (' + n.partes + '), sem somar' : 'última contagem do piso', n.bklAt, velha ? 0 : 1, dc],
      ['Pacotes em TO para o SoC', n.pac, n.pac == null ? sem : 'TOs fechadas' + doDia + ', já com a liquidação', n.tosAt, 1],
      ['TOs para o SoC', n.tos, n.tos == null ? sem : !n.tos ? 'nenhuma fechada' + doDia : tl.length ? tl.map(function (k) { return nf(k[0]); }).join(' · ') + (n.tos > tl.length ? ' · …' : '') + ' pacotes' : 'fechadas' + doDia, n.tosAt],
      ['Em TO de liquidação', n.desc, n.desc == null ? sem : !n.desc ? 'nenhuma TO de liquidação' + doDia : (td ? td + ', ' : '') + 'dentro dos ' + nf(n.pac), n.tosAt],
      ['XPT no backlog', n.xptN, n.xptN == null ? sem : falta || x || 'nenhum', n.pisoAt, 0, dc],
      ['Mobile Hub no backlog', n.mobN, n.mobN == null ? sem : falta || m, n.pisoAt, 0, dc],
      ['Rota ou hub errado', n.rota, n.rota == null ? sem : falta || 'BRs diferentes', n.pisoAt, 0, dc],
      ['Missing', n.falta, n.falta == null ? sem : falta || 'esperados e não bipados na contagem do piso', n.pisoAt, 0, dc]
    ];
  }

  var VEIO = 'giaTurnoVeio', veio = {};
  try { veio = JSON.parse(global.localStorage.getItem(VEIO) || '{}') || {}; } catch (_) { veio = {}; }
  function visiveis(n) {
    return cartoes(n).filter(function (c) { if (c[1] != null && !veio[c[0]]) { veio[c[0]] = 1; try { global.localStorage.setItem(VEIO, JSON.stringify(veio)); } catch (_) {} } return veio[c[0]]; });
  }

  /* o que ficou em aberto. Fica fora de cartoes(), que O dia em ordem também usa */
  var TIPO = { liq: 'liquidação', rota: 'etiqueta a trocar', tic: 'ticket', stf: 'STF', rev: 'reversa', desc: 'descarte', end: 'endereço', etq: 'etiqueta avariada', fora: 'fora da área', ava: 'avaria', out: 'outras' };
  function abertos(n) {
    var t = Object.keys(n.tratT || {}).filter(function (k) { return n.tratT[k]; }).sort(function (a, b) { return n.tratT[b] - n.tratT[a]; }).slice(0, 4).map(function (k) { return nf(n.tratT[k]) + ' ' + (TIPO[k] || k); }).join(' · ');
    var A = n.agoraP, dr = dbr(n.dia).slice(0, 5);
    return [['Avarias', n.ava, 'tickets criados em ' + dr, n.avaAt],
      ['Sem rota', n.hub, 'recebidos no hub e ainda sem rota', n.hubAt, 1],
      ['Removidos das rotas', n.rem, nf(n.nc) + ' não couberam · ' + nf(n.ou) + ' por outro motivo', n.rotAt],
      ['Faltantes nas rotas', n.fal, 'em ' + nf(n.rotN) + ' rotas conferidas, já com as do Mobile', n.rotAt],
      ['Faltantes do Mobile', n.mbF, (n.mbC || []).map(function (c) { return c[0] + ' ' + nf(c[1]); }).join(' · '), n.rotAt],
      ['Incorretos nas rotas', n.inc, 'bipados na rota errada durante a conferência', n.rotAt],
      ['Endereço errado', n.end, 'on hold com esse motivo, esperando o hub receber', n.endAt],
      ['No hub agora, sem ter saído', n.agora, A ? nf(A[0]) + ' sem rota · ' + nf(A[1]) + ' em rota no piso · ' + nf(A[2]) + ' XPT em TO' : '', n.agoraAt, 1], ['Ainda aqui, da de ' + dbr(n.contDia).slice(0, 5), n.contDia && n.contDia < n.dia ? n.sobra : null, 'bipados na contagem de ' + dbr(n.contDia).slice(0, 5) + ' que ainda não saíram', n.sobraAt, 1], ['Tratativas abertas', n.trat, t || 'na tela Pedido de Execução do SPX', n.tratAt], ['Tickets de avaria abertos', n.tk, n.tkN != null ? nf(n.tkN) + ' criados hoje' : 'esperando resposta do SPX', n.tkAt], ['Voltaram, sem receber', n.volta, 'voltaram da rota, de qualquer dia, e o hub não bipou', n.voltaAt]].filter(function (c) { return c[1] != null; });
  }
  var TQ = ['Resolveu', 'Recebeu', 'Lançou', 'Pacotes'];
  function quemTela(n) {
    var hoje = n.dia === dia(Date.now()), h = '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Quem tratou em ' + dbr(n.dia || S.dia).slice(0, 5) + '</div>';
    if (!n.quem && !n.quemAt) return h + '<div class="it-m" style="margin-top:6px">' + (hoje ? 'Ainda sem leitura de hoje. Ela vem da varredura do Inventário, com uma conta do SPX que abra as tratativas.' : 'Sem leitura deste dia.') + '</div></div>';
    var l = n.quem || [], td = 'style="padding:8px 6px;text-align:right"';
    return h + (l.length ? '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:6px"><thead><tr style="color:var(--text-muted)"><th style="padding:8px 6px;text-align:left">Analista</th>' + TQ.map(function (x) { return '<th ' + td + '>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + l.map(function (a) { return '<tr style="border-top:1px solid rgba(148,163,184,.16)"><td style="padding:8px 6px"><b>' + esc(a[1] || '—') + '</b><br><small style="color:var(--text-muted)">' + esc(a[0]) + '</small></td>' + [2, 3, 4, 5].map(function (i) { return '<td ' + td + '>' + nf(a[i]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="it-m" style="margin-top:6px">Nenhuma tratativa registrada até a leitura.</div>') +
      '<div class="it-m" style="margin-top:6px">Conta o dia desde 00:00. Lido em ' + quando(n.quemAt) + '.' + (n.quemFora ? ' ' + nf(n.quemFora) + ' registros vieram sem OPS e ficam de fora.' : '') + '</div></div>';
  }

  /* ---------- puxar do SPX na hora ---------- */
  var REP = [1, 9, 82], VR = function () { return global.GIA_VARR || null; };
  function velhaExt() { var a = String(S.ver || '').split('.').map(Number); if (a.length < 3) return false; for (var i = 0; i < 3; i++) if (a[i] !== REP[i]) return a[i] < REP[i]; return false; }
  function puxar() {
    var v = VR(); if (!v || !v.rep || S.dia !== dia(Date.now())) return '';
    var x = v.rep(function () { redesenha(); }), t = 'Relê no SPX os números deste reporte.';
    if (x.st === 'ok' && x.at > (S.puxAt || 0)) { S.puxAt = x.at; S.at = 0; }      /* chegou leitura nova: relê o banco uma vez */
    if (velhaExt()) return av('Para puxar os dados na hora, instale a extensão 1.9.82 no PC do LM. Ele está com a ' + esc(S.ver) + '.');
    if (x.st === 'indo') t = 'Lendo no SPX' + (x.passos ? ', parte ' + Math.min(x.passo + 1, x.passos) + ' de ' + x.passos : ', esperando o PC do LM') + '. Leva alguns minutos.';
    else if (x.err) t = esc(x.err);
    else if (x.ocupado) t = 'Outra varredura foi pedida e ainda não começou. Espere um instante.';
    else if (x.st === 'mudo') t = 'O PC do LM não respondeu ao pedido das ' + hora(x.ped) + '. Confira se ele está ligado, com o SPX aberto.';
    else if (x.st === 'ok') t = 'Puxado do SPX às ' + hora(x.at) + '.' + (x.nao.length ? ' Não deu para ler: ' + esc(x.nao.join(', ')) + '. Fica o número anterior.' : '');
    if (x.st === 'indo' && x.falha) t = 'O SPX não respondeu. A extensão tenta de novo sozinha.';
    return '<div class="it-l" style="margin-top:12px"><button type="button" class="btn btn-primary" data-it="puxa" data-v="1"' + (x.st === 'indo' || x.ocupado ? ' disabled' : '') + '>' + (x.st === 'indo' ? 'Puxando…' : 'Puxar dados agora') + '</button><span class="it-m" role="status">' + t + '</span></div>';
  }

  /* ---------- tela ---------- */
  var CSS = '#inv-turno .ip-g strong.it-dc{display:inline;font-size:inherit;color:inherit;font-weight:600}@media(min-width:900px){#inv-turno .ip-g{grid-template-columns:repeat(4,minmax(0,1fr))}}#inv-turno .ip-g .warn{border-color:#fb923c}#inv-turno .ip-g .warn b{color:#fb923c}#inv-turno label{display:block;font-size:13px;margin-top:12px}#inv-turno input,#inv-turno textarea{width:100%;margin-top:4px;font-size:16px}#inv-turno .it-l{display:flex;gap:8px;flex-wrap:wrap;align-items:center}#inv-turno .it-l .btn{min-height:44px}#inv-turno .on{background:#fb923c;color:#111827;border-color:#fb923c;font-weight:800}#inv-turno .it-p{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.1)}#inv-turno .it-p .btn{min-width:64px}#inv-turno .it-av{padding:10px 12px;border-radius:12px;margin:10px 0;background:rgba(245,158,11,.14);color:#fcd34d;font-size:13px;line-height:1.5}#inv-turno .it-m{font-size:12px;color:var(--text-muted);line-height:1.5}#it-img{position:fixed;inset:0;z-index:9998;background:rgba(3,7,18,.94);display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;overflow:auto}#it-img img{max-width:min(100%,1100px);border-radius:12px}';
  var bot = function (a, v, t, on, cls) { return '<button type="button" class="btn ' + (cls || 'btn-secondary') + (on ? ' on' : '') + '" aria-pressed="' + !!on + '" data-it="' + a + '" data-v="' + v + '">' + t + '</button>'; };
  var av = function (t) { return '<div class="it-av">' + t + '</div>'; };
  function html() {
    var px = ''; try { px = puxar(); carrega(); } catch (_) { S.busy = false; }
    if (!$('it-css')) { var c = doc.createElement('style'); c.id = 'it-css'; c.textContent = CSS; doc.head.appendChild(c); }
    var hoje = dia(Date.now()), ontem = dia(Date.now() - D), f = ficha(), g = gravado(), n = numeros(), r = S.rasc[chave()], V = global.GIA_VIZ;
    var topo = '<div class="fm-glass"><div class="it-l"><b>Dia</b>' + bot('dia', hoje, 'Hoje', S.dia === hoje) + bot('dia', ontem, 'Ontem', S.dia === ontem) + '<b style="margin-left:8px">Turno</b>' + ['T1', 'T2', 'T3'].map(function (t) { return bot('turno', t, t + (S.rep[t] ? ', gravado' : ''), S.turno === t); }).join('') + '</div>' + px + '</div>';
    if (S.erro) topo += av(esc(S.erro)); else if (!S.lido) topo += '<div style="padding:12px;color:var(--text-muted)">Carregando…</div>';
    if (S.falha) topo += av('A última leitura do SPX falhou em ' + quando(S.falha.at) + ': ' + esc(S.falha.msg) + '. Ficam os últimos números bons.');
    if (S.ult && !S.erro) topo += av('Nenhuma contagem do piso terminou em <b>' + dbr(S.dia).slice(0, 5) + '</b>. Os números do piso são os da última, de <b>' + dbr(S.ult).slice(0, 5) + '</b>, e só mudam com uma contagem nova. O piso de agora está em "No hub agora". As TOs e a liquidação são só de ' + dbr(S.dia).slice(0, 5) + '.');
    var abt = abertos(n), aberto = !abt.length ? '' : '<div class="fm-gt" style="margin:14px 0 8px">Fechamento do turno</div><div class="ip-g">' + abt.map(function (x) { return (global.GIA_INV_PISO ? GIA_INV_PISO.peca : V.kpi)(x[0], nf(x[1]), esc(x[2]) + '<br>lido em ' + quando(x[3]), x[4] ? 'warn' : ''); }).join('') + '</div><div class="it-m">Não some estes cartões: o mesmo pacote pode estar em mais de um.</div>';
    var vis = visiveis(n), num = !vis.length ? '' : '<div class="ip-g">' + vis.map(function (x) { return (global.GIA_INV_PISO ? GIA_INV_PISO.peca : V.kpi)(x[0], nf(x[1]), esc(x[2]) + (x[5] && x[1] != null ? '<br><strong class="it-dc">' + x[5] + '</strong>' : '') + (x[3] ? '<br>lido em ' + quando(x[3]) : ''), x[1] == null ? '' : x[4] ? 'warn' : ''); }).join('') + '</div><div class="it-m">Estes números vêm do SPX e não podem ser digitados.' + (n.hub != null ? ' Recebidos no hub e ainda sem rota, pelo SPX: <b>' + nf(n.hub) + '</b> pacotes, lido em ' + quando(n.hubAt) + '. Inclui os que a contagem não bipou, por isso é diferente do backlog.' : '') + (n.semId ? ' ' + nf(n.semId) + ' BRs do backlog já tinham saído do hub quando o Mobile foi lido: não dá para dizer se eram dele.' : '') + '</div>' +
      (mudouLeitura() ? av('O SPX já tem números mais novos do que os gravados neste reporte. ' + bot('novo', 1, 'Usar a leitura nova')) : '');
    num = aberto + num + (S.lido ? quemTela(n) : '');
    if (!S.turno) return '<div id="inv-turno">' + topo + num + av('Escolha o turno para responder as perguntas e gerar a imagem.') + '</div>';
    var perg = '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Perguntas do turno ' + S.turno + '</div>' + PERG.map(function (p) { var v = f.resp[p[0]]; return '<div class="it-p"><span>' + p[1] + (v == null ? ' <small style="color:#94a3b8">sem resposta</small>' : '') + '</span><span class="it-l">' + bot('r', p[0] + ':1', 'Sim', v === 1) + bot('r', p[0] + ':0', 'Não', v === 0) + '</span></div>'; }).join('') + '<div class="it-m" style="margin-top:8px">Tocar de novo na mesma resposta limpa. Sem resposta sai como "Sem resposta" na imagem.</div></div>';
    var cp = function (k, t, dica) { return '<label>' + t + '<input class="form-control" id="it-' + k + '" data-it-c="' + k + '" maxlength="' + CAMPO[k] + '" autocomplete="off" placeholder="' + dica + '" value="' + esc(f[k]) + '"></label>'; };
    var fc = ficou(), troca = '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Troca de turno</div>' + cp('passa', 'Quem passa', 'Nome') + cp('recebe', 'Para quem repassa', 'Nome de quem recebe') + '<label>Pendências<textarea class="form-control" id="it-pend" data-it-c="pend" rows="3" maxlength="300" placeholder="Uma pendência por linha">' + esc(f.pend) + '</textarea></label>' + (fc && f.pend.indexOf(fc.p) < 0 ? av('Ficou do reporte de ' + fc.de + ':<br><b style="white-space:pre-line">' + esc(fc.p) + '</b><div class="it-l" style="margin-top:8px">' + bot('traz', 1, 'Ainda está pendente, trazer') + '</div>') : '') + '<div class="it-m" style="margin-top:6px">Não escreva nome, telefone nem endereço de cliente: esta imagem vai para o grupo.</div></div>';
    var st = { indo: 'Gravando…', ok: 'Gravado.', negado: 'O banco recusou a gravação. O que você preencheu está guardado neste aparelho.', rede: 'Sem conexão. O que você preencheu está guardado neste aparelho; toque em Gravar quando a internet voltar.' }[S.st] || (r && !g ? 'Rascunho, ainda não gravado.' : r ? 'Você mudou o reporte e ainda não gravou.' : '');
    var pe = '<div class="fm-glass" style="margin-top:12px">' + (S.conflito ? av('<b>' + esc(S.conflito.por || 'Outra pessoa') + '</b> gravou este turno em ' + quando(S.conflito.at) + ', depois que você abriu. ' + '<div class="it-l" style="margin-top:8px">' + bot('dele', 1, 'Ver o que foi gravado') + bot('cima', 1, 'Gravar o meu por cima') + '</div>') : '') +
      '<div class="it-l">' + bot('grava', 1, g ? 'Gravar mudança' : 'Gravar reporte', false, 'btn-primary') + bot('img', 1, 'Gerar imagem para o grupo') + '</div>' + (st ? '<div style="margin-top:8px" role="status">' + st + '</div>' : '') + (g ? '<div class="it-m" style="margin-top:6px">Gravado por <b>' + esc(g.por || '—') + '</b> em ' + quando(g.at) + '</div>' : '') + '</div>';
    return '<div id="inv-turno">' + topo + num + perg + troca + pe + '</div>';
  }

  /* ---------- gravação: não passa por cima do que outra pessoa gravou no meio ---------- */
  function grava(porCima) {
    var d = db(), alvo = S.dia, t = S.turno, k = chave(), f = ficha(), g = gravado(), base = porCima ? S.conflito.at : S.rasc[k] ? S.rasc[k].base || 0 : g ? g.at : 0, foi = false;
    if (S.st === 'indo') return; if (!d || global.navigator && navigator.onLine === false) { S.st = 'rede'; if (!S.rasc[k]) muda(function () {}); S.st = 'rede'; redesenha(); return; }
    var rs = {}; PERG.forEach(function (p) { if (f.resp[p[0]] === 1 || f.resp[p[0]] === 0) rs[p[0]] = f.resp[p[0]]; });
    var limpo = function (c) { return String(f[c] || '').replace(/[ \t]+/g, ' ').trim().slice(0, CAMPO[c]); };
    var novo = { at: firebase.database.ServerValue.TIMESTAMP, por: nomeMeu(), passa: limpo('passa'), recebe: limpo('recebe'), pend: limpo('pend'), resp: rs, num: JSON.parse(JSON.stringify(numeros())) };
    S.st = 'indo'; S.conflito = null; redesenha();
    var fim = function (st) { if (foi) return; foi = true; S.st = st; redesenha(); }, prazo = setTimeout(function () { fim('rede'); }, 12000);
    d.ref('giaFm/lmTurnoReporte/' + alvo + '/' + t).transaction(function (x) { if (foi || x && x.at !== base) return; return novo; }, undefined, false).then(function (r) {
      clearTimeout(prazo); var v = r.snapshot && r.snapshot.val();
      if (r.committed) { if (S.dia === alvo) S.rep[t] = v; delete S.rasc[k]; guarda(); S.at = 0; foi = false; fim('ok'); }
      else if (!foi) { S.conflito = v || { at: 0 }; fim(''); }
    }).catch(function (e) { clearTimeout(prazo); fim(/permission/i.test(String(e && (e.code || e.message))) ? 'negado' : 'rede'); });
  }

  /* ---------- imagem ---------- */
  function desenha() {
    var n = numeros(), f = ficha(), g = gravado(), r = S.rasc[chave()], c = doc.createElement('canvas'), x = c.getContext('2d'), F = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';
    var fonte = function (tam, peso) { x.font = (peso || 400) + ' ' + tam + 'px ' + F; };
    var linhas = function (t, larg, max) { var out = []; String(t).split('\n').forEach(function (par) { var l = ''; par.split(' ').forEach(function (p) { while (x.measureText(p).width > larg) { var i = p.length; while (i > 1 && x.measureText(p.slice(0, i)).width > larg) i--; if (l) { out.push(l); l = ''; } out.push(p.slice(0, i)); p = p.slice(i); } var q = l ? l + ' ' + p : p; if (x.measureText(q).width > larg) { out.push(l); l = p; } else l = q; }); if (l) out.push(l); }); if (max && out.length > max) { out = out.slice(0, max); while (out[max - 1] && x.measureText(out[max - 1] + '…').width > larg) out[max - 1] = out[max - 1].slice(0, -1); out[max - 1] += '…'; } return out; };
    var vis = abertos(n).map(function (k) { return [k[0], k[1], k[2], k[3], k[4] || 0]; }).concat(visiveis(n)), quem = (n.quem || []).slice(0, 12), sobe = (2 - Math.ceil(vis.length / 4)) * 232;      /* sem cartão escondido, sobe = 0 e a imagem é a de 8 cartões */
    fonte(26); var pend = f.pend.trim() ? linhas(f.pend.trim(), 620) : ['nenhuma informada'], H = Math.max(925, 690 + 78 + pend.length * 34 + 90), yq = H - 40; if (quem.length) H = yq + 110 + quem.length * 38 + 60; H -= sobe;
    c.width = 1600; c.height = H; x.fillStyle = '#111827'; x.fillRect(0, 0, 1600, H); x.fillStyle = '#38bdf8'; x.fillRect(0, 0, 1600, 12);
    var T = function (t, px, py, tam, cor, peso, al, larg) { fonte(tam, peso); x.fillStyle = cor; x.textAlign = al || 'left'; x.fillText(larg ? linhas(t, larg, 1)[0] || '' : t, px, py); };
    T('Reversa e Inventário · Turno ' + S.turno, 56, 90, 48, '#fff', 700); T('LM Campo Grande (LMS-04) · ' + dbr(S.dia) + ' · Responsável: ' + (f.passa.trim() || '—'), 56, 130, 26, '#cbd5e1', 400, 'left', 1300);
    if (!g || r) { T('RASCUNHO, NÃO GRAVADO', 1544, 90, 26, '#fbbf24', 700, 'right'); }
    vis.forEach(function (k, i) {
      var px = 56 + (i % 4) * 376, py = 160 + Math.floor(i / 4) * 232, cor = k[1] == null ? '#94a3b8' : k[4] ? '#fb923c' : '#38bdf8';
      x.fillStyle = '#1b2436'; x.strokeStyle = k[4] ? '#fb923c' : '#3b475c'; x.lineWidth = 2; x.beginPath(); if (x.roundRect) x.roundRect(px, py, 360, 214, 18); else x.rect(px, py, 360, 214); x.fill(); x.stroke();
      T(k[0], px + 20, py + 38, 24, '#e2e8f0'); T(nf(k[1]), px + 20, py + 106, 66, cor, 700); fonte(19); linhas(k[2], 324, 2).forEach(function (l, j) { T(l, px + 20, py + 136 + j * 24, 19, '#cbd5e1'); }); if (k[3]) T(k[5] && k[1] != null ? k[5] : 'lido em ' + quando(k[3]), px + 20, py + 198, 16, '#94a3b8');
    });
    x.save(); x.translate(0, -sobe);
    T('Respostas do responsável', 56, 668, 26, '#fff', 700); PERG.forEach(function (p, i) { var v = f.resp[p[0]], y = 714 + i * 44; T(p[1], 56, y, 24, '#fff'); T(v === 1 ? 'Sim' : v === 0 ? 'Não' : 'Sem resposta', 830, y, 24, v === 1 ? '#4ade80' : v === 0 ? '#fb923c' : '#94a3b8', 700, 'right'); x.fillStyle = '#334155'; x.fillRect(56, y + 13, 774, 1); });
    T('Troca de turno', 890, 668, 26, '#fff', 700); T('Repasse para: ' + (f.recebe.trim() || '—'), 890, 714, 26, '#e2e8f0', 400, 'left', 654); T('Pendências:', 890, 752, 26, '#fb923c', 700); pend.forEach(function (l, i) { T(l, 890, 786 + i * 34, 26, '#e2e8f0'); });
    if (quem.length) {
      T('Quem tratou em ' + dbr(n.dia).slice(0, 5) + ', desde 00:00 até ' + (dia(n.quemAt) === n.dia ? hora(n.quemAt) : 'o fim do dia'), 56, yq + 20, 26, '#fff', 700); TQ.forEach(function (q, i) { T(q, 1000 + i * 180, yq + 62, 20, '#94a3b8', 400, 'right'); });
      quem.forEach(function (a, i) { var y = yq + 100 + i * 38; T(a[1] || '—', 56, y, 24, '#fff', 600, 'left', 560); T(a[0], 640, y, 20, '#94a3b8'); [2, 3, 4, 5].forEach(function (k, j) { T(nf(a[k]), 1000 + j * 180, y, 24, j ? '#e2e8f0' : '#4ade80', j ? 400 : 700, 'right'); }); x.fillStyle = '#334155'; x.fillRect(56, y + 11, 1488, 1); });
      if ((n.quem || []).length > 12) T('e mais ' + (n.quem.length - 12) + ' na tela do G.ia', 56, yq + 100 + 12 * 38, 20, '#94a3b8');
    }
    x.restore();
    T((vis.length ? 'Números lidos do SPX pelo G.ia. ' : '') + 'Respostas e troca de turno: ' + (g && !r ? 'gravadas por ' + (g.por || '—') + ' em ' + quando(g.at) + '.' : 'preenchidas por ' + (nomeMeu() || '—') + '.'), 56, H - 22, 20, '#94a3b8', 400, 'left', 1380); T('G.ia', 1544, H - 22, 30, '#fb923c', 700, 'right');
    return c;
  }
  function imagem() {
    desenha().toBlob(function (b) {
      if (!b) return; var nome = 'reporte-inventario-' + S.turno.toLowerCase() + '-' + S.dia + '.png', url = URL.createObjectURL(b), f = null, manda = false, d = doc.createElement('div');
      try { f = new File([b], nome, { type: 'image/png' }); manda = !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (_) {}
      d.id = 'it-img'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Imagem do reporte');
      d.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">' + (manda ? '<button class="btn btn-primary" data-m="1">Escolher o grupo e enviar</button>' : '') + '<a class="btn ' + (manda ? 'btn-secondary' : 'btn-primary') + '" style="text-decoration:none" download="' + nome + '" href="' + url + '">Baixar imagem</a><button class="btn btn-secondary" data-m="0">Fechar</button></div><img alt="Reporte de turno" src="' + url + '">';
      d.onclick = function (e) { var k = e.target.getAttribute('data-m'); if (k === '1') navigator.share({ files: [f] }).catch(function () {}); if (k === '0') { d.remove(); URL.revokeObjectURL(url); } };
      doc.body.appendChild(d);
    }, 'image/png');
  }

  /* o campo guarda a cada letra; a tela não se redesenha enquanto a pessoa digita (ver digitando) */
  doc.addEventListener('input', function (e) { var k = e.target && e.target.getAttribute && e.target.getAttribute('data-it-c'); if (k) muda(function (r) { r[k] = String(e.target.value).slice(0, CAMPO[k]); }); });
  doc.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('#inv-turno [data-it]'); if (!b) return; var a = b.getAttribute('data-it'), v = b.getAttribute('data-v');
    if (a === 'dia') { if (v !== S.dia) { S.dia = v; S.at = 0; S.num = null; S.ult = ''; S.rep = {}; S.falha = null; S.lido = false; S.st = ''; S.conflito = null; } }
    else if (a === 'turno') { S.turno = v; S.st = ''; S.conflito = null; }
    else if (a === 'r') { var q = v.split(':'), n = Number(q[1]); muda(function (r) { if (r.resp[q[0]] === n) delete r.resp[q[0]]; else r.resp[q[0]] = n; }); }
    else if (a === 'puxa') { var vp = VR(); if (vp) { if (gravado()) muda(function (r) { r.novo = 1; }); vp.pede('rep'); } }
    else if (a === 'novo') muda(function (r) { r.novo = 1; });
    else if (a === 'traz') { var fc = ficou(); if (fc) muda(function (r) { r.pend = ((r.pend || '').trim() ? r.pend.trim() + '\n' : '') + fc.p; r.pend = r.pend.slice(0, CAMPO.pend); }); }
    else if (a === 'dele') { S.rep[S.turno] = S.conflito; delete S.rasc[chave()]; guarda(); S.conflito = null; }
    else if (a === 'cima') { grava(true); return; }
    else if (a === 'grava') { grava(); return; }
    else if (a === 'img') { imagem(); return; }
    redesenha();
  });

  global.GIA_INV_TURNO = {
    /* os números de piso do reporte, para O dia em ordem: os mesmos cartões e a mesma conta, sem repetir código */
    resumo: function (f) { var hoje = dia(Date.now()); if (S.dia && S.dia !== hoje) return S.hoje || null; redesenha = f; try { carrega(); } catch (_) { S.busy = false; } if (!S.num) return null; S.hoje = cartoes(S.num).filter(function (c, i) { return (i === 0 || i > 3) && c[1] != null; }); return S.hoje.length ? S.hoje : null; },
    html: html, aoMudar: function (f) { redesenha = f; },
    digitando: function () { var a = doc.activeElement; return !!(a && a.getAttribute && a.getAttribute('data-it-c') && a.closest('#inv-turno')); },
    state: S, monta: monta, fecha: fecha, contagens: contagens, desenha: desenha
  };
})(typeof window !== 'undefined' ? window : globalThis);
