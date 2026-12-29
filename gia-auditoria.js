/* G.ia (LM) — módulo "Gestão de Auditoria" (só leitura; não grava nada no banco).
 * Um botão no menu. O que é novo fica aqui; o que já existia continua no arquivo de origem e abre como sub-aba (lista ENCAIXES).
 *
 * De onde vem (extensão 1.9.58): giaFm/lmAud/<dia>
 *   est   hora da leitura, falhas, horas das mesas e dos veículos
 *   r/AT  g gaiola, vt, s 1 a conferir · 2 conferindo · 4 conferida, i/f/b pacotes inicial, final e bipados, m faltantes, x incorretos,
 *         t0/t1 começo e fim, o/n OPS e nome, vf a conferência fechou sem esta rota, v veículo, a situação da AT, sai hora da saída,
 *         c cidade, ms mesa, k0/k1 mesa ocupou e liberou, ub último bipe, nc não coube, ou outros removidos,
 *         vo faltantes que voltaram para a mesma rota depois do fechamento
 *   m/id  mesa: n nome, a ativa, o ocupada, d desde quando, at          fila: carros esperando
 *   giaFm/lmNoPiso/{rotas,est}  rotas de qualquer dia que não saíram, sem data (extensão 1.9.66): l[{at, g gaiola, q pacotes, dia, m tem motorista, v veículo, cid}]
 *   e, na extensão que vier depois da 1.9.69, sai[{...mesmo item, h hora da liberação no SPX, s hora em que o G.ia viu, st 1 confirmada, 0 sumiu da lista, mo ID do motorista}] = as de outro dia liberadas hoje; est.sai = quantas
 *   giaFm/lmAudBR/<dia>/<AT> (só ao abrir a rota): f faltantes, c não coube, x outros
 * Sem a 1.9.58, rotas, tempos e operadores saem da leitura antiga da conferência (db.auditLive); o resto mostra "—".
 * Regra: sem leitura é "—" com a hora da última, nunca zero, e sem afirmar a causa. */
