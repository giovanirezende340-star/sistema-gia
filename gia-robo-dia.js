/* G.ia — Robô analista, parte 2 (pedido do Giovani, 31/12/2026): acompanha a operação do começo ao fim, vigia a própria leitura e acha o que se repete.
 * Duas abas do Inventário: robodia (Operação do dia) · roborep (O que se repete). A faixa de leitura velha aparece no alto de todas as abas do robô.
 * Só lê. O dia vem do que a página já tem na memória (GIA_DESC, GIA_CENTRAL, GIA_AUD, GIA_ROBO): nenhuma leitura a mais no banco.
 * Só ao abrir "O que se repete", uma vez por dia lido: giaFm/lmAud/<dia>/r e giaFm/incorretos/<dia> dos 7 dias fechados, e as últimas giaFm/lmPend/dias.
 *
 * Começo e fim, tirados dos dados (proposta da equipe, a confirmar com o Giovani):
 *   começo = a primeira hora entre carreta do dia com o lacre aberto e rota aberta na mesa. Sem hora de carreta, o bipe de chegada não vale: ele também conta devolução.
 *   fim    = todas as rotas conferidas e fora do hub, há 1 hora sem movimento. Parou há 3 horas ou mais com rota no piso = "terminou com pendência".
 * De noite as carretas de amanhã já descarregam: o robô diz isso à parte e não mistura os dias. */
