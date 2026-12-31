/* G.ia (LM) — Visão Geral: 5 cards ao vivo (Recebimento, Descarga, XPT, Backlog, Mobile Hub). Número sempre à vista; o detalhe abre em tela cheia ao clicar.
 * Só leitura. Cada card usa a MESMA fonte da aba do assunto, nunca uma conta própria. Sem leitura = "—", nunca zero. */
(function (global) {
  'use strict';
  if (global.GIA_VISAO) return;
  var doc = document, TZ = 'America/Campo_Grande', S = { ab: '', html: '' };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var pc = function (p) { return p == null ? '—' : p.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; };
  var hm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var dh = function (u) { if (!(u > 0)) return '—'; var o = { timeZone: TZ, day: '2-digit', month: '2-digit' }, a = new Date(u * 1000), h = new Date(); return (a.toLocaleDateString('pt-BR', o) === h.toLocaleDateString('pt-BR', o) ? '' : a.toLocaleDateString('pt-BR', o) + ' ') + hm(u * 1000); };
  var dur = function (s) { if (!(s > 0)) return '—'; var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min'; };
  var norm = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
  var soma = function (a, f) { return a.reduce(function (t, x) { return t + (Number(f(x)) || 0); }, 0); };
  var rank = function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }); };
  var opNome = function (k) { return String(k || '').replace(/^_?\[?(ops\d+)\]?_?\s*[-·]?\s*/i, '$1 · ').replace(/ · $/, ''); };
  var tab = function (cab, linhas, vazio) { return linhas.length ? '<div class="gv-tb"><table class="data-table"><thead><tr>' + cab.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + linhas.map(function (l) { return '<tr>' + l.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<p class="gv-v">' + vazio + '</p>'; };
  var h2 = function (t) { return '<h3>' + t + '</h3>'; };
  var nums = function (l) { return '<div class="gv-n">' + l.map(function (x) { return '<div><small>' + x[0] + '</small><b>' + x[1] + '</b></div>'; }).join('') + '</div>'; };
  function user() { try { return currentUser; } catch (_) { return null; } }
  function mesa() { try { return !!isMesaMode; } catch (_) { return false; } }
  function canSee() { var u = user(); if (!u || mesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  function hora() { return Number(new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).slice(0, 2)) % 24; }

  /* ---------- 1. Recebimento: LH bipada (tarefas RT) × LH do romaneio ---------- */
  function rec(m, cs) {
    var ks = Object.keys(cs), hv = m.hm, comRt = ks.filter(function (k) { return cs[k].rt != null; }), f = null, meta = null, comX = false, semBip = ks.some(function (k) { return cs[k].descarregado > 0 && cs[k].recebido == null; });      // descarregado sem leitura do bipe: "—"
    if (ks.length) { comX = ks.every(function (k) { return cs[k].carrOk; }); meta = soma(ks, function (k) { return comX ? cs[k].carretas : cs[k].lh; }) || null; if (comX) f = semBip ? null : soma(ks, function (k) { return cs[k].recebido; }); else if (comRt.length) f = soma(comRt, function (k) { return cs[k].rt; }); }      // a carreta é do romaneio em que está, não da hora da descarga else if (hv) f = hv.total;
    var amanha = soma(ks, function (k) { return cs[k].amanha; }), fora = hv && ks.length ? Math.max(0, hv.total - soma(comRt, function (k) { return cs[k].rt; }) - amanha) : 0, h = hora();
    var ops = hv ? hv.operators : [], agora = ops.filter(function (o) { return o.h[h] > 0; }).sort(function (a, b) { return b.h[h] - a.h[h]; }), c = global.GIA_CENTRAL.central, at = 0;
    Object.keys(c.hourly || {}).map(function (k) { return c.hourly[k]; }).concat([c.hourlyLocal]).forEach(function (x) { if (x) at = Math.max(at, Date.parse(x.capturedAt) || 0); });
    var lista = !!(hv && hv.lista), semNome = 'o SPX não informa quem bipou nesta leitura'; if (lista) at = Date.parse(hv.at) || 0;
    /* meta fixa do dia = romaneio carregado; feito conta a mesma coisa (carretas + backlog dele). XPT à parte */
    var fs = ks.map(function (k) { return cs[k].feito; }), rom = ks.length && fs.some(Boolean) && !semBip && ks.every(function (k) { return cs[k].roteirizado != null; }), sf = function (c) { return soma(fs.filter(Boolean), function (x) { return x[c]; }); }, lendo = rom ? sf('lendo') : 0, xis = null;
    if (rom) { f = sf('n'); meta = soma(ks, function (k) { return cs[k].roteirizado; }); at = at || global.GIA_DESC.health().desde || 0; xis = comX ? Math.max(0, soma(ks, function (k) { return cs[k].carretas - Math.max(0, cs[k].lh - cs[k].sobra); })) : null; }
    /* número grande = a produção do dia, como a equipe conta: carretas com o XPT dentro + backlog do romaneio. O romaneio sem XPT fica logo abaixo. Falta o total de uma carreta: vale o romaneio, como antes */
    var prod = !!(rom && comX), fRom = f, mRom = meta;
    if (prod) { f = soma(ks, function (k) { return cs[k].recebido; }) + sf('bk'); meta = soma(ks, function (k) { return cs[k].carretas; }) + sf('bkMeta'); }
    return { id: 'rec', t: 'Recebimento', un: prod ? 'pacotes produzidos, com o XPT' : rom ? 'pacotes do romaneio, meta fixa' : comX ? 'pacotes das carretas, com XPT' : 'pacotes de LH', feito: f, meta: meta, at: hv || rom ? at : 0, lim: 10, view: 'view-recebimento', extra: prod ? [['Carretas, com o XPT', nf(soma(ks, function (k) { return cs[k].recebido; })) + ' de ' + nf(soma(ks, function (k) { return cs[k].carretas; }))]].concat(sf('desc') > sf('car') ? [['Descarregado, a bipar', nf(sf('desc') - sf('car'))]] : [], [['Backlog', nf(sf('bk')) + ' de ' + nf(sf('bkMeta'))], ['Só o romaneio, sem o XPT', nf(fRom) + ' de ' + nf(mRom)], ['XPT previsto, já dentro', nf(xis)]]) : rom ? [['Carretas, bipado', nf(sf('car')) + ' de ' + nf(sf('carMeta'))]].concat(sf('desc') > sf('car') ? [['Descarregado, a bipar', nf(sf('desc') - sf('car'))]] : [], [['Backlog', nf(sf('bk')) + ' de ' + nf(sf('bkMeta'))]]) : null,
      quem: lista ? semNome : agora.length ? agora.length + ' bipando agora · ' + esc(agora[0].ops + ' ' + agora[0].name) : 'ninguém bipando nesta hora', nota: lendo ? nf(lendo) + ' do backlog ainda sem leitura. Não quer dizer que não foram feitos' : rom ? '' : f == null && ks.length ? 'a onda carregada ainda não começou a bipar' : ks.length && !comX ? 'planejado sem o XPT: falta o total de uma carreta no SPX' : '',
      det: function () {
        return nums((rom ? ks.map(function (k) { return [k + ' · feito / romaneio', nf(cs[k].feito && cs[k].feito.n) + ' / ' + nf(cs[k].roteirizado)]; }) : []).concat([['Bipado no dia inteiro', nf(hv && hv.total)]]).concat(ks.map(function (k) { return [k + (comX ? ' · recebido / total das carretas' : ' · bipado / LH planejada'), nf(comX ? cs[k].recebido : cs[k].rt) + ' / ' + nf(comX ? cs[k].carretas : cs[k].lh)]; }), amanha ? [['Já do AM de amanhã', nf(amanha)]] : [], fora ? [['Fora das ondas carregadas', nf(fora)]] : [])) +
          (fora ? '<p class="gv-v">"Fora das ondas carregadas" é o que foi bipado em horário de uma onda sem romaneio no G.ia. Carregue o romaneio que falta.</p>' : '') +
          h2('Quem bipou hoje') + tab(['#', 'OPS', 'Nome', 'Total', 'Esta hora', 'Hora anterior', 'Agora'], ops.map(function (o, i) { return [i + 1, esc(o.ops), esc(o.name), '<b>' + nf(o.total) + '</b>', nf(o.h[h]), nf(o.h[(h + 23) % 24]), o.h[h] > 0 ? '<span style="color:var(--green-ok)">bipando</span>' : 'parado']; }), lista ? 'Leitura pela lista de pedidos do SPX: ' + semNome + '.' : 'Nenhuma bipagem lida hoje.');
      } };
  }
  /* ---------- 2. Descarga: TOs das carretas de hoje (as de amanhã ficam fora da conta) ---------- */
  function des() {
    var dia = typeof giaDayKey === 'function' ? giaDayKey() : '', od = global.GIA_DESC.opDayNow(), L = global.GIA_DESC.listas(dia), H = global.GIA_DESC.health(), ja = {};
    /* depois das 20h o dia operacional das carretas vira; o card continua no dia de hoje e soma o que terminou à noite */
    if (od !== dia) { L.fins.forEach(function (c) { ja[c.v.n] = 1; }); L.fins = global.GIA_DESC.listas(od).fins.filter(function (c) { return !ja[c.v.n]; }).concat(L.fins); }
    var todas = L.desc.concat(L.patio, L.fins, L.estrada), am = function (c) { return /amanhã$/.test(c.onda) || !!(c.dia && c.dia > dia); }, hoje = todas.filter(function (c) { return !am(c); });
    var tos = function (c) { return c.fim ? (c.v.esp || c.v.desc || 0) : (c.v.desc || 0); }, sem = hoje.filter(function (c) { return !c.v.esp; }).length, op = function (o) { return o ? esc(o.o + ' · ' + o.n) : '—'; }, d0 = L.desc[0];
    var ult = L.fins[0], q = d0 ? 'Descarregando: ' + (d0.v.ab ? op(d0.v.ab) : 'operador não informado') : ult && (ult.v.fn || ult.v.ab) ? 'Última: ' + op(ult.v.fn || ult.v.ab) : 'nenhuma carreta aberta agora';
    var linha = function (c) { return ['<b>' + esc(c.lh) + '</b>', esc(c.sit === 'Finalizada' ? 'Descarregada' : c.sit === 'Aguardando' ? 'No pátio' : c.sit === 'Na estrada' ? 'Em viagem' : c.sit), esc(c.onda), c.sit === 'Na estrada' ? 'previsão ' + dh(c.v.eta || c.v.sta) : dh(c.cheg), nf(tos(c)) + ' / ' + (c.v.esp ? nf(c.v.esp) : '—'), op(c.v.ab), op(c.v.fn), dur(c.dec)]; };
    var cab = ['LH', 'Situação', 'Onda', 'Chegada', 'TOs', 'Abriu o lacre', 'Finalizou', 'Descarga'];
    return { id: 'des', t: 'Descarga', un: 'TOs', feito: hoje.length ? soma(hoje, tos) : null, meta: soma(hoje, function (c) { return c.v.esp; }) || null, at: H.desde, lim: 6, view: 'view-descarga', quem: q, nota: sem ? sem + ' carreta(s) sem total de TOs no SPX' : '',
      det: function () { var a = todas.filter(am);
        return nums([['Descarregando', L.desc.length], ['No pátio', L.patio.length], ['Em viagem', L.estrada.length], ['Descarregadas', L.fins.length]]) + h2('Carretas de hoje') + tab(cab, hoje.map(linha), 'Nenhuma carreta de hoje.') + (a.length ? h2('Já são de amanhã (fora da conta)') + tab(cab, a.map(linha), '') : ''); } };
  }
  /* ---------- 3. XPT: o que saiu hoje + o que está em TO no piso, de qualquer dia, × o que ainda está sem TO. Regra do Giovani (25/12/2026): o que sobra soma com o do dia até sair ---------- */
  function xpt() {
    var m = global.GIA_DESC.merged(), C = global.GIA_DESC.xptConta(), tos = C.saiu.concat(C.abertas);
    try { global.GIA_ONDAS.bindPool(); } catch (_) {}
    var xa = 0, ns = global.GIA_DESC.state.nodes || {}; Object.keys(ns).forEach(function (d) { Object.keys(ns[d] || {}).forEach(function (pc) { xa = Math.max(xa, Date.parse((ns[d][pc] || {}).xptAt || 0) || 0); }); });      // hora própria do XPT (extensão 1.9.75)
    var P = global.GIA_ONDAS.poolPiso(), p = P && P.p, H = global.GIA_DESC.health(), lido = Math.max(H.desde || 0, global.GIA_DESC.state.npAt || 0, xa), f = m.at || tos.length ? soma(tos, function (t) { return t.q; }) : null, falta = P ? P.semTo : null, nc = function (k) { return String(k || '').replace(/^XPT[_-](MS[_-])?/i, '').replace(/_\d+$/, '').replace(/_/g, ' ').trim(); };
    var ops = {}, exs = {}, cid = {}, semEx = 0; tos.forEach(function (t) { var c = nc(t.dest || t.cod), x = cid[c] || (cid[c] = { n: 0, q: 0, e: 0, p: 0 }); x.n++; x.q += t.q; ops[t.op || 'não informado'] = (ops[t.op || 'não informado'] || 0) + t.q; if (t.f > 0) { x.e += t.q; if (t.ex) exs[t.ex] = (exs[t.ex] || 0) + t.q; else semEx += t.q; } });
    if (p) Object.keys(P.porEst).forEach(function (k) { var c = nc(k); (cid[c] = cid[c] || { n: 0, q: 0, e: 0, p: 0 }).p += Number(P.porEst[k]) || 0; });
    if (semEx) exs['não informado pelo SPX'] = semEx; var ul = tos.slice().sort(function (a, b) { return b.c - a.c; })[0];
    return { id: 'xpt', t: 'XPT', un: 'pacotes em TO', feito: f, meta: f != null && falta != null ? f + falta : null, at: Math.min(lido, p ? Date.parse(p.at) || 0 : lido), lim: 35, view: 'view-xpt', quem: ul ? 'Última TO: ' + esc(opNome(ul.op) || 'operador não informado') : 'nenhuma TO de XPT hoje', piso: f == null ? null : C.emTo + (falta || 0), conta: C, semTo: falta,
      nota: [f == null ? '' : 'No piso: ' + nf(C.emTo + (falta || 0)) + (C.antes ? ', sendo ' + nf(C.antes) + ' em TO de outros dias' : ''), falta == null ? 'aguardando a lista de recebidos no hub para saber quanto falta' : P.velha ? 'sem TO: leitura de ' + P.quando : '', P && P.caminho ? nf(P.caminho) + ' ainda não chegaram, fora da conta' : ''].filter(Boolean).join(' · '),
      det: function () { return nums([['No piso, total', nf(C.emTo + (falta || 0))], ['Em TO, de outros dias', nf(C.antes)], ['Em TO, de hoje', nf(C.hoje)], ['Sem TO', nf(falta)], ['Já saiu hoje', nf(C.saiuHoje)]]) +
        h2('Por cidade') + tab(['Cidade', 'TOs', 'Em TO', 'Expedido', 'Falta pôr em TO'], Object.keys(cid).sort(function (a, b) { return cid[b].q + cid[b].p - cid[a].q - cid[a].p; }).map(function (c) { var x = cid[c]; return ['<b>' + esc(c) + '</b>', nf(x.n), nf(x.q), nf(x.e), p ? nf(x.p) : '—']; }), 'Nenhum XPT hoje.') +
        h2('Quem pôs na TO') + tab(['OPS e nome', 'Pacotes'], rank(ops).map(function (x) { return [esc(opNome(x[0])), nf(x[1])]; }), 'Ninguém ainda.') + h2('Quem expediu') + tab(['OPS e nome', 'Pacotes'], rank(exs).map(function (x) { return [esc(opNome(x[0])), nf(x[1])]; }), 'Nada expedido ainda.'); } };
  }
  /* ---------- 4. Backlog: bipe vermelho × backlog da dashboard do romaneio ---------- */
  function bkl(cs) {
    var b = global.GIA_ONDAS.bipStats(), ks = Object.keys(cs), meta = soma(ks, function (k) { return cs[k].backlog; }) || null, ops = b ? rank(b.ops || {}) : [], k = b && b.spx, hs = b ? Object.keys(b.horas || {}).sort() : [];
    /* o que está no piso fica de um dia para o outro, com a hora da leitura; só o bipado do dia zera */
    var B = global.GIA_ONDAS.bkPiso ? global.GIA_ONDAS.bkPiso() : null, piso = B ? [['No hub com rota, contando as carretas', nf(B.n)], ['Lido em', esc(B.quando)]] : null;
    /* a conferência das mesas mostra quase todo o backlog; o bipe do recebimento é lido BR por BR e fica incompleto. Vale a leitura maior de cada onda, nunca a soma */
    var bm = ks.map(function (x) { return cs[x].bkM; }).filter(Boolean), mesa = bm.some(function (x) { return x.f === 'mesa'; }), doRom = !mesa && ks.some(function (x) { return cs[x].bkRom; }), bkF = mesa || doRom ? soma(bm, function (x) { return x.n; }) : b ? b.n : null, falta = soma(ks, function (x) { return cs[x].mesa ? cs[x].mesa.bk.falta : 0; });
    /* bipe de backlog que não está no romaneio não entra no feito: a meta é o backlog do romaneio (29/12/2026: 3.056, não 3.647) */
    if (doRom && b && b.n > bkF) piso = [['Bipados fora do romaneio', nf(b.n - bkF)]].concat(piso || []);
    if (mesa) piso = [['Bipado no recebimento', b ? nf(b.n) + ' (parcial)' : '—']].concat(falta ? [['Faltantes ou tirados da rota', nf(falta)]] : [], piso || []);
    return { id: 'bkl', t: 'Backlog', un: mesa ? 'pacotes achados nas mesas' : 'pacotes bipados', feito: bkF, meta: meta, at: mesa ? global.GIA_ONDAS.mesaAt() : b ? b.ult : 0, lim: 130, view: 'view-inventario', sub: 'backlog', quem: mesa ? 'pela conferência das mesas' : ops.length ? 'Mais bipou: ' + esc(opNome(ops[0][0])) : !b && global.GIA_ONDAS.state.bkLista ? 'o login ligado ao SPX não tem acesso ao registro de bipes' : 'nenhum bipe lido hoje',
      nota: !mesa && k && k.naVolta && k.conferidos < k.naVolta ? 'extensão conferiu ' + pc(k.conferidos / k.naVolta * 100) + ' dos BRs, o número ainda sobe' : '', ap: ks.some(function (x) { return cs[x].backlog != null && !cs[x].bkArq; }), extra: piso,
      det: function () { return nums(ks.map(function (x) { return [x + ' · ' + (cs[x].bkM && cs[x].bkM.f === 'mesa' ? 'achado na mesa' : 'bipado') + ' / planejado', nf(cs[x].bkM ? cs[x].bkM.n : null) + ' / ' + nf(cs[x].backlog)]; }).concat(k && k.ultimaVoltaMin ? [['Última volta da extensão', dur(k.ultimaVoltaMin * 60)]] : []).concat(piso || [])) +
        h2('Quem bipou') + tab(['OPS e nome', 'Backlog'], ops.map(function (x) { return [esc(opNome(x[0])), '<b>' + nf(x[1]) + '</b>']; }), 'Nenhum bipe lido hoje.') + h2('Por hora do bipe') + tab(['Hora', 'Pacotes'], hs.map(function (x) { return [esc(x) + 'h', nf(b.horas[x])]; }), 'Sem horários.'); } };
  }
  /* ---------- 5. Mobile Hub: conferência das rotas de Miranda, Aquidauana, Bodoquena e Anastácio ---------- */
  var MOB = { miranda: 1, aquidauana: 1, bodoquena: 1, anastacio: 1 };
  function mob() {
    var R = global.GIA_ROTAS ? global.GIA_ROTAS.rotas() : [], agora = Date.now(), pd = function (x) { try { return auditParseDate(x) || 0; } catch (_) { return Date.parse(x) || 0; } }, live = null; try { live = db.auditLive; } catch (_) {}
    var l = R.filter(function (r) { if (r.mob == null) { var c = {}; r.p.forEach(function (p) { var k = String(p.city || p.cidade || '').trim(); c[k] = (c[k] || 0) + 1; }); var t = rank(c)[0]; r.cid = t ? t[0] : ''; r.mob = !!MOB[norm(r.cid)]; } return r.mob; }).map(function (r) {
      var a = global.GIA_ROTAS.conf(r.at), i = a ? pd(a.startedAt) : 0, st = a ? String(a.statusKey || '') + ' ' + String(a.status || '') : '', and = a && !a.hist ? /IN_PROGRESS|EM ANDAMENTO|DOING|EM PROCESSO/i.test(st) : false, f = a && !and ? pd(a.finishedAt) : 0;
      return { r: r, a: a, n: a && a.scanned != null ? Math.min(r.p.length, Number(a.scanned) || 0) : null, i: i, f: f, and: and, fim: !!f || /VALIDATED|VALIDADO|CONCLU|FINISH|DONE|COMPLETED/i.test(st.replace(/N[ÃA]O VALIDADO|NOT_VALIDATED/gi, '')) };
    });
    var tot = soma(l, function (x) { return x.r.p.length; }), prontas = l.filter(function (x) { return x.fim; }), tm = l.filter(function (x) { return x.i && x.f > x.i; }), ini = l.reduce(function (t, x) { return x.i && (!t || x.i < t) ? x.i : t; }, 0), acabou = l.length && prontas.length === l.length, fim = acabou ? l.reduce(function (t, x) { return Math.max(t, x.f); }, 0) : 0;
    var and = l.filter(function (x) { return x.and; }), med = tm.length ? soma(tm, function (x) { return x.f - x.i; }) / tm.length / 1000 : 0, sem = l.filter(function (x) { return x.n == null; }).length, temLeitura = sem < l.length, semTudo = l.length && !l.some(function (x) { return x.a; }), loc = function (t) { return t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—'; };
    return { id: 'mob', t: 'Mobile Hub', un: 'pacotes conferidos', feito: temLeitura ? soma(l, function (x) { return x.n; }) : null, meta: tot || null, at: !semTudo && live ? Date.parse(live.lastSeenAt || 0) || 0 : 0, lim: 10, view: global.GIA_AUD && global.GIA_FM && global.GIA_FM.podeVer('view-auditoria/mobile') ? 'view-auditoria' : 'view-rotas', aud: 'mobile',
      quem: and.length ? 'Conferindo: ' + esc(and.map(function (x) { return x.r.cage + ' ' + (x.a.auditOperator || 'sem OPS'); }).slice(0, 2).join(' · ')) : semTudo ? l.length + ' rotas no romaneio' : l.length ? prontas.length + ' de ' + l.length + ' rotas prontas' : 'nenhuma rota do Mobile Hub no romaneio de hoje', nota: semTudo ? 'a leitura do SPX não trouxe estas rotas; não quer dizer que não foram conferidas' : sem ? sem + ' rota(s) sem leitura da quantidade conferida' : '',
      extra: [['Recebido', '—'], ['Rotas', (semTudo ? '—' : prontas.length) + '/' + l.length], ['Começo', loc(ini)], ['Fim', fim ? loc(fim) : ini ? 'em andamento' : '—'], ['Média por rota', dur(med)], ['Tempo total', ini ? dur(((fim || agora) - ini) / 1000) : '—']],
      det: function () { return nums([['Pacotes do Mobile Hub', nf(tot)], ['Recebidos', '—'], ['Conferidos', temLeitura ? nf(soma(l, function (x) { return x.n; })) : '—'], ['Rotas prontas', (semTudo ? '—' : prontas.length) + ' de ' + l.length], ['Rotas sem leitura', l.filter(function (x) { return !x.a; }).length], ['Tempo médio por rota', dur(med)]]) + '<p class="gv-v">Recebidos fica "—" porque o SPX manda o total bipado sem o destino de cada pacote. Depende da extensão.</p>' +
        h2('Rotas') + tab(['Gaiola', 'Onda', 'Cidade', 'Conferido', 'Falta', 'Quem conferiu', 'Começo', 'Fim', 'Tempo'], l.map(function (x) { return ['<b>' + esc(x.r.cage) + '</b>', x.r.onda, esc(x.r.cid), nf(x.n) + ' / ' + nf(x.r.p.length), x.n == null ? '—' : nf(x.r.p.length - x.n), x.a ? esc(x.a.auditOperator || 'não informado') : '—', loc(x.i), x.f ? loc(x.f) : x.and ? 'conferindo' : '—', x.i ? dur(((x.f || (x.and ? agora : 0)) - x.i) / 1000) : '—']; }), 'Nenhuma rota do Mobile Hub no romaneio de hoje.'); } };
  }

  function dados() {
    var m = global.GIA_CENTRAL.overviewModel(), cs = {}; try { cs = global.GIA_ONDAS.cards(m); } catch (e) { console.warn('[GIA-VISAO] ondas', e); }
    var T = { rec: ['Recebimento', function () { return rec(m, cs); }], des: ['Descarga', des], xpt: ['XPT', xpt], bkl: ['Backlog', function () { return bkl(cs); }], mob: ['Mobile Hub', mob] };
    return Object.keys(T).map(function (k) { try { return T[k][1](); } catch (e) { console.warn('[GIA-VISAO] ' + k, e); return { id: k, t: T[k][0], un: '', feito: null, meta: null, quem: '', nota: 'erro ao ler: ' + (e && e.message || e), det: function () { return '<p class="gv-v">Erro ao ler este card.</p>'; } }; } });
  }
  /* o Mobile Hub mora na Gestão de Auditoria (decisão do Giovani, 25/12/2026). O cartão só fica para quem não abre aquele módulo, senão a pessoa perderia o dado. */
  function mostra(c) { return c.id !== 'mob' || !(global.GIA_AUD && global.GIA_FM && global.GIA_FM.podeVer && global.GIA_FM.podeVer('view-auditoria/mobile')); }
  /* o botão "Ver tudo na aba" só aparece para quem abre a aba de destino */
  function alcanca(c) { var F = global.GIA_FM, s = c.view === 'view-auditoria' ? c.aud : c.view === 'view-inventario' ? c.sub : ''; return !!c.view && !(F && F.podeVer && !F.podeVer(c.view + (s ? '/' + s : ''))); }
  function conta(c) { var p = c.feito != null && c.meta ? c.feito / c.meta * 100 : null; return { p: p, falta: p == null ? null : Math.max(0, c.meta - c.feito), mais: p != null && c.feito > c.meta ? c.feito - c.meta : 0 }; }
  function idade(c) { if (!c.at) return '<span class="gv-i velho">sem leitura</span>'; var m = Math.max(0, Math.round((Date.now() - c.at) / 60000)); return '<span class="gv-i' + (m > c.lim ? ' velho' : '') + '">' + (m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : 'há ' + dur(m * 60)) + '</span>'; }
  function numeros(c) { var k = conta(c), ap = c.ap ? '≈ ' : '';
    return '<div class="gv-g">' + nf(c.feito) + '<small>' + (c.meta ? ' de ' + ap + nf(c.meta) : '') + '</small></div><div class="gv-u">' + c.un + '</div><div class="gv-b"><i style="width:' + Math.min(100, k.p || 0) + '%"></i></div>' +
      '<div class="gv-f">' + (k.p == null ? '<span>falta —</span>' : k.mais ? '<b style="color:var(--green-ok)">100%</b><span>' + nf(k.mais) + ' a mais que o planejado</span>' : '<b>falta ' + pc(100 - k.p) + '</b><span>' + ap + nf(k.falta) + ' · feito ' + pc(k.p) + '</span>') + '</div>'; }
  function card(c) { return '<button type="button" class="gv-c" onclick="GIA_VISAO.abrir(\'' + c.id + '\')"><span class="gv-t"><b>' + c.t + '</b>' + idade(c) + '</span>' + numeros(c) + (c.extra ? '<div class="gv-x">' + c.extra.map(function (x) { return '<span>' + x[0] + ' <b>' + x[1] + '</b></span>'; }).join('') + '</div>' : '') + '<div class="gv-q">' + c.quem + '</div>' + (c.nota ? '<div class="gv-a">' + esc(c.nota) + '</div>' : '') + '</button>'; }
  function render() {
    var v = $('view-dashboard'), r = $('gv-root'); if (!r) return; r.style.display = canSee() ? '' : 'none';
    var ativo = v && v.classList.contains('active'); if (!ativo && S.ab) fechar(); if (!ativo || !canSee() || !global.GIA_CENTRAL || !global.GIA_ONDAS || !global.GIA_DESC) return;
    var l = dados().filter(mostra), h = l.map(card).join(''); if (h !== S.html) r.innerHTML = S.html = h;
    if (S.ab) tela(l.filter(function (c) { return c.id === S.ab; })[0]);
  }
  function tela(c) {
    var o = $('gv-tela'); if (!o || !c) return; o.querySelector('.gv-h b').textContent = c.t; o.querySelector('.gv-h span').innerHTML = idade(c);
    var b = o.querySelector('.gv-corpo'), h = '<div class="gv-r">' + numeros(c) + '</div>' + c.det(); if (b.__h !== h) { var y = b.scrollTop; b.innerHTML = b.__h = h; b.scrollTop = y; }
    S.ir = c; o.querySelector('.gv-h button').style.display = alcanca(c) ? '' : 'none';
  }
  function fechar() { S.ab = ''; var o = $('gv-tela'); if (o) o.remove(); doc.body.style.overflow = ''; }
  function abrir(id) { fechar(); S.ab = id; doc.body.insertAdjacentHTML('beforeend', '<div id="gv-tela" role="dialog" aria-modal="true" data-gia-no-translate><div class="gv-h"><b></b><span></span><button type="button" class="btn btn-secondary btn-sm" onclick="GIA_VISAO.tudo()">Ver tudo na aba</button><button type="button" class="btn btn-primary btn-sm" onclick="GIA_VISAO.fechar()">Fechar</button></div><div class="gv-corpo"></div></div>'); doc.body.style.overflow = 'hidden'; render(); }
  function tudo() { var c = S.ir; fechar(); if (!c || !c.view) return; if (c.sub && global.GIA_INV) global.GIA_INV.sub(c.sub); if (c.aud && c.view === 'view-auditoria') return global.GIA_AUD.sub(c.aud); var n = doc.querySelector('.nav-item[onclick*="' + c.view + '"]') || (c.view === 'view-inventario' && doc.querySelector('[data-inv-nav]')); if (n) n.click(); else openView(c.view, c.t, null); }
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.ab) fechar(); });

  /* cada coisa na sua categoria: o que era da Visão Geral muda de lugar, não é apagado */
  function mover() {
    var inv = $('view-inventario'), dif = $('day-differences'), rom = $('view-romaneio'), st = $('day-storage-state');
    if (inv && dif && !$('gv-dif')) { var b = doc.createElement('div'); b.id = 'gv-dif'; b.className = 'day-overview'; b.style.marginTop = '16px'; inv.appendChild(b); [dif.previousElementSibling, dif, doc.querySelector('#view-dashboard .day-deviations'), $('day-data-note')].forEach(function (e) { if (e) b.appendChild(e); }); }
    if (rom && st && st.closest('#view-dashboard')) rom.appendChild(st);
    var d = $('gv-dif'); if (d) { var on = inv.classList.contains('active') && (!global.GIA_INV || global.GIA_INV.state.sub === 'visao'); d.style.display = on ? '' : 'none'; if (on && typeof renderShiftOverview === 'function') try { renderShiftOverview(); } catch (_) {} }
  }
  function inject() {
    var v = $('view-dashboard'), cab = v && v.querySelector('.day-heading'); if (!cab) return;
    if (!$('gv-root')) {
      cab.insertAdjacentHTML('afterend', '<div id="gv-root" data-gia-no-translate></div>');
      var s = doc.createElement('style'); s.textContent = '#gv-root{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px}.gv-c{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:4px;padding:14px;border-radius:14px;border:1px solid var(--border);background:var(--bg-card);color:var(--text-main);min-width:0}.gv-c:hover,.gv-c:focus-visible{border-color:var(--primary)}.gv-t{display:flex;justify-content:space-between;gap:6px;align-items:center;font-size:15px}.gv-i{font-size:11px;color:var(--text-muted);white-space:nowrap}.gv-i.velho{color:var(--yellow-vol)}.gv-g{font-size:28px;font-weight:800;line-height:1.15;font-variant-numeric:tabular-nums}.gv-g small{font-size:13px;font-weight:500;color:var(--text-muted)}.gv-u,.gv-q{font-size:12px;color:var(--text-muted);overflow-wrap:anywhere}.gv-b{height:7px;border-radius:7px;background:rgba(148,163,184,.2);overflow:hidden;margin:5px 0}.gv-b i{display:block;height:100%;background:var(--primary)}.gv-f{display:flex;justify-content:space-between;flex-wrap:wrap;gap:2px 8px;font-size:12px;color:var(--text-muted)}.gv-f b{font-size:15px;color:var(--yellow-vol)}.gv-x{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-size:11.5px;color:var(--text-muted)}.gv-x b{color:var(--text-main)}.gv-a{font-size:11.5px;color:var(--yellow-vol)}#gv-tela{position:fixed;inset:0;z-index:9000;background:var(--bg-main,#050914);color:var(--text-main);display:flex;flex-direction:column}.gv-h{display:flex;gap:10px;align-items:center;padding:12px 20px;border-bottom:1px solid var(--border)}.gv-h b{font-size:20px}.gv-h span{margin-right:auto}.gv-corpo{overflow:auto;padding:16px 20px 40px;flex:1}.gv-r{max-width:520px}.gv-corpo h3{font-size:15px;margin:20px 0 8px}.gv-n{display:flex;flex-wrap:wrap;gap:10px 28px;margin-top:14px}.gv-n small{display:block;font-size:12px;color:var(--text-muted)}.gv-n b{font-size:20px}.gv-tb{overflow-x:auto}.gv-v{font-size:13px;color:var(--text-muted)}@media(max-width:700px){#gv-root{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.gv-c{padding:11px}.gv-g{font-size:22px}.gv-c:nth-child(5){grid-column:1/-1}.gv-h{padding:10px 12px;flex-wrap:wrap}.gv-corpo{padding:12px}}'; doc.head.appendChild(s);
    }
    var gv = $('gv-root'), ov = $('gia-ov-root'); if (ov && ov.compareDocumentPosition(gv) & 4) ov.parentNode.insertBefore(gv, ov);   // cards primeiro, planejado embaixo
    mover();
  }
  global.GIA_VISAO = { abrir: abrir, fechar: fechar, tudo: tudo, dados: dados, render: render };
  var tick = function () { try { inject(); render(); } catch (e) { console.warn('[GIA-VISAO]', e); } };
  setInterval(tick, 3000); setTimeout(tick, 800);
})(window);