(function (global) {
  'use strict';
  if (global.GIA_AUD) return;
  var doc = document, TZ = 'America/Campo_Grande', CASA = 'view-auditoria';
  var POUCOS = 39, MENOS = 5, MENOS_AVISO = 60 * 60, PARADA = 5 * 60, SEM_SAIR = 20 * 60, VELHO = 4 * 60, VELHO_CALMO = 13 * 60;
  var S = { sub: 'vivo', dia: '', bound: '', r: null, est: null, m: null, fila: null, unsubs: [], unsubsM: [], unsubsP: [], np: null, npEst: null, npErro: false, ant: {}, nsf: '', br: {}, ab: '', op: '', q: '', onda: '', sit: '', lim: 80, html: '', negado: false, cart: {}, M: null };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null ? '—' : Number(n).toLocaleString('pt-BR'); };
  var hm = function (s) { return s ? new Date(s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var diaDe = function (ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); };
  var hoje = function () { return diaDe(Date.now()); };
  var diaBR = function (d) { return d.slice(8) + '/' + d.slice(5, 7); };
  var agora = function () { return Math.floor(Date.now() / 1000); };
  /* Cor do tempo de conferência da rota (regra do Giovani, 26/12/2026): verde até 5:00, amarelo de 5:01 a 7:00, vermelho de 7:01 em diante. */
  var corTempo = function (s) { s = Math.floor(s); return s > 420 ? 'r' : s > 300 ? 'a' : 'v'; };
  var relogio = function (s) { s = Math.max(0, Math.floor(s)); return s < 3600 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : dur(s); };
  var dur = function (s) { if (s == null || !isFinite(s)) return '—'; var m = Math.round(s / 60); return s < 60 ? Math.max(0, Math.round(s)) + ' s' : m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };
  var media = function (l) { return l.length ? l.reduce(function (t, x) { return t + x; }, 0) / l.length : null; };
  var meio = function (l) { if (!l.length) return null; var a = l.slice().sort(function (x, y) { return x - y; }), k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
  var soma = function (l, f) { return l.reduce(function (t, x) { return t + (Number(f(x)) || 0); }, 0); };
  var seg = function (iso) { var t = Date.parse(iso || ''); return t ? Math.floor(t / 1000) : 0; };
  var norm = function (t) { return String(t || '').toUpperCase().replace(/\s+/g, ''); };
  var semAcento = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var libera = function (v) { var f = global.GIA_FM; return !(f && f.podeVer && !f.podeVer(v)); };
  function canSee() { var u = curUser(), c = global.GIA_CENTRAL; if (!u || isMesa() || !libera(CASA) || (c && c.outroHub && c.outroHub())) return false; return ['OPERADOR', 'OPERADOR_CURSO', 'EXT', 'EXTERNO'].indexOf(String(u.role || '').toUpperCase()) < 0; }
  var aberta = function () { var v = $(CASA); return !!(v && v.classList.contains('active')); };

  /* ---------- sub-abas ---------- */
  var GRUPOS = [
    ['Conferência', [['vivo', 'Ao vivo'], ['avisos', 'Avisos de agora'], ['abertas', 'Conferindo agora'], ['rotas', 'Rotas'], ['poucos', 'Poucos pacotes']]],
    ['No piso', [['noshow', 'Rotas no piso (noshow)'], ['noshowlista', 'Lista de rotas no piso']]],
    ['Operadores', [['ops', 'Resumo dos operadores'], ['opslista', 'Tempo por operador']]],
    ['Faltas e veículos', [['faltas', 'Faltantes e removidos'], ['menos', 'Fechadas com falta'], ['faltasrotas', 'Rotas com falta'], ['veiculos', 'Veículos']]],
    ['Mesas e saída', [['mesas', 'Mesas agora'], ['docagem', 'Tempo de docagem'], ['docamesa', 'Docagem por mesa'], ['mobile', 'Mobile Hub'], ['mobrotas', 'Rotas do Mobile'], ['xpt', 'XPT'], ['xptcid', 'XPT por cidade']]]
  ];
  /* telas que já existiam: [sub-aba, nome, tela, grupo]. O código e o dado continuam no arquivo de origem; aqui a tela só abre no lugar da sub-aba.
   * Quem tem acesso a uma delas sem ter o módulo continua com o botão próprio no menu. */
  var ENCAIXES = [
    ['incorretos', 'Incorretos', 'view-incorretos', 'Erros'], ['salvar', 'Salvamento de pacotes', 'view-salvamento-pacotes', 'Erros'],
    ['live', 'Mesas e rotas (antiga)', 'view-auditoria-live', 'Telas de antes'], ['opsant', 'Operadores (antiga)', 'view-auditoria-operadores', 'Telas de antes'],
    ['alertas', 'Alertas de tempo', 'view-auditoria-alertas', 'Telas de antes'], ['antigo', 'Monitor VT e lançar mesa', CASA, 'Telas de antes'], ['logs', 'Histórico de ações', 'view-logs', 'Telas de antes']
  ];
  var EXPLICA = {
    vivo: 'O dia em números. Toque num cartão para ver o que há por trás dele.', avisos: 'O que está parado e precisa de alguém.', abertas: 'Rotas abertas nas mesas neste momento.',
    rotas: 'Todas as rotas do dia. Toque numa para ver os horários e os BRs.', poucos: 'AT com ' + POUCOS + ' pacotes ou menos.', ops: 'Tempo e resultado de quem confere.', opslista: 'Toque numa pessoa para ver as rotas dela.',
    faltas: 'O que faltou e o que foi tirado das rotas.', menos: 'Rotas que a mesa fechou com mais de ' + MENOS + ' pacotes a menos.', faltasrotas: 'Toque numa rota para ver os BRs.', veiculos: 'Tipo de carro que o SPX registrou em cada rota.', mesas: 'Mesas do SPX, ocupadas e livres.', docagem: 'Quanto tempo a mesa fica ocupada com cada rota.', docamesa: 'O tempo de docagem em cada mesa.',
    mobile: 'Rotas de Miranda, Aquidauana, Bodoquena e Anastácio.', mobrotas: 'Toque numa rota para ver os horários e os BRs.', noshow: 'Rotas de outros dias que ainda não saíram.', noshowlista: 'Gaiola, AT, pacotes e desde que dia está parada.', xpt: 'O que está no piso, de hoje e de outros dias, até sair.', xptcid: 'O que saiu e o que falta, por cidade e por pessoa.'
  };
  var VEIC = { PASSEIO: 'Passeio', FIORINO: 'Fiorino', MOTO: 'Moto', VAN: 'Van', HR: 'HR', VUC: 'VUC' };
  var veic = function (r) { return r.v ? VEIC[r.v] || r.v.charAt(0) + r.v.slice(1).toLowerCase() : ''; };
  var MOB = ['miranda', 'aquidauana', 'bodoquena', 'anastacio'];

  /* ---------- Firebase: ouvintes; depois da primeira leitura só desce o que mudou ---------- */
  function solta(k) { S[k].forEach(function (u) { try { u(); } catch (_) {} }); S[k] = []; }
  function ouve(k, path, cb) { var r = fbdb().ref(path), h = r.on('value', function (s) { cb(s.val()); agenda(); }, function () { S.negado = true; agenda(); }); S[k].push(function () { r.off('value', h); }); }
  function bind() {
    if (!fbdb() || !canSee()) { if (S.bound) { solta('unsubs'); solta('unsubsM'); solta('unsubsP'); S.bound = ''; S.np = S.npEst = S.r = S.est = S.m = S.fila = null; } return; }
    var d = S.dia || hoje(), b = 'giaFm/lmAud/' + d;
    if (S.bound !== d) {
      solta('unsubs'); solta('unsubsM'); S.bound = d; S.r = S.est = S.m = S.fila = null; S.br = {}; S.negado = false;
      ouve('unsubs', b + '/r', function (v) { S.r = v; });
      ouve('unsubs', b + '/est', function (v) { S.est = v; if (v && v.at && d === hoje()) try { localStorage.setItem('giaAudUlt', v.at); } catch (_) {} });
    }
    if (aberta() && !S.unsubsM.length) { ouve('unsubsM', b + '/m', function (v) { S.m = v; }); ouve('unsubsM', b + '/fila', function (v) { S.fila = v; }); }   // mesas só com o módulo aberto
    else if (!aberta() && S.unsubsM.length) solta('unsubsM');
    if (aberta() && !S.unsubsP.length) [['np', 'rotas'], ['npEst', 'est']].forEach(function (x) { var r = fbdb().ref('giaFm/lmNoPiso/' + x[1]), h = r.on('value', function (s) { S[x[0]] = s.val(); S.npErro = false; agenda(); }, function () { S.npErro = true; agenda(); }); S.unsubsP.push(function () { r.off('value', h); }); });
    else if (!aberta() && S.unsubsP.length) solta('unsubsP');
  }
  function abreBR(at) {
    var d = fbdb(), k = S.bound + '/' + at, r = (S.r || {})[at]; if (!d || !r || !S.bound) return; var sig = [r.m, r.nc, r.ou, r.t1].join(); if (S.br[k] && S.br[k].sig === sig) return;
    S.br[k] = { sig: sig, v: S.br[k] && S.br[k].v }; d.ref('giaFm/lmAudBR/' + k).once('value').then(function (s) { S.br[k] = { sig: sig, v: s.val(), ok: true }; agenda(); }).catch(function () { S.br[k] = { sig: sig, erro: true }; agenda(); });
  }

  /* ---------- modelo ---------- */
  function romaneio() { var m = {}; try { global.GIA_ROTAS.rotas().forEach(function (r) { var c = {}; if (r.cidAud == null) { r.p.forEach(function (p) { var k = String(p.city || p.cidade || '').trim(); c[k] = (c[k] || 0) + 1; }); r.cidAud = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0] || ''; } m[norm(r.at)] = r; }); } catch (_) {} return m; }
  /* leitura antiga, para enquanto a extensão 1.9.58 não está no PC do LM */
  function antiga() {
    var live = null, o = {}; try { live = db.auditLive; } catch (_) {} if (!live || !live.lastSeenAt || !(live.details || []).length || diaDe(Date.parse(live.lastSeenAt) || 0) !== hoje()) return null;
    var pd = function (x) { try { return Math.floor((auditParseDate(x) || 0) / 1000) || null; } catch (_) { return seg(x) || null; } };
    live.details.forEach(function (x) {
      var at = norm(x && x.atTo); if (!at) return; var st = String(x.statusKey || '') + ' ' + String(x.status || ''), s = /IN_PROGRESS|EM ANDAMENTO|DOING|EM PROCESSO/i.test(st) ? 2 : /VALIDATED|VALIDADO|CONCLU|FINISH|DONE|COMPLETED/i.test(st.replace(/N[ÃA]O VALIDADO|NOT_VALIDATED/gi, '')) ? 4 : 1, op = String(x.auditOperator || ''), m = /ops\s*(\d+)/i.exec(op);
      o[at] = { g: x.corridor || '', s: s, i: x.initialTotal, f: s === 4 ? x.finalTotal : null, b: x.scanned, m: s === 4 ? x.missing : null, x: x.misclassified, t0: pd(x.startedAt), t1: s === 4 ? pd(x.finishedAt) : null, o: m ? m[1] : null, n: op.replace(/\[?ops\s*\d+\]?/i, '').trim() || null };
    });
    return { r: o, at: seg(live.lastSeenAt) };
  }
  function modelo() {
    var d = S.bound || hoje(), eHoje = d === hoje(), novo = !!(S.est && S.est.at), ant = !novo && eHoje ? antiga() : null, R = novo ? S.r || {} : ant ? ant.r : null, rom = eHoje ? romaneio() : {}, cidNp = {}, ag = agora(); if (eHoje) [].concat((S.np || {}).l || []).forEach(function (r) { if (r && r.at) cidNp[r.at] = r.cid; });
    var M = { dia: d, hoje: eHoje, novo: novo, at: novo ? seg(S.est.at) : ant ? ant.at : 0, l: [], tem: !!R };
    Object.keys(R || {}).forEach(function (at) { var r = R[at]; if (!r || !r.s) return; var x = Object.assign({ at: at }, r), p = rom[norm(at)]; x.onda = p ? p.onda : ''; x.cid = x.c || (p ? p.cidAud : '') || cidNp[at] || ''; x.g = x.g || (p ? p.cage : '—');
      x.tot = x.s === 4 && x.f != null ? Number(x.f) : Number(x.i) || 0; x.dt = x.s === 4 && x.t0 && x.t1 >= x.t0 ? x.t1 - x.t0 : null; x.mob = MOB.indexOf(semAcento(x.cid)) >= 0; M.l.push(x); });
    M.fim = M.l.filter(function (r) { return r.s === 4; }); M.and = M.l.filter(function (r) { return r.s === 2; }); M.pend = M.l.filter(function (r) { return r.s !== 4 && r.s !== 2 && !r.vf; }); M.semConf = M.l.filter(function (r) { return r.vf; });
    var calmo = !M.and.length && !M.pend.length;
    M.vivo = eHoje && M.at > 0 && ag - M.at <= (calmo ? VELHO_CALMO : VELHO);                                   // leitura recente: só com ela se fala do "agora"
    M.mesasEm = novo ? seg(S.est.mesasEm) : 0; M.atsEm = novo ? seg(S.est.atsEm) : 0;
    M.mesasOk = eHoje && !!S.m && M.mesasEm > 0 && ag - M.mesasEm <= (calmo ? VELHO_CALMO : VELHO);
    M.atsOk = M.atsEm > 0 && (!eHoje || ag - M.atsEm <= 15 * 60);
    M.tempos = M.fim.map(function (r) { return r.dt; }).filter(function (x) { return x != null; });
    M.mesas = Object.keys(S.m || {}).map(function (k) { return S.m[k]; }).filter(Boolean).sort(function (a, b) { return (Number((/\d+/.exec(a.n) || [999])[0])) - (Number((/\d+/.exec(b.n) || [999])[0])); });
    M.fila = (S.fila && S.fila.l) || []; M.por = {}; M.l.forEach(function (r) { M.por[r.at] = r; });
    /* previsão: o ritmo da última hora aplicado ao que falta. Com menos de 5 rotas fechadas nesse tempo não dá para prever. */
    var ini = M.l.reduce(function (t, r) { return r.t0 && (!t || r.t0 < t) ? r.t0 : t; }, 0), jan = Math.min(3600, ag - ini), ult = M.fim.filter(function (r) { return r.t1 > ag - 3600; }).length, falta = M.pend.length + M.and.length;
    M.falta = falta; M.ritmo = M.vivo && ini && jan > 600 && ult >= 5 ? ult / jan : 0; M.prev = M.ritmo && falta ? M.at + falta / M.ritmo : 0;
    return M;
  }
  var poucas = function (M) { return M.l.filter(function (r) { return !r.vf && r.tot > 0 && r.tot <= POUCOS; }); };
  /* mesa que fechou a rota com mais de 5 pacotes a menos (pedido do Giovani, 28/12/2026): faltantes + não coube + outros tirados.
   * O faltante chega na leitura seguinte ao fechamento; o "não coube" só depois, quando a extensão lê a rota. */
  /* vo = faltantes que voltaram para a mesma rota depois de a mesa fechar (extensão nova); o faltante do SPX não se corrige sozinho. */
  var volta = function (r) { return Math.min(Number(r.vo) || 0, Number(r.m) || 0); };
  var fechouSem = function (r) { return (Number(r.m) || 0) + (Number(r.nc) || 0) + (Number(r.ou) || 0); };
  var aMenos = function (r) { return fechouSem(r) - volta(r); };
  var comMenos = function (M) { return M.fim.filter(function (r) { return aMenos(r) > MENOS; }); };
  /* pacotes desta rota que outra mesa bipou e que não voltaram para ela: { rota onde está: quantos } */
  function emOutraRota(M) {
    var o = {}, I = global.GIA_INC && GIA_INC.state; if (!I || I.boundDay !== M.dia) return o;
    Object.keys(I.recs || {}).forEach(function (k) { var x = I.recs[k]; if (!x || !x.rotaCertaAt || !x.achadoEm || (x.resultado && x.resultado.tipo === 'BUSCADO')) return; var at = norm(x.rotaCertaAt), g = String(x.achadoEm); (o[at] = o[at] || {})[g] = (o[at][g] || 0) + 1; });
    return o;
  }
  /* o que se sabe do motivo. O SPX só escreve motivo do que foi tirado; do faltante, não. */
  function porque(r, fora) {
    var l = [], f = fora[norm(r.at)] || {}, gs = Object.keys(f).sort(function (a, b) { return f[b] - f[a]; }), v = volta(r), n = Math.min((Number(r.m) || 0) - v, soma(gs, function (g) { return f[g]; })), resto = (Number(r.m) || 0) - v - n;
    if (r.i && r.b != null && r.b < r.i / 2) l.push('Fechou com só ' + nf(r.b) + ' de ' + nf(r.i) + ' bipados');
    if (v) l.push('Fechou com ' + nf(fechouSem(r)) + ' a menos; ' + nf(v) + (v === 1 ? ' voltou' : ' voltaram') + ' para a rota depois');
    if (n) l.push(nf(n) + (n === 1 ? ' bipado' : ' bipados') + ' em outra rota: ' + gs.slice(0, 3).join(', ') + (gs.length > 3 ? ' e mais ' + (gs.length - 3) : ''));
    if (r.nc) l.push(nf(r.nc) + (r.nc === 1 ? ' não coube' : ' não couberam') + ' no veículo');
    if (r.ou) l.push(nf(r.ou) + (r.ou === 1 ? ' tirado' : ' tirados') + ' por outro motivo');
    if (resto > 0) l.push(nf(resto) + (resto === 1 ? ' não achado' : ' não achados') + ', sem motivo no SPX: verificar com a mesa');
    return l;
  }
  var mesaDaRota = function (r) { return r.ms || 'mesa não informada'; };
  /* o que precisa de alguém agora. Sem leitura recente não se conclui nada. */
  function avisos(M) {
    var a = [], ag = agora(); if (!M.vivo) return a;
    if (M.novo) M.and.forEach(function (r) { if (r.ub && ag - r.ub >= PARADA) a.push({ q: 'lider', p: 2, t: 'Rota ' + r.g + ' sem bipe há ' + dur(ag - r.ub), d: quem(r) + (r.ms ? ' · ' + r.ms : '') + ' · ' + nf(r.b) + ' de ' + nf(r.i) + ' bipados', at: r.at }); });
    if (M.mesasOk && S.fila && M.pend.length) M.mesas.forEach(function (m) {
      if (!m.a || m.o || !m.d || ag - m.d < PARADA) return;
      var c = M.fila.filter(function (f) { return f.ms && norm(f.ms) === norm(m.n); })[0], soltos = M.fila.filter(function (f) { return !f.ms; }).length, h = 'há ' + dur(ag - m.d);
      if (c) a.push({ q: 'lider', p: 1, t: m.n + ' parada ' + h, d: 'Já tem carro para ela' + (c.g ? ': rota ' + c.g : '') + (c.q ? ', na fila desde ' + hm(c.q) : '') });
      else if (soltos) a.push({ q: 'lider', p: 1, t: m.n + ' parada ' + h, d: soltos + (soltos > 1 ? ' carros esperam' : ' carro espera') + ' na fila do SPX, sem mesa definida' });
      else a.push({ q: 'frota', p: 3, t: m.n + ' livre e sem carro ' + h, d: 'Nenhum carro na fila do SPX para esta mesa. Ainda há ' + M.pend.length + ' rotas a conferir.' });
    });
    var fora = emOutraRota(M); comMenos(M).filter(function (r) { return r.t1 && ag - r.t1 <= MENOS_AVISO; }).sort(function (x, y) { return aMenos(y) - aMenos(x); }).forEach(function (r) { a.push({ q: 'lider', p: 0, t: 'Rota ' + r.g + ' fechou com ' + nf(aMenos(r)) + ' pacotes a menos', d: hm(r.t1) + ' · ' + quem(r) + ' · ' + mesaDaRota(r) + ' · ' + porque(r, fora).join(' · '), at: r.at }); });
    if (M.atsOk) M.fim.forEach(function (r) { if (r.a != null && r.a < 3 && r.t1 && ag - r.t1 >= SEM_SAIR && M.atsEm > r.t1) a.push({ q: 'lider', p: 4, t: 'Rota ' + r.g + ' conferida e ainda não saiu', d: 'Pronta há ' + dur(ag - r.t1) + (r.ms ? ' · ' + r.ms : '') + (r.v ? ' · ' + veic(r) : ' · sem veículo no SPX'), at: r.at }); });
    return a.sort(function (x, y) { return x.p - y.p; });
  }
  var quem = function (r) { return r.o || r.n ? (r.o ? '[' + r.o + '] ' : '') + (r.n || 'nome não informado') : 'não informado'; };

  /* ---------- peças da tela ---------- */
  /* cartão: o toque abre o detalhe (DET, mais abaixo). O número do detalhe é o mesmo do cartão, guardado aqui ao desenhar. */
  var kpi = function (id, t, v, sub, cls) { S.cart[id] = { t: t, v: v, sub: sub }; return GIA_VIZ.cartao('aud:' + id, t, v, sub, cls); };
  var kpis = function (l) { return '<div class="fm-kpis">' + l.join('') + '</div>'; };
  var AZUL = '#38bdf8', VERDE = '#34d399', AMARELO = '#fbbf24', VERMELHO = '#fb7185', LILAS = '#a78bfa', CINZA = '#64748b', CORES = [AZUL, LILAS, VERDE, AMARELO, VERMELHO, '#22d3ee', '#f472b6'];
  /* soma ou média por hora do dia. A hora que ainda corre sai em cinza, porque está incompleta. */
  var horaDe = function (s) { return Number(new Date(s * 1000).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: TZ }).slice(0, 2)) % 24; };
  function porHora(M, l, quando, valor, ehMedia) {
    var h = {}, ks; l.forEach(function (r) { var t = quando(r); if (!t) return; var k = horaDe(t); (h[k] = h[k] || []).push(Number(valor(r)) || 0); }); ks = Object.keys(h).map(Number).sort(function (a, b) { return a - b; }); if (!ks.length) return [];
    var o = [], ag = M.vivo ? horaDe(agora()) : -1; for (var k = ks[0]; k <= ks[ks.length - 1]; k++) { var v = h[k]; if (!v && ehMedia) continue; var t = v ? v.reduce(function (a, b) { return a + b; }, 0) : 0; o.push({ l: k + 'h' + (k === ag ? ' agora' : ''), v: ehMedia ? Math.round(t / v.length * 10) / 10 : t, c: k === ag ? CINZA : '' }); }
    return o;
  }
  var fechadasHora = function (M) { return GIA_VIZ.barras('Rotas conferidas por hora', porHora(M, M.fim, function (r) { return r.t1; }, function () { return 1; }), AZUL, 'rotas'); };
  var tempoHora = function (M, l, t) { return GIA_VIZ.barras(t || 'Tempo médio de conferência por hora (min)', porHora(M, l.filter(function (r) { return r.dt != null; }), function (r) { return r.t1; }, function (r) { return r.dt / 60; }, true), LILAS, 'min'); };
  var caixa = function (t, h, nota) { return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + t + '</div>' + (nota ? '<div class="aud-nota">' + nota + '</div>' : '') + h + '</div>'; };
  var tab = function (cab, rows, vazio) { return rows.length ? '<div class="aud-tab"><table class="data-table"><thead><tr>' + cab.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return r.html || '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="aud-nota">' + (vazio || 'Nada por aqui.') + '</div>'; };
  var lig = function (t, fn, v) { return '<button type="button" class="aud-lig" onclick="GIA_AUD.' + fn + '(\'' + esc(String(v).replace(/['\\]/g, '')) + '\')">' + t + '</button>'; };
  var ultima = function (s) { return s ? 'última leitura ' + hm(s) : 'ainda sem leitura'; };
  var barra = function (n, t) { return '<div class="aud-b"><i style="width:' + (t ? Math.min(100, n / t * 100) : 0) + '%"></i></div>'; };
  var falta157 = function () { return '<div class="aud-nota">Esta parte depende da extensão 1.9.58 no PC do LM. ' + (S.negado ? 'O banco não liberou esta leitura para o seu acesso.' : 'Ainda não chegou leitura dela neste dia.') + '</div>'; };
  function situ(r) { return r.vf ? ['Ficou sem conferir', 'bad'] : r.s === 2 ? ['Conferindo', 'sync'] : r.s === 4 ? (r.a >= 3 ? ['Saiu', 'on'] : ['Conferida', 'on']) : ['A conferir', 'wait']; }
  var chip = function (r) { var s = situ(r); return '<span class="fm-chip ' + (s[1] === 'bad' ? 'err' : s[1]) + '">' + s[0] + '</span>'; };

  /* ---------- telas: página curta. Ou são cartões e gráficos, ou é uma lista só ---------- */
  function vivo(M) {
    var ps = poucas(M), av = avisos(M), v = function (x) { return M.vivo ? nf(x) : '—'; }, ocup = M.mesas.filter(function (m) { return m.a && m.o; }).length, ativ = M.mesas.filter(function (m) { return m.a; }).length, conf = {}, log = 0;
    M.and.forEach(function (r) { if (r.o || r.n) conf[r.o || r.n] = 1; }); try { Object.values(global.GIA_INC.state.mesaOps || {}).forEach(function (e) { if (e && e.at && Date.now() - Number(e.at) < 45 * 60000) log++; }); } catch (_) {}
    var tot = M.l.length - M.semConf.length, saiu = M.fim.filter(function (r) { return r.a >= 3; }).length;
    return kpis(quadradinhos(M).concat([
      kpi('mesas', 'Mesas ocupadas no SPX', M.mesasOk ? (ativ ? ocup + ' de ' + ativ : '0') : '—', (M.mesasOk ? (ativ ? '' : 'mesas desativadas no SPX agora · ') : (M.novo ? ultima(M.mesasEm) : 'depende da extensão 1.9.58') + ' · ') + v(Object.keys(conf).length) + ' conferentes agora' + (M.hoje && log ? ' · ' + log + ' com login no G.ia' : '')),
      kpi('pend', 'Rotas a conferir', nf(M.pend.length), 'de ' + nf(tot) + ' do dia' + (M.semConf.length ? ' · ' + nf(M.semConf.length) + (M.semConf.length === 1 ? ' ficou' : ' ficaram') + ' sem conferir' : ''), M.pend.length ? 'warn' : 'ok'),
      kpi('and', 'Conferindo agora', v(M.and.length), M.vivo ? 'rotas abertas nas mesas' : ultima(M.at)),
      kpi('fim', 'Rotas conferidas', nf(M.fim.length), tot ? Math.round(M.fim.length / tot * 100) + '% do dia' : '', 'ok'),
      kpi('tempo', 'Tempo médio por rota', dur(media(M.tempos)), M.tempos.length ? 'metade levou até ' + dur(meio(M.tempos)) : 'nenhuma rota fechada ainda'),
      kpi('prev', 'Previsão de término', M.prev ? hm(M.prev) : '—', !M.vivo ? ultima(M.at) : !M.falta ? 'nada pendente na conferência aberta' : M.prev ? 'faltam ' + M.falta + ' · ' + Math.round(M.ritmo * 3600) + ' rotas por hora' : 'precisa de 5 rotas fechadas na última hora'),
      M.hoje ? kpi('avisos', 'Avisos de agora', M.vivo ? nf(av.length) : '—', M.vivo ? (av.length ? av.filter(function (a) { return a.q === 'lider'; }).length + ' para a liderança · ' + av.filter(function (a) { return a.q === 'frota'; }).length + ' para a frota' : 'nada parado agora') : ultima(M.at), M.vivo && av.length ? 'bad' : '') : '',
      kpi('falta', 'Pacotes faltantes', nf(soma(M.fim, function (r) { return r.m; })), 'em ' + nf(M.fim.filter(function (r) { return r.m; }).length) + ' rotas', 'warn'),
      kpi('nc', 'Não coube no veículo', M.novo ? nf(soma(M.fim, function (r) { return r.nc; })) : '—', M.novo ? 'pacotes tirados · ' + nf(M.fim.filter(function (r) { return r.nc == null; }).length) + ' rotas ainda não lidas' : 'depende da extensão 1.9.58'),
      kpi('x', 'Incorretos', nf(soma(M.l, function (r) { return r.x; })), 'bipados na rota errada'),
      kpi('poucos', 'Rotas com ' + POUCOS + ' ou menos', nf(ps.length), ps.length ? 'pacotes na AT' : 'nenhuma até agora', ps.length ? 'warn' : '')
    ])) + graficosVivo(M) + GIA_VIZ.graficos([fechadasHora(M), situacao(M, saiu)]);
  }
  var situacao = function (M, saiu) { return GIA_VIZ.rosca('Situação das rotas', [{ l: 'A conferir', v: M.pend.length, c: AMARELO }, { l: 'Conferindo', v: M.vivo ? M.and.length : null, c: AZUL }].concat(M.atsEm ? [{ l: 'Conferidas, ainda no hub', v: M.fim.length - saiu, c: LILAS }, { l: 'Já saíram', v: saiu, c: VERDE }] : [{ l: 'Conferidas', v: M.fim.length, c: VERDE }]), 'rotas'); };
  function telaAvisos(M) {
    if (!M.hoje) return caixa('Avisos de agora', '<div class="aud-nota">Os avisos são só do dia de hoje.</div>');
    var av = avisos(M), lista = function (q) { return av.filter(function (a) { return a.q === q; }).slice(0, 30).map(function (a) { return '<div class="aud-av ' + q + '"><b>' + esc(a.t) + '</b><span>' + esc(a.d) + '</span>' + (a.at ? lig('Ver rota', 'rota', a.at) : '') + '</div>'; }).join(''); }, L = lista('lider'), F = lista('frota');
    return '<div class="aud-duas">' + caixa('Para a liderança', L || '<div class="aud-nota">' + (M.vivo ? 'Nada parado agora.' : 'Sem leitura recente para dizer: ' + ultima(M.at) + '.') + '</div>', 'Rota fechada na última hora com mais de ' + MENOS + ' a menos, mesa ou rota parada há ' + PARADA / 60 + ' min, rota pronta há ' + SEM_SAIR / 60 + ' min sem sair.') +
      caixa('Para o time de frota', F || '<div class="aud-nota">' + (M.vivo && M.mesasOk ? 'Nenhuma mesa livre sem carro na fila.' : 'Sem leitura recente das mesas: ' + ultima(M.mesasEm) + '.') + '</div>', 'Mesa livre, com rota a conferir, e nenhum carro na fila do SPX.') + '</div>';
  }
  function listaPoucos(M) {
    var ps = poucas(M).sort(function (a, b) { return a.tot - b.tot; });
    return caixa(nf(ps.length) + (ps.length === 1 ? ' rota' : ' rotas') + ' com ' + POUCOS + ' pacotes ou menos', tab(['Gaiola', 'Onda', 'Pacotes', 'Veículo', 'Situação'], ps.map(function (r) { return [lig(esc(r.g), 'rota', r.at), r.onda || '—', '<b>' + nf(r.tot) + '</b>' + (r.s === 4 && r.i > POUCOS ? ' (eram ' + nf(r.i) + ')' : ''), esc(veic(r) || '—'), chip(r)]; }), 'Nenhuma até agora.'));
  }
  function abertas(M) {
    var ag = agora(); if (!M.hoje) return caixa('Conferindo agora', '<div class="aud-nota">Só vale para o dia de hoje.</div>');
    return caixa('Conferindo agora', !M.vivo ? '<div class="aud-nota">— ' + ultima(M.at) + '</div>' : M.and.length ? '<div class="aud-cards">' + M.and.sort(function (a, b) { return (a.t0 || 0) - (b.t0 || 0); }).map(function (r) {
      var t = r.t0 ? ag - r.t0 : 0; return '<button type="button" class="aud-c" onclick="GIA_AUD.rota(\'' + esc(r.at) + '\')"><span><b>' + esc(r.g) + '</b><em class="' + corTempo(t) + '">' + relogio(t) + '</em></span>' + barra(r.b, r.i) + '<span>' + nf(r.b) + ' de ' + nf(r.i) + '</span><small>' + esc(quem(r)) + '</small><small>' + [r.ms, veic(r), r.x ? nf(r.x) + ' incorretos' : ''].filter(Boolean).map(esc).join(' · ') + '</small></button>'; }).join('') + '</div>' : '<div class="aud-nota">Nenhuma rota aberta agora.</div>', 'Verde até 5:00, amarelo de 5:01 a 7:00, vermelho de 7:01 em diante.');
  }
  var SITS = [['', 'Todas'], ['pend', 'A conferir'], ['and', 'Conferindo'], ['fim', 'Conferidas'], ['parada', 'Conferidas sem sair'], ['falta', 'Com faltante'], ['nc', 'Não coube'], ['x', 'Com incorreto'], ['pouco', POUCOS + ' ou menos'], ['vf', 'Ficou sem conferir']];
  function filtra(M) {
    var q = norm(S.q), f = { pend: function (r) { return M.pend.indexOf(r) >= 0; }, and: function (r) { return r.s === 2; }, fim: function (r) { return r.s === 4; }, parada: function (r) { return r.s === 4 && r.a != null && r.a < 3; }, falta: function (r) { return r.m > 0; }, nc: function (r) { return r.nc > 0; }, x: function (r) { return r.x > 0; }, pouco: function (r) { return !r.vf && r.tot > 0 && r.tot <= POUCOS; }, vf: function (r) { return r.vf; } }[S.sit];
    var l = M.l.filter(function (r) { return (!f || f(r)) && (!S.onda || r.onda === S.onda); });
    if (q) { var ex = l.filter(function (r) { return norm(r.g) === q; }); l = ex.length ? ex : l.filter(function (r) { return [r.g, r.at, r.n, r.o, r.ms, veic(r), r.cid].some(function (x) { return norm(x).indexOf(q) >= 0; }); }); }
    return l.sort(function (a, b) { return (b.t0 || 0) - (a.t0 || 0) || String(a.g).localeCompare(String(b.g), 'pt', { numeric: true }); });
  }
  function brs(at) {
    abreBR(at); var c = S.br[S.bound + '/' + at], v = c && c.v, sp = function (t) { return String(t || '').split(',').filter(Boolean); };
    if (c && c.erro) return '<div class="aud-nota">Não consegui ler os BRs desta rota agora.</div>'; if (!c || !c.ok) return '<div class="aud-nota">Buscando os BRs...</div>';
    if (!v) return '<div class="aud-nota">Os BRs desta rota ainda não foram lidos no SPX.</div>';
    var MOT = { naocoube: 'não coube', avaria: 'avaria', outro: 'motivo não informado' }, bloco = function (t, l) { return l.length ? '<div class="aud-brs"><b>' + t + ' (' + l.length + ')</b><div>' + l.map(function (b) { return '<span>' + esc(b) + '</span>'; }).join('') + '</div></div>' : ''; };
    return (bloco('Faltantes', sp(v.f)) + bloco('Não coube', sp(v.c)) + bloco('Outros removidos', sp(v.x).map(function (x) { var p = x.split('|'); return p[0] + ' · ' + (MOT[p[1]] || p[1] || 'motivo não informado'); }))) || '<div class="aud-nota">Sem faltante nem removido nesta rota.</div>';
  }
  function detalhe(r) {
    var p = function (t, v) { return '<span>' + t + ' <b>' + v + '</b></span>'; }, falta = r.s === 4;
    return '<div class="aud-det"><div>' + p('AT', esc(r.at)) + p('Cidade', esc(r.cid || '—')) + p('Começou', hm(r.t0)) + p('Terminou', hm(r.t1)) + p('Saiu', r.sai ? hm(r.sai) : '—') + p('Mesa', esc(r.ms || '—')) + p('Mesa ocupada', r.k0 ? hm(r.k0) + ' a ' + (r.k1 ? hm(r.k1) + ' (' + dur(r.k1 - r.k0) + ')' : 'agora') : '—') + p('Pacotes no começo', nf(r.i)) + p('No fim', r.f == null ? '—' : nf(r.f)) + p('Outros removidos', r.ou == null ? '—' : nf(r.ou)) + '</div>' + (S.est && falta ? brs(r.at) : '') + '</div>';
  }
  function tabRotas(M, l, lim) {
    return tab(['Gaiola', 'Onda', 'Situação', 'Pacotes', 'Tempo', 'Quem conferiu', 'Faltou', 'Não coube', 'Incorretos', 'Veículo', 'Saiu'], l.slice(0, lim).map(function (r) {
      var ab = S.ab === r.at; return { html: '<tr class="aud-l" onclick="GIA_AUD.abre(\'' + esc(r.at) + '\')"><td><b>' + (ab ? '▾ ' : '▸ ') + esc(r.g) + '</b></td><td>' + (r.onda || '—') + '</td><td>' + chip(r) + '</td><td>' + (r.s === 2 ? nf(r.b) + ' de ' + nf(r.i) : nf(r.tot)) + (!r.vf && r.tot > 0 && r.tot <= POUCOS ? ' <span class="fm-chip wait">poucos</span>' : '') + '</td><td>' + (r.dt != null ? dur(r.dt) : r.s === 2 && r.t0 && M.vivo ? dur(agora() - r.t0) + ' até agora' : '—') + '</td><td>' + (r.o || r.n ? esc(quem(r)) : '—') + '</td><td>' + (r.s === 4 ? nf(r.m) : '—') + '</td><td>' + nf(r.nc) + '</td><td>' + nf(r.s === 1 || r.vf ? null : r.x) + '</td><td>' + esc(veic(r) || '—') + '</td><td>' + (r.sai ? hm(r.sai) : '—') + '</td></tr>' + (ab ? '<tr><td colspan="11">' + detalhe(r) + '</td></tr>' : '') };
    }), 'Nenhuma rota com esse filtro.');
  }
  function rotas(M) {
    var l = filtra(M), t = l.map(function (r) { return r.dt; }).filter(function (x) { return x != null; });
    return '<div class="aud-f"><input id="aud-q" class="form-control" placeholder="Gaiola, AT, nome, OPS ou mesa" value="' + esc(S.q) + '" oninput="GIA_AUD.q(this.value)"><select class="form-control" onchange="GIA_AUD.onda(this.value)">' + ['', 'AM1', 'AM2', 'PM'].map(function (o) { return '<option value="' + o + '"' + (S.onda === o ? ' selected' : '') + '>' + (o || 'Todas as ondas') + '</option>'; }).join('') + '</select></div><div class="aud-chips">' + SITS.map(function (s) { return '<button type="button" class="' + (S.sit === s[0] ? 'on' : '') + '" onclick="GIA_AUD.sit(\'' + s[0] + '\')">' + s[1] + '</button>'; }).join('') + '</div>' +
      caixa(nf(l.length) + (l.length === 1 ? ' rota' : ' rotas') + (t.length ? ' · tempo médio ' + dur(media(t)) : ''), tabRotas(M, l, S.lim) + (l.length > S.lim ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_AUD.mais()">Mostrar mais ' + Math.min(80, l.length - S.lim) + '</button>' : ''), M.hoje ? 'A onda vem do romaneio de hoje; sem ele carregado fica "—".' : 'A onda só aparece no dia de hoje.');
  }
  function porPessoa(M) {
    var o = {}; M.l.forEach(function (r) { var k = r.o || r.n; if (!k || (r.s !== 4 && r.s !== 2)) return; (o[k] = o[k] || { k: k, r: r, l: [] }).l.push(r); });
    var L = Object.keys(o).map(function (k) { var x = o[k]; x.l.sort(function (a, b) { return (a.t0 || 0) - (b.t0 || 0); }); x.f = x.l.filter(function (r) { return r.s === 4; }); x.t = x.f.map(function (r) { return r.dt; }).filter(function (v) { return v != null; }); x.ab = x.l.filter(function (r) { return r.s === 2; })[0];
      x.iv = []; x.l.forEach(function (r, i) { var a = x.l[i - 1]; if (a && a.t1 && r.t0 > a.t1 && r.t0 - a.t1 < 7200) x.iv.push(r.t0 - a.t1); }); x.pc = soma(x.f, function (r) { return r.b; }); return x; }).sort(function (a, b) { return b.f.length - a.f.length || b.pc - a.pc; });
    return L;
  }
  function operadores(M) {
    var L = porPessoa(M), iv = [], nome = function (x) { return x.r.n || quem(x.r); }; L.forEach(function (x) { iv = iv.concat(x.iv); });
    var lentos = L.filter(function (x) { return x.t.length >= 2; }).sort(function (a, b) { return media(b.t) - media(a.t); });
    return kpis([kpi('opdia', 'Conferentes no dia', nf(L.length), M.vivo ? L.filter(function (x) { return x.ab; }).length + ' com rota aberta agora' : ultima(M.at)), kpi('tempo', 'Tempo médio por rota', dur(media(M.tempos)), 'todos os conferentes'), kpi('oprotas', 'Rotas por conferente', L.length ? (M.fim.length / L.length).toFixed(1).replace('.', ',') : '—', 'média do dia'), kpi('opentre', 'Entre uma rota e outra', dur(meio(iv)), iv.length ? 'valor do meio, da mesma pessoa' : 'sem duas rotas da mesma pessoa')]) +
      GIA_VIZ.graficos([GIA_VIZ.deitadas('Quem mais conferiu (rotas)', L.filter(function (x) { return x.f.length; }).slice(0, 10).map(function (x) { return { l: nome(x), v: x.f.length }; }), AZUL), GIA_VIZ.deitadas('Maior tempo médio por rota', lentos.slice(0, 10).map(function (x) { return { l: nome(x), v: media(x.t), tx: dur(media(x.t)) + ' em ' + x.t.length + ' rotas' }; }), LILAS)]);
  }
  function opsLista(M) {
    var L = porPessoa(M);
    return caixa('Quem conferiu', tab(['OPS e nome', 'Rotas', 'Tempo médio', 'Agora', 'Entre rotas', 'Pacotes', 'Faltou', 'Incorretos'], L.map(function (x) {
        var ab = S.op === x.k; return { html: '<tr class="aud-l" onclick="GIA_AUD.oper(\'' + esc(String(x.k).replace(/['\\]/g, '')) + '\')"><td><b>' + (ab ? '▾ ' : '▸ ') + esc(quem(x.r)) + '</b></td><td>' + nf(x.f.length) + '</td><td>' + dur(media(x.t)) + '</td><td>' + (!M.vivo ? '—' : x.ab ? esc(x.ab.g) + (x.ab.t0 ? ', ' + dur(agora() - x.ab.t0) : '') : 'sem rota aberta') + '</td><td>' + dur(meio(x.iv)) + '</td><td>' + nf(x.pc) + '</td><td>' + nf(soma(x.f, function (r) { return r.m; })) + '</td><td>' + nf(soma(x.l, function (r) { return r.x; })) + '</td></tr>' +
          (ab ? '<tr><td colspan="8"><div class="aud-det">' + tab(['Rota', 'Começou', 'Terminou', 'Tempo', 'Pacotes', 'Faltou', 'Incorretos', 'Veículo'], x.l.map(function (r) { return [lig(esc(r.g), 'rota', r.at), hm(r.t0), r.t1 ? hm(r.t1) : 'conferindo', dur(r.dt), nf(r.b), r.s === 4 ? nf(r.m) : '—', nf(r.x), esc(veic(r) || '—')]; })) + '</div></td></tr>' : '') };
      }), 'Ninguém conferiu rota neste dia até agora.'), 'Faltante e incorreto são da rota que a pessoa conferiu; não dizem quem errou na separação.');
  }
  function faltas(M) {
    var F = M.fim, ler = F.filter(function (r) { return r.nc == null; }).length, sm = function (k) { return soma(F, function (r) { return r[k]; }); }, top = F.filter(function (r) { return r.m > 0; }).sort(function (a, b) { return b.m - a.m; });
    return kpis([kpi('falta', 'Faltantes', nf(sm('m')), 'em ' + F.filter(function (r) { return r.m; }).length + ' rotas', 'warn'), kpi('nc', 'Não coube no veículo', M.novo ? nf(sm('nc')) : '—', M.novo ? 'em ' + F.filter(function (r) { return r.nc; }).length + ' rotas' : 'depende da extensão 1.9.58'), kpi('ou', 'Outros removidos', M.novo ? nf(sm('ou')) : '—', 'avaria e outros motivos'), kpi('ler', 'Rotas ainda não lidas', M.novo ? nf(ler) : '—', 'o "não coube" é lido depois que a rota sai')]) +
      GIA_VIZ.graficos([GIA_VIZ.rosca('Por que o pacote não foi', [{ l: 'Faltante', v: sm('m'), c: AMARELO }, { l: 'Não coube', v: M.novo ? sm('nc') : null, c: AZUL }, { l: 'Outros removidos', v: M.novo ? sm('ou') : null, c: LILAS }], 'pacotes'), top.length ? GIA_VIZ.barras('Faltantes por hora da conferência', porHora(M, F, function (r) { return r.t1; }, function (r) { return r.m; }), AMARELO, 'pacotes') : '', GIA_VIZ.deitadas('Rotas com mais faltantes', top.slice(0, 8).map(function (r) { return { l: r.g + (r.cid ? ' · ' + r.cid : ''), v: r.m }; }), AMARELO)]);
  }
  function telaMenos(M) {
    var f = M.fim.filter(function (r) { return fechouSem(r) > MENOS; }).sort(function (a, b) { return aMenos(b) - aMenos(a); }), vs = soma(f, volta), fora = emOutraRota(M);
    return caixa(nf(f.length) + ' de ' + nf(M.fim.length) + ' rotas fechadas · ' + nf(soma(f, aMenos)) + ' pacotes a menos' + (vs ? ' · ' + nf(vs) + ' voltaram depois' : ''), tab(['Gaiola', 'Fechou', 'A menos', 'Por quê', 'Quem fechou', 'Mesa', 'Saiu'], f.slice(0, S.lim).map(function (r) {
      var ab = S.ab === r.at; return { html: '<tr class="aud-l" onclick="GIA_AUD.abre(\'' + esc(r.at) + '\')"><td><b>' + (ab ? '▾ ' : '▸ ') + esc(r.g) + '</b></td><td>' + hm(r.t1) + '</td><td><b>' + nf(aMenos(r)) + '</b> de ' + nf(r.i) + '</td><td class="aud-pq">' + porque(r, fora).map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</td><td>' + esc(quem(r)) + '</td><td>' + esc(r.ms || '—') + '</td><td>' + (r.sai ? hm(r.sai) : '—') + '</td></tr>' + (ab ? '<tr><td colspan="7">' + detalhe(r) + '</td></tr>' : '') };
    }), 'Nenhuma rota fechada com mais de ' + MENOS + ' a menos até agora.') + (f.length > S.lim ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_AUD.mais()">Mostrar mais ' + Math.min(80, f.length - S.lim) + '</button>' : ''), 'A menos = faltantes, não coube e outros tirados. Toque na rota para ver os BRs. O "não coube" chega alguns minutos depois do fechamento.');
  }
  function faltasRotas(M) {
    var f = M.fim.filter(function (r) { return r.m || r.nc || r.ou; }).sort(function (a, b) { return (b.m || 0) + (b.nc || 0) + (b.ou || 0) - (a.m || 0) - (a.nc || 0) - (a.ou || 0); });
    return caixa('Rotas com faltante ou pacote tirado', tabRotas(M, f, S.lim) + (f.length > S.lim ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_AUD.mais()">Mostrar mais</button>' : ''), '"Não coube" é o motivo escrito no SPX quando tiram o pacote da rota. Toque na rota para ver os BRs.');
  }
  function veiculos(M) {
    if (!M.novo) return caixa('Veículos', falta157());
    var g = {}; M.l.forEach(function (r) { if (r.vf) return; var k = veic(r) || 'Sem carro no SPX ainda'; (g[k] = g[k] || []).push(r); });
    var ks = Object.keys(g).sort(function (a, b) { return g[b].length - g[a].length; });
    var com = ks.filter(function (k) { return k !== 'Sem carro no SPX ainda'; }), tm = function (k) { return media(g[k].map(function (r) { return r.dt; }).filter(function (x) { return x != null; })); };
    return kpis(ks.map(function (k) { return kpi('veic-' + k, esc(k), nf(g[k].length), 'rotas · ' + nf(soma(g[k], function (r) { return r.tot; })) + ' pacotes'); })) +
      GIA_VIZ.graficos([GIA_VIZ.rosca('Rotas por tipo de veículo', com.map(function (k, i) { return { l: k, v: g[k].length, c: CORES[i % CORES.length] }; }), 'rotas com carro'), GIA_VIZ.deitadas('Tempo médio de conferência', com.map(function (k) { return { l: k, v: tm(k), tx: dur(tm(k)) }; }), LILAS), GIA_VIZ.deitadas('Pacotes por rota, em média', com.map(function (k) { return { l: k, v: Math.round(media(g[k].map(function (r) { return r.tot; }))) }; }), AZUL)]) +
      caixa('Por tipo de veículo', tab(['Veículo', 'Rotas', 'Já saíram', 'Pacotes por rota', 'Tempo médio de conferência', 'Faltou', 'Não coube'], ks.map(function (k) { var l = g[k], t = l.map(function (r) { return r.dt; }).filter(function (x) { return x != null; }); return [lig(esc(k), 'veic', k === 'Sem carro no SPX ainda' ? '' : k), nf(l.length), nf(l.filter(function (r) { return r.a >= 3; }).length), nf(Math.round(media(l.map(function (r) { return r.tot; })) || 0)), dur(media(t)), nf(soma(l, function (r) { return r.m; })), nf(soma(l, function (r) { return r.nc; }))]; })), 'É o carro que o motorista usou, pelo SPX (leitura das ' + hm(M.atsEm) + '). Enquanto ninguém pega a rota, o SPX não diz o tipo.');
  }
  var docadas = function (M) { return M.l.filter(function (r) { return r.k0 && r.k1 > r.k0; }); };
  function mesas(M, soLista) {
    if (!M.novo) return caixa('Mesas agora', falta157());
    var ag = agora(), at = M.mesas.filter(function (m) { return m.a; }), ocup = at.filter(function (m) { return m.o; }), h;
    if (!M.hoje) return caixa('Mesas agora', '<div class="aud-nota">Só vale para o dia de hoje. O tempo de cada mesa neste dia está em "Tempo de docagem".</div>');
    var livres = at.filter(function (m) { return !m.o; });
    h = kpis([kpi('mesas', 'Mesas ocupadas', M.mesasOk ? (at.length ? ocup.length + ' de ' + at.length : '0') : '—', M.mesasOk ? (at.length ? 'mesas ativas no SPX' : 'mesas desativadas no SPX agora') : ultima(M.mesasEm)), kpi('livres', 'Mesas livres', M.mesasOk ? nf(livres.length) : '—', M.mesasOk ? (livres.length ? 'a mais antiga há ' + dur(ag - livres.reduce(function (t, m) { return m.d && m.d < t ? m.d : t; }, ag)) : 'nenhuma agora') : ultima(M.mesasEm)), kpi('fila', 'Carros na fila', M.mesasOk && S.fila ? nf(S.fila.n || 0) : '—', M.mesasOk ? 'esperando mesa' : ultima(M.mesasEm))]);
    return (soLista ? '' : h) + caixa('Mesas agora', !M.mesasOk ? '<div class="aud-nota">— ' + ultima(M.mesasEm) + '</div>' : at.length ? '<div class="aud-cards">' + at.map(function (m) {
      var r = m.at && M.por[m.at], c = M.fila.filter(function (f) { return f.ms && norm(f.ms) === norm(m.n); })[0], t = m.d ? ag - m.d : null;
      return '<div class="aud-c' + (m.o ? '' : ' livre') + '"><span><b>' + esc(m.n) + '</b><em class="' + (m.o ? 'v' : t >= PARADA ? 'a' : '') + '">' + (m.o ? 'ocupada ' : 'livre ') + dur(t) + '</em></span>' + (r ? (r.s === 2 ? barra(r.b, r.i) : '') + '<span>' + lig('Rota ' + esc(r.g), 'rota', r.at) + ' ' + situ(r)[0].toLowerCase() + '</span><small>' + esc(quem(r)) + '</small><small>' + [r.s === 2 ? nf(r.b) + ' de ' + nf(r.i) : '', veic(r)].filter(Boolean).map(esc).join(' · ') + '</small>' : m.o ? '<small>' + (m.at ? 'AT ' + esc(m.at) + ', fora da conferência de hoje' : 'o SPX não informou a rota') + '</small>' : '<small>' + (c ? 'próxima: ' + esc(c.g || c.at || 'carro na fila') : 'sem carro na fila para ela') + '</small>') + '</div>'; }).join('') + '</div>' : '<div class="aud-nota">As mesas estão desativadas no SPX agora.</div>');
  }
  function docagem(M) {
    if (!M.novo) return caixa('Tempo de docagem', falta157());
    var doc_ = docadas(M), tm = doc_.map(function (r) { return r.k1 - r.k0; });
    var h = kpis([kpi('doca', 'Tempo médio de docagem', dur(media(tm)), tm.length ? nf(tm.length) + ' rotas · metade até ' + dur(meio(tm)) : 'nenhuma mesa liberada ainda'), kpi('docamax', 'Maior docagem', tm.length ? dur(Math.max.apply(null, tm)) : '—', tm.length ? 'a rota que mais segurou a mesa' : 'nenhuma mesa liberada ainda')]) + GIA_VIZ.graficos([GIA_VIZ.barras('Docagem média por hora (min)', porHora(M, doc_, function (r) { return r.k1; }, function (r) { return (r.k1 - r.k0) / 60; }, true), AZUL, 'min')]);
    return h;
  }
  function docaMesa(M) {
    if (!M.novo) return caixa('Docagem por mesa', falta157());
    var pm = {}; docadas(M).forEach(function (r) { (pm[r.ms] = pm[r.ms] || []).push(r); });
    return caixa('Docagem por mesa', tab(['Mesa', 'Rotas', 'Tempo médio', 'Maior tempo'], Object.keys(pm).sort(function (a, b) { return a.localeCompare(b, 'pt', { numeric: true }); }).map(function (k) { var t = pm[k].map(function (r) { return r.k1 - r.k0; }); return ['<b>' + esc(k) + '</b>', nf(t.length), dur(media(t)), dur(Math.max.apply(null, t))]; }), 'Nenhuma mesa foi liberada neste dia até agora.'), 'Docagem aqui é o tempo em que a mesa fica ocupada com a rota: de quando o carro entra na mesa até ela ser liberada no SPX.');
  }
  /* ---------- quadradinhos do Ao vivo (desenho do Giovani, 26/12/2026): noshow e rotas de hoje, cada um em Campo Grande e Mobile, mais o total. Noshow = sempre rota de outro dia que ficou no piso.
   * Rotas de hoje = as da conferência do dia + as de hoje que o SPX já criou e ainda não entraram nela, cada AT uma vez; as que já saíram continuam na conta do dia. ---------- */
  function dodia(M) {
    var N = M.hoje ? noPiso() : null, fora = {}, tem = {}, l; if (N) N.ns.concat(N.sai).forEach(function (r) { fora[r.at] = 1; });
    l = M.l.filter(function (r) { if (r.vf || fora[r.at]) return false; tem[r.at] = 1; return true; });
    if (N) N.hoje.forEach(function (r) { if (!tem[r.at]) l.push({ at: r.at, g: r.g, s: 1, i: r.q, tot: r.q, x: 0, cid: r.cid, v: r.v, onda: '', dt: null, mob: MOB.indexOf(semAcento(r.cid)) >= 0 }); });
    return { cg: l.filter(function (r) { return !r.mob; }), mb: l.filter(function (r) { return r.mob; }) };
  }
  /* andamento de um grupo: rotas conferidas ÷ rotas. Previsão pelo ritmo da última hora (5 rotas fechadas ou mais); grupo pequeno, como o Mobile, usa os pacotes bipados desde a primeira rota dele. Sem ritmo, não há previsão. */
  function anda(M, l) {
    var ag = agora(), f = l.filter(function (r) { return r.s === 4; }), and = l.filter(function (r) { return r.s === 2; }), ini = l.reduce(function (t, r) { return r.t0 && (!t || r.t0 < t) ? r.t0 : t; }, 0), ult = f.filter(function (r) { return r.t1 > ag - 3600; }).length, jan = Math.min(3600, ag - ini), falta = l.length - f.length;
    var o = { n: l.length, f: f, and: and, falta: falta, sai: f.filter(function (r) { return r.a >= 3; }).length, pct: l.length ? Math.floor(f.length / l.length * 100) : 0, fim: f.reduce(function (t, r) { return Math.max(t, r.t1 || 0); }, 0), prev: 0 };
    if (!M.vivo || !falta || !ini || jan < 600) return o;
    if (ult >= 5) o.prev = M.at + falta / (ult / jan);
    else if (l.length <= 20 && f.length >= 2 && and.length && !l.some(function (r) { return r.b == null && r.s !== 1; })) { var tot = soma(l, function (r) { return r.i; }), bip = soma(l, function (r) { return Math.min(Number(r.b) || 0, Number(r.i) || 0); }); if (bip > 0 && bip < tot) o.prev = M.at + (tot - bip) / (bip / (M.at - ini)); }
    return o;
  }
  /* letra pequena da previsão, igual em todos os quadradinhos */
  var termino = function (prev) { return prev ? 'término ~' + hm(prev) : 'sem ritmo para prever'; };
  /* pacotes já conferidos: rota fechada entra inteira, a aberta com o que já foi bipado. Rota aberta sem a quantidade lida = sem a soma, nunca um número menor */
  function pacConf(l) { if (l.some(function (r) { return r.s === 2 && r.b == null || r.s === 4 && !r.tot; })) return ''; var tot = soma(l, function (r) { return r.tot; }); return tot ? nf(soma(l, function (r) { return r.s === 4 ? r.tot : r.s === 2 ? Math.min(Number(r.b) || 0, r.tot) : 0; })) + ' de ' + nf(tot) + ' pacotes conferidos' : ''; }
  function cartaoHoje(M, id, t, l) {
    if (!l.length) return ''; var A = anda(M, l), sc = l.filter(function (r) { return !r.cid; }).length;
    return kpi(id, 'Rotas ' + (M.hoje ? 'de hoje' : 'do dia') + ' ' + t, nf(A.n), [A.pct + '% conferidas', pacConf(l), M.vivo && A.and.length ? A.and.length + ' conferindo' : '', M.atsOk ? nf(A.sai) + (A.sai === 1 ? ' já saiu' : ' já saíram') : '', !A.falta ? (A.fim ? 'terminou às ' + hm(A.fim) : '') : M.vivo ? termino(A.prev) : M.hoje ? ultima(M.at) : '', sc ? nf(sc) + ' sem a cidade lida' : ''].filter(Boolean).join(' · '), A.falta ? 'warn' : 'ok');
  }
  /* liberação do noshow (regra do Giovani, 26/12/2026): a conferida só espera a liberação do motorista; a não conferida segue o processo normal. Sem leitura de conferência fica à parte.
   * ok liberadas hoje, duv sumiram da lista sem confirmação do SPX, esp conferidas no piso, conf a conferir, semL sem leitura. Previsão só com 5 liberações ou mais na última hora e todas com motorista. */
  function andaNs(M, N, l, sai) {
    var c = function (v) { return l.filter(function (r) { return conferidaNs(M, r) === v; }).length; }, ok = sai.filter(function (r) { return r.st; }), hs = ok.filter(function (r) { return r.h; }), ini = hs.reduce(function (m, r) { return !m || r.h < m ? r.h : m; }, 0), jan = Math.min(3600, N.at - ini), ult = hs.filter(function (r) { return r.h > N.at - 3600; }).length;
    var o = { ok: ok.length, duv: sai.length - ok.length, eram: l.length + sai.length, esp: c(1), conf: c(0), semL: c(null), sem: l.filter(function (r) { return !r.m; }).length, prev: 0 };
    o.pct = o.eram ? Math.floor(o.ok / o.eram * 100) : 0; o.fim = ok.reduce(function (m, r) { return Math.max(m, r.h || r.s); }, 0); if (l.length && !o.sem && !N.velha && ult >= 5 && jan >= 600) o.prev = N.at + l.length / (ult / jan); return o;
  }
  /* no dia em que o noshow acaba, o quadradinho fica com 0 e a hora em que terminou; no dia seguinte some */
  function cartaoNoshow(M, N, id, t, bate) {
    var l = N.ns.filter(bate), sai = N.sai.filter(bate); if (!l.length && !sai.length) return ''; pedeDiasNs(N); var L = andaNs(M, N, l, sai), sc = l.filter(function (r) { return !r.cid; }).length;
    return kpi(id, 'Noshow ' + t, nf(l.length), [l.length ? nPac(soma(l, pacs)) : '', l.length ? 'desde ' + diaBR(ordNs(l)[0].dia) : '', N.temSai ? nf(L.ok) + ' de ' + nf(L.eram) + (L.ok === 1 ? ' liberada (' : ' liberadas (') + L.pct + '%)' : '', L.esp || L.conf ? [nf(L.esp) + (L.esp === 1 ? ' conferida' : ' conferidas') + ' esperando liberação', L.conf ? nf(L.conf) + ' a conferir' : '', L.semL ? nf(L.semL) + ' sem leitura' : ''].filter(Boolean).join(', ') : l.length ? 'conferência: — sem leitura' : '', L.sem ? nf(L.sem) + ' sem motorista' : '', L.duv ? nf(L.duv) + (L.duv === 1 ? ' saiu' : ' saíram') + ' da lista, a confirmar' : '', L.prev ? termino(L.prev) : !l.length && !L.duv && L.fim ? 'terminou às ' + hm(L.fim) : '', sc ? nf(sc) + ' sem a cidade lida' : '', N.velha ? 'leitura ' + quando(N.at) : ''].filter(Boolean).join(' · '), l.length ? 'bad' : 'ok');
  }
  function partesTotal(M) { var N = M.hoje ? noPiso() : null, H = dodia(M), ns = N ? N.ns : [], mb = function (r) { return r.mob; }; return [['Noshow Campo Grande', ns.filter(function (r) { return !r.mob; }).length], ['Noshow Mobile', ns.filter(mb).length], [(M.hoje ? 'Hoje' : 'Do dia') + ', Campo Grande', H.cg.length], [(M.hoje ? 'Hoje' : 'Do dia') + ', Mobile', H.mb.length]].filter(function (x) { return x[1]; }); }
  /* noshow some quando não há; leitura que falhou ou envelheceu sem nenhuma rota vira "—", para falha não parecer "sem noshow" */
  function quadradinhos(M) {
    var N = M.hoje ? noPiso() : null, H = dodia(M), l = [], perdeu = M.hoje && (N ? N.velha && !N.ns.length : S.npErro), n = soma(partesTotal(M), function (x) { return x[1]; }), nns = N ? N.ns.length : 0;
    if (pode('noshow')) l.push(perdeu ? kpi('nsx', 'Noshow', '—', N ? 'última leitura ' + quando(N.at) : 'leitura falhou agora') : '', N ? cartaoNoshow(M, N, 'nscg', 'Campo Grande', function (r) { return !r.mob; }) : '', N ? cartaoNoshow(M, N, 'nsmb', 'Mobile', function (r) { return r.mob; }) : '');
    if (pode('rotas')) l.push(cartaoHoje(M, 'hjcg', 'Campo Grande', H.cg)); if (pode('mobile')) l.push(cartaoHoje(M, 'hjmb', 'Mobile', H.mb));
    if (M.hoje && pode('xpt')) l.push(cartaoTo(toProntas()));
    if (pode('noshow') && pode('rotas') && (n || perdeu)) l.push(kpi('total', 'Total de rotas', perdeu ? '—' : nf(n), perdeu ? 'falta a leitura do noshow' : [nns ? nf(nns) + ' de noshow' : '', n - nns ? nf(n - nns) + (M.hoje ? ' de hoje' : ' do dia') : ''].filter(Boolean).join(' + ') + ' · sem o XPT'));
    return l;
  }
  /* conferência das rotas de noshow: a de hoje, a que vem na própria rota (cf, cq, ct, co, cn, extensão 1.9.68) ou, sem elas, a do dia da rota, lida uma vez por abertura e no máximo de dois dias: lmAud/<dia>/r e, sem ela, a leitura antiga giaLive/liveAll/<dia>
   * (só a última VT do dia). Rota sem leitura não vira "a conferir": é dita à parte, em cinza no gráfico; a porcentagem é só do que está confirmado. */
  function confNs(M, r) { var a = M.por[r.at], b = (S.ant[r.dia] || {})[r.at]; return a && a.s === 4 ? a : r.cf === 1 ? { s: 4, f: r.cq, t1: r.ct, o: r.co, n: r.cn } : b && b.s === 4 ? b : r.cf === 0 ? { s: 1 } : b && b.s ? b : a && a.s ? a : null; }
  function conferidaNs(M, r) { var c = confNs(M, r); return c ? (c.s === 4 ? 1 : 0) : null; }
  function pedeDiasNs(N) {
    var d = {}; N.ns.concat(N.sai).forEach(function (r) { if (r.cf == null) d[r.dia] = 1; }); Object.keys(d).sort().slice(-2).forEach(function (k) {
      if (S.ant[k] !== undefined || !fbdb()) return; S.ant[k] = null; var le = function (c) { return fbdb().ref(c).once('value').then(function (s) { return s.val(); }); };
      le('giaFm/lmAud/' + k + '/r').then(function (v) {
        if (v) return v;
        return le('giaLive/liveAll/' + k).then(function (pcs) { var o = {}; Object.keys(pcs || {}).map(function (x) { return pcs[x]; }).sort(function (a, b) { return String(a.capturedAt).localeCompare(String(b.capturedAt)); }).forEach(function (p) { Object.keys((p && p.rows) || {}).forEach(function (i) { var x = p.rows[i]; if (x && x.a) o[norm(x.a)] = { s: /^(VALIDATED|COMPLETED)$/i.test(x.k) ? 4 : /IN_PROGRESS|DOING/i.test(x.k) ? 2 : 1, f: x.f }; }); }); return o; });
      }).then(function (v) { S.ant[k] = v; agenda(); }).catch(function () { setTimeout(function () { delete S.ant[k]; }, 60000); });
    });
  }
  /* a quantidade de agora diferente da que saiu da conferência = mexeram na rota depois */
  var textoConf = function (r) { var c = S.M ? confNs(S.M, r) : null; return !c ? '—' : c.s !== 4 ? 'a conferir' : 'conferida' + (c.f != null && Number(c.f) !== r.q ? '<br><small>' + nf(c.f) + ' na conferência, agora ' + nf(r.q) + '</small>' : '') + (c.t1 || c.o || c.n ? '<br><small>' + [c.t1 ? quando(c.t1) : '', c.o || c.n ? esc(quem(c)) : ''].filter(Boolean).join(' · ') + '</small>' : ''); };
  /* três gráficos embaixo dos quadradinhos: a porcentagem no meio, Campo Grande e Mobile separados por cor */
  function roscaPct(t, partes, pct, legenda) { return GIA_VIZ.rosca(t, partes, legenda, pct + '%'); }
  function graficosVivo(M) {
    var N = M.hoje ? noPiso() : null, H = dodia(M), hj = H.cg.concat(H.mb), g = [], n4 = function (l) { return l.filter(function (r) { return r.s === 4; }).length; };
    if (N && N.temSai && N.ns.length + N.sai.length && pode('noshow')) {
      var L = andaNs(M, N, N.ns, N.sai); g.push(roscaPct('Noshow: liberação dos motoristas', [{ l: 'Liberadas hoje', v: L.ok, c: VERDE }, { l: 'Conferidas, esperando liberação', v: L.esp, c: AZUL }, { l: 'A conferir', v: L.conf, c: AMARELO }, { l: 'Sem leitura da conferência', v: L.semL, c: CINZA }, { l: 'Saiu da lista, a confirmar', v: L.duv, c: LILAS }], L.pct, 'de ' + nf(L.eram) + ' rotas'));
    } else if (N && N.ns.length && pode('noshow')) {
      var sab = N.ns.filter(function (r) { return conferidaNs(M, r) != null; }), ok = sab.filter(function (r) { return conferidaNs(M, r); }), mb = ok.filter(function (r) { return r.mob; }).length, semL = N.ns.length - sab.length;
      g.push(sab.length ? roscaPct('Noshow: conferidas', [{ l: 'Conferidas, Campo Grande', v: ok.length - mb, c: AZUL }, { l: 'Conferidas, Mobile', v: mb, c: LILAS }, { l: 'A conferir', v: sab.length - ok.length, c: AMARELO }, { l: 'Sem leitura', v: semL, c: CINZA }], Math.floor(ok.length / N.ns.length * 100), 'de ' + nf(N.ns.length) + ' rotas') :
        '<div class="fm-glass"><div class="fm-gt">Noshow: conferidas</div><div style="font-size:34px;font-weight:800;margin:14px 0 6px">—</div><div class="aud-nota">O G.ia não tem a leitura da conferência no dia dessas rotas.</div></div>');
    }
    if (hj.length && pode('rotas')) { var a = n4(H.cg), b = n4(H.mb), c = hj.filter(function (r) { return r.s === 2; }).length; g.push(roscaPct(M.hoje ? 'Rotas de hoje: conferidas' : 'Rotas do dia: conferidas', [{ l: 'Conferidas, Campo Grande', v: a, c: AZUL }, { l: 'Conferidas, Mobile', v: b, c: LILAS }, { l: 'Conferindo', v: c, c: VERDE }, { l: 'A conferir', v: hj.length - a - b - c, c: AMARELO }], Math.floor((a + b) / hj.length * 100), 'conferidas')); }
    /* o SPX não dá conferência de TO de XPT nas leituras do G.ia: aqui é o que já saiu, e o nome diz isso */
    var T = M.hoje && pode('xpt') ? toProntas() : null; if (T && T.base) g.push(roscaPct('XPT: já saiu', [{ l: 'Já saiu hoje', v: T.saiu, c: VERDE }, { l: 'Em TO, no piso', v: T.falta - (T.semTo || 0), c: AMARELO }, { l: 'Ainda sem TO', v: T.semTo || 0, c: LILAS }], Math.floor(T.saiu / T.base * 100), 'dos pacotes'));
    return GIA_VIZ.graficos(g);
  }
  /* o processo inteiro de um grupo: quem está conferindo, ritmo e todas as rotas */
  function telaHoje(M, l) {
    var A = anda(M, l), ord = l.slice().sort(function (a, b) { var p = function (r) { return r.s === 2 ? 0 : r.s === 4 ? 2 : 1; }; return p(a) - p(b) || (b.t1 || 0) - (a.t1 || 0) || String(a.g).localeCompare(String(b.g), 'pt', { numeric: true }); }), G = Object.assign({}, M, { fim: A.f });
    return abertas(Object.assign({}, M, { and: A.and })) + GIA_VIZ.graficos([fechadasHora(G), GIA_VIZ.rosca('Situação', [{ l: 'A conferir', v: A.falta - A.and.length, c: AMARELO }, { l: 'Conferindo', v: A.and.length, c: AZUL }].concat(M.atsEm ? [{ l: 'Conferidas, ainda no hub', v: A.f.length - A.sai, c: LILAS }, { l: 'Já saíram', v: A.sai, c: VERDE }] : [{ l: 'Conferidas', v: A.f.length, c: VERDE }]), 'rotas')]) + caixa(nRotas(l.length), tabRotas(M, ord, 80) + (l.length > 80 ? '<div class="aud-nota">Mostrando 80 de ' + nf(l.length) + '. O resto está na aba.</div>' : ''));
  }
  function mobile(M, lista) {
    var l = M.l.filter(function (r) { return r.mob; }).sort(function (a, b) { return (a.t0 || 9e9) - (b.t0 || 9e9); }), f = l.filter(function (r) { return r.s === 4; }), sai = l.filter(function (r) { return r.a >= 3 && r.sai; }), ini = l.reduce(function (t, r) { return r.t0 && (!t || r.t0 < t) ? r.t0 : t; }, 0), falta = l.filter(function (r) { return !r.vf; }), pronto = falta.length && sai.length === falta.length, fim = sai.reduce(function (t, r) { return Math.max(t, r.sai); }, 0), t = l.map(function (r) { return r.dt; }).filter(function (x) { return x != null; });
    if (!l.length) return caixa('Mobile Hub', '<div class="aud-nota">' + (M.tem ? 'Nenhuma rota de Miranda, Aquidauana, Bodoquena ou Anastácio apareceu na conferência' + (M.novo ? '' : ', ou o romaneio de hoje ainda não foi carregado') + '.' : 'Sem leitura da conferência neste dia.') + '</div>');
    if (lista) return caixa('Rotas do Mobile Hub', tabRotas(M, l, 200));
    /* bipado ÷ previsto; rota que já começou e veio sem a quantidade fica de fora e é avisada */
    var cids = falta.map(function (r) { return r.cid; }).filter(function (c, i, a) { return a.indexOf(c) === i; }).sort();
    var semQtd = falta.filter(function (r) { return r.b == null && r.s !== 1; }).length, prev = soma(falta, function (r) { return r.i; }), bip = falta.length && semQtd === falta.length ? null : soma(falta, function (r) { return Math.min(Number(r.b) || 0, Number(r.i) || 0); });
    return kpis([kpi('mbpac', 'Pacotes conferidos', nf(bip) + ' de ' + (prev ? nf(prev) : '—'), semQtd ? semQtd + ' rota(s) sem a quantidade bipada' : prev && bip != null ? Math.floor(bip / prev * 100) + '% do Mobile' : 'do Mobile'), kpi('mbfim', 'Rotas prontas', f.length + ' de ' + falta.length, l.length > falta.length ? (l.length - falta.length) + ' sem conferir' : 'conferidas', f.length === falta.length ? 'ok' : 'warn'), kpi('mbsai', 'Já saíram', M.novo ? sai.length + ' de ' + falta.length : '—', M.novo ? (fim ? 'última às ' + hm(fim) : 'nenhuma ainda') : 'depende da extensão 1.9.58'), kpi('mbexp', 'Tempo de expedição', !ini ? '—' : pronto ? dur(fim - ini) : M.vivo ? dur(agora() - ini) : '—', ini ? (pronto ? hm(ini) + ' a ' + hm(fim) : 'começou às ' + hm(ini) + (M.vivo ? ', em andamento' : ' · ' + ultima(M.at))) : 'ainda não começou'), kpi('mbtempo', 'Tempo médio por rota', dur(media(t)), 'da conferência'), kpi('mbfalta', 'Faltantes', nf(soma(f, function (r) { return r.m; })), 'nas rotas do Mobile', 'warn')]) +
      GIA_VIZ.graficos([GIA_VIZ.deitadas('Pacotes conferidos por cidade', cids.map(function (c) { var x = falta.filter(function (r) { return r.cid === c; }), p = soma(x, function (r) { return r.i; }), sq = x.some(function (r) { return r.b == null && r.s !== 1; }), b = soma(x, function (r) { return Math.min(Number(r.b) || 0, Number(r.i) || 0); }); return { l: c + ' · ' + x.length + (x.length === 1 ? ' rota' : ' rotas'), v: sq || !p ? null : b, de: p, tx: nf(b) + ' de ' + nf(p) }; }), AZUL), GIA_VIZ.rosca('Situação das rotas do Mobile', [{ l: 'A conferir', v: falta.filter(function (r) { return r.s !== 4 && r.s !== 2; }).length, c: AMARELO }, { l: 'Conferindo', v: M.vivo ? falta.filter(function (r) { return r.s === 2; }).length : null, c: AZUL }].concat(M.atsEm ? [{ l: 'Conferidas, ainda no hub', v: f.filter(function (r) { return !(r.a >= 3); }).length, c: LILAS }, { l: 'Já saíram', v: f.filter(function (r) { return r.a >= 3; }).length, c: VERDE }] : [{ l: 'Conferidas', v: f.length, c: VERDE }]), 'rotas')]);
  }
  var cidTo = function (t) { return String(t.dest || t.cod || '—').replace(/^XPT[_-](MS[_-])?/i, '').replace(/_\d+$/, '').replace(/_/g, ' '); };
  function tabTos(l, saiu) { var ag = agora(); return tab(['Cidade', 'TO', 'Pacotes', 'Criada', 'Fechada', saiu ? 'Saiu' : 'No piso há'], l.map(function (t) { return ['<b>' + esc(cidTo(t)) + '</b>', esc(t.to), nf(t.q), quando(t.c), quando(t.fech), saiu ? (t.s ? hm(t.s) : 'sim, sem a hora') : tempoPiso(ag - t.c)]; }), saiu ? 'Nenhuma saiu ainda.' : 'Nenhuma TO parada no piso.'); }
  function xpt(M, parte) {
    if (!M.hoje) return caixa('XPT', '<div class="aud-nota">O XPT aqui é só o de hoje. Os outros dias ficam na aba XPT expedido.</div>');
    var V = global.GIA_VISAO, D = global.GIA_DESC, c = null; try { c = V.dados().filter(function (x) { return x.id === 'xpt'; })[0]; } catch (_) {}
    if (!c || !c.conta || c.feito == null) return parte === 'hora' ? '' : caixa('XPT', '<div class="aud-nota">— ainda sem leitura das TOs de XPT.</div>');
    if (c.semTo == null && !S.pool1) { S.pool1 = 1; setTimeout(render, 1500); }                                 // a pool foi pedida agora: redesenha quando ela chegar
    var C = c.conta, d0 = C.d0, ag = agora(), q = function (t) { return t.q; }, ex = C.saiu, piso = C.abertas, antes = piso.filter(function (t) { return t.c < d0; }), fechou = ex.concat(piso).filter(function (t) { return t.fech >= d0 && t.fech > t.c; }), tp = fechou.map(function (t) { return t.fech - t.c; }), ini = ex.concat(piso).reduce(function (t, x) { return x.c >= d0 && (!t || x.c < t) ? x.c : t; }, 0), at = Math.floor((D.health().desde || D.merged().at || 0) / 1000), to = function (n) { return nf(n) + (n === 1 ? ' TO' : ' TOs'); };
    if (parte === 'cid') return caixa('Por cidade e por pessoa', '<div class="aud-xpt">' + c.det() + '</div>', c.nota ? esc(c.nota) : '');
    if (parte) return { ex: tabTos(ex.slice().sort(function (a, b) { return b.f - a.f; }), true), piso: tabTos(piso), antes: tabTos(antes), tempo: tabTos(fechou.slice().sort(function (a, b) { return b.fech - b.c - a.fech + a.c; }).slice(0, 80)), todas: tabTos(ex.concat(piso).filter(function (t) { return t.c >= d0; }).sort(function (a, b) { return a.c - b.c; }).slice(0, 80)), hora: 'última leitura ' + quando(at) }[parte];
    return '<div class="aud-nota">Leitura: ' + quando(at) + '. O que sobra de um dia soma com o do dia seguinte até sair.' + (c.nota && /leitura de/.test(c.nota) ? ' ' + esc(c.nota.split(' · ').pop()) + '.' : '') + '</div>' + kpis([
      kpi('xpfalta', 'XPT no piso, total', nf(c.piso), nf(C.emTo) + ' em TO + ' + (c.semTo == null ? '— (aguardando leitura)' : nf(c.semTo)) + ' sem TO', c.piso ? 'warn' : 'ok'),
      kpi('xpantes', 'Em TO, de outros dias', nf(C.antes), to(antes.length) + (antes.length ? ' · desde ' + diaBR(diaDe(antes[0].c * 1000)) : ''), C.antes ? 'bad' : ''),
      kpi('xphoje', 'Em TO, de hoje', nf(C.hoje), to(piso.length - antes.length) + ' ainda no piso'),
      kpi('xpex', 'Já saiu hoje', nf(C.saiuHoje), to(ex.length), 'ok'),
      kpi('xptempo', 'Tempo para fechar a TO', dur(media(tp)), tp.length ? 'média de hoje · metade até ' + dur(meio(tp)) : 'nenhuma fechada hoje'), kpi('xpini', 'Primeira TO de hoje', hm(ini), ini ? '' : 'nenhuma criada hoje')
    ]) + GIA_VIZ.graficos([GIA_VIZ.rosca('XPT: onde está', [{ l: 'Em TO, de outros dias', v: C.antes, c: VERMELHO }, { l: 'Em TO, de hoje', v: C.hoje, c: AMARELO }, { l: 'Sem TO', v: c.semTo, c: LILAS }, { l: 'Já saiu hoje', v: C.saiuHoje, c: VERDE }], 'pacotes'), GIA_VIZ.barras('Pacotes fechados em TO por hora', porHora({ vivo: true }, fechou, function (t) { return t.fech; }, q), AZUL, 'pacotes')]) + (piso.length ? caixa('TOs que ainda não saíram', tabTos(piso.slice(0, 40)) + (piso.length > 40 ? '<div class="aud-nota">As 40 mais antigas de ' + nf(piso.length) + '.</div>' : '')) : '');
  }

  /* ---------- rotas no piso (noshow): AT de qualquer dia que o SPX ainda não deu como saída. Fica na tela até sair, mesmo virando o dia (regra do Giovani, 25/12/2026).
   * Vem de giaFm/lmNoPiso/{rotas,est}, sem data (extensão 1.9.66). Noshow = rota de dia que já passou; a de hoje ainda pode sair e conta separado. ---------- */
  function noPiso() {
    var P = S.np; if (!P) return null; var h = hoje(), l = [].concat(P.l || []).filter(function (r) { return r && r.at && r.q > 0; }), o = { at: seg((S.npEst || {}).at) || seg(P.at), ns: l.filter(function (r) { return r.dia < h; }), hoje: l.filter(function (r) { return r.dia === h; }), depois: l.filter(function (r) { return r.dia > h; }) };
    var no = {}; o.ns.forEach(function (r) { no[r.at] = 1; });
    o.temSai = (S.npEst || {}).sai != null; o.sai = !o.temSai ? [] : [].concat(P.sai || []).filter(function (r) { return r && r.at && !no[r.at] && r.dia < h && diaDe((r.h || r.s) * 1000) === h; });
    o.ns.concat(o.sai).forEach(function (r) { r.mob = MOB.indexOf(semAcento(r.cid)) >= 0; }); o.velha = agora() - o.at > 45 * 60; o.pac = soma(o.ns, pacs); return o;
  }
  var pacs = function (r) { return r.q; }, nRotas = function (n) { return nf(n) + (n === 1 ? ' rota' : ' rotas'); }, nPac = function (n) { return nf(n) + (n === 1 ? ' pacote' : ' pacotes'); };
  var quando = function (s) { return !s ? '—' : diaDe(s * 1000) === hoje() ? hm(s) : diaBR(diaDe(s * 1000)) + ' às ' + hm(s); };
  var tempoPiso = function (s) { return s >= 86400 ? Math.floor(s / 86400) + (s >= 172800 ? ' dias' : ' dia') : dur(s); };
  var diasDe = function (d) { return Math.round((Date.parse(hoje() + 'T12:00:00Z') - Date.parse(d + 'T12:00:00Z')) / 86400000); };
  var cartaoNs = function (N) { return kpi('ns', 'Rotas no piso (noshow)', nf(N.ns.length), N.ns.length ? nPac(N.pac) + ' · desde ' + diaBR(N.ns.reduce(function (m, r) { return r.dia < m ? r.dia : m; }, N.ns[0].dia)) + (N.velha ? ' · leitura ' + quando(N.at) : '') : 'nenhuma rota de outro dia parada', N.ns.length ? 'bad' : 'ok'); };
  /* XPT que já está em TO fechada e ainda não saiu, de qualquer dia (a conta é GIA_DESC.xptConta). TO sendo montada fica fora: só entra a pronta. Sem leitura nenhuma, sem cartão */
  function toProntas() {
    var D = global.GIA_DESC; if (!D || !D.xptConta || !D.state.np) return null; var l = D.xptConta().abertas.filter(function (t) { return t.fech > 0 || String(t.st) === '2'; }), at = Math.floor((D.state.npAt || 0) / 1000);
    return Object.assign(andaXpt(at), { l: l, at: at, velha: agora() - at > 45 * 60, pac: soma(l, pacs) });
  }
  /* quanto do XPT já foi: saiu hoje ÷ (saiu hoje + em TO + ainda sem TO). O previsto do dia é estimativa e não entra.
   * Ritmo: a extensão vê as saídas a cada 10 min e elas vêm em lote, por carro. Só dá para prever com saída em 2 horários ou mais nas últimas 3 h e a última há menos de 1 h; o 1º lote só marca o começo. */
  function andaXpt(at) {
    var C = global.GIA_DESC.xptConta(), P = null, o = { saiu: C.saiuHoje, pct: null, prev: 0, dia: C.saiuHoje > 0 || C.hoje > 0 }; try { global.GIA_ONDAS.bindPool(); P = global.GIA_ONDAS.poolPiso(); } catch (_) {}
    o.semTo = P ? P.semTo : null; o.falta = C.emTo + (o.semTo || 0); o.base = o.saiu + o.falta; if (o.dia && o.base) o.pct = Math.floor(o.saiu / o.base * 100);
    var l = C.saiu.filter(function (t) { return t.s > at - 3 * 3600; }), t0 = l.reduce(function (m, t) { return !m || t.s < m ? t.s : m; }, 0), t1 = l.reduce(function (m, t) { return Math.max(m, t.s); }, 0), q = soma(l.filter(function (t) { return t.s >= t0 + 300; }), pacs);
    if (o.falta && q && t1 > at - 3600 && agora() - at <= 25 * 60 && at - t0 >= 600) o.prev = at + o.falta / (q / (at - t0));
    return o;
  }
  /* caminhões do XPT de hoje. A TO não traz motorista nem hora de saída: quem traz é a viagem (lmDescarga/saidas; cheg, c0, xata, v e mo chegam com a extensão que vier depois da 1.9.69). Sem a leitura, sem a caixa */
  function caminhoesXpt() {
    var D = global.GIA_DESC, m = D && D.merged ? D.merged() : null; if (!m || (!/^q2:/.test(m.saiDiag || '') && !(m.saidas || []).length)) return '';
    var h0 = Date.parse(hoje() + 'T00:00:00-04:00') / 1000, l = (m.saidas || []).filter(function (x) { return x.st !== 100 && (x.atd || x.cheg || x.std || 0) >= h0 && (x.atd || x.cheg || x.std) < h0 + 86400; }).sort(function (a, b) { return (a.atd || a.std || 0) - (b.atd || b.std || 0); });
    var sit = function (x) { return x.xata ? ['chegou no XPT', 'ok'] : x.atd ? ['saiu', 'ok'] : x.cpa ? ['carregado, esperando sair', 'wait'] : x.c0 ? ['carregando', 'wait'] : x.cheg ? ['caminhão no hub', 'wait'] : ['previsto para ' + hm(x.std), 'wait']; }, t = function (v) { return v ? hm(v) : '—'; };
    return caixa('Caminhões do XPT hoje', l.length ? tab(['Cidade', 'Situação', 'Chegou no hub', 'Começou a carregar', 'Saiu', 'Chegou no XPT', 'Veículo', 'Motorista'], l.map(function (x) { var s = sit(x); return ['<b>' + esc(String(x.dest || '').replace(/^XPT[_-](MS[_-])?/i, '').replace(/_\d+$/, '')) + '</b>', '<span class="fm-chip ' + s[1] + '">' + s[0] + '</span>', t(x.cheg), t(x.c0), t(x.atd), t(x.xata), esc(x.v || '—'), x.mo ? 'ID ' + esc(x.mo) : '—']; })) : '<div class="aud-nota">O SPX ainda não mostra viagem de XPT para hoje.</div>', 'Vem da viagem no SPX. Leitura: ' + quando(Math.floor((m.at || 0) / 1000)) + '.');
  }
  var nTos = function (n) { return nf(n) + (n === 1 ? ' TO pronta' : ' TOs prontas'); };
  var cartaoTo = function (T) {
    if (!T) return ''; var n = T.l.length, d = n ? diaDe(T.l[0].c * 1000) : '';
    return kpi('toxpt', 'XPT no piso (TO pronta)', nf(T.pac), [n ? 'pacotes em ' + nTos(n) : 'nenhuma TO pronta parada', d && d < hoje() ? 'desde ' + diaBR(d) : '', T.pct == null ? '' : T.pct + '% do XPT já saiu', T.pct == null || !T.falta || T.velha ? '' : termino(T.prev), T.velha ? 'leitura ' + quando(T.at) : ''].filter(Boolean).join(' · '), !n ? 'ok' : d < hoje() ? 'bad' : 'warn');
  };
  function tabNs(l, lim) {
    return tab(['Gaiola', 'AT', 'Pacotes', 'Parada desde', 'Conferência', 'Motorista', 'Veículo', 'Cidade'], l.slice(0, lim).map(function (r) { var n = diasDe(r.dia); return ['<b>' + esc(r.g || '—') + '</b>', esc(r.at), nf(r.q), diaBR(r.dia) + (n > 0 ? ' · ' + n + (n === 1 ? ' dia' : ' dias') : ''), textoConf(r), r.m ? 'escalado' : '<span class="fm-chip wait">sem motorista</span>', esc(veic(r) || '—'), esc(r.cid || '—')]; }), 'Nenhuma rota aqui.');
  }
  /* liberadas hoje, da mais nova para a mais antiga. Sem a hora do SPX, vai a hora em que o G.ia viu, com o nome certo */
  var ordSai = function (l) { return l.slice().sort(function (a, b) { return (b.h || b.s) - (a.h || a.s) || String(a.g).localeCompare(String(b.g), 'pt', { numeric: true }); }); };
  function tabSai(l, lim) {
    return tab(['Gaiola', 'AT', 'Pacotes', 'Liberada', 'Conferência', 'Motorista', 'Veículo', 'Rota de', 'Cidade'], l.slice(0, lim).map(function (r) { return ['<b>' + esc(r.g || '—') + '</b>', esc(r.at), nf(r.q), !r.st ? '<span class="fm-chip wait">a confirmar</span><br><small>saiu da lista até ' + hm(r.s) + '</small>' : r.h ? hm(r.h) : '—<br><small>vista até ' + hm(r.s) + '</small>', textoConf(r), r.mo ? 'ID ' + esc(r.mo) : r.m ? 'sim' : '—', esc(veic(r) || '—'), diaBR(r.dia), esc(r.cid || '—')]; }), 'Nenhuma rota liberada hoje.');
  }
  var ordNs = function (l) { return l.slice().sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : String(a.g).localeCompare(String(b.g), 'pt', { numeric: true }); }); };
  function noshow(M) {
    var N = noPiso(); if (!N) return caixa('Rotas no piso (noshow)', '<div class="aud-nota">— ainda sem leitura das rotas que não saíram.</div>');
    var sem = N.ns.filter(function (r) { return !r.m; }), com = N.ns.filter(function (r) { return r.m; }), mob = N.ns.filter(function (r) { return r.mob; }), rua = {}, dias = {};
    N.ns.forEach(function (r) { var k = 'Rua ' + (String(r.g).split('-')[0] || '—'); rua[k] = (rua[k] || 0) + r.q; dias[r.dia] = (dias[r.dia] || 0) + 1; }); var ks = Object.keys(dias).sort();
    return '<div class="aud-nota">Leitura: ' + quando(N.at) + '. A rota fica aqui até o SPX registrar a saída, mesmo virando o dia.' + (N.depois.length ? ' ' + nRotas(N.depois.length) + ' de amanhã em diante, fora da conta.' : '') + '</div>' + kpis([
      cartaoNs(N), kpi('nspac', 'Pacotes nessas rotas', nf(N.pac), N.ns.length ? 'média de ' + nf(Math.round(N.pac / N.ns.length)) + ' por rota' : ''),
      N.temSai ? kpi('nssai', 'Liberadas hoje', nf(N.sai.filter(function (r) { return r.st; }).length), nPac(soma(N.sai.filter(function (r) { return r.st; }), pacs)) + ' · de outro dia') : '', kpi('nssem', 'Sem motorista', nf(sem.length), nPac(soma(sem, pacs)), sem.length ? 'warn' : ''), kpi('nscom', 'Com motorista escalado', nf(com.length), nPac(soma(com, pacs)) + ' · não saíram'),
      mob.length ? kpi('nsmob', 'Do Mobile Hub', nf(mob.length), nPac(soma(mob, pacs))) : '', kpi('nshoje', 'De hoje, ainda sem sair', nf(N.hoje.length), nPac(soma(N.hoje, pacs)) + ' · ainda podem sair')
    ]) + GIA_VIZ.graficos([GIA_VIZ.rosca('Tem motorista?', [{ l: 'Com motorista, não saiu', v: com.length, c: AMARELO }, { l: 'Sem motorista', v: sem.length, c: VERMELHO }], 'rotas'), ks.length > 1 ? GIA_VIZ.barras('Rotas paradas, por dia da rota', ks.slice(-12).map(function (d) { return { l: diaBR(d), v: dias[d] }; }), LILAS, 'rotas') : '', GIA_VIZ.deitadas('Pacotes parados por rua', Object.keys(rua).sort(function (a, b) { return a.localeCompare(b, 'pt'); }).map(function (k) { return { l: k, v: rua[k] }; }), AZUL)]);
  }
  function noshowLista() {
    var N = noPiso(); if (!N) return noshow(); var f = S.nsf || '', b = norm(S.q), l = (f === 'sai' ? ordSai(N.sai) : ordNs(f === 'hoje' ? N.hoje : N.ns)).filter(function (r) { return (f !== 'sem' || !r.m) && (f !== 'com' || r.m) && (f !== 'mob' || r.mob) && (f !== 'cg' || !r.mob) && (!b || norm([r.g, r.at, r.cid].join(' ')).indexOf(b) >= 0); });
    return '<div class="aud-f"><input id="aud-q" class="form-control" placeholder="Gaiola, AT ou cidade" value="' + esc(S.q) + '" oninput="GIA_AUD.q(this.value)"></div><div class="aud-chips">' + [['', 'Todas'], ['sem', 'Sem motorista'], ['com', 'Com motorista'], ['cg', 'Campo Grande'], ['mob', 'Mobile Hub'], ['hoje', 'De hoje']].concat(N.temSai ? [['sai', 'Liberadas hoje']] : []).map(function (s) { return '<button type="button" class="' + (f === s[0] ? 'on' : '') + '" onclick="GIA_AUD.ns(\'' + s[0] + '\')">' + s[1] + '</button>'; }).join('') + '</div>' +
      caixa(nRotas(l.length) + ' · ' + nPac(soma(l, pacs)), (f === 'sai' ? tabSai : tabNs)(l, S.lim) + (l.length > S.lim ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_AUD.mais()">Mostrar mais ' + Math.min(80, l.length - S.lim) + '</button>' : ''), 'Leitura: ' + quando(N.at) + '.');
  }
  var TELA = { vivo: vivo, noshow: noshow, noshowlista: noshowLista, avisos: telaAvisos, abertas: abertas, rotas: rotas, poucos: listaPoucos, ops: operadores, opslista: opsLista, faltas: faltas, menos: telaMenos, faltasrotas: faltasRotas, veiculos: veiculos, mesas: mesas, docagem: docagem, docamesa: docaMesa, mobile: mobile, mobrotas: function (M) { return mobile(M, true); }, xpt: function (M) { return xpt(M); }, xptcid: function (M) { return xpt(M, 'cid'); } };

  /* ---------- detalhe do cartão: [o que mostrar, aba do "Ver tudo", filtro da aba Rotas] ---------- */
  function detalheDe(id) {
    var M = S.M, c = S.cart[id]; if (!M || !c) return null;
    var por = function (f) { return function (a, b) { return (f(b) || 0) - (f(a) || 0); }; }, L = function (t, l, nota) { return caixa(t, tabRotas(M, l, 60) + (l.length > 60 ? '<div class="aud-nota">Mostrando 60 de ' + nf(l.length) + '. O resto está na aba.</div>' : ''), nota); }, G = GIA_VIZ.graficos, com = function (k) { return M.l.filter(function (r) { return r[k] > 0; }).sort(por(function (r) { return r[k]; })); };
    var mob = M.l.filter(function (r) { return r.mob; }), ops = function () { return opsLista(M); }, mb = function (l, nota) { return function () { return [L('Rotas do Mobile Hub', l, nota), 'mobrotas']; }; }, xp = function (p, t, a) { return function () { return [caixa(t, xpt(M, p)), a || 'xpt']; }; }, mesa = function () { return [mesas(M, true), 'mesas']; };
    var nsLib = function (f, bate) { return function () { var N = noPiso(), R = nsl(f, bate)(); if (!N || !R) return null; var l = ordSai(N.sai.filter(bate)); if (l.length) R[0] = caixa('Liberadas hoje: ' + nRotas(l.length) + ' · ' + nPac(soma(l, pacs)), tabSai(l, 12) + (l.length > 12 ? '<div class="aud-nota">As 12 mais novas. As ' + nf(l.length) + ' estão na aba Lista, em "Liberadas hoje".</div>' : '')) + '<div class="aud-nota">Ainda no piso:</div>' + R[0]; return R; }; };
    var nsl = function (f, bate, porPac) { return function () { var N = noPiso(); if (!N) return null; var l = f === 'hoje' ? ordNs(N.hoje) : ordNs(N.ns.filter(bate)); if (porPac) l.sort(function (a, b) { return b.q - a.q; }); return [caixa(nRotas(l.length) + ' · ' + nPac(soma(l, pacs)), tabNs(l, 60) + (l.length > 60 ? '<div class="aud-nota">Mostrando 60 de ' + nf(l.length) + '. O resto está na aba.</div>' : '')), 'noshowlista', f]; }; };
    var D = {
      mesas: mesa, livres: mesa, fila: mesa,
      pend: function () { return [L('Rotas a conferir', M.pend.slice().sort(function (a, b) { return String(a.g).localeCompare(String(b.g), 'pt', { numeric: true }); })), 'rotas', 'pend']; },
      and: function () { return [abertas(M), 'abertas']; },
      fim: function () { return [G([fechadasHora(M)]) + L('Últimas conferidas', M.fim.slice().sort(por(function (r) { return r.t1; }))), 'rotas', 'fim']; },
      tempo: function () { return [G([tempoHora(M, M.fim)]) + L('As que mais demoraram', M.fim.filter(function (r) { return r.dt != null; }).sort(por(function (r) { return r.dt; }))), 'opslista']; },
      prev: function () { return ['<div class="aud-nota">A conta usa o ritmo da última hora aplicado às rotas que faltam. Com menos de 5 rotas fechadas na última hora não dá para prever.</div>' + G([fechadasHora(M)]) + L('Faltam conferir', M.and.concat(M.pend)), 'rotas', 'pend']; },
      avisos: function () { return [telaAvisos(M), 'avisos']; },
      falta: function () { return [L('Rotas com faltante', com('m')), 'rotas', 'falta']; }, nc: function () { return [M.novo ? L('Rotas em que não coube', com('nc'), '"Não coube" é o motivo escrito no SPX quando tiram o pacote da rota.') : falta157(), 'rotas', 'nc']; },
      ou: function () { return [M.novo ? L('Rotas com outros removidos', com('ou'), 'Toque na rota para ver o motivo de cada BR.') : falta157(), 'faltasrotas']; }, ler: function () { return [M.novo ? L('Rotas ainda não lidas', M.fim.filter(function (r) { return r.nc == null; })) : falta157(), 'faltasrotas']; },
      x: function () { return [L('Rotas com pacote de outra rota', com('x')), 'rotas', 'x']; }, poucos: function () { return [listaPoucos(M), 'poucos']; },
      opdia: function () { return [ops(), 'opslista']; }, oprotas: function () { return [ops(), 'opslista']; }, opentre: function () { return [ops(), 'opslista']; },
      doca: function () { return [L('Rotas com mais tempo de mesa', docadas(M).sort(por(function (r) { return r.k1 - r.k0; })), 'Toque na rota para ver a hora em que a mesa foi ocupada e liberada.'), 'docamesa']; }, docamax: function () { return D.doca(); },
      mbpac: mb(mob), mbfim: mb(mob.filter(function (r) { return r.s === 4; }), 'Só as conferidas.'), mbsai: mb(mob.filter(function (r) { return r.a >= 3; }), 'Só as que já saíram.'), mbexp: mb(mob.slice().sort(function (a, b) { return (a.t0 || 9e9) - (b.t0 || 9e9); }), 'Do começo da primeira conferência até a última rota sair.'), mbtempo: mb(mob.filter(function (r) { return r.dt != null; }).sort(por(function (r) { return r.dt; })), 'Da mais demorada para a mais rápida.'), mbfalta: mb(mob.filter(function (r) { return r.m > 0; }), 'Só as que têm faltante.'),
      xpex: xp('ex', 'TOs que já saíram'), xpfalta: xp('piso', 'TOs que ainda não saíram', 'xptcid'), xpantes: xp('antes', 'TOs de outros dias que ainda não saíram'), xphoje: xp('piso', 'TOs que ainda não saíram'), xptempo: xp('tempo', 'TOs da mais demorada para a mais rápida'), xpini: xp('todas', 'TOs de hoje na ordem em que foram criadas'),
      toxpt: function () {
        var T = toProntas(); if (!T) return null; var c = {}; T.l.forEach(function (t) { var k = cidTo(t), x = c[k] || (c[k] = { l: k, v: 0, n: 0 }); x.v += t.q; x.n++; });
        var conta = T.pct == null ? '' : '<div class="aud-nota">' + T.pct + '% = ' + nf(T.saiu) + ' que já saíram hoje, de ' + nf(T.base) + ' (os que saíram + ' + nf(T.falta - (T.semTo || 0)) + ' em TO' + (T.semTo == null ? '' : ' + ' + nf(T.semTo) + ' ainda sem TO') + ').</div>';
        return [conta + caminhoesXpt() + G([GIA_VIZ.deitadas('Pacotes por cidade', Object.keys(c).map(function (k) { return { l: k + ' · ' + nf(c[k].n) + (c[k].n === 1 ? ' TO' : ' TOs'), v: c[k].v }; }).sort(function (a, b) { return b.v - a.v; }), AZUL)]) + caixa(nTos(T.l.length) + ' · ' + nPac(T.pac), tabTos(T.l), 'Da mais antiga para a mais nova. Pacote de XPT fora de TO não entra aqui.') + xpt(M, 'cid'), 'xpt'];
      },
      ns: nsl('', function () { return true; }),
      nssai: function () { var N = noPiso(); if (!N) return null; var l = ordSai(N.sai); return [caixa(nRotas(l.length) + ' · ' + nPac(soma(l, pacs)), tabSai(l, 60)), 'noshowlista', 'sai']; },
      hjcg: function () { return [telaHoje(M, dodia(M).cg), 'rotas', '']; }, hjmb: function () { return [telaHoje(M, dodia(M).mb), 'mobile']; },
      nscg: nsLib('cg', function (r) { return !r.mob; }), nsmb: nsLib('mob', function (r) { return r.mob; }), nsx: function () { return [caixa('Noshow', '<div class="aud-nota">A última leitura das rotas no piso está velha ou falhou. Quando ela voltar, o número aparece aqui.</div>'), 'noshow']; },
      total: function () { var T = partesTotal(M); return [G([GIA_VIZ.deitadas('De onde vem o total', T.map(function (x) { return { l: x[0], v: x[1] }; }), AZUL)]) + '<div class="aud-nota">Cada rota conta uma vez só. O XPT não entra, porque sai em TO, não em rota.</div>', 'rotas', '']; },
            nspac: nsl('', function () { return true; }, true), nssem: nsl('sem', function (r) { return !r.m; }), nscom: nsl('com', function (r) { return r.m; }), nsmob: nsl('mob', function (r) { return r.mob; }), nshoje: nsl('hoje')
    };
    var k = id.indexOf('veic-') === 0 ? id.slice(5) : '', r = k ? [L(k, M.l.filter(function (x) { return !x.vf && (veic(x) || 'Sem carro no SPX ainda') === k; })), 'veiculos'] : D[id] && D[id](); if (!r || !pode(r[1])) return null;                    // a lista por trás do cartão é de uma aba que a pessoa não tem: fica só o número
    return { t: k || c.t, v: c.v, sub: c.sub, hora: id === 'toxpt' ? 'última leitura ' + quando((toProntas() || {}).at) : /^ns/.test(id) ? 'última leitura ' + quando((noPiso() || {}).at) : /^xp/.test(id) ? xpt(M, 'hora') : ultima(M.at), corpo: semLinks(r[0]), ir: r[1] === S.sub || !temAba(r[1]) ? null : function () { if (r[1] === 'noshowlista') { S.q = ''; S.nsf = r[2] || ''; S.lim = 80; } if (r[1] === 'rotas') { S.q = S.onda = S.ab = ''; S.sit = r[2] || ''; S.lim = 80; } vai(r[1]); } };
  }
  /* quem tem só algumas abas (gia-modulos.js): tira o clique que levaria a outra */
  function limpa(el) { if (global.GIA_MODULOS && GIA_MODULOS.semAtalho) GIA_MODULOS.semAtalho(el, CASA, function (f) { return /GIA_AUD\.(rota|veic)\(/.test(f) ? 'rotas' : /GIA_AUD\.verPoucos\(/.test(f) ? 'poucos' : (/GIA_AUD\.sub\('([^']+)'/.exec(f) || [])[1] || ''; }); }
  function parcial() { return !!(global.GIA_MODULOS && GIA_MODULOS.partes && GIA_MODULOS.podeAba && !GRUPOS.every(function (g) { return g[1].every(function (x) { return pode(x[0]); }); })); }
  function semLinks(h) { if (!parcial()) return h; var d = doc.createElement('template'); d.innerHTML = h; limpa(d.content); return d.innerHTML; }
  function temAba(s) { return grupos().some(function (g) { return g[1].some(function (x) { return x[0] === s; }); }); }

  /* ---------- encaixe das telas de antes ---------- */
  function encaixe(id) { return ENCAIXES.filter(function (e) { return e[0] === id || e[2] === id && id !== CASA; })[0]; }
  function disponivel(e) { return e[2] === CASA ? !!$('aud-antigo') && pode(e[0]) : !!$(e[2]) && libera(e[2]); }
  /* só a sub-aba liberada em Permissões (gia-modulos.js). As telas encaixadas de outro arquivo têm a liberação própria delas (libera) */
  function pode(id) { return libera(CASA + '/' + id); }
  function padrao() { var g = grupos()[0]; return g ? g[1][0][0] : ''; }
  if (global.GIA_MODULOS && GIA_MODULOS.abas) GIA_MODULOS.abas(CASA, [].concat.apply([], GRUPOS.map(function (g) { return g[1]; })).concat(ENCAIXES.filter(function (e) { return e[2] === CASA; }).map(function (e) { return [e[0], e[1]]; })));
  function grupos() { var o = GRUPOS.map(function (g) { return [g[0], g[1].filter(function (x) { return pode(x[0]) && (S.np || !/^noshow/.test(x[0])); })]; }).filter(function (g) { return g[1].length; }); ENCAIXES.filter(disponivel).forEach(function (e) { var g = o.filter(function (x) { return x[0] === e[3]; })[0]; if (!g) o.push(g = [e[3], []]); g[1].push([e[0], e[1]]); }); return o; }
  function devolve() { var h = doc.querySelector('.content-scroll'); ENCAIXES.forEach(function (e) { var v = e[2] === CASA ? null : $(e[2]); if (h && v && v.closest('#aud-root')) { v.classList.remove('active'); h.appendChild(v); } }); }
  function passa(view) { S.passa = true; try { global.openView(view); } finally { S.passa = false; } }                     // passa pelo openView para a tela ligar as leituras dela
  function monta(e) {
    var vaga = $('aud-encaixe'), casa = $(CASA); if (!vaga) return; if (e[2] === CASA) { passa(CASA); return; }
    var v = $(e[2]); if (!v) return; vaga.appendChild(v); passa(e[2]); casa.classList.add('active'); if (!v.classList.contains('active')) vaga.innerHTML = '<div class="fm-glass">Esta tela não abriu para o seu acesso.</div>';
  }

  /* ---------- desenho ---------- */
  var SOLTA = /^(xpt|noshow)/;                                                                             // abas que não dependem da conferência do dia
  function cabeca(M) {
    var ult = 0; try { ult = seg(localStorage.getItem('giaAudUlt')); } catch (_) {}
    if (!M.at) return M.hoje ? '<b>—</b> ainda sem leitura hoje' + (ult && diaDe(ult * 1000) !== hoje() ? ' · última em ' + diaBR(diaDe(ult * 1000)) + ' às ' + hm(ult) : '') : 'sem leitura guardada deste dia';
    return 'Última leitura ' + hm(M.at) + (M.hoje && !M.vivo ? ' (há ' + dur(agora() - M.at) + ')' : '');
  }
  function faixa(M) {
    if (M.hoje && M.at && !M.vivo) return '<div class="aud-faixa">Sem leitura nova desde ' + hm(M.at) + '. Os totais abaixo são dessa hora; o que é "agora" fica "—" até voltar.</div>';
    if (M.at && !M.novo) return '<div class="aud-faixa">Leitura parcial: só a conferência aberta agora. Veículo, mesas, saída e "não coube" chegam com a extensão 1.9.58.</div>';
    var f = M.novo && S.est.falhas && M.hoje ? [].concat(S.est.falhas).map(function (x) { return x === 'mesas' ? 'mesas (' + ultima(M.mesasEm) + ')' : x === 'veiculos' ? 'veículos (' + ultima(M.atsEm) + ')' : ''; }).filter(Boolean) : [];
    return f.length ? '<div class="aud-faixa">O SPX não respondeu na última tentativa: ' + esc(f.join(' e ')) + '. O resto está em dia.</div>' : '';
  }
  function render() {
    var root = $('aud-root'); if (!root || !aberta() || !canSee() || !global.GIA_VIZ) return;
    var e = encaixe(S.sub); if (e ? !disponivel(e) : !pode(S.sub)) { S.sub = padrao(); e = encaixe(S.sub); } if (!S.sub) return;
    var ant = $('aud-antigo'); if (ant) ant.style.display = e && e[2] === CASA ? '' : 'none';
    if (e && S.html === e[0] && $('aud-encaixe')) return;                                                      // a tela encaixada se redesenha sozinha
    var M = e ? null : modelo(), tabs = []; S.M = M; S.cart = {}; grupos().forEach(function (g) { tabs.push({ sep: g[0] }); g[1].forEach(function (x) { tabs.push([x[0], x[1], x[0] === 'avisos' && M ? avisos(M).length || '' : '']); }); });
    var nome = ''; grupos().forEach(function (g) { g[1].forEach(function (x) { if (x[0] === S.sub) nome = x[1]; }); });
    var corpo = e ? '<div id="aud-encaixe"></div>' : (M.tem || SOLTA.test(S.sub) ? '' : (S.sub === 'vivo' && M.hoje ? function (l) { return l ? kpis([l]) + graficosVivo(M) : ''; }(quadradinhos(M).join('')) : '') + '<div class="fm-glass" style="margin-top:12px">' + (S.negado ? 'O banco não liberou esta leitura para o seu acesso.' : 'Ainda não há leitura da conferência ' + (M.hoje ? 'de hoje. Ela aparece aqui quando o PC do LM enviar.' : 'neste dia.')) + '</div>') + (M.tem || SOLTA.test(S.sub) ? TELA[S.sub](M) : '');
    var h = '<div class="fm-main"><div class="fm-glass aud-topo"><div><div style="font-size:20px;font-weight:800">Gestão de Auditoria</div><div class="aud-nota" style="margin:0"><b>' + esc(nome) + '</b>' + (EXPLICA[S.sub] ? ' · ' + esc(S.sub === 'vivo' && parcial() ? 'O dia em números.' : EXPLICA[S.sub]) : '') + '</div></div>' + (e ? '' : '<div class="aud-hora"><span>' + (SOLTA.test(S.sub) ? '' : cabeca(M)) + '</span><input type="date" class="form-control" aria-label="Dia" max="' + hoje() + '" value="' + M.dia + '" onchange="GIA_AUD.dia(this.value)"></div>') + '</div>' + (e || SOLTA.test(S.sub) ? '' : faixa(M)) + (tabs.length > 2 ? '<div class="fm-layout" style="margin-top:12px">' + GIA_VIZ.side(tabs, S.sub, 'GIA_AUD.sub') : '<div style="margin-top:12px">') + '<div style="min-width:0">' + corpo + '</div></div></div>';
    GIA_VIZ.registra('aud', detalheDe); GIA_VIZ.atualiza('aud'); if (h === S.html) return;
    var foco = doc.activeElement && doc.activeElement.id === 'aud-q' ? doc.activeElement.selectionStart : -1, rol = (root.querySelector('.fm-side') || {}).scrollLeft || 0, tabx = [].map.call(root.querySelectorAll('.aud-tab'), function (t) { return t.scrollLeft; }), mesma = S.subDes === S.sub;
    devolve(); if (ant && ant.closest('#aud-encaixe')) $(CASA).appendChild(ant);                                   // as telas de antes saem antes de redesenhar, senão seriam apagadas
    root.innerHTML = h; S.html = e ? e[0] : h; S.subDes = S.sub;
    if (e) { if (e[2] === CASA) $('aud-encaixe').appendChild(ant); setTimeout(function () { try { if (S.sub === e[0] && aberta()) monta(e); } catch (er) { console.warn('[GIA-AUD]', er); } }, 0); }
    if (!e) { limpa(root); if (parcial()) [].forEach.call(root.querySelectorAll('[data-gx]'), function (c) { if (!detalheDe(c.dataset.gx.slice(4))) { c.removeAttribute('data-gx'); c.classList.remove('gx-c'); c.tabIndex = -1; c.style.cssText = 'font:inherit;color:inherit;text-align:left;cursor:default;display:flex;flex-direction:column;align-items:flex-start'; } }); }
    if (foco >= 0 && $('aud-q')) { $('aud-q').focus(); $('aud-q').setSelectionRange(foco, foco); }
    if (mesma) [].forEach.call(root.querySelectorAll('.aud-tab'), function (t, i) { if (tabx[i]) t.scrollLeft = tabx[i]; });
    var fx = root.querySelector('.fm-side'), on = fx && fx.querySelector('.fm-tabbtn.on'); if (fx) { fx.scrollLeft = rol; if (on) { var a = on.getBoundingClientRect(), b = fx.getBoundingClientRect(); if (a.left < b.left || a.right > b.right) fx.scrollLeft += a.left - b.left - 12; } }
  }
  function agenda() { clearTimeout(S.t); S.t = setTimeout(function () { try { render(); toque(); } catch (e) { console.warn('[GIA-AUD]', e); } }, 400); }

  /* ---------- aviso na tela: AT com 39 pacotes ou menos. Um cartão só, em qualquer aba do G.ia, uma vez por rota neste aparelho ---------- */
  function vistos() { try { var v = JSON.parse(localStorage.getItem('giaAudPoucos') || '{}'); return v.d === hoje() && v.k ? v : { d: hoje(), k: {} }; } catch (_) { return { d: hoje(), k: {} }; } }
  function toque() { toqueMenos(); if ($('aud-menos')) { var b = $('aud-aviso'); if (b) b.remove(); } else toquePoucos(); }                 // um aviso por vez, o de pacote a menos primeiro
  function caixaAviso(id) {
    var box = $(id), pai = $('aud-avisos'); if (box) return box;
    if (!pai) { pai = doc.createElement('div'); pai.id = 'aud-avisos'; pai.setAttribute('data-gia-no-translate', ''); doc.body.appendChild(pai); }
    box = doc.createElement('div'); box.id = id; box.className = 'aud-toast'; box.setAttribute('role', 'status'); pai.appendChild(box); return box;
  }
  function toquePoucos() {
    var box = $('aud-aviso'); if (!canSee() || !(pode('vivo') || pode('rotas')) || (S.dia && S.dia !== hoje())) { if (box) box.remove(); return; }
    var M = modelo(); if (!M.vivo) return; var v = vistos(), ag = agora();
    var l = poucas(M).filter(function (r) { return !v.k[r.at] && !(r.a >= 3) && !(r.s === 4 && ag - (r.t1 || 0) > 3 * 3600); });
    if (!l.length) { if (box) box.remove(); return; }
    box = caixaAviso('aud-aviso');
    var h = '<b>' + (l.length === 1 ? 'Rota com poucos pacotes' : l.length + ' rotas com poucos pacotes') + '</b>' + l.sort(function (a, b) { return a.tot - b.tot; }).slice(0, 4).map(function (r) { return '<div><strong>' + esc(r.g) + '</strong> · ' + nf(r.tot) + (r.tot === 1 ? ' pacote' : ' pacotes') + (r.onda ? ' · ' + r.onda : '') + (r.v ? ' · ' + esc(veic(r)) : '') + '</div>'; }).join('') + (l.length > 4 ? '<div>e mais ' + (l.length - 4) + '</div>' : '') + '<p>' + (pode('poucos') ? '<button type="button" class="btn btn-primary btn-sm" onclick="GIA_AUD.verPoucos()">Ver rotas</button>' : '') + '<button type="button" class="btn btn-secondary btn-sm" onclick="GIA_AUD.okPoucos()">Entendi</button></p>';
    if (box.__h !== h) box.innerHTML = box.__h = h; S.poucos = l.map(function (r) { return r.at; });
  }
  /* mesa fechou com mais de 5 a menos: avisa em qualquer aba do G.ia, uma vez por rota neste aparelho; os maiores primeiro */
  function toqueMenos() {
    var box = $('aud-menos'); if (!canSee() || !(pode('vivo') || pode('avisos') || pode('menos')) || (S.dia && S.dia !== hoje())) { if (box) box.remove(); return; }
    var M = modelo(); if (!M.vivo) return; var v = vistos(), ag = agora(), fora = emOutraRota(M);
    var l = comMenos(M).filter(function (r) { return !v.k['m' + r.at] && r.t1 && ag - r.t1 <= MENOS_AVISO; }).sort(function (a, b) { return aMenos(b) - aMenos(a); });
    if (!l.length) { if (box) box.remove(); return; }
    box = caixaAviso('aud-menos');
    var cabe = global.innerWidth < 820 ? 1 : 3, h = '<b>' + (l.length === 1 ? 'Mesa fechou com pacote a menos' : l.length + ' rotas fechadas com pacote a menos') + '</b>' + l.slice(0, cabe).map(function (r) { return '<div><strong>' + esc(r.g) + '</strong> · <strong>' + nf(aMenos(r)) + ' a menos</strong> · ' + hm(r.t1) + ' · ' + esc(mesaDaRota(r)) + '<small>' + esc(quem(r)) + '</small><small>' + porque(r, fora).map(esc).join(' · ') + '</small></div>'; }).join('') + (l.length > cabe ? '<div>e mais ' + (l.length - cabe) + '</div>' : '') + '<p>' + (pode('menos') ? '<button type="button" class="btn btn-primary btn-sm" onclick="GIA_AUD.verMenos()">Ver rotas</button>' : '') + '<button type="button" class="btn btn-secondary btn-sm" onclick="GIA_AUD.okMenos()">Entendi</button></p>';
    if (box.__h !== h) box.innerHTML = box.__h = h; S.menos = l.map(function (r) { return 'm' + r.at; });
  }
  function okMenos() { var v = vistos(); (S.menos || []).forEach(function (a) { v.k[a] = 1; }); try { localStorage.setItem('giaAudPoucos', JSON.stringify(v)); } catch (_) {} var b = $('aud-menos'); if (b) b.remove(); toque(); }
  function okPoucos() { var v = vistos(); (S.poucos || []).forEach(function (a) { v.k[a] = 1; }); try { localStorage.setItem('giaAudPoucos', JSON.stringify(v)); } catch (_) {} var b = $('aud-aviso'); if (b) b.remove(); }

  var CSS = '#aud-root .aud-topo,.aud-f{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.aud-hora{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px}.aud-hora input{width:auto}.aud-nota{font-size:12.5px;color:var(--text-muted);margin:6px 0;line-height:1.5}.aud-faixa{margin-top:12px;padding:10px 14px;border-radius:12px;background:rgba(245,158,11,.14);color:#fcd34d;font-size:13px}#aud-root .fm-kpis{grid-template-columns:repeat(auto-fit,minmax(165px,1fr))}#aud-root .fm-kpis:first-child{margin-top:0}' +
    '.aud-duas{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:0 12px}.aud-av{display:flex;flex-direction:column;gap:2px;padding:9px 12px;margin-top:8px;border-radius:12px;background:var(--dentro,#11192e);border-left:4px solid #f59e0b;font-size:13px}.aud-av.frota{border-left-color:#38bdf8}.aud-av span{color:var(--text-muted)}.aud-lig{all:unset;cursor:pointer;color:#7dd3fc;font-weight:700;width:fit-content}.aud-lig:focus-visible,.aud-c:focus-visible{outline:2px solid #7dd3fc}' +
    '.aud-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin-top:8px}.aud-c{all:unset;box-sizing:border-box;display:flex;flex-direction:column;gap:3px;padding:11px 12px;border-radius:14px;background:var(--dentro,#11192e);border:1px solid var(--border);font-size:13px;min-width:0}button.aud-c{cursor:pointer}.aud-c.livre{border-style:dashed}.aud-c>span:first-child{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 8px}.aud-c b{font-size:16px;white-space:nowrap}.aud-c em{font-style:normal;font-weight:700;white-space:nowrap}.aud-c em.v{color:#34d399}.aud-c em.a{color:#fbbf24}.aud-c em.r{color:#fb7185}.aud-c small{color:var(--text-muted);overflow-wrap:anywhere}.aud-b{height:6px;border-radius:6px;background:rgba(148,163,184,.2);overflow:hidden;margin:3px 0}.aud-b i{display:block;height:100%;background:#38bdf8}' +
    '.aud-tab{overflow:auto;max-height:640px;margin-top:8px}.aud-tab table{width:100%}.aud-tab td,.aud-tab th{white-space:nowrap}.aud-l{cursor:pointer}.aud-det>div:first-child{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;white-space:normal}.aud-brs{margin-top:10px;white-space:normal}.aud-brs>div{display:flex;flex-wrap:wrap;gap:4px 14px;font-family:monospace;font-size:12.5px;margin-top:4px}.aud-f input{flex:1;min-width:200px}.aud-f select{width:auto}.aud-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.aud-chips button{all:unset;cursor:pointer;padding:6px 12px;border-radius:999px;border:1px solid var(--border);font-size:12.5px}.aud-chips button.on{background:var(--primary);color:#fff;border-color:transparent}.aud-xpt h3,.aud-xpt h4{font-size:13px;margin:12px 0 4px}' +
    '#aud-avisos{position:fixed;right:16px;bottom:16px;z-index:9500;width:min(340px,calc(100vw - 32px));display:flex;flex-direction:column;gap:10px}.aud-toast{box-sizing:border-box;background:#1f2937;color:#fff;border:1px solid #f59e0b;border-left:6px solid #f59e0b;border-radius:14px;padding:12px 14px;font-size:14px;box-shadow:0 10px 30px rgba(0,0,0,.5)}#aud-menos{border-color:#fb7185;order:1}#aud-menos>div{padding:6px 0;border-top:1px solid rgba(255,255,255,.12)}.aud-toast small{display:block;color:#cbd5e1;font-size:12.5px;line-height:1.4}.aud-tab td.aud-pq{white-space:normal;min-width:230px;line-height:1.45}#aud-menos>b{color:#fb7185!important}.aud-toast>b{display:block;font-size:15px;color:#fbbf24;margin-bottom:4px}.aud-toast p{display:flex;gap:8px;margin:10px 0 0}@media(max-width:820px){#aud-avisos{bottom:78px}.aud-cards{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}#aud-root .fm-kpis{grid-template-columns:1fr 1fr}#aud-root .fm-kpi{padding:11px}#aud-root .fm-kpi b{font-size:22px}}';
  /* ---------- menu: um botão só para quem tem o módulo ---------- */
  function inject() {
    var v = $(CASA); if (!v) return;
    if (!$('aud-root')) { var a = doc.createElement('div'); a.id = 'aud-antigo'; while (v.firstChild) a.appendChild(v.firstChild); v.appendChild(a); v.insertAdjacentHTML('afterbegin', '<div id="aud-root" data-gia-no-translate></div>'); a.style.display = canSee() ? 'none' : ''; }
    if (!$('aud-css')) { var s = doc.createElement('style'); s.id = 'aud-css'; s.textContent = CSS + ENCAIXES.filter(function (e) { return e[2] !== CASA; }).map(function (e) { return 'body.gia-aud-modulo .nav-item[onclick*="\'' + e[2] + '\'"]'; }).join(',') + '{display:none!important}.aud-lig.gia-sem-atalho{color:inherit}.aud-av .aud-lig.gia-sem-atalho{display:none}'; doc.head.appendChild(s); }
    doc.body.classList.toggle('gia-aud-modulo', canSee());
    if (typeof global.openView === 'function' && !global.openView.__aud) {
      var p0 = global.openView, w = function (view) {
        if (S.passa) return p0.apply(this, arguments);
        var e = canSee() && encaixe(view); if (e && disponivel(e)) { S.sub = e[0]; view = CASA; return w(CASA, 'Gestão de Auditoria', doc.querySelector('.nav-item[onclick*="\'' + CASA + '\'"]')); }   // atalho para uma tela de antes abre o módulo já nela
        devolve(); S.html = ''; var r = p0.apply(this, arguments); try { bind(); render(); } catch (er) { console.warn('[GIA-AUD]', er); } return r;
      };
      w.__aud = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function vai(sub) { var alvo = encaixe(sub); if (alvo ? !disponivel(alvo) : !pode(sub)) return; if (global.GIA_VIZ) GIA_VIZ.fecha(); var era = encaixe(S.sub); S.sub = sub; if (!aberta()) return global.openView(CASA, 'Gestão de Auditoria', doc.querySelector('.nav-item[onclick*="\'' + CASA + '\'"]')); if (era) { devolve(); passa(CASA); } S.html = ''; render(); }
  /* linha de uma rota no formato que as outras telas já usam (gia-rotas.js, card do Mobile): assim as duas mostram o mesmo número */
  function conf(at) {
    var r = S.bound === hoje() && S.est && (S.r || {})[norm(at)]; if (!r) return null; var iso = function (s) { return s ? new Date(s * 1000).toISOString() : ''; };
    return { atTo: norm(at), corridor: r.g, statusKey: r.s === 4 ? 'VALIDATED' : r.s === 2 ? 'IN_PROGRESS' : 'NOT_VALIDATED', status: r.s === 4 ? 'Validado' : r.s === 2 ? 'Em andamento' : 'Não validado', initialTotal: r.i, finalTotal: r.f, scanned: r.b, missing: r.m || 0, misclassified: r.x || 0, startedAt: iso(r.t0), finishedAt: iso(r.t1), auditOperator: r.o || r.n ? quem(r) : '' };
  }
  global.GIA_AUD = {
    state: S, modelo: modelo, avisos: avisos, conf: conf, render: render, sub: vai,
    rota: function (at) { S.q = at; S.sit = S.onda = ''; S.ab = at; vai('rotas'); }, abre: function (at) { S.ab = S.ab === at ? '' : at; render(); }, oper: function (k) { S.op = S.op === k ? '' : k; render(); },
    ns: function (v) { S.nsf = v; S.lim = 80; render(); }, veic: function (v) { S.q = v; S.sit = S.onda = ''; vai('rotas'); }, q: function (v) { S.q = v; S.lim = 80; clearTimeout(S.tq); S.tq = setTimeout(render, 250); }, onda: function (v) { S.onda = v; S.lim = 80; render(); }, sit: function (v) { S.sit = v; S.lim = 80; render(); }, mais: function () { S.lim += 80; render(); },
    dia: function (v) { if (!/^\d{4}-\d\d-\d\d$/.test(v || '')) return; S.dia = v === hoje() ? '' : v; S.ab = S.op = ''; bind(); render(); },
    okMenos: okMenos, verMenos: function () { okMenos(); vai('menos'); },
    okPoucos: okPoucos, verPoucos: function () { okPoucos(); vai('poucos'); }
  };
  var tick = function () { try { inject(); bind(); if (aberta()) render(); toque(); } catch (e) { console.warn('[GIA-AUD]', e); } };
  setTimeout(tick, 1200); setTimeout(tick, 3500); setInterval(tick, 10000);
})(typeof window !== 'undefined' ? window : globalThis);