(function (global) {
  'use strict';
  if (global.GIA_ROBO_DIA) return;
  var doc = global.document, TZ = 'America/Campo_Grande', MIN = 60, H = 3600, D = 86400000;
  var S = { rep: null, busy: false, erro: '', dias: {}, lidoEm: '' };
  var R = function () { return global.GIA_ROBO; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var pl = function (n, um, mais) { return nf(n) + ' ' + (n === 1 ? um : mais); };
  var ag = function () { return Math.floor(Date.now() / 1000); };
  var seg = function (v) { return typeof v === 'number' ? (v > 1e11 ? Math.floor(v / 1000) : v) : Math.floor((Date.parse(v || 0) || 0) / 1000); };
  var dia = function (s) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(s * 1000)); };
  var hoje = function () { try { return global.giaDayKey(); } catch (_) { return dia(ag()); } };
  var mais = function (d, n) { return new Date(Date.parse(d + 'T12:00:00Z') + n * D).toISOString().slice(0, 10); };
  var dm = function (d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '—'; };
  var hm = function (s) { return s ? new Date(s * 1000).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var qd = function (s) { return s ? (dia(s) === dia(ag()) ? 'hoje às ' : dm(dia(s)) + ' às ') + hm(s) : '—'; };
  var dur = function (s) { var m = Math.max(0, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  var tenta = function (f, v) { try { var x = f(); return x == null ? v : x; } catch (_) { return v; } };
  var db = function () { return tenta(function () { return firebase.apps.length ? firebase.database() : null; }, null); };
  var min = function (l) { return l.reduce(function (a, x) { return x && (!a || x < a) ? x : a; }, 0); }, max = function (l) { return l.reduce(function (a, x) { return x > a ? x : a; }, 0); };

  /* ---------- a vigia da leitura ---------- */
  /* a última varredura automática que já devia ter terminado: 08:30 (até 09:10) e 20:00 (até 21:00) */
  function varreduraDevida() {
    var d = dia(ag()), t = function (x, h) { return Math.floor(Date.parse(x + 'T' + h + ':00-04:00') / 1000); }, a = ag();
    if (a >= t(d, '21:00')) return { at: t(d, '20:00'), n: '20:00' }; if (a >= t(d, '09:10')) return { at: t(d, '08:30'), n: '08:30' };
    return { at: t(mais(d, -1), '20:00'), n: '20:00 de ' + dm(mais(d, -1)) };
  }
  var FONTE = { vt: 'conferência em andamento', incorretos: 'pacotes em rota errada', viagens: 'carretas', tos: 'TOs do XPT', docas: 'mesas', recMes: 'recebimento do mês' };
  function leituras() {
    var l = [], a = ag(), G = global.GIA_DESC, X = R() && R().state || {}, h = G && tenta(G.health, null);
    if (h) l.push({ id: 'ext', n: 'Extensão lendo o SPX', at: Math.floor((h.desde || 0) / 1000), ruim: h.parado, d: h.parado ? h.desde ? h.msg + ' Carretas, XPT, conferência e incorretos ficaram com o número dessa hora. ' + (/sessão/.test(h.msg) ? 'O que fazer: a pessoa entra de novo no SPX nesse PC.' : 'O que fazer: conferir se o PC da leitura está ligado, com o SPX aberto e a extensão ativa.') : 'Nenhum PC mandou leitura hoje.' : 'Carretas, XPT e incorretos em dia.' });
    var pcs = G ? recentes(G) : [], er = [], C = conf();
    /* alarme falso visto no real em 31/12: com dois PCs, a falha de um não conta se o outro leu a mesma coisa depois; e rota errada só é lida com conferência aberta */
    if (pcs[0] && !(h && h.parado)) Object.keys(FONTE).forEach(function (k) {
      var l2 = pcs.map(function (v) { return v.fontes && v.fontes[k]; }).filter(Boolean).sort(function (x, y) { return seg(y.ok) - seg(x.ok); }), f = l2[0]; if (!f || !f.err || k === 'incorretos' && C.l.length && !C.falta) return; er.push(FONTE[k] + (f.ok ? ' (última boa ' + qd(seg(f.ok)) + ')' : ' (nunca leu)')); });
    if (er.length) l.push({ id: 'fonte', n: 'Parte da leitura falhou', at: seg(pcs[0].at), ruim: true, d: 'O SPX não respondeu: ' + er.join(', ') + '. A extensão tenta de novo sozinha.' });
    var ver = {}; pcs.forEach(function (v) { if (v.ver) ver[v.ver] = 1; }); ver = Object.keys(ver);
    if (ver.length > 1) l.push({ id: 'ver', n: 'PCs com versões diferentes da extensão', at: 0, ruim: true, d: 'Lendo agora: ' + ver.sort().join(' e ') + '. Um PC pode gravar por cima do outro. O que fazer: instalar a mesma versão nos dois.' });
    if (C.at) l.push({ id: 'conf', n: 'Conferência das mesas', at: C.at, ruim: !C.vivo && C.falta > 0, d: C.vivo ? 'Em dia.' : C.falta > 0 ? 'Parada com ' + pl(C.falta, 'rota', 'rotas') + ' a conferir. O que as mesas fizeram depois disso não aparece.' : 'Última leitura do dia.' });
    var dv = varreduraDevida(), at = seg(X.P && X.P.at), velha = at > 0 && at < dv.at;
    if (at) l.push({ id: 'varr', n: 'Varredura do hub', at: at, ruim: velha, d: velha ? 'A das ' + dv.n + ' não chegou. Os números de piso, pendentes e tratativas são ' + (dia(at) === dia(ag()) ? 'das ' + hm(at) : 'de ' + qd(at)) + ': não use como os de agora. ' + textoRele() : 'É a mais nova que devia existir. Os números de piso são dessa hora.' });
    var ct = X.ct; if (ct && ct.dia) { var n = Math.round((Date.parse(dia(a)) - Date.parse(ct.dia)) / D); l.push({ id: 'cont', n: 'Contagem do piso (Parcel Sweeper)', at: seg(ct.fim) || seg(ct.at), ruim: n > 1, d: n > 1 ? 'Há ' + n + ' dias sem contagem nova. O que o robô diz que "não foi achado" pode já ter mudado.' : 'Contagem de ' + dm(ct.dia) + '.' }); }
    return l;
  }
  /* ---------- a releitura sozinha ----------
   * Pedido do Giovani, 31/12/2026: "quando achar uma leitura velha, o boot atualiza e corrige com os dados do SPX". O robô não entra no SPX: grava o mesmo pedido do botão
   * (giaFm/lmVarrPedido) e a extensão, que já sabe onde está cada número, relê e grava por cima do errado. Só das 09:10 às 22:00, para não pesar no recebimento nem na expedição;
   * uma vez a cada 3 horas, contando os pedidos de todos; nunca com a extensão parada (login ou PC desligado é com a pessoa). */
  var GAP = 3 * 3600;
  function podeReler() { var a = ag(), t = function (h) { return Math.floor(Date.parse(hoje() + 'T' + h + ':00-04:00') / 1000); }; return a >= t('09:10') && a < t('22:00'); }
  function textoRele() {
    var V = global.GIA_VARR, p = V && V.estado.ped, t = seg(p && p.at); if (!V) return '';
    if (V.espera()) return (p.por === 'Robô do G.ia' ? 'O robô já pediu' : 'Já foi pedida') + ' a releitura às ' + hm(t) + '; os números se corrigem sozinhos quando ela terminar.';
    if (t && ag() - t < GAP) return 'A releitura das ' + hm(t) + ' não resolveu. O robô tenta de novo às ' + hm(t + GAP) + (podeReler() ? '' : ', se der') + '.';
    return podeReler() ? 'O robô vai pedir a releitura sozinho.' : 'O robô pede a releitura depois das 09:10, para não pesar na operação.';
  }
  function rele() {
    var V = global.GIA_VARR, G = global.GIA_DESC, h = G && tenta(G.health, null); if (!V || !V.podeAuto() || !podeReler() || !h || h.parado) return '';
    V.liga(); if (!V.estado.leu.ped || !V.estado.leu.and || V.estado.pede || V.espera()) return '';
    var p = V.estado.ped, a = V.estado.and; if (p && ag() - seg(p.at) < GAP) return ''; if (a && a.ok && !a.pronto && ag() - seg(a.at) < 15 * MIN) return '';   /* já há uma varredura andando, a automática */
    var L = leituras().filter(function (x) { return x.ruim; }), tem = function (id) { return L.some(function (x) { return x.id === id; }); }, mod = tem('varr') ? 'inv' : tem('conf') ? 'aud' : ''; if (mod) V.pede(mod, true); return mod;
  }
  /* PCs que gravaram nos últimos 30 min, o mais novo na frente */
  function recentes(G) { var l = [], e = G.state && G.state.estados || {}; Object.keys(e).forEach(function (n) { Object.keys(e[n] || {}).forEach(function (pc) { var v = e[n][pc]; if (v && v.at && ag() - seg(v.at) < 30 * MIN && !(v.estado && v.estado.ok === false)) l.push(v); }); }); return l.sort(function (a, b) { return seg(b.at) - seg(a.at); }); }
  /* no alto das abas do robô: só o que está ruim */
  function faixa() {
    var l = tenta(leituras, []).filter(function (x) { return x.ruim; });
    return l.length ? '<div class="rb-av"><b>Cuidado com os números: ' + (l.length === 1 ? 'uma leitura está velha.' : l.length + ' leituras com problema.') + '</b> ' + esc(l[0].n) + ': ' + esc(l[0].d) + (l.length > 1 ? ' Também: ' + esc(l.slice(1).map(function (x) { return x.n; }).join(', ')) + '. Veja em Operação do dia.' : '') + '</div>' : '';
  }

  /* ---------- a operação ---------- */
  var MOB = /^(miranda|aquidauana|bodoquena|anast[aá]cio)$/i;
  /* conferência: a leitura ao vivo da Gestão de Auditoria; quem não tem esse módulo usa a leitura do robô, de até 10 min */
  function conf() {
    var A = global.GIA_AUD, M = A && tenta(A.modelo, null);
    if (M && M.hoje && M.l.length) return { l: M.l, at: M.at, vivo: M.vivo, falta: M.falta, and: M.and.length, prev: M.prev, avisos: tenta(function () { return A.avisos(M); }, []) };
    var X = R() && R().state || {}, U = X.aud; if (!U || U.dia !== hoje()) return { l: [], at: 0, vivo: false, falta: 0, and: 0, avisos: [] };
    var l = Object.keys(U.r).map(function (k) { return Object.assign({ at: k, cid: (U.r[k] || {}).c || '' }, U.r[k]); }).filter(function (r) { return r.s; }), at = Math.floor(X.audAt / 1000);
    return { l: l, at: at, vivo: ag() - at < 15 * MIN, falta: l.filter(function (r) { return r.s !== 4 && !r.vf; }).length, and: l.filter(function (r) { return r.s === 2; }).length, prev: 0, avisos: [] };
  }
  var foi = function (r) { return Number(r.a) >= 3 || !!r.sai; };
  var ST = { nao: 'Não começou', and: 'Andando', par: 'Parado', fim: 'Terminou', sem: 'Sem leitura' };
  function modelo() {
    var d = hoje(), a = ag(), E = [], G = global.GIA_DESC, C = conf(), X = R() && R().state || {}, o = { dia: d, e: E, C: C };
    /* 1. carretas da produção do dia: a conta é a de GIA_CARGA. O nome da viagem traz a data do SoC, não a da produção (visto no real em 31/12/2026) */
    var mg = G && tenta(G.merged, null), CG = global.GIA_CARGA, prod = function (x) { return CG && mg && mg.at ? tenta(function () { return CG.modelo(x).l.map(function (y) { return Object.assign({}, y.c, { fim: y.ok ? y.c.fim || y.c.lacre || 1 : 0, sit: y.ok ? 'Finalizada' : y.c.sit }); }); }, []) : []; }, doDia = prod(d), am = prod(mais(d, 1)).filter(function (c) { return c.lacre; });
    if (doDia.length) { var f = doDia.filter(function (c) { return c.fim; }), x = doDia.filter(function (c) { return c.sit === 'Descarregando'; }), es = doDia.filter(function (c) { return c.sit === 'Aguardando'; }), vm = doDia.length - f.length - x.length - es.length;
      E.push({ id: 'car', t: 'Carretas', n: nf(f.length) + ' de ' + nf(doDia.length), u: 'descarregadas', st: f.length === doDia.length ? 'fim' : x.length ? 'and' : f.length || es.length ? 'par' : 'nao', ini: min(doDia.map(function (c) { return c.lacre; })), fim: f.length === doDia.length ? max(f.map(function (c) { return c.fim; })) : 0,
        d: [x.length && nf(x.length) + ' descarregando', es.length && pl(es.length, 'esperando no pátio', 'esperando no pátio'), vm && pl(vm, 'ainda não chegou', 'ainda não chegaram')].filter(Boolean).join(', '), v: 'view-descarga' }); }
    o.am = am.length ? { n: am.length, ini: min(am.map(function (c) { return c.lacre; })) } : null;
    /* 2. bipe de chegada: hora cheia, só informação (conta também devolução e backlog bipado de novo) */
    var hmd = global.GIA_CENTRAL && tenta(global.GIA_CENTRAL.hourlyModel, null);
    if (hmd && hmd.total > 0) { var hs = []; (hmd.team || []).forEach(function (n, k) { if (n > 0) hs.push(k); }); var ha = Number(new Date().toLocaleString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false })), u = hs[hs.length - 1], car = E[0];
      E.push({ id: 'rec', t: 'Recebimento', n: nf(hmd.total), u: 'bipes de chegada', st: u === ha ? 'and' : car && car.st === 'fim' || C.l.length && !C.falta ? 'fim' : 'par', hora: hs.length ? 'Bipes das ' + String(hs[0]).padStart(2, '0') + 'h às ' + String(u).padStart(2, '0') + 'h' : '', d: 'Conta também devolução e backlog bipado de novo.', v: 'view-recebimento' }); }
    /* 3. conferência e 4. saída */
    if (C.l.length) {
      var ok = C.l.filter(function (r) { return r.s === 4; }), falta = C.falta, sc = C.l.filter(function (r) { return r.s !== 4 && r.vf; }).length, ult = max(C.l.map(function (r) { return Math.max(r.t1 || 0, r.ub || 0, r.s === 2 ? r.t0 || 0 : 0); })), men = ok.reduce(function (s, r) { return s + Math.max(0, (Number(r.m) || 0) + (Number(r.nc) || 0) + (Number(r.ou) || 0) - Math.min(Number(r.vo) || 0, Number(r.m) || 0)); }, 0);
      E.push({ id: 'conf', t: 'Conferência', n: nf(ok.length) + ' de ' + nf(C.l.length), u: 'rotas', st: !falta ? 'fim' : !C.vivo ? 'sem' : C.and && a - ult < 30 * MIN ? 'and' : ok.length || C.and ? 'par' : 'nao', ini: min(C.l.map(function (r) { return r.t0; })), fim: falta ? 0 : max(ok.map(function (r) { return r.t1; })),
        d: [C.and && nf(C.and) + ' na mesa agora', sc && pl(sc, 'fechou sem conferência', 'fecharam sem conferência'), men && nf(men) + ' pacotes a menos nas fechadas', C.prev && 'neste ritmo termina às ' + hm(C.prev)].filter(Boolean).join(', '), v: 'view-auditoria' });
      if (C.l.some(function (r) { return r.a != null || r.sai; })) { var s = C.l.filter(foi), us = max(s.map(function (r) { return r.sai || 0; })), pr = ok.filter(function (r) { return !foi(r); });
        E.push({ id: 'sai', t: 'Saída das rotas', n: nf(s.length) + ' de ' + nf(C.l.length), u: 'rotas', st: s.length === C.l.length ? 'fim' : !C.vivo && falta ? 'sem' : us && a - us < 40 * MIN ? 'and' : s.length ? 'par' : 'nao', ini: min(s.map(function (r) { return r.sai; })), fim: s.length === C.l.length ? us : 0, d: [pr.length && pl(pr.length, 'conferida ainda no hub', 'conferidas ainda no hub')].filter(Boolean).join(', '), v: 'view-auditoria' }); o.piso = C.l.length - s.length; }
      var mb = C.l.filter(function (r) { return MOB.test(String(r.cid || '').trim()); }); if (mb.length) { var mo = mb.filter(function (r) { return r.s === 4; }), ms = mb.filter(foi); E.push({ id: 'mob', t: 'Mobile Hub', n: nf(ms.length) + ' de ' + nf(mb.length), u: 'rotas saíram', st: ms.length === mb.length ? 'fim' : mo.length ? 'and' : 'nao', ini: min(mb.map(function (r) { return r.t0; })), fim: ms.length === mb.length ? max(ms.map(function (r) { return r.sai || 0; })) : 0, d: 'Já contadas na conferência e na saída. ' + nf(mo.length) + ' conferidas.', v: 'view-auditoria' }); }
    }
    /* 5. XPT: a conta é a de GIA_DESC.xptConta() */
    var xc = mg && mg.xpt.length ? tenta(G.xptConta, null) : null;
    if (xc && (xc.saiuHoje || xc.emTo)) E.push({ id: 'xpt', t: 'XPT', n: nf(xc.saiuHoje), u: 'pacotes saíram', st: !xc.emTo ? 'fim' : xc.saiuHoje ? 'and' : 'nao', ini: min(xc.saiu.map(function (t) { return t.f; })), fim: xc.emTo ? 0 : max(xc.saiu.map(function (t) { return t.f; })), d: xc.emTo ? nf(xc.emTo) + ' em TO, ainda no piso' : 'Nenhuma TO aberta no piso', v: 'view-xpt' });
    /* 6. inventário: o que o robô pôs na lista */
    var I = R() && tenta(R().analisa, null); if (I) { var p1 = 0, p2 = 0; I.l.forEach(function (t) { if (t.id === 'noshow') return; var p = R().tarefa(t.id).p; if (p === 1) p1 += t.br.length; else if (p === 2) p2 += t.br.length; }); E.push({ id: 'inv', t: 'Inventário', n: nf(p1), u: 'BRs ainda podem sair', st: seg(I.at) < varreduraDevida().at ? 'sem' : p1 + p2 ? 'and' : 'fim', hora: 'Varredura ' + qd(seg(I.at)), d: nf(p2) + ' BRs do piso para tratar', v: 'robo' }); }
    /* extensão parada: o que ela lê não pode aparecer como andando */
    var hl = G && tenta(G.health, null); if (hl && hl.parado) E.forEach(function (e) { if (/^(car|rec|xpt|mob)$/.test(e.id) && e.st !== 'fim') e.st = 'sem'; });
    /* começo e fim do dia */
    var cf = E.filter(function (e) { return e.id === 'conf' || e.id === 'car'; }); o.ini = min(cf.map(function (e) { return e.ini; })); o.ult = max(C.l.map(function (r) { return Math.max(r.sai || 0, r.t1 || 0, r.ub || 0); }));
    var parou = o.ult ? a - o.ult : 0, resta = C.l.filter(function (r) { return !foi(r); }).length, semSaida = !C.l.some(function (r) { return r.a != null || r.sai; });
    o.st = !o.ini && !o.ult ? hl && hl.parado ? 'vazio' : 'nao' : C.falta && !C.vivo ? 'sem' : C.l.length && !semSaida && !resta && parou >= H ? 'fim' : C.l.length && !semSaida && resta && parou >= 3 * H ? 'pend' : 'and'; o.resta = resta;
    return o;
  }
  /* o que está parado agora e o que fazer. Os avisos são os da Gestão de Auditoria; aqui entram com as outras etapas */
  function parados(o) {
    var l = [], a = ag(), e = {}; o.e.forEach(function (x) { e[x.id] = x; });
    if (e.car && /esperando/.test(e.car.d) && e.car.st === 'par') l.push(['Carreta no pátio e nenhuma descarregando', e.car.d.charAt(0).toUpperCase() + e.car.d.slice(1) + '. O que fazer: ver com a descarga qual abre primeiro.']);
    if (e.conf && e.conf.st === 'par') l.push(['A conferência parou', nf(o.C.falta) + ' rotas a conferir e nenhum bipe nos últimos 30 minutos. O SPX não diz o motivo.']);
    o.C.avisos.slice(0, 6).forEach(function (x) { l.push([x.t, x.d]); }); if (o.C.avisos.length > 6) l.push(['Mais ' + nf(o.C.avisos.length - 6) + ' avisos das mesas', 'Todos em Gestão de Auditoria, Avisos de agora.']);
    if (e.xpt && /^(fim|pend)$/.test(o.st) && e.xpt.st !== 'fim' && e.xpt.st !== 'sem') l.push(['XPT ficou no piso', e.xpt.d + '. O que fazer: pôr no próximo caminhão.']);
    return l;
  }
  var bot = function (f, t, c) { return '<button type="button" class="btn btn-' + (c || 'secondary') + ' btn-sm" onclick="' + f + '">' + t + '</button>'; };
  var tit = function (t, s) { return '<div class="ip-t"><span><b>' + t + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</span></div>'; };
  function frase(o) {
    var cf = o.e.filter(function (e) { return e.id === 'conf'; })[0]; if (o.st === 'and' && cf && cf.st === 'fim' && o.resta) return 'A conferência terminou às ' + hm(cf.fim) + '. ' + (o.resta === 1 ? 'Falta 1 rota sair.' : 'Faltam ' + nf(o.resta) + ' rotas saírem.');
    return o.st === 'vazio' ? 'Sem leitura da operação de ' + dm(o.dia) + '.' : o.st === 'nao' ? 'A operação de ' + dm(o.dia) + ' ainda não começou.' : o.st === 'sem' ? 'Sem leitura recente das mesas. Não dá para dizer se a operação ainda anda.' : o.st === 'fim' ? 'Terminou às ' + hm(o.ult) + ', com todas as rotas fora.' : o.st === 'pend' ? 'Parou às ' + hm(o.ult) + ' com ' + pl(o.resta, 'rota', 'rotas') + ' sem sair.' : 'Em andamento' + (o.C.prev ? '. A conferência termina perto das ' + hm(o.C.prev) + ' neste ritmo' : '') + '.';
  }
  function telaDia() {
    var o = modelo(), L = leituras(), F = global.GIA_FM, h = '<div class="fm-glass rb-res"><div class="rb-op"><b>' + frase(o) + '</b></div>' + (o.ini ? '<small>Começou ' + qd(o.ini) + (o.ult > o.ini ? ' · último movimento ' + qd(o.ult) + ' · ' + dur(o.ult - o.ini) + ' de operação' : '') + '</small>' : '') + (o.am ? '<small>A de ' + dm(mais(o.dia, 1)) + ' já começou: ' + pl(o.am.n, 'carreta', 'carretas') + ' desde as ' + hm(o.am.ini) + '.</small>' : '') + '</div>';
    if (o.e.length) h += '<div class="rb-et">' + o.e.map(function (e) { var ab = e.v === 'robo' || !F || !F.podeVer || F.podeVer(e.v); return '<div class="fm-glass" ' + (ab ? 'role="button" tabindex="0" onclick="GIA_ROBO_DIA.ir(\'' + e.v + '\')" onkeydown="if(event.key===\'Enter\')this.click()"' : '') + '><div class="rb-ec"><strong>' + e.t + '</strong><i class="rb-s-' + e.st + '">' + ST[e.st] + '</i></div><b>' + e.n + '</b> <small>' + e.u + '</small><p>' + (e.hora || (e.ini ? hm(e.ini) + (e.fim ? ' às ' + hm(e.fim) : ' até agora') : '')) + '</p><small>' + esc(e.d) + '</small></div>'; }).join('') + '</div>'; else h += '<div class="fm-glass rb-c">Ainda sem leitura de hoje.</div>';
    var p = parados(o); h += tit('Parado agora', o.C.vivo ? 'Mesas lidas às ' + hm(o.C.at) : '') + '<div class="fm-glass rb-c">' + (p.length ? '<ul class="ip-fo">' + p.map(function (x) { return '<li class="rb-df"><span>' + esc(x[0]) + '<small>' + esc(x[1]) + '</small></span></li>'; }).join('') + '</ul>' : o.st === 'vazio' || !o.C.vivo && o.C.falta ? 'Sem leitura recente das mesas: o robô não afirma o que está parado.' : 'Nada parado nas leituras de agora.') + '</div>';
    h += tit('Vigia da leitura', 'Se um número está velho, ele aparece aqui') + '<div class="fm-glass rb-c">' + (L.length ? '<ul class="ip-fo">' + L.map(function (x) { return '<li class="rb-df"><span>' + esc(x.n) + '<small>' + esc(x.d) + '</small></span><small class="' + (x.ruim ? 'rb-verm' : 'rb-bom') + '">' + (x.ruim ? 'Conferir' : 'Em dia') + (x.at ? '<br>' + qd(x.at) : '') + '</small></li>'; }).join('') + '</ul>' : 'Sem leitura da extensão.') + '</div>' + (global.GIA_VARR ? tenta(function () { GIA_VARR.liga(R().redesenha); return '<div style="margin-top:12px">' + GIA_VARR.feito('inv') + GIA_VARR.feito('aud') + '</div>'; }, '') : '');
    return h;
  }

  /* ---------- o que se repete ---------- */
  var DIAS = 7, MENOS = 5;
  function leRep() {
    var d = db(), k = hoje(); if (!d || S.busy || S.lidoEm === k || Date.now() < (S.volta || 0)) return; S.busy = true; S.erro = '';
    var le = function (q) { return q.once('value').then(function (s) { return s.val(); }); }, l = [], i; for (i = 1; i <= DIAS; i++) l.push(mais(k, -i));
    /* um dia por vez: PC de 2 GB. De cada dia fica só a conta */
    l.reduce(function (p, x) { return p.then(function () { if (S.dias[x]) return null; return Promise.all([le(d.ref('giaFm/lmAud/' + x + '/r')), le(d.ref('giaFm/incorretos/' + x)).catch(function () { return null; })]).then(function (v) { S.dias[x] = conta(v[0], v[1]); }); }); }, Promise.resolve())
      .then(function () { return le(d.ref('giaFm/lmPend/dias').orderByKey().limitToLast(20)).catch(function () { return null; }); })
      .then(function (v) { S.pend = v || {}; S.lidoEm = k; S.busy = false; S.rep = null; R().redesenha(); })
      .catch(function (e) { S.busy = false; S.volta = Date.now() + 60000; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'Seu perfil não tem permissão para ler os dias anteriores.' : 'Sem conexão com o banco. Tentando de novo em 1 minuto.'; R().redesenha(); });
  }
  function conta(r, inc) {
    var o = { tem: !!r && Object.keys(r).some(function (k) { return r[k] && Number(r[k].s) === 4; }), g: {}, gs: [], par: {}, certa: {}, inc: inc ? 0 : null, menos: 0 };
    Object.keys(r || {}).forEach(function (k) { var x = r[k] || {}, n = (Number(x.m) || 0) + (Number(x.nc) || 0) + (Number(x.ou) || 0) - Math.min(Number(x.vo) || 0, Number(x.m) || 0); if (x.g) o.gs.push(x.g); if (Number(x.s) !== 4 || !x.g || !(n > 0)) return; o.menos += n; if (n > MENOS) { var g = o.g[x.g] = o.g[x.g] || { n: 0, nc: 0 }; g.n += n; g.nc += Number(x.nc) || 0; } });
    Object.keys(inc || {}).forEach(function (k) { var v = inc[k]; if (!v || !v.br) return; o.inc++; var c = String(v.rotaCerta || '').toUpperCase(), e = String(v.detectado || '').toUpperCase(); if (!c) return; o.certa[c] = (o.certa[c] || 0) + 1; if (e && e !== c) o.par[e + '|' + c] = (o.par[e + '|' + c] || 0) + 1; });
    return o;
  }
  function acha() {
    if (S.rep) return S.rep; var ds = Object.keys(S.dias).sort().filter(function (d) { return S.dias[d].tem; }), o = { ds: ds, l: [] }, G = {}, P = {}, Q = {};
    var poe = function (m, k, d, n, y) { var x = m[k] = m[k] || { d: [], n: 0, nc: 0 }; x.d.push(d); x.n += n; x.nc += y || 0; };
    ds.forEach(function (d) { var x = S.dias[d]; Object.keys(x.g).forEach(function (k) { poe(G, k, d, x.g[k].n, x.g[k].nc); }); Object.keys(x.par).forEach(function (k) { poe(P, k, d, x.par[k]); }); Object.keys(x.certa).forEach(function (k) { poe(Q, k, d, x.certa[k]); }); });
    var dd = function (x) { return pl(x.d.length, 'dia', 'dias') + ' de ' + ds.length + ' (' + x.d.map(dm).join(', ') + ')'; }, peso = function (a, b) { return b.x.d.length - a.x.d.length || b.x.n - a.x.n; };
    var usa = {}, li = function (m, f) { return Object.keys(m).map(function (k) { return { k: k, x: m[k] }; }).filter(f).sort(peso).slice(0, 8); };
    o.par = li(P, function (y) { return y.x.d.length >= 2 && y.x.n >= 3; }).map(function (y) { var a = y.k.split('|'); usa[a[1]] = 1; return { t: 'Pacote da ' + a[1] + ' bipado na ' + a[0], d: dd(y.x), n: y.x.n, f: 'Vale ver se as duas gaiolas ficam lado a lado ou se a etiqueta confunde.' }; });
    /* com uns 70 erros por dia em 216 rotas, quase toda gaiola cai em algum dia por acaso: só entra quem tem 4 vezes a média (visto no real em 31/12/2026) */
    var tot = 0, rotas = {}; ds.forEach(function (d) { tot += S.dias[d].inc || 0; S.dias[d].gs.forEach(function (g) { rotas[g] = 1; }); }); var med = tot / Math.max(1, Object.keys(rotas).length), corte = Math.max(4, Math.ceil(med * 4));
    o.certa = li(Q, function (y) { return y.x.d.length >= 3 && y.x.n >= corte && !usa[y.k]; }).map(function (y) { return { t: 'Pacotes da ' + y.k + ' vão parar em outras rotas', d: dd(y.x), n: y.x.n, f: 'A média por gaiola é ' + med.toFixed(1).replace('.', ',') + '. Eles vão para rotas diferentes: olhar a separação dessa gaiola.' }; });
    o.gai = li(G, function (y) { return y.x.d.length >= 3; }).map(function (y) { return { t: 'Gaiola ' + y.k + ' fecha com mais de ' + MENOS + ' a menos', d: dd(y.x), n: y.x.n, f: y.x.nc * 2 > y.x.n ? 'Quase tudo não coube: a rota sai maior que o carro.' : y.x.nc ? nf(y.x.nc) + ' não couberam no veículo; o resto a mesa não achou.' : 'A mesa não achou os pacotes. Causa não provada.' }; });
    var pd = {}; Object.keys(S.pend || {}).sort().forEach(function (k) { var v = S.pend[k]; if (v && v.sit) pd[k.slice(0, 10)] = v; }); o.pd = Object.keys(pd).slice(-DIAS).map(function (d) { return { d: d, h: pd[d].sit.h, v: pd[d].sit.v }; });
    return S.rep = o;
  }
  /* BR que volta sempre: a própria varredura traz quantas vezes ele voltou */
  function voltam() { var X = R().state, l = X.L && X.L.volta && String(X.L.volta.br || '').split(',').filter(Boolean).map(function (x) { return x.split('|'); }) || []; return l.filter(function (a) { return Number(a[3]) >= 3; }).map(function (a) { return [a[0], a[1], 'voltou da rota ' + a[3] + ' vezes', '']; }); }
  function telaRep() {
    leRep(); if (S.erro) return '<div class="rb-av">' + esc(S.erro) + '</div>'; if (S.lidoEm !== hoje()) return '<div class="fm-glass">Lendo os últimos ' + DIAS + ' dias…</div>';
    var o = acha(), v = voltam(), bl = function (t, s, l) { return l.length ? tit(t, s) + '<div class="fm-glass rb-c"><ul class="ip-fo">' + l.map(function (x) { return '<li class="rb-df"><span>' + esc(x.t) + '<small>' + esc(x.d) + '. ' + esc(x.f) + '</small></span><span class="rb-n"><b>' + nf(x.n) + '</b><small>pacotes</small></span></li>'; }).join('') + '</ul></div>' : ''; };
    var h = '<div class="fm-glass rb-res"><div>' + (o.ds.length ? 'Li <b>' + o.ds.length + '</b> ' + (o.ds.length === 1 ? 'dia fechado' : 'dias fechados') + ', de ' + dm(o.ds[0]) + ' a ' + dm(o.ds[o.ds.length - 1]) + '.' : 'Nenhum dia anterior com conferência lida.') + '</div>' + (o.ds.length && o.ds.length < DIAS ? '<small>' + pl(DIAS - o.ds.length, 'dia sem leitura ficou', 'dias sem leitura ficaram') + ' de fora.</small>' : '') + '</div>';
    if (o.ds.length < 3) h += '<p class="rb-nota">Com menos de 3 dias não dá para dizer que algo se repete.</p>'; else { var c = bl('Rotas que se confundem', 'O mesmo par em 2 dias ou mais', o.par) + bl('Rotas que perdem pacote', 'Em 3 dias ou mais e bem acima da média', o.certa) + bl('Gaiolas que fecham com falta', 'Em 3 dias ou mais', o.gai); h += c || '<div class="fm-glass rb-c">Nada se repetiu nesses dias.</div>'; if (c) h += '<p class="rb-nota">A gaiola tem o mesmo nome todo dia, mas a região dela pode mudar com o romaneio.</p>'; }
    if (v.length) h += tit('Pacotes que sempre voltam', '3 vezes ou mais') + '<div class="fm-glass rb-c"><div class="rb-l"><div class="rb-m"><strong>Voltaram da rota 3 vezes ou mais</strong><p>Mandar de novo sem tratar tende a repetir. Conferir o motivo antes de roteirizar.</p></div><div class="rb-n"><b>' + nf(v.length) + '</b><small>BRs</small></div></div><div class="rb-bt">' + bot('GIA_ROBO_DIA.verVoltam()', 'Ver os BRs', 'primary') + '</div></div>';
    if (o.pd.length > 1 && global.GIA_VIZ) h += tit('Voltaram e ninguém recebeu', 'Pela última varredura completa de cada dia') + tenta(function () { return GIA_VIZ.barras('BRs por dia', o.pd.map(function (x) { return { l: dm(x.d), v: x.v }; })); }, '');
    return h;
  }

  /* ---------- passagem de turno: as linhas que entram no resumo ---------- */
  function resumo() {
    var o = modelo(), l = []; if (!o.e.length) return { op: ['Sem leitura da operação de hoje.'], rep: [], vel: [] };
    l.push(frase(o)); o.e.forEach(function (e) { if (e.id !== 'inv') l.push('- ' + e.t + ': ' + e.n + ' ' + e.u + (e.d && !/^(rec|mob)$/.test(e.id) ? ' (' + e.d.replace(/\.$/, '') + ')' : '')); });
    var rep = S.lidoEm && acha().ds.length >= 3 ? acha().par.slice(0, 2).concat(acha().gai.slice(0, 2)) : [];
    return { op: l, rep: rep.map(function (x) { return '- ' + x.t + ': ' + x.d.replace(/ \(.*/, ''); }), vel: leituras().filter(function (x) { return x.ruim; }).map(function (x) { return '- ' + x.n + (x.at && x.id !== 'fonte' ? ': última ' + qd(x.at) : ''); }) };
  }

  /* ---------- aviso: a leitura parou no meio da operação. Uma vez por parada e por aparelho, de memória, sem ler o banco ---------- */
  function vigia() {
    var G = global.GIA_DESC, h = G && R() && R().pode() && tenta(G.health, null), b = doc.getElementById('rb-parou'); if (!h) return;
    if (!h.parado) { if (b) b.remove(); return; } var s = Math.floor((h.desde || 0) / 1000), a = ag(); if (b || !s || a - s < 10 * MIN || a - s > 12 * H) return;
    var o = modelo(); if (!(o.C.falta > 0 || o.e.some(function (e) { return e.id === 'car' && e.st !== 'fim' && e.st !== 'nao'; }))) return;
    if (tenta(function () { return localStorage.getItem('giaRoboParou'); }, '') === String(s)) return;
    R().toast('rb-parou', '<b>A leitura do SPX parou às ' + hm(s) + '</b><small>Os números da operação são dessa hora. ' + (/sessão/.test(h.msg) ? 'Entre de novo no SPX no PC da leitura.' : 'Confira o PC da leitura.') + '</small><p>' + bot('GIA_ROBO_DIA.okParou(' + s + ')', 'Entendi') + '</p>');
  }
  /* ---------- aviso: TO com problema na descarga (pedido do Giovani, 31/12/2026). O SPX dá a quantidade por carreta (abnormal_unload_quantity), não qual TO: a tela diz isso.
   * Avisa quando a quantidade sobe numa carreta que está descarregando ou terminou há menos de 30 min. De memória, sem ler o banco. Para quem abre o Descarregamento. */
  var VPROB = 'giaRoboDescarga';
  function descarga() {
    var G = global.GIA_DESC, F = global.GIA_FM, u = tenta(function () { return currentUser; }, null), mg = G && u && tenta(G.merged, null), h = G && tenta(G.health, null); if (!mg || !mg.at || !h || h.parado) return;
    if (/^(OPERADOR|OPERADOR_CURSO|EXT|EXTERNO)$/.test(u.role || '') || !F || !F.podeVer || !F.podeVer('view-descarga')) return;
    var a = ag(), v = tenta(function () { return JSON.parse(localStorage.getItem(VPROB) || '{}'); }, {}) || {}, n = {}, l = [];
    mg.trips.forEach(function (t) { var p = Number(t.prob) || 0, viva = t.d0 > 0 && (!(t.d1 > 0) || a - t.d1 < 30 * MIN); if (!p || !viva) return; n[t.n] = Math.min(v[t.n] || 0, p); if (p > n[t.n]) l.push({ t: t, novo: p - n[t.n], p: p }); });
    var b = doc.getElementById('rb-desc'), k = l.map(function (x) { return x.t.n + x.p; }).join(); if (!l.length) { if (b) b.remove(); return; } if (b && b.__k === k) return; if (b) b.remove();
    b = R().toast('rb-desc', '<b>' + (l.length === 1 ? 'TO com problema na descarga' : 'TOs com problema na descarga') + '</b>' + l.slice(0, 4).map(function (x) { return '<div style="margin:8px 0;line-height:1.45"><b style="display:inline">' + esc(x.t.n) + '</b>' + (x.t.doca ? ', doca ' + esc(x.t.doca) : '') + '<br>' + pl(x.p, 'TO com problema', 'TOs com problema') + (x.novo < x.p ? ', ' + nf(x.novo) + ' a mais agora' : '') + '. Descarregadas ' + nf(x.t.desc) + ' de ' + nf(x.t.esp) + '.</div>'; }).join('') + (l.length > 4 ? '<small>E mais ' + pl(l.length - 4, 'carreta', 'carretas') + '.</small>' : '') + '<small>Confira antes de receber: pode virar erro no recebimento. A leitura diz quantas são, não qual TO. Veja no SPX.</small><p>' + bot('GIA_ROBO_DIA.verDesc()', 'Abrir o Descarregamento', 'primary') + bot('GIA_ROBO_DIA.okDesc()', 'Entendi') + '</p>');
    b.__k = k; b.__v = l.reduce(function (o, x) { o[x.t.n] = x.p; return o; }, n);
  }
  function okDesc() { var b = doc.getElementById('rb-desc'); if (!b) return; tenta(function () { localStorage.setItem(VPROB, JSON.stringify(b.__v)); }, null); b.remove(); }
  if (doc) { setInterval(function () { tenta(vigia, null); }, 60000); setTimeout(function () { tenta(vigia, null); }, 20000); setInterval(function () { tenta(descarga, null); }, 30000); setTimeout(function () { tenta(rele, null); setInterval(function () { tenta(rele, null); }, 120000); }, 45000 + Math.random() * 60000);   /* cada PC numa hora diferente: o segundo já vê o pedido do primeiro */
    var st = doc.createElement('style'); st.textContent = '.rb-c>.ip-fo{margin-top:0}.rb-op{flex-basis:100%}.rb-op>b{font-size:20px!important;line-height:1.35}.rb-et{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-top:12px}.rb-et>div[role=button]{cursor:pointer}.rb-et>div[role=button]:hover,.rb-et>div[role=button]:focus-visible{border-color:#fb923c}.rb-ec{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}.rb-ec strong{font-size:15px}.rb-ec i{font-style:normal;font-size:12.5px;font-weight:700;white-space:nowrap;color:#cbd5e1}.rb-ec i::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#64748b}i.rb-s-and::before{background:#fb923c}i.rb-s-fim::before{background:#22c55e}i.rb-s-par::before,i.rb-s-sem::before{background:#ef4444}.rb-et b{font-size:26px;line-height:1.1}.rb-et p{margin:6px 0 2px;font-size:14px;color:#cbd5e1}.rb-et small{font-size:13px;color:var(--text-muted);line-height:1.45}.rb-bom{color:#86efac!important}.rb-df>small:last-child{text-align:right;white-space:nowrap;line-height:1.5}'; doc.head.appendChild(st); }

  global.GIA_ROBO_DIA = {
    html: function (id) { return id === 'roborep' ? telaRep() : telaDia(); }, faixa: faixa, leituras: leituras, rele: rele, modelo: modelo, resumo: resumo, frase: frase, acha: acha, state: S,
    ir: function (v) { if (v === 'robo') return global.GIA_INV.sub('robo'); global.openView(v, '', doc.querySelector('.nav-item[onclick*="' + v + '"]')); },
    descarga: descarga, okDesc: okDesc, verDesc: function () { okDesc(); this.ir('view-descarga'); },
    verVoltam: function () { R().lista('Voltaram da rota 3 vezes ou mais', voltam()); }, okParou: function (s) { tenta(function () { localStorage.setItem('giaRoboParou', String(s)); }, null); var b = doc.getElementById('rb-parou'); if (b) b.remove(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
