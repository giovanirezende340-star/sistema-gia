/* G.ia — Analista de Inventário (LM): o que está errado no piso, por que e o que fazer agora.
 * Módulo separado: só depende do Firebase e do gia-lmviz.js. O gia-inventario.js apenas chama GIA_INV_PISO.html(sub).
 * Lê o que a extensão 1.9.54 põe em:
 *   giaFm/lmPiso/<dia>/<pc>       totais das contagens do Parcel Sweeper, das entregas do dia e dos removidos de ontem
 *   giaFm/lmPisoLista/ultima      resumo da última contagem com pelo menos 20% bipado
 *   giaFm/lmPisoFifo/ultima       atrasados: sem rota, com rota, e roteirizados que não saíram no dia
 *   giaFm/lmPisoBR/ultima/<grupo> BRs do grupo, só quando a pessoa abre a lista
 *   giaFm/lmPend/tickets e lmPendBR/ultima/tickets   tickets de avaria da tela de tratativas do SPX (só com o login que a abre; extensão 1.9.78).
 *   giaFm/lmPend/trat { at, n, tipos, sit } e lmPendBR/ultima/trat (BR|tipo|motivo|criado|situação)   tudo o que está aberto na tela Pedido de Execução do SPX. Cada tratativa num tipo só; a soma dos cartões é o total.
 *   giaFm/lmPend/onhold { at, pend, rec, mot } e lmPendBR/ultima/onhold (BR|motivo|criado em ms); lmPend/tratDia { at, dia, n, fora, pes: "OPS|nome|recebeu|pôs motivo|resolveu|cancelou motivo|BRs,...", lista } e lmPendBR/ultima/tratdia (BR|registro|motivo|hora em ms|OPS; extensão 1.9.84);
 *   giaFm/lmPend/autoAdd/<dia> { at, dia, desde, atr, sai, fic só depois do fim do dia, ab ainda sem saída, furo minutos sem leitura } e lmPendBR/ultima/autoadd (BR|AT|hora em ms|s saiu, f ficou, vazio ainda não saiu)   auto add, provado no histórico de cada BR. O dia vai das 16:00 da véspera às 16:00.
 *   giaFm/lmPend/liqSoc { at, dias, liq, desc: [[TO, pacotes, situação, criada em ms]] }   lidos na varredura do Inventário e na completa (extensão 1.9.78), só com login que abre as listas.
 *   giaFm/lmPend/ultima e /removidos, giaFm/lmPendBR/ultima/<grupo>   varredura do hub inteiro, às 20:00 ou pelo botão (extensão 1.9.66; botão a partir da 1.9.72): o que ficou no hub e desde que dia.
 *                                 Regra do Giovani: o que está no piso continua na tela até sair ou ser resolvido; só o movimento do dia zera
 *   giaFm/lmPend/ultima.bk { id, dia, fim, n, ... } e lmPendBR/ultima/backlog (BR|lugar|horas na contagem)   onde está AGORA cada pacote do backlog da última contagem (extensão 1.9.90, de hora em hora); ver bkAgora().
 *   giaFm/lmTraj/<BR>             trajeto do BR, só quando a pessoa abre o BR
 *   giaFm/lmAud/<dia>/r, giaFm/lmAudBR/<dia> e giaFm/incorretos/<dia>   o que ficou de cada rota e por quê: uma leitura a cada 10 min, só com a Visão, os Atrasados ou o Ficaram das rotas abertos
 * Única gravação: giaFm/lmTrajPedido/<BR>, o pedido de consulta que o PC do LM atende e apaga.
 * Segunda gravação, só do ADMIN: giaFm/lmVarrPedido { at, por }, o botão "Fazer varredura agora" (contrato com a extensão 1.9.72). O andamento vem de giaFm/lmPend/andamento.
 * Romaneio e LHs vêm prontos do GIA_ONDAS (a mesma conta da Visão Geral), nunca recalculados aqui.
 * O que nunca teve leitura fica escondido (cartão, linha, lista ou sub-aba) e aparece sozinho na primeira leitura válida; depois disso, sem leitura = "—", nunca zero. Sem dado de cliente nem de vendedor. */
/* dentro do módulo, `db` é o Firebase; aqui fora é o banco local da página, onde fica o romaneio já carregado */
if (typeof window !== 'undefined') window.GIA_INV_ROM = function () { try { return typeof db !== 'undefined' && db || {}; } catch (_) { return {}; } };
(function (global) {
  'use strict';
  if (global.GIA_INV_PISO) return;
  var TZ = 'America/Campo_Grande', D = 86400000;
  var S = { at: 0, busy: false, lido: false, erro: '', dia: '', piso: null, lista: null, br: {}, ab: null, q: '', traj: {} };
  var redesenha = function () {};
  var V = function () { return global.GIA_VIZ; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var pc = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'; };
  var db = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var dia = function (ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); };
  var dm = function (d) { return d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '—'; };
  var hora = function (v) { var t = typeof v === 'number' ? v * 1000 : Date.parse(v || 0); return t ? new Date(t).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var quando = function (v) { var t = Date.parse(v || 0); return t ? (dia(t) === dia(Date.now()) ? 'às ' : 'em ' + dm(dia(t)) + ' às ') + hora(v) : '—'; };

  /* ---------- tabelas ---------- */
  var ACAO = { entrega: ['Processo para entrega', 'Colocar em rota'], soc: ['Retornar ao SoC', 'Mandar de volta ao SoC'], devolucao: ['Processo de devolução', 'Separar para devolução'], estacao: ['Redirecionar para a estação correta', 'Mandar para a estação certa'], tratativa: ['Colocar na área de tratativas', 'Levar para as tratativas'], liquidacao: ['Processo de liquidação', 'Separar para liquidação'], outra: ['Outra ação do SPX', 'Conferir no SPX'], sem: ['Sem ação no SPX', 'Conferir no SPX'] };
  /* grupo do motivo: "Conferir" = o Giovani ainda vai definir como contar */
  var MOTIVO = { 169: ['Cliente ausente', 'Cliente'], 163: ['Comércio fechado', 'Cliente'], 176: ['Cliente recusou', 'Cliente'], 172: ['Terceiro recusou', 'Cliente'], 161: ['Endereço não encontrado', 'Endereço'], 171: ['Mudança de endereço', 'Endereço'], 227: ['Desistiu da rota', 'Rota'], 185: ['Sem tempo', 'Rota'], 186: ['Clima', 'Rota'], 189: ['Problema mecânico', 'Rota'], 180: ['Item perdido', 'Pacote'], 181: ['Item danificado', 'Pacote'], 226: ['Roubo', 'Pacote'], 168: ['Área de risco', 'Conferir'], 178: ['Palavra-chave', 'Conferir'], 140: ['Não entregar', 'Conferir'], 184: ['Fora de rota', 'Conferir'] };
  var GCOR = { Cliente: '#38bdf8', 'Endereço': '#f97316', Rota: '#a78bfa', Pacote: '#ef4444', Conferir: '#94a3b8' };
  var motivo = function (c) { return MOTIVO[c] || ['Motivo ' + c + ' do SPX', 'Conferir']; };

  /* ---------- leitura (a cada 2 min, só com a aba aberta) ---------- */
  function recente(o, campo) { var b = null; Object.keys(o || {}).forEach(function (k) { var v = o[k]; if (v && v[campo] && (!b || Date.parse(v.at || 0) > Date.parse(b.at || 0))) b = v; }); return b; }
  function carrega() {
    var d = db(); if (!d || S.busy || Date.now() - S.at < 120000) return;
    S.busy = true; var hoje = dia(Date.now()), ontem = dia(Date.now() - D);
    var le = function (p) { return d.ref(p).once('value').then(function (s) { return s.val(); }); };
    le('giaFm/lmPiso/' + hoje).then(function (h) { return recente(h, 'contagens') ? [hoje, h] : le('giaFm/lmPiso/' + ontem).then(function (o) { return recente(o, 'contagens') ? [ontem, o, h] : [hoje, h]; }); }).then(function (r) {
      return Promise.all([le('giaFm/lmPisoLista/ultima'), le('giaFm/lmPisoFifo/ultima'), ultPool(le, 0), le('giaFm/lmPend/ultima'), le('giaFm/lmPend/removidos'), noPiso(le), le('giaFm/lmVarrPedido'), le('giaFm/lmPend/andamento'), le('giaFm/lmPend/tickets').catch(function () { return null; }), le('giaFm/lmPend/trat').catch(function () { return null; }), le('giaFm/lmPend/onhold').catch(function () { return null; }), le('giaFm/lmPend/tratDia').catch(function () { return null; }), le('giaFm/lmPend/liqSoc').catch(function () { return null; }), le('giaFm/lmPend/autoAdd/' + hoje).then(function (v) { return v && v.atr != null ? v : le('giaFm/lmPend/autoAdd/' + ontem); }).catch(function () { return null; }), le('giaFm/lmPend/agora').catch(function () { return null; })]).then(function (tres) {
        var tk = tres[8] && tres[8].at && tres[8].dia ? tres[8] : null; if ((S.tk && S.tk.at) !== (tk && tk.at)) delete S.br['!tickets']; S.tk = tk; var tr = tres[9] && tres[9].at && tres[9].tipos ? tres[9] : null; if ((S.trat && S.trat.at) !== (tr && tr.at)) delete S.br['!trat']; S.trat = tr; var oh = tres[10] && tres[10].at && tres[10].pend != null ? tres[10] : null; if ((S.oh && S.oh.at) !== (oh && oh.at)) delete S.br['!onhold']; S.oh = oh; S.qt = tres[11] && tres[11].at && tres[11].dia ? tres[11] : null; S.liq = tres[12] && tres[12].at ? tres[12] : null; var aa = tres[13] && tres[13].at && tres[13].atr != null ? tres[13] : null; if ((S.aa && S.aa.at) !== (aa && aa.at)) delete S.br['!autoadd']; S.aa = aa;
        S.agora = tres[14] && tres[14].at ? tres[14] : null; S.vped = tres[6] || null; S.vand = tres[7] || null;
        S.np = tres[5]; var l = tres[0], pool = tres[2]; S.pend = tres[3] && tres[3].listas && tres[3].sit ? tres[3] : null; S.pendRem = S.pend && tres[4] && tres[4].n != null ? tres[4] : null;
        if (S.varr !== (S.pend && S.pend.at)) { S.varr = S.pend && S.pend.at; Object.keys(S.br).forEach(function (g) { if (g.charAt(0) === '!') delete S.br[g]; }); }
        var c = recente(r[1], 'contagens'), rua = recente(r[1], 'rua'), err = null, src = r[2] || r[1] || {};
        Object.keys(src).forEach(function (k) { var v = src[k]; if (v && v.erroAt && (!err || v.erroAt > err.erroAt)) err = v; });
        S.dia = r[0]; S.piso = c ? { at: c.at, ver: c.ver, contagens: [].concat(c.contagens).filter(Boolean).sort(function (a, b) { return (b.ini || 0) - (a.ini || 0); }) } : null;
        S.rua = rua ? rua.rua : null; S.fifo = tres[1] && l && tres[1].id === l.id ? tres[1] : null; S.pool = pool ? { n: pool.total, hub: pool.status ? Number(pool.status.LMHub_Received || 0) : null, at: pool.at } : null;
        var rem = recente(r[2] || r[1], 'removidos') || recente(r[1], 'removidos'); S.rem = rem ? rem.removidos : null; S.falha = err && (!c || Date.parse(err.erroAt) > Date.parse(c.at)) ? err : null;
        if (S.lista && l && S.lista.id !== l.id) { S.br = {}; }
        S.lista = l || null; S.erro = ''; S.lido = true; S.at = Date.now(); S.busy = false; redesenha(); tela();
      });
    }).catch(function (e) { S.busy = false; S.at = Date.now() - 90000; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'Seu perfil não tem permissão para esta leitura.' : 'Sem conexão com o banco. Tentando de novo.'; redesenha(); });
  }
  /* rotas de dias que já passaram e não saíram (extensão 1.9.66, sem data) e, no dia de cada uma, se a mesa conferiu (lmAud: s 4 = conferida). Sem permissão ou sem leitura: null */
  function noPiso(le) {
    var hoje = dia(Date.now());
    return Promise.all([le('giaFm/lmNoPiso/rotas'), le('giaFm/lmNoPiso/est')]).then(function (r) {
      if (!r[0]) return null;
      var l = [].concat(r[0].l || []).filter(function (x) { return x && x.at && x.q > 0 && x.dia < hoje; }), ds = {}; l.forEach(function (x) { ds[x.dia] = 1; });
      return Promise.all(Object.keys(ds).sort().slice(-7).map(function (d) { return le('giaFm/lmAud/' + d + '/r').then(function (v) { ds[d] = v || {}; }, function () { ds[d] = {}; }); })).then(function () {
        l.forEach(function (x) { var c = (ds[x.dia] || {})[x.at]; x.conf = x.cf === 1 || x.cf === 0 ? x.cf : c && c.s ? (Number(c.s) === 4 ? 1 : 0) : null; });
        return { l: l, at: r[1] && r[1].at || r[0].at };
      });
    }).catch(function () { return null; });
  }
  /* lista de roteirizar: sem leitura hoje, vale a última dos 5 dias anteriores, com a data dela */
  function ultPool(le, n) { return le('giaFm/lmPool/' + dia(Date.now() - n * D)).then(function (v) { var r = recente(v, 'total'); return r || n >= 5 ? r : ultPool(le, n + 1); }); }
  function carregaBR(g) {
    var d = db(), x = S.br[g]; if (!d || x && (x.busy || Date.now() - x.at < 300000)) return;
    S.br[g] = { at: Date.now(), busy: true, v: x && x.v };
    d.ref(g.charAt(0) === '!' ? 'giaFm/lmPendBR/ultima/' + g.slice(1) : g.charAt(0) === '@' ? 'giaFm/lmPoolBR/' + g.slice(1) : 'giaFm/lmPisoBR/ultima/' + g).once('value').then(function (s) { S.br[g] = { at: Date.now(), v: s.val() || {} }; tela(); if (g === 'parados' || g === '!velhos' || g === '!backlog' || g === '!autoadd' || g === '!naoBip' || g === '!xpt' || g === '!mobile') redesenha(); }).catch(function () { S.br[g] = { at: Date.now() - 270000, erro: true }; tela(); });
  }

  /* ---------- romaneio de hoje x backlog, BR por BR (pedido do Giovani, 26/12/2026) ----------
   * O romaneio já está na memória (db.turnos), então nada novo é gravado. A conta é refeita quando sobe outro arquivo ou outra onda, e o status se corrige sozinho.
   * Só guarda onda, gaiola e AT dos BRs do backlog: não monta índice do romaneio inteiro, por causa dos PCs de 2 GB. */
  var X = { ref: [], h: {}, on: false };
  function cruza() {
    var T = {}, R = global.GIA_ROM_REPETIDO || {}, hoje = dia(Date.now()); try { T = global.GIA_INV_ROM().turnos || {}; } catch (_) {}
    var L = ['parados', '!velhos', '!backlog'].map(function (g) { return S.br[g] && S.br[g].v && S.br[g].v.br || ''; }), W = ['AM1', 'AM2', 'PM'].map(function (o) { var t = T[o] || {}; return R[o] || t.operationDay && t.operationDay !== hoje ? null : t.pacotes || null; }), ref = L.concat(W);
    if (X.ref.length && ref.every(function (v, i) { return v === X.ref[i]; })) return X;
    var quer = {}, h = {}; L.forEach(function (t) { t.split(',').forEach(function (b) { if (b) quer[b.split('|')[0]] = 1; }); });
    W.forEach(function (l, i) { (l || []).forEach(function (p) { var b = String(p.spxTn || '').trim().toUpperCase(); if (quer[b]) h[b] = [['AM1', 'AM2', 'PM'][i], p.cageOriginal || '', p.at || '']; }); });
    X = { ref: ref, h: h, on: W.some(function (l) { return l && l.length; }) }; return X;
  }
  var noRom = function (a) { return cruza().h[a[0]]; };
  /* backlog sem rota: a varredura do hub inteiro quando ela existe e veio completa; antes disso, os atrasados da contagem do piso */
  function backlogBR() {                                                       // situação vazia = rotas ainda não lidas: entra na conta, porque não se sabe se tem rota
    carregaBR('parados'); if (S.pend) carregaBR('!velhos');
    var v = S.pend && S.br['!velhos'] && S.br['!velhos'].v, g = v && v.br != null && !v.cortado ? '!velhos' : 'parados', d = S.br[g] && S.br[g].v; if (!d || d.br == null) return null;
    var vale = g === '!velhos' ? function (a) { return a[3] === 'h'; } : function (a) { return a[4] === 'sem' || !a[4]; }, dias = g === '!velhos' ? function (a) { return Math.round((Date.parse(dia(Date.now())) - Date.parse(a[1])) / D); } : function (a) { return Math.floor(Number(a[1]) / 24); };
    var l = d.br.split(',').filter(Boolean).map(function (b) { return b.split('|'); }).filter(vale), o = { g: g, n: l.length, sim: 0, onda: {}, nao: 0, velho: 0, d4: 0 };
    l.forEach(function (a) { var h = noRom(a); if (h) { o.sim++; o.onda[h[0]] = (o.onda[h[0]] || 0) + 1; } else { var n = dias(a); o.nao++; if (n > o.velho) o.velho = n; if (n >= 4) o.d4++; } });
    ABRE.romBk = ['Atrasados roteirizados hoje', [g], function (a) { return vale(a) && noRom(a); }]; ABRE.semBk = ['Atrasados não roteirizados', [g], function (a) { return vale(a) && !noRom(a); }];
    return o;
  }

  /* ---------- o pacote sai sozinho do cartão (regra do Giovani, 29/12/2026) ----------
   * Cada pacote do backlog da última contagem fica num lugar só: o que a extensão leu no SPX por último e, durante a operação, o romaneio de hoje e a saída da rota dele.
   * "bom" = ainda no hub, sem rota, sem reversa, liquidação ou avaria: é o que falta roteirizar. Os cartões contam a mesma lista que abrem. Sem a lista (extensão antiga): null, e a tela fica como era. */
  var BKN = { bom: ['Bons para roteirizar', 'No hub, sem rota e sem tratativa.'], rota: ['Já roteirizados', 'Estão numa rota que ainda não saiu.'], fora: ['Já saíram do hub', 'Saíram em rota, foram entregues ou enviados.'], to: ['Já em TO', 'Prontos para o XPT, Mobile ou SoC.'], volta: ['Voltaram da rota', 'Saíram depois da contagem, voltaram e ninguém recebeu.'], rev: ['Reversa', 'Voltam para o SoC ou para o vendedor.'], liq: ['Liquidação', 'Vão para o SoC. Não contam no piso nem no backlog.'], ava: ['Avaria, ticket ou descarte', 'Estão com as tratativas.'] }, BK = { k: [], v: null };
  function bkLugar(a) {
    var k = a[1], h, F = S.fic, r, b; if (k !== 'bom' && k !== 'rota' || !S.lista || !(S.lista.dia < dia(Date.now()))) return BKN[k] ? k : 'bom';       // contagem de hoje é depois da operação: o romaneio de hoje já passou
    h = noRom(a); if (!h) return k; if (!F || F.dia !== dia(Date.now()) || !h[2]) return 'rota';
    r = F.r[h[2]]; b = F.b[h[2]] || {}; var tem = function (l) { return (',' + String(l || '')).indexOf(',' + a[0]) >= 0; };
    if (tem(b.f) && !tem(b.v) || tem(b.c) || tem(b.x)) return 'bom';                                                             // a mesa não achou, não coube ou foi tirado: volta para a fila
    return r && (r.sai || r.a >= 3) ? 'fora' : 'rota';
  }
  function bkAgora() {
    var P = S.pend, K = P && P.bk, l = S.lista; if (!K || !l || K.id !== l.id) return null; carregaBR('!backlog'); carregaFic();
    var L = S.br['!backlog'] && S.br['!backlog'].v; if (!L || !L.br || L.cortado) return null;
    var k = [L, cruza(), S.fic]; if (BK.v && k.every(function (x, i) { return x === BK.k[i]; })) return BK.v;
    var o = { n: 0, at: P.at, dia: K.dia, c: {}, fx: { d8: 0, d47: 0, d23: 0, d1: 0, h24: 0 } }; Object.keys(BKN).forEach(function (x) { o.c[x] = 0; });
    L.br.split(',').forEach(function (x) { if (!x) return; var a = x.split('|'), g = bkLugar(a); o.n++; o.c[g]++; if (g === 'bom') o.fx[bkFaixa(a)]++; });
    BK = { k: k, v: o }; return o;
  }
  var bkFaixa = function (a) { var h = a[2] === '' || a[2] == null ? 0 : Number(a[2]); return h >= 192 ? 'd8' : h >= 96 ? 'd47' : h >= 48 ? 'd23' : h >= 24 ? 'd1' : 'h24'; };
  /* os que deixaram o backlog, cada um no seu cartão */
  function bkMudou(K, so) {
    return ['rota', 'to', 'fora', 'volta', 'rev', 'liq', 'ava'].filter(function (k) { return K.c[k] && (!so || so.indexOf(k) >= 0); }).map(function (k) { return cartao(K.c[k], BKN[k][0], BKN[k][1], '', ab('bk_' + k), k === 'rota' || k === 'to' || k === 'fora' ? 'ok' : 'warn'); });
  }
  var bkDe = function (K) { return 'Do backlog de ' + nf(K.n) + ' contado em ' + dm(K.dia) + '. Atualizado ' + quando(K.at) + '.'; };

  /* ---------- já veio leitura disto alguma vez? Fica guardado neste aparelho ---------- */
  var VEIO = 'giaInvVeio', veio = {};
  try { veio = JSON.parse(global.localStorage.getItem(VEIO) || '{}') || {}; } catch (_) { veio = {}; }
  function vi(k, leu) { k = String(k).replace(/ em \d\d\/\d\d$/, ''); if (leu && !veio[k]) { veio[k] = 1; try { global.localStorage.setItem(VEIO, JSON.stringify(veio)); } catch (_) {} } return !!veio[k]; }
  /* sub-aba só entra no menu quando a fonte dela já veio */
  function mostra(id) { return id === 'resumo' || !!TELA[id] && vi('aba ' + id, { pendentes: S.pend || S.np, emrota: S.rua, voltas: S.rua || S.aa, levar: S.rua || S.aa, fila: S.fifo, removidos: S.rem && S.rem.n != null, contagens: S.piso, parados: S.lista || S.fifo, ficou: ficM(), ficourotas: ficM(), tratativas: S.lista || S.trat, reversa: S.lista || S.liq, onhold: S.oh, quemtratou: S.qt }[id]); }

  /* ---------- botão "Fazer varredura agora" (pedido do Giovani, 28/12/2026) ----------
   * A varredura automática roda uma vez por dia, às 20:00. O botão pede uma a mais, na hora: grava giaFm/lmVarrPedido e o PC do LM atende.
   * O resultado entra nos mesmos nós (lmPend/ultima…) e os cartões que vêm da varredura se corrigem sozinhos. Só o ADMIN pede. */
  var euAdmin = function () { try { return typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'ADMIN'; } catch (_) { return false; } };
  var msAt = function (v) { return typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v || 0) || 0; }, qd = function (v) { var t = msAt(v); return t ? quando(new Date(t).toISOString()) : '—'; };
  function leVarr() {
    var d = db(); if (!d) return Promise.resolve();
    return Promise.all([d.ref('giaFm/lmVarrPedido').once('value'), d.ref('giaFm/lmPend/andamento').once('value'), d.ref('giaFm/lmPend/ultima/at').once('value')]).then(function (r) {
      S.vped = r[0].val() || null; S.vand = r[1].val() || null; var u = r[2].val(); if (u && S.pend && u !== S.pend.at) S.at = 0;      // varredura nova: relê tudo
    }).catch(function () {});
  }
  function vigiaVarr(n) { clearTimeout(S.vt); if (n > 90) return; S.vt = setTimeout(function () { leVarr().then(function () { tela(); redesenha(); if (S.vped && !(S.pend && msAt(S.pend.at) >= msAt(S.vped.at))) vigiaVarr(n + 1); }); }, 20000); }
  function pedeVarr(mod) {
    var d = db(); if (!d || !euAdmin() || S.vpede || (global.GIA_VARR && global.GIA_VARR.espera())) return;      // já tem pedido esperando: dá 30 min ao PC do LM
    S.vpede = true; redesenha();
    var u = (typeof currentUser !== 'undefined' && currentUser) || {}, por = String(u.name || u.username || u.id || '').slice(0, 60);
    /* um campo por vez, a hora por último: a regra do banco libera gravar dentro de giaFm/<nó>, e não o nó inteiro. A extensão só age quando vê a hora nova */
    d.ref('giaFm/lmVarrPedido/mod').set(mod === 'inv' ? 'inv' : '').then(function () { return d.ref('giaFm/lmVarrPedido/por').set(por); }).then(function () { return d.ref('giaFm/lmVarrPedido/at').set(firebase.database.ServerValue.TIMESTAMP); }).then(function () { S.vpede = false; S.vErro = ''; return leVarr(); }).then(function () { redesenha(); vigiaVarr(0); })
      .catch(function (e) { S.vpede = false; S.vErro = /permission/i.test(String(e && (e.code || e.message))) ? 'O banco não aceitou o pedido. Entre de novo no G.ia e tente outra vez.' : 'Sem conexão com o banco. Tente de novo.'; redesenha(); });
  }
  /* linha da varredura: quando foi a última, se há pedido esperando e o botão */
  function varrLinha() {
    var P = S.pend, pd = S.vped && !/^(aud|prod)$/.test(S.vped.mod || '') ? S.vped : null, A = S.vand, feita = P ? msAt(P.at) : 0, esp = pd && msAt(pd.at) > feita, h = [];
    h.push(P ? 'Última varredura: ' + qd(P.at) + '.' : 'Ainda sem varredura lida.');
    h.push('A automática roda todo dia às 20:00.');
    if (esp) h.push('Pedido ' + qd(pd.at) + (pd.por ? ' por ' + esc(pd.por) : '') + (A && A.ok && A.relendo && msAt(A.at) >= msAt(pd.at) ? ': relendo os números do dia no SPX.' : A && A.ok && A.esp && !A.pronto && msAt(A.at) >= msAt(pd.at) ? ': lendo o hub inteiro, ' + nf(A.lidos) + ' de ' + nf(A.esp) + '.' : ': esperando o PC do LM.'));
    if (S.vErro) h.push('<b style="color:#fca5a5">' + esc(S.vErro) + '</b>');
    var outra = !esp && global.GIA_VARR ? global.GIA_VARR.andando('inv') : ''; if (outra) h.push(esc(outra));
    var trava = global.GIA_VARR ? global.GIA_VARR.espera() : esp && Date.now() - msAt(pd.at) < 30 * 60000, qual = pd && pd.mod === 'inv' ? 'inv' : '';
    var um = function (m, nome, cor) { return '<button type="button" class="btn ' + cor + ' btn-sm" ' + (trava || S.vpede ? 'disabled ' : '') + 'onclick="GIA_INV_PISO.pedeVarr(\'' + m + '\')">' + (trava && esp && qual === m ? 'Varredura pedida' : nome) + '</button>'; };
    var bt = euAdmin() ? '<span style="display:flex;gap:8px;flex-wrap:wrap">' + um('inv', 'Varredura do Inventário', 'btn-primary') + um('', 'Varredura completa', 'btn-secondary') + '</span>' : '';
    return '<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:12px;color:var(--text-muted);margin-bottom:10px"><span>' + h.join(' ') + '</span>' + bt + '</div>' + (global.GIA_VARR ? global.GIA_VARR.painel(function () { redesenha(); }) : '');
  }

  /* ---------- peças ---------- */
  var kpi = function (t, v, sub, cls, abre) { if (!vi(t, v !== '—')) return ''; var h = V().kpi(t, v, sub, cls); return abre ? h.replace('<div ', '<div role="button" tabindex="0" style="cursor:pointer" onclick="GIA_INV_PISO.abre(\'' + abre + '\')" ') : h; };
  var nota = function (t) { return '<div style="margin-top:10px;font-size:12px;line-height:1.6;color:var(--text-muted)">' + t + '</div>'; };
  var aviso = function (t) { return '<div style="padding:10px 12px;border-radius:12px;margin-bottom:12px;background:rgba(245,158,11,.14);color:#fcd34d;font-size:13px;line-height:1.5">' + t + '</div>'; };
  var soma = function (o) { return Object.keys(o || {}).reduce(function (t, k) { return t + (Number(o[k]) || 0); }, 0); };
  var bipadas = function (t) { return t && t.st === 5 && t.pct != null && t.pct >= 20; };
  function barras(l) { /* [[rótulo, valor, cor, detalhe]] — barra deitada, cabe no celular */
    var mx = Math.max.apply(null, l.map(function (x) { return x[1]; }).concat([1]));
    return l.map(function (x) { return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><span>' + esc(x[0]) + (x[3] ? ' <small style="color:var(--text-muted)">' + esc(x[3]) + '</small>' : '') + '</span><b style="white-space:nowrap">' + nf(x[1]) + '</b></div><div style="height:8px;border-radius:6px;background:rgba(255,255,255,.08);margin-top:4px"><div style="height:8px;border-radius:6px;width:' + Math.max(x[1] ? 1.5 : 0, x[1] / mx * 100) + '%;background:' + x[2] + '"></div></div></div>'; }).join('');
  }
  var caixa = function (t, h) { return !vi('caixa ' + t, h.indexOf('Sem leitura') < 0) ? '' : '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + esc(t) + '</div>' + h + '</div>'; };
  function semLeitura() {
    if (S.erro) return aviso(esc(S.erro));
    if (!S.lido) return '<div style="padding:12px;color:var(--text-muted)">Carregando a leitura do piso…</div>';
    if (S.falha) return aviso('A leitura do SPX falhou ' + quando(S.falha.erroAt) + ': ' + esc(S.falha.msg || 'erro') + '. Os números mostram "—" ou a última leitura boa.');
    return S.piso || S.lista || !mostra('parados') ? '' : aviso('Sem leitura do piso agora. Ela vem do PC do LM, com o SPX aberto e a extensão 1.9.54. Até lá os números mostram "—".');
  }
  function origem() {
    var l = S.lista; if (!l) return '';
    return '<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">' + (l.conts && l.conts.length > 1 ? l.conts.length + ' contagens' : 'Contagem') + ' do piso de <b>' + dm(l.dia) + '</b>, ' + (l.conts && l.conts.length > 1 ? 'terminadas às ' + l.conts.map(function (x) { return hora(x.fim); }).join(' e ') : 'terminada às ' + hora(l.fim)) + ' · ' + pc(l.pct) + ' do esperado bipado · lida ' + quando(l.at) + '</div>' + (l.pct < 90 ? aviso('Essa contagem bipou ' + pc(l.pct) + ' do esperado. O que não foi bipado não aparece como parado, então o número real pode ser maior.') : '');
  }
  var quantos = function (g) { var l = S.lista; return g === 'parados' ? (S.fifo ? S.fifo.lista : null) : g === 'alerta' ? (S.fifo && S.fifo.n && (S.fifo.n.alerta || !S.fifo.histFalta && S.fifo.rotasLidas) ? S.fifo.n.alerta || 0 : null) : g === 'insucesso' ? (S.rua ? S.rua.ins : null) : g === 'removidos' ? (S.rem ? S.rem.n : null) : l && l.listas ? (l.listas[g] || 0) : null; };

  /* ---------- lista de BRs e trajeto, em tela cheia como os cards da Visão Geral ---------- */
  /* chave: [título, grupos lidos, filtro]. a = [BR, horas, ação, OPS, situação, roteirizado, AT, dia da rota, onde, porquê, último código, hora, alerta, dia em que saiu] ou [BR, motivo].
   * Atrasado de 1 dia que já tem rota não vem na lista: só o número. */
  var h4 = function (a) { return Number(a[1]) >= 96; }, SIT = { saiu: 'já saiu para rota', rota: 'com rota', sem: 'sem rota aberta' };
  var ABRE = {
    parados: ['Atrasados que precisam de ação', ['parados']], alerta: ['Roteirizados que não saíram no dia', ['parados'], function (a) { return a[12] === '1'; }], d4: ['Parados há 4 dias ou mais', ['parados'], h4], d23: ['Parados de 2 a 3 dias', ['parados'], function (a) { return !h4(a) && Number(a[1]) >= 48; }],
    semrota: ['Atrasados sem rota', ['parados'], function (a) { return a[4] === 'sem'; }], comrota: ['Atrasados há 2 dias ou mais, com rota', ['parados'], function (a) { return a[4] === 'rota' && Number(a[1]) >= 48; }],
    d1: ['Atrasados de 1 dia, ainda sem rota', ['parados'], function (a) { return Number(a[1]) < 48; }], d47: ['Atrasados de 4 a 7 dias', ['parados'], function (a) { return h4(a) && Number(a[1]) < 192; }], d8: ['Atrasados há 8 dias ou mais', ['parados'], function (a) { return Number(a[1]) >= 192; }],
    semBipe: ['Recebidos e sem bipe na contagem', ['semBipe']], entregues: ['Entregues no SPX, mas no piso', ['entregues']], avaria: ['Avaria', ['avaria']], perdido: ['Perdidos achados no piso', ['perdido']], rotaErrada: ['Rota ou hub errado', ['rotaErrada']], outroHub: ['Outro hub', ['outroHub']], excecao: ['Outras exceções da contagem', ['excecao']], stf: ['STF, Receita Federal', ['stf']],
    soc: ['Voltar ao SoC', ['soc']], devolucao: ['Devolução', ['devolucao']], liquidacao: ['Liquidação', ['liquidacao']], reversa: ['Reversa', ['soc', 'devolucao']],
    insucesso: ['Voltaram da rota hoje', ['insucesso']], endereco: ['Endereço errado', ['insucesso'], function (a) { return motivo(a[1])[1] === 'Endereço'; }],
    removidos: ['Removidos da rota ontem', ['removidos']], naocoube: ['Não coube no veículo, ontem', ['removidos'], function (a) { return a[1] === 'naocoube'; }]
  };
  var REM = { naocoube: ['Não coube no veículo', '#f97316'], duplicado: ['Pacote duplicado', '#38bdf8'], etiqueta: ['Etiqueta avariada', '#eab308'], avaria: ['Avaria', '#ef4444'], endereco: ['Problema no endereço', '#f97316'], devolucao: ['Devolução iniciada', '#38bdf8'], rede: ['Mudança na rede do SPX', '#94a3b8'], faltante: ['Marcado como faltante', '#ef4444'], insucesso: ['Voltou da rota', '#a78bfa'], piso: ['Bipado de volta no piso', '#38bdf8'], outro: ['Motivo a conferir no SPX', '#94a3b8'], sem: ['Sem motivo no SPX', '#94a3b8'] };
  Object.keys(REM).forEach(function (k) { if (!ABRE['rem_' + k]) ABRE['rem_' + k] = ['Removidos ontem: ' + REM[k][0].toLowerCase(), ['removidos'], function (a) { return a[1] === k; }]; });
  Object.assign(ABRE, { pVolta: ['Voltaram da rota e não foram recebidos', ['!volta']], pAva: ['Avaria no hub', ['!avaria']], tkDia: ['Tickets de avaria criados no dia', ['!tickets'], function (a) { return !!S.tk && tkDe(a) === S.tk.dia; }], tkAb: ['Tickets de avaria não resolvidos', ['!tickets'], function (a) { return !a[4]; }], pEnd: ['Endereço errado, ainda não resolvido', ['!endereco']], pNao: ['No hub e sem bipe na última contagem', ['!naoBip']], pXpt: ['XPT no piso', ['!xpt']], pMob: ['Mobile Hub no piso', ['!mobile']], pVelho: ['No hub desde outro dia', ['!velhos']], pRem: ['Removidos da rota e ainda no hub', ['!removidos']] });
  Object.keys(REM).forEach(function (k) { ABRE['prem_' + k] = ['Removidos e ainda no hub: ' + REM[k][0].toLowerCase(), ['!removidos'], function (a) { return a[2] === k; }]; });
  /* tratativas abertas no SPX: [nome, o que é, o que fazer]. A ordem é a da tela */
  var TRAT = { liq: ['Liquidação a tratar', 'Novo TN, confirmação ou pacote duplicado.', 'Confirmar ou imprimir a etiqueta nova no SPX.'], rota: ['Etiqueta a trocar, a rota mudou', 'O SPX mudou o caminho do pacote.', 'Reetiquetar.'], tic: ['Esperando resposta do ticket', 'Avaria e embalagem vazia já enviadas ao SPX.', 'Aguardar a resposta e concluir.'],
    rev: ['Reversa a iniciar', 'O SPX pediu para devolver o pacote.', 'Separar e devolver.'], stf: ['Confisco (STF) a concluir', 'Falta mandar à estação de confisco.', 'Mandar para a estação de confisco.'], ava: ['Avaria a tratar', 'Registrada e ainda sem ticket.', 'Abrir o ticket no SPX.'], desc: ['Descarte a concluir', 'Avaria final ou fraude.', 'Colocar na gaiola de salvados.'],
    end: ['Endereço a confirmar', 'O SPX espera a correção do endereço.', 'Tratar na tela de tratativas.'], etq: ['Etiqueta avariada', 'Falta reimprimir.', 'Reetiquetar.'], fora: ['Fora da área de entrega', 'O SPX diz que o destino não é nosso.', 'Realocar no SPX.'], out: ['Outras tratativas', 'Motivo sem grupo no G.ia.', 'Conferir no SPX.'] };
  Object.keys(TRAT).forEach(function (k) { ABRE['trat_' + k] = [TRAT[k][0], ['!trat'], function (a) { return a[1] === k || k === 'out' && !TRAT[a[1]]; }]; }); /* motivos do on hold vistos no SPX em 28/12/2026. Código fora da lista sai com o número */
  var OH = { 161: 'Endereço não encontrado', 163: 'Escritório fechado', 169: 'Destinatário ausente', 180: 'Pacote perdido', 185: 'Tempo insuficiente', 186: 'Desastre', 189: 'Avaria do veículo', 227: 'Imprevisto' }, ohN = function (m) { return OH[m] || 'Motivo ' + m + ' do SPX'; };
  Object.keys(OH).forEach(function (k) { ABRE['oh_' + k] = ['On hold: ' + OH[k].toLowerCase(), ['!onhold'], function (a) { return a[1] === k; }]; }); ABRE.ohOut = ['On hold: outros motivos', ['!onhold'], function (a) { return !OH[a[1]]; }]; ABRE.ohTudo = ['On hold com recebimento pendente', ['!onhold']];
  ABRE.aaTudo = ['Auto add: atribuídos', ['!autoadd']]; ABRE.aaSai = ['Auto add: saíram', ['!autoadd'], function (a) { return a[3] === 's'; }]; ABRE.aaFic = ['Auto add: ficaram no hub', ['!autoadd'], function (a) { return a[3] !== 's'; }];
  /* quem tratou: um registro por linha (o mesmo BR pode ter mais de um). Colunas de lmPend/tratDia.pes: 2 recebeu, 3 lançou, 4 resolveu, 5 cancelou */
  var QT = { 2: ['Recebidos na área de tratativas', 'Recebido'], 3: ['Motivos lançados', 'Motivo lançado'], 4: ['Motivos resolvidos', 'Motivo resolvido'], 5: ['Motivos cancelados', 'Motivo cancelado'] };
  Object.keys(QT).forEach(function (k) { ABRE['qt_' + k] = [QT[k][0], ['!tratdia'], function (a) { return a[1] === k; }]; });
  var quemNome = function (ops) { var x = (',' + (S.qt && S.qt.pes || '')).split(',' + ops + '|')[1]; return x ? x.split('|')[0] : ''; };
  ABRE.tratTudo = ['Tratativas abertas no SPX', ['!trat']];
  Object.keys(BKN).forEach(function (k) { ABRE['bk_' + k] = [BKN[k][0], ['!backlog'], function (a) { return bkLugar(a) === k; }]; });
  [['d8', '8 dias ou mais'], ['d47', '4 a 7 dias'], ['d23', '2 a 3 dias'], ['d1', '1 dia'], ['h24', 'menos de 1 dia']].forEach(function (f) { ABRE['bkf_' + f[0]] = ['Bons para roteirizar: ' + f[1], ['!backlog'], function (a) { return bkLugar(a) === 'bom' && bkFaixa(a) === f[0]; }]; });
  /* aba dona de cada lista de BRs. Quem recebeu só algumas abas (gia-modulos.js) vê o número no cartão, mas só abre a lista de aba que tem */
  var DONA = { pAva: 'tratativas', romBk: 'parados', semBk: 'parados', parados: 'parados', d1: 'parados', d47: 'parados', d8: 'parados', d4: 'parados', d23: 'parados', semBipe: 'contagens', alerta: 'parados', semrota: 'parados', comrota: 'parados', soc: 'reversa', devolucao: 'reversa', liquidacao: 'reversa', reversa: 'reversa', stf: 'reversa', insucesso: 'voltas', endereco: 'voltas', pVolta: 'voltas', pEnd: 'voltas', pRem: 'removidos', pNao: 'pendentes', pXpt: 'pendentes', pMob: 'pendentes', pVelho: 'pendentes', removidos: 'removidos', naocoube: 'removidos' };
  function podeAba(id) { var m = global.GIA_MODULOS; return !(m && m.podeAba) || m.podeAba('view-inventario', id) || id === 'parados' && m.podeAba('view-inventario', 'fila') || id === 'levar' && m.podeAba('view-inventario', 'voltas'); }   // 'fila' foi juntada em 'parados': quem só tinha a antiga continua entrando
  /* a aba que libera a lista: '' = sem trava (a lista de roteirizar é da própria aba aberta) */
  function dona(g) { return g === 'pool' ? '' : /^(trat|tk[DA])/.test(g) ? 'tratativas' : /^oh/.test(g) ? 'onhold' : /^q[tp]_/.test(g) ? 'quemtratou' : /^aa/.test(g) ? 'voltas' : /^fic/.test(g) ? 'ficou' : /^bkf?_/.test(g) ? 'parados' : DONA[g] || (/^p?rem_/.test(g) ? 'removidos' : 'tratativas'); }
  function podeLista(g) { var d = dona(g); return !d || podeAba(d); }
  var tempo = function (v) { var n = Number(v); return v === '' || v == null || isNaN(n) ? '' : n < 24 ? n + ' h' : Math.floor(n / 24) + 'd ' + (n % 24) + 'h'; };
  var ONDE = { piso: 'no piso', motorista: 'com o motorista', avaria: 'avariado', entregue: 'entregue no SPX', conferir: 'conferir' }, PQ = { naocoube: 'não coube no veículo', duplicado: 'pacote duplicado', etiqueta: 'etiqueta avariada', avaria: 'avaria', endereco: 'problema no endereço', devolucao: 'devolução iniciada', rede: 'mudança na rede do SPX', outra: 'ocorrência a conferir no SPX', faltante: 'marcado como faltante' };
  var dh = function (t) { t = Number(t); return t ? dm(dia(t * 1000)) + ' às ' + hora(t) : ''; };
  function rotaDe(a) {
    var rot = a[5] === '1' ? 'Roteirizado: sim' + (a[7] ? ', rota de ' + dm(a[7]) : '') + (a[6] ? ' · ' + a[6] : '') : a[5] === '0' ? 'Roteirizado: não' : 'Roteirizado: —', o = ONDE[a[8]];
    return [a[12] === '1' ? 'Alerta: não saiu no dia da rota' + (a[13] ? ', saiu em ' + dm(a[13]) : '') + (PQ[a[9]] ? ' · ' + PQ[a[9]] : '') : '', rot, 'Onde está: ' + (o ? o + (a[10] && a[11] ? ' · último registro: ' + (EV[a[10]] || ['evento ' + a[10]])[0].toLowerCase() + ', ' + dh(a[11]) : '') : '—')];
  }
  var faz = function (d) { var n = Math.round((Date.parse(dia(Date.now())) - Date.parse(d)) / D); return !(n > 0) ? 'hoje' : n === 1 ? 'há 1 dia' : 'há ' + n + ' dias'; };
  var PSIT = { r: 'Já está numa rota que ainda não saiu', t: 'Já está numa TO que ainda não saiu', v: 'Voltou da rota e não foi recebido', d: 'Devolução iniciada no SPX' };
  var destino = function (d) { var p = String(d || '').split('-'), n = p.slice(1).join('-'); return p[0] === 'XPT' ? 'XPT ' + n : p[0] === 'MB' ? 'Mobile Hub ' + (n === 'anastacio' ? 'Anastácio' : n.charAt(0).toUpperCase() + n.slice(1)) : p[0] === 'OUTRO' ? 'Destino em outro hub' : 'Destino LM Campo Grande'; };
  var tkDe = function (a) { return Number(a[3]) ? dia(Number(a[3])) : ''; }, tkQd = function (v) { return Number(v) ? dm(dia(Number(v))) + ' às ' + hora(Number(v) / 1000) : '—'; };
  function detalhe(g, a) {
    var hr = g === 'parados' || g === '!velhos' ? noRom(a) : null; if (hr) return ['Roteirizado hoje: ' + hr[0] + (hr[1] ? ', gaiola ' + hr[1] : '') + (hr[2] ? ', ' + hr[2] : '')].concat(g === '!velhos' ? ['No hub desde ' + dm(a[1]) + ', ' + faz(a[1])] : [tempo(a[1]) ? tempo(a[1]) + ' no hub' : 'Tempo no hub: —', a[3] ? 'Bipou: ' + a[3] : 'Quem bipou: —']);
    if (g === '!backlog') { var lg = bkLugar(a), rm = noRom(a); return [BKN[lg][0] + (rm && (lg === 'rota' || lg === 'fora') ? ': ' + rm[0] + (rm[1] ? ', gaiola ' + rm[1] : '') + (rm[2] ? ', ' + rm[2] : '') : ''), (a[2] ? tempo(a[2]) + ' no hub' : 'Menos de 1 dia no hub') + ' na contagem de ' + dm(S.lista && S.lista.dia)]; }
    if (g === 'fic') return ['Rota ' + a[1], FIC[a[2]][1] + (a[3] ? ' (bipado na rota ' + a[3] + ')' : '')];
    if (g === '!volta') return ['Voltou em ' + dm(a[1]) + ', ' + faz(a[1]) + ', e não foi recebido de volta', 'Motivo: ' + motivo(a[2])[0]].concat(Number(a[3]) > 1 ? 'Já voltou ' + a[3] + ' vezes' : []);
    if (g === '!endereco') return ['Marcado em ' + dm(a[1]) + ', ' + faz(a[1]), 'Motivo: ' + motivo(a[2])[0], a[3] === 'v' ? 'Ainda não foi recebido de volta' : PSIT[a[3]] || 'Já foi recebido no hub'];
    if (g === '!trat') return [(TRAT[a[1]] || TRAT.out)[0] + (a[2] ? ': ' + a[2] : ''), 'Aberta em ' + tkQd(a[3]) + (tkDe(a) ? ', ' + faz(tkDe(a)) : '')];
    if (g === '!autoadd') return [(S.gai && S.gai.v[a[1]] ? 'Gaiola ' + S.gai.v[a[1]] + ', rota ' : 'Rota ') + (a[1] || '—'), 'Atribuído em ' + tkQd(a[2]), a[3] === 's' ? 'Saiu com o motorista' : a[3] === 'f' ? 'Não saiu: ficou no hub' : 'Ainda não saiu'];
    if (g === '!onhold') return [ohN(a[1]), 'Pedido criado em ' + (Number(a[2]) ? dm(dia(Number(a[2]))) : '—') + '. Não é a data do on hold.'];      // essa lista do SPX só traz a data do pedido (conferido em 29/12/2026)
    if (g === '!tratdia') return [(QT[a[1]] || ['', 'Registro'])[1] + (a[2] ? ': ' + a[2] : ''), 'Por ' + (quemNome(a[4]) || '—') + ' · ' + a[4], 'Em ' + tkQd(a[3])];
    if (g === '!tickets') return ['Ticket ' + (a[1] || '—') + (a[2] ? ' · ' + a[2] : ''), 'Criado em ' + tkQd(a[3]), a[4] ? 'Resolvido em ' + tkQd(a[4]) : 'Ainda não resolvido'];
    if (g === '!avaria') return ['Chegou ao hub em ' + dm(a[1]) + ', ' + faz(a[1]), destino(a[2]), 'Em avaria no SPX'];
    if (g === '!removidos') return ['Removido em ' + dm(a[1]) + ', ' + faz(a[1]) + ', e ainda no hub', 'Motivo: ' + (REM[a[2]] || REM.outro)[0]];
    if (g.charAt(0) === '!') return ['No hub desde ' + dm(a[1]) + ', ' + faz(a[1]), destino(a[2])].concat(PSIT[a[3]] || []);
    if (g.charAt(0) === '@') return [!a[1] ? 'Na lista de roteirizar do SPX' : /atrasados$/.test(g) && /^\d+$/.test(a[1]) ? 'Coleta em ' + dm(dia(Number(a[1]) * 1000)) : (/outrohub$/.test(g) ? 'Estação: ' : /naoRecebido$/.test(g) ? 'Situação no SPX: ' : '') + a[1]];   // lista de roteirizar (pool)
    if (g === 'insucesso') return ['Motivo: ' + motivo(a[1])[0]];
    if (g === 'removidos') return ['Motivo: ' + (REM[a[1]] || REM.outro)[0]];
    if (g === 'semBipe') return [a[2] && S.lista && a[2] < S.lista.dia ? 'Já faltava na contagem de ' + dm(a[2]) : 'Faltou só nesta contagem'];
    return [[tempo(a[1]) ? tempo(a[1]) + ' no hub' : 'Tempo no hub: —', SIT[a[4]] || '', !a[8] || a[8] === 'piso' ? (ACAO[a[2]] || ACAO.outra)[1] : ''].filter(Boolean).join(' · ')].concat(g === 'parados' ? rotaDe(a) : [], a[3] ? 'Bipou: ' + a[3] : 'Quem bipou: —').filter(Boolean);
  }
  /* texto de busca de cada linha: montado uma vez por lista. Muda sozinho quando chega lista nova ou o romaneio troca (cruza() devolve outro objeto) */
  var BT = new Map(), BTx = null;
  function textoDe(x) { var c = cruza(), k = x[0] + '|' + x[1].join('|'), t; if (BTx !== c || BT.size > 20000) { BTx = c; BT.clear(); } t = BT.get(k); if (t == null) BT.set(k, t = (x[1][0] + ' ' + detalhe(x[0], x[1]).join(' ')).toUpperCase()); return t; }
  /* o que a lista já sabe do BR, para mostrar na hora enquanto o SPX responde */
  function daLista(br) {
    var A = S.ab.g && ABRE[S.ab.g], d = null; if (!A) return '';
    A[1].some(function (g) { var v = S.br[g] && S.br[g].v, m = v && (',' + (v.br || '')).split(',' + br + '|')[1]; if (m != null) d = detalhe(g, [br].concat(m.split(',')[0].split('|'))); return d; });
    return d ? '<div class="fm-glass" style="margin-bottom:12px"><div class="fm-gt">O que o G.ia já sabe</div>' + d.map(function (z) { return '<div style="font-size:14px;line-height:1.7">' + esc(z) + '</div>'; }).join('') + '</div>' : '';
  }
  function corpoLista() {
    var A = ABRE[S.ab.g], falta = false, erro = false, corte = 0, it = [];
    A[1].forEach(function (g) { carregaBR(g); var x = S.br[g]; if (!x || x.busy && !x.v) falta = true; else if (x.erro) erro = true; else { if (x.v.cortado) corte = 1; String(x.v.br || '').split(',').filter(Boolean).forEach(function (b) { var a = b.split('|'); if (!A[2] || A[2](a)) it.push([g, a]); }); } });
    if (falta) return ['—', nota('Carregando os BRs…')];
    if (erro) return ['—', aviso('Não deu para carregar os BRs agora. Tentando de novo.')];
    if (A[1].length > 1) it.sort(function (a, b) { return (Number(b[1][1]) || 0) - (Number(a[1][1]) || 0); });
    var q = S.q.toUpperCase().trim(), l = q ? it.filter(function (x) { return textoDe(x).indexOf(q) >= 0; }) : it;
    var un = Array.from(new Set(l.map(function (x) { return x[1][0]; }))); S.copia = un.join('\n');
    return [nf(it.length) + (corte ? ' primeiros' : ''), '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><input class="form-control" id="inv-piso-q" placeholder="Final do BR, OPS ou motivo" value="' + esc(S.q) + '" oninput="GIA_INV_PISO.busca(this.value)" style="max-width:280px"><button type="button" class="btn btn-secondary btn-sm" onclick="GIA_INV_PISO.copia()">Copiar ' + nf(un.length) + ' BRs</button></div>' +
      '<div class="fm-glass">' + (l.slice(0, S.ab.max || 100).map(function (x) { var a = x[1], d = detalhe(x[0], a); return '<button type="button" onclick="GIA_INV_PISO.verBR(\'' + esc(a[0]) + '\')" class="ip-l"><span><b style="font-family:monospace;font-size:15px">' + esc(a[0]) + '</b><br><small style="color:#fdba74">' + esc(d[0]) + '</small>' + d.slice(1).map(function (z) { return '<br><small style="color:' + (/^Alerta/.test(z) ? '#fca5a5;font-weight:700' : 'var(--text-muted)') + '">' + esc(z) + '</small>'; }).join('') + '</span><span aria-hidden="true" style="color:var(--text-muted)">›</span></button>'; }).join('') || '<div style="padding:10px;color:var(--text-muted)">Nenhum BR.</div>') + '</div>' +
      (l.length > (S.ab.max || 100) ? '<button type="button" class="btn btn-secondary" style="width:100%;margin-top:10px" onclick="GIA_INV_PISO.mais()">Mostrar mais 100 (de ' + nf(l.length) + ')</button>' : '') + (corte ? nota('A lista guarda só os ' + nf(it.length) + ' primeiros. O número do cartão é o total.') : '') + nota('Toque num BR para ver o trajeto e as tentativas de entrega.')];
  }

  /* trajeto: a página pede, o PC do LM (com o SPX aberto e a extensão) consulta e responde. Funciona igual no celular e em qualquer PC. */
  var ESPERA = 90000;
  function verBR(br, denovo) {
    br = String(br || '').toUpperCase(); if (!/^[A-Z0-9]{6,40}$/.test(br)) return;
    var d = db(), x = S.traj[br] || (S.traj[br] = {}); solta(); if (S.ab) S.ab.br = br; x.st = 'busca'; x.ini = Date.now(); x.erro = ''; tela();
    if (!d) { x.st = 'falha'; x.erro = 'Sem conexão com o banco.'; return tela(); }
    var ref = d.ref('giaFm/lmTraj/' + br), base = null, pediu = false;
    var h = ref.on('value', function (sn) {
      var v = sn.val();
      if (!pediu) {                                                             // 1ª resposta: o que já estava guardado
        pediu = true; base = v ? v.at : 0; if (v && v.ok) x.v = v;
        var id = v && v.ok ? Date.now() - v.at : -1;
        if (!denovo && id >= 0 && id < 600000) { x.st = 'ok'; tela(); return solta(); }   // consultado há menos de 10 min: não pede de novo
        d.ref('giaFm/lmTrajPedido/' + br).set({ at: firebase.database.ServerValue.TIMESTAMP }).catch(function () { x.st = 'falha'; x.erro = 'Seu perfil não tem permissão para pedir a consulta.'; tela(); solta(); });
        return tela();
      }
      if (!v || v.at === base) return;
      if (v.ok) { x.v = v; x.st = 'ok'; } else { x.st = 'falha'; x.erro = 'O SPX não respondeu: ' + (v.msg || 'erro') + '.'; }
      tela(); solta();
    }, function () { x.st = 'falha'; x.erro = 'Seu perfil não tem permissão para ver o trajeto.'; tela(); });
    var t = setTimeout(function () { x.st = 'falha'; x.erro = 'O PC do LM não respondeu. Ele precisa estar ligado, com o SPX aberto e a extensão 1.9.54.'; tela(); solta(); }, ESPERA);
    S.solta = function () { clearTimeout(t); try { ref.off('value', h); } catch (_) {} };
  }
  function solta() { var f = S.solta; S.solta = null; if (f) f(); }

  var VISITA = { Cliente: 1, 'Endereço': 1 };   // Cliente e Endereço = houve visita; Rota e Pacote = voltou sem visita; Conferir = regra a definir com o Giovani
  function tentativas(ev) {
    var r = { vis: 0, sem: 0, conf: 0, sinais: [] }, saida = null, vv = [], at = '';
    ev.forEach(function (e) {
      if (e.s === 50) at = e.at || ''; if (e.s === 2) saida = { t: e.t, d: e.d || '', at: at };
      if (e.s !== 5) return; var g = motivo(e.m)[1], k = VISITA[g] ? 'vis' : g === 'Conferir' ? 'conf' : 'sem'; r[k]++; e.k = k;
      if (k === 'vis') vv.push({ t: e.t, m: e.m, s: saida }); if (saida && e.t - saida.t >= 0 && e.t - saida.t < 600) e.rapido = Math.max(1, Math.round((e.t - saida.t) / 60));
    });
    var faixa = function (n) { return n >= 3 ? 3 : n; }, tudo = function (f) { return vv.every(function (x) { return x.s && f(x) && f(x) === f(vv[0]); }); };
    if (vv.length > 1) { if (tudo(function (x) { return x.s.at; })) r.sinais.push('As visitas foram na mesma rota (AT).'); if (tudo(function (x) { return x.s.d; })) r.sinais.push('As visitas foram com o mesmo motorista.'); r.sinais.push(tudo(function (x) { return x.m; }) ? 'O motivo se repetiu.' : 'Os motivos foram diferentes.'); if (tudo(function (x) { return dia(x.t * 1000); })) r.sinais.push('As visitas foram no mesmo dia.'); }
    var rap = ev.filter(function (e) { return e.rapido; }).length; if (rap) r.sinais.push(rap === 1 ? 'Uma volta foi registrada menos de 10 min depois da saída.' : rap + ' voltas foram registradas menos de 10 min depois da saída.');
    r.fazer = r.conf && faixa(r.vis) !== faixa(r.vis + r.conf) ? ['Conferir antes de decidir', nf(r.vis) + ' visita(s) certa(s) e ' + nf(r.conf) + ' volta(s) com motivo a conferir.', '#94a3b8'] : r.vis >= 3 ? ['Passar para o analista decidir', 'Já teve 3 visitas ou mais.', '#ef4444'] : r.vis === 2 ? ['Tratar o endereço agora', 'Já teve 2 visitas. A 3ª é a última antes do analista.', '#f97316'] : r.vis === 1 ? ['Seguir para nova tentativa', 'Teve só 1 visita.', '#22c55e'] : ['Nenhuma visita registrada', 'O pacote ainda não teve tentativa de entrega.', '#38bdf8'];
    return r;
  }
  var EV = { 1: ['Recebido no hub', '#22c55e'], 1006: ['Entrou na lista para roteirizar', '#38bdf8'], 1007: ['Saiu da lista para roteirizar', '#94a3b8'], 50: ['Colocado numa rota', '#38bdf8'], 2: ['Saiu para entrega', '#a78bfa'], 4: ['Entregue', '#22c55e'], 5: ['Voltou da rota', '#f97316'], 580: ['Bipado no piso', '#eab308'], 581: ['Marcado como faltante', '#ef4444'], 570: ['Ocorrência no SPX', '#f97316'], 574: ['Ocorrência no SPX', '#f97316'], 646: ['Ocorrência no SPX', '#f97316'], 648: ['Ocorrência no SPX', '#f97316'], 650: ['Ocorrência no SPX', '#f97316'], 575: ['Ocorrência resolvida', '#94a3b8'], 11: ['Perdido', '#ef4444'], 12: ['Avariado', '#ef4444'], 26: ['Descartado', '#ef4444'], 550: ['Em liquidação', '#38bdf8'], 551: ['Liquidado', '#38bdf8'], 867: ['STF, Receita Federal', '#38bdf8'] };
  /* a mesma regra da extensão (giaPisoResumo), para o BR aberto: última rota, se saiu no dia e onde o último registro mostra o pacote */
  function rotaBR(ev, agora) {
    var i = -1; ev.forEach(function (e, k) { if (e.s === 50) i = k; });
    var dep = i < 0 ? [] : ev.slice(i + 1), sai = dep.filter(function (e) { return e.s === 2; })[0], tem = function (l) { return dep.some(function (e) { return l.indexOf(e.s) >= 0; }); }, volta = ev.filter(function (e) { return e.s === 5; }).pop(), u = ev.filter(function (e) { return [50, 570, 574, 575, 646, 648, 650, 1006, 1007].indexOf(e.s) < 0; }).pop() || ev[ev.length - 1];
    var qs = dep.map(function (e) { return e.q; }).filter(Boolean), oc = qs.filter(function (q) { return q !== 'outra'; }).pop() || qs[0] || '';
    var d = i < 0 ? '' : dia((ev[i].t + 8 * 3600) * 1000), sd = sai ? dia(sai.t * 1000) : '', on = volta && volta.m === 181 ? 'avaria' : { 1: 'piso', 580: 'piso', 2: 'motorista', 4: 'entregue', 12: 'avaria' }[u.s] || 'conferir';
    return ['', '', '', '', '', i < 0 ? '0' : '1', i < 0 ? '' : ev[i].at || '', d, on, oc || (tem([581]) ? 'faltante' : ''), u.s, u.t, d && d < dia(agora) && (!sd || sd > d) && on !== 'entregue' ? '1' : '', sd];
  }
  function corpoBR() {
    var x = S.traj[S.ab.br] || {}, v = x.v, h = '';
    if (x.st === 'busca') h += '<div class="ip-b">' + (v ? 'Atualizando no SPX. Abaixo está a consulta anterior.' : 'Consultando o SPX agora. Leva de 20 segundos a 1 minuto.') + '</div>';
    if (x.st === 'falha') h += aviso(esc(x.erro) + (v ? ' Abaixo está a última consulta guardada.' : ''));
    var bt = x.st === 'busca' ? '' : '<button type="button" class="btn btn-secondary btn-sm" onclick="GIA_INV_PISO.verBR(\'' + S.ab.br + '\',1)">Consultar de novo</button>';
    if (!v) return h + daLista(S.ab.br) + bt;
    var ev = [].concat(v.ev || []).filter(Boolean), q = new Date(v.at);
    h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px"><span style="font-size:13px;color:var(--text-muted)">Consultado no SPX <b style="color:var(--text-main)">' + quando(q.toISOString()) + '</b></span>' + bt + '</div>';
    if (!ev.length) return h + aviso('O histórico deste BR veio vazio do SPX. Confira direto no SPX.');
    var t = tentativas(ev), ult = ev[ev.length - 1], horas = Math.floor((v.at / 1000 - ev[0].t) / 3600), linhas = [];
    ev.forEach(function (e) { var n = (EV[e.s] || ['Evento ' + e.s])[0], a = linhas[linhas.length - 1]; if (a && a.n === n && e.s !== 5 && e.t - a.e.t < 300) { if (e.q && (!a.e.q || a.e.q === 'outra')) a.e.q = e.q; if (!a.e.o && e.o) a.e.o = e.o; return; } linhas.push({ n: n, e: { t: e.t, s: e.s, m: e.m, k: e.k, at: e.at, o: e.o, q: e.q, rapido: e.rapido } }); });
    h += '<div class="fm-kpis">' + kpi('No hub desde', new Date(ev[0].t * 1000).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }), 'às ' + hora(ev[0].t) + ' · há ' + tempo(horas), horas >= 96 ? 'bad' : horas >= 24 ? 'warn' : 'ok') + kpi('Visitas', nf(t.vis), 'o motivo indica que foi ao endereço', t.vis >= 2 ? 'warn' : '') + kpi('Voltas sem visita', nf(t.sem), 'não contam como tentativa', '') + kpi('A conferir', nf(t.conf), 'motivo com regra a definir', '') + '</div>' +
      '<div class="fm-glass" style="border-left:5px solid ' + t.fazer[2] + '"><div class="fm-gt">O que fazer</div><div style="font-size:18px;font-weight:800;margin:6px 0">' + t.fazer[0] + '</div><div style="font-size:13px;color:var(--text-muted)">' + t.fazer[1] + '</div>' + (t.sinais.length ? '<ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.6">' + t.sinais.map(function (z) { return '<li>' + z + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    var rb = rotaBR(ev, v.at), rl = rotaDe(rb).filter(Boolean);
    h += '<div class="fm-glass" style="margin-top:12px' + (rb[12] ? ';border-left:5px solid #ef4444' : '') + '"><div class="fm-gt">Rota e onde está</div>' + rl.map(function (z) { return '<div style="font-size:14px;line-height:1.7' + (/^Alerta/.test(z) ? ';color:#fca5a5;font-weight:700' : '') + '">' + esc(z) + '</div>'; }).join('') + '</div>';
    h += caixa('Trajeto, da chegada até a consulta', '<div style="margin-top:8px">' + linhas.map(function (l, i) { var e = l.e, dd = dia(e.t * 1000), nd = !i || dia(linhas[i - 1].e.t * 1000) !== dd, sub = e.s === 5 ? 'Motivo: ' + motivo(e.m)[0] + ' · ' + (e.k === 'vis' ? 'conta como visita' : e.k === 'conf' ? 'a conferir' : 'não conta como visita') + (e.rapido ? ' · ' + e.rapido + ' min depois da saída' : '') : e.q ? 'Motivo: ' + (PQ[e.q] || PQ.outra) : e.at || ''; return (nd ? '<div class="ip-d">' + dm(dd) + '</div>' : '') + '<div class="ip-e"><span>' + hora(e.t) + '</span><i style="background:' + (EV[e.s] || [0, '#94a3b8'])[1] + '"></i><span><b>' + l.n + '</b>' + (sub ? '<br><small>' + esc(sub) + '</small>' : '') + (e.o ? '<br><small>' + esc(e.o) + '</small>' : '') + '</span></div>'; }).join('') + '</div>');
    return h + nota('Último registro: ' + (EV[ult.s] || ['evento ' + ult.s])[0].toLowerCase() + ', ' + quando(new Date(ult.t * 1000).toISOString()) + '. Os sinais servem para conferir, não são prova contra ninguém. Quem decide e mexe no SPX é a pessoa.');
  }
  function tela() {
    var doc = global.document, o = doc.getElementById('inv-tela'); if (!S.ab) { if (o) { o.remove(); doc.body.style.overflow = ''; } return; }
    if (!doc.getElementById('inv-tela-css')) { var c = doc.createElement('style'); c.id = 'inv-tela-css'; c.textContent = '#inv-tela{position:fixed;inset:0;z-index:9000;color:var(--text-main);display:flex;flex-direction:column;background:radial-gradient(520px 320px at 12% 0,rgba(56,189,248,.16),transparent 70%),radial-gradient(620px 380px at 92% 85%,rgba(167,139,250,.18),transparent 70%),var(--bg-dark,#050914)}.ip-h{display:flex;gap:10px;align-items:center;padding:12px 20px;border-bottom:1px solid var(--border)}.ip-h b{font-size:19px;overflow-wrap:anywhere}.ip-h span{margin-right:auto;color:var(--text-muted);font-size:13px}.ip-c{overflow:auto;flex:1;padding:16px 20px 40px}.ip-c>div{max-width:980px;margin-left:auto;margin-right:auto}.ip-l{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;text-align:left;color:inherit;background:transparent;border:0;border-top:1px solid rgba(255,255,255,.1);padding:11px 2px;cursor:pointer;font:inherit}.ip-l:first-child{border-top:0}.ip-b{padding:10px 12px;border-radius:12px;margin-bottom:12px;background:rgba(56,189,248,.14);color:#bae6fd;font-size:13px}.ip-d{font-weight:800;font-size:13px;margin:12px 0 4px;color:#fdba74}.ip-e{display:grid;grid-template-columns:44px 12px 1fr;gap:10px;padding:6px 0;font-size:14px}.ip-e>span:first-child,.ip-e small{color:var(--text-muted)}.ip-e i{width:12px;height:12px;border-radius:50%;margin-top:4px}@media(max-width:700px){.ip-h{padding:10px 12px;flex-wrap:wrap}.ip-c{padding:12px}}'; doc.head.appendChild(c); }
    if (!o) { doc.body.insertAdjacentHTML('beforeend', '<div id="inv-tela" role="dialog" aria-modal="true"><div class="ip-h"></div><div class="ip-c"></div></div>'); doc.body.style.overflow = 'hidden'; o = doc.getElementById('inv-tela'); }
    var c1 = S.ab.br ? [S.ab.br, 'trajeto e tentativas', corpoBR()] : [ABRE[S.ab.g][0]].concat(corpoLista()), cab = '<b>' + esc(c1[0]) + '</b><span>' + (S.ab.br ? c1[1] : c1[1] + (/^q[tp]_/.test(S.ab.g) ? ' registros' : ' BRs')) + '</span>' + (S.ab.br && S.ab.g ? '<button type="button" class="btn btn-secondary btn-sm" onclick="GIA_INV_PISO.volta()">Voltar à lista</button>' : '') + '<button type="button" class="btn btn-primary btn-sm" onclick="GIA_INV_PISO.fecha()">Fechar</button>';
    var a = doc.activeElement, foco = a && a.id === 'inv-piso-q' ? a.selectionStart : -1, k = o.children[1], chave = S.ab.br || S.ab.g, y = k.__k === chave ? k.scrollTop : (S.ab.br ? 0 : S.ab.y || 0);
    if (o.children[0].__h !== cab) o.children[0].innerHTML = o.children[0].__h = cab;
    if (k.__h !== c1[2]) { k.innerHTML = k.__h = c1[2]; k.scrollTop = y; if (foco >= 0) { var n = doc.getElementById('inv-piso-q'); if (n) { n.focus(); n.setSelectionRange(foco, foco); } } }
    k.__k = chave;
  }
  if (global.document) global.document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.ab) global.GIA_INV_PISO.fecha(); });

  /* ---------- telas ---------- */
  /* 1) entrada do dia: conta pronta do GIA_ONDAS, a mesma da Visão Geral */
  function entrada() {
    var M = null; try { M = global.GIA_ONDAS && global.GIA_ONDAS.model(); } catch (_) {} var on = M ? M.ondas.filter(function (o) { return o.loaded; }) : []; S.ondas = on; S.modelo = M;
    if (!on.length) return { rom: null, falta: null, bkl: null };
    var lidas = on.filter(function (o) { return o.falta != null; }), som = function (a, f) { return a.reduce(function (t, o) { return t + (Number(o[f]) || 0); }, 0); }, sem = on.reduce(function (t, o) { return t + (o.faltaLeitura || []).length; }, 0);
    return { rom: som(on, 'romaneio'), porOnda: on.map(function (o) { return o.id + ' ' + nf(o.romaneio); }).join(' · '), falta: lidas.length ? som(lidas, 'falta') : null, faltaOnda: lidas.map(function (o) { return o.id + ' ' + nf(o.falta); }).join(' · '), sem: sem, bkl: som(on, 'backlogRom') };
  }
  /* cartão do FM, o mesmo do GIA_VIZ.cartao. Com clique vira botão (.gx-c) e abre os BRs ou a aba, como os cards da Visão Geral */
  function peca(t, v, sub, tom, clique, fazer) {
    var tg = clique ? 'button' : 'div';
    return '<' + tg + (clique ? ' type="button" onclick="' + clique + '"' : '') + ' class="fm-kpi ip-k ' + (clique ? 'gx-c ' : '') + (tom || '') + '"><small>' + esc(t) + '</small><b>' + v + '</b><span>' + sub + '</span>' + (fazer ? '<em>' + esc(fazer) + '</em>' : '') + '</' + tg + '>';
  }
  function cartao(n, t, por, fazer, clique, tom) {
    return vi(t, n != null || t === 'Roteirizados no romaneio') ? peca(t, typeof n === 'string' ? n : nf(n), esc(por), n ? tom : '', clique, fazer) : '';
  }
  var bloco = function (t, cartoes, aba, de) { var h = cartoes.join(''); return h ? '<div class="ip-t"><span><b>' + esc(t) + '</b>' + (de ? '<small>' + esc(de) + '</small>' : '') + '</span>' + (aba && mostra(aba) ? '<button type="button" class="btn btn-secondary btn-sm" onclick="' + vai(aba) + '">Ver tudo</button>' : '') + '</div><div class="ip-g">' + h + '</div>' : ''; };
  /* gráfico do FM: some enquanto a fonte nunca trouxe leitura; depois disso, sem leitura, diz isso */
  function grafico(t, leu, f) { return vi('grafico ' + t, !!leu) ? V().chart(t, leu ? f() : '<p style="color:var(--text-muted);font-size:12px">Sem leitura agora.</p>') : ''; }
  var graficos = function (l) { var h = l.join(''); return h ? '<div class="fm-gridc2" style="margin-top:12px">' + h + '</div>' : ''; };
  var maior = function (o) { return Object.keys(o || {}).sort(function (a, b) { return o[b] - o[a]; }); };
  var vai = function (s) { return "GIA_INV.sub('" + s + "')"; }, ab = function (g) { return "GIA_INV_PISO.abre('" + g + "')"; };
  var doPiso = function (k) { var l = S.lista; return l && l.listas ? l.listas[k] || 0 : null; }, sit = function (k) { return S.lista ? (S.lista.situacao || {})[k] || 0 : null; };
  var daFila = function (k) { var F = S.fifo; return F && F.n && (k === 'saiu' ? F.saidasLidas : F.rotasLidas) ? F.n[k] || 0 : null; };
  var somaReversa = function () { return S.lista && S.lista.listas ? doPiso('soc') + doPiso('devolucao') : null; };
  var deEndereco = function () { var r = S.rua; return r ? Object.keys(r.motivos || {}).reduce(function (t, k) { return t + (motivo(k)[1] === 'Endereço' ? r.motivos[k] : 0); }, 0) : null; };
  var lendoRem = function () { var R = S.rem; return !R ? 'Sem leitura dos removidos de ontem.' : R.n == null ? 'Lendo as rotas: ' + nf(R.rotasLidas) + ' de ' + nf(R.rotas) + '.' : R.lidos >= Math.min(R.n, 3000) ? 'Motivo lido de ' + nf(R.lidos) + ' de ' + nf(R.n) + '.' : 'Lendo os motivos: ' + nf(R.lidos) + ' de ' + nf(R.n) + '.'; };

  /* na contagem o SPX põe rota errada e hub errado no mesmo grupo: quando as duas listas têm o mesmo tamanho, são os mesmos BRs e aparecem uma vez só */
  var mesmoHub = function () { return doPiso('rotaErrada') != null && doPiso('rotaErrada') === doPiso('outroHub'); };

  /* zero certo: hoje nenhuma rota do LM saiu, então ninguém voltou */
  var semRota = function () { return S.rua && S.rua.ats === 0 ? 'Nenhuma rota saiu hoje até as ' + hora(S.rua.at) + '.' : ''; };

  var varrida = function () { return S.pend ? 'Varredura ' + quando(S.pend.at) + '.' : ''; };
  /* avaria pela varredura (extensão 1.9.73: sit.a e a lista !avaria). Vale a leitura mais nova entre a varredura e a contagem do piso, nunca as duas somadas.
   * Antes da 1.9.73 não existe sit.a: fica a contagem do piso. */
  function avariaVarr() {
    var P = S.pend; if (!P || !P.sit || P.sit.a == null) return null;
    var vAt = Date.parse(P.at || 0) || 0, cAt = S.lista && S.lista.fim ? S.lista.fim * 1000 : 0;
    return vAt >= cAt ? { n: Number(P.sit.a) || 0, at: P.at } : null;
  }
  /* cartões usados em mais de uma aba: um texto só, a mesma conta */
  var C = {
    alerta: function () {
      var F = S.fifo, on = F && F.onde || {}, falta = F && F.histFalta || 0, n = quantos('alerta'), lug = ['piso', 'motorista', 'avaria', 'conferir', 'lendo'].filter(function (k) { return on[k]; }).map(function (k) { return (k === 'lendo' ? 'lendo onde está' : ONDE[k]) + ' ' + nf(on[k]); }).join(' · ');
      return cartao(n != null && falta ? nf(n) + ' até agora' : n, 'Roteirizados que não saíram no dia', (falta ? 'Número parcial, ainda lendo o histórico: faltam ' + nf(falta) + ' BRs. ' : '') + (lug ? lug.charAt(0).toUpperCase() + lug.slice(1) + '.' : n === 0 ? 'Nenhum hoje.' : falta ? '' : 'Sem leitura.'), 'Ver o que aconteceu com cada um.', ab('alerta'), 'bad');
    },
    semrota: function () { return cartao(daFila('semrota'), 'Atrasados sem rota', 'No hub há 1 dia ou mais e fora de qualquer rota aberta.', 'Roteirizar hoje, do mais antigo para o mais novo.', ab('semrota'), 'bad'); },
    liquidacao: function () { return cartao(doPiso('liquidacao'), 'Liquidação', 'O SPX pede processo de liquidação.', 'Separar para liquidação.', ab('liquidacao')); },
    /* tickets de avaria da tela de tratativas do SPX (giaFm/lmPend/tickets { at, dia, n criados no dia, ab não resolvidos de qualquer dia }; lista lmPendBR/ultima/tickets BR|ticket|tipo|criado|resolvido, em ms).
     * Só entra na tela depois da primeira leitura. Um ticket criado hoje e ainda aberto está nos dois cartões, e o texto diz isso. */
    tickets: function () {
      var T = S.tk; if (!T) return ''; var hj = T.dia === dia(Date.now()), li = ' Lido ' + quando(T.at) + '.', num = function (v) { return typeof v === 'number' ? v : null; };
      return cartao(num(T.n), 'Tickets de avaria do dia', 'Criados ' + (hj ? 'hoje' : 'em ' + dm(T.dia)) + ' na tela de tratativas do SPX.' + li, '', T.n ? ab('tkDia') : '', T.n ? 'warn' : '') +
        cartao(num(T.ab), 'Tickets de avaria não resolvidos', 'De qualquer dia. Inclui os do dia que ainda estão abertos.' + li, T.ab ? 'Resolver na tela de tratativas do SPX.' : '', T.ab ? ab('tkAb') : '', T.ab ? 'bad' : '');
    },
    tratTudo: function () { var T = S.trat; return T ? cartao(T.n, 'Tratativas abertas no SPX', 'De qualquer dia, até resolver. É a soma de todos os tipos. Lido ' + quando(T.at) + '.', 'Ver por tipo.', vai('tratativas'), T.n ? 'warn' : '') : ''; },
    trat: function () {
      var T = S.trat, X; if (!T) return ''; X = {}; Object.keys(T.tipos).forEach(function (k) { var c = TRAT[k] ? k : 'out'; X[c] = (X[c] || 0) + T.tipos[k]; });
      return bloco('Tratativas abertas no SPX: ' + nf(T.n), Object.keys(TRAT).filter(function (k) { return X[k]; }).sort(function (a, b) { return X[b] - X[a]; }).map(function (k) { return cartao(X[k], TRAT[k][0], TRAT[k][1], TRAT[k][2], ab('trat_' + k), 'warn'); }), '', 'Cada uma num cartão só. Lido ' + quando(T.at));
    },
    avaria: function () { var v = avariaVarr(); if (v) return cartao(v.n, 'Pacotes com avaria', 'Marcados com avaria no SPX e ainda no hub, de qualquer dia. Não é a lista de tickets. ' + varrida(), 'Levar para a área de tratativas.', ab('pAva'), 'warn'); return cartao(sit('avaria'), 'Pacotes com avaria', 'Marcados com avaria no SPX. Não é a lista de tickets.' + (S.lista ? ' Contagem de ' + dm(S.lista.dia) + '.' : ''), 'Levar para a área de tratativas.', ab('avaria'), 'warn'); },
    outroHub: function () { return cartao(doPiso('outroHub'), 'Outro hub', 'O SPX pede para mandar à estação correta.', 'Mandar para a estação certa.', ab('outroHub'), 'warn'); },
    endereco: function () { if (S.pend) return cartao(S.pend.listas.endereco, 'Endereço errado', 'De qualquer dia, até resolver. ' + varrida(), 'Abrir o BR e ver as tentativas.', ab('pEnd'), 'warn'); return cartao(deEndereco(), 'Endereço errado', S.rua ? semRota() || 'Voltaram hoje por endereço não encontrado ou mudança.' : 'Sem leitura das entregas de hoje.', 'Abrir o BR e ver as tentativas.', ab('endereco'), 'warn'); },
    naocoube: function () { if (S.pendRem) return cartao((S.pendRem.mot || {}).naocoube || 0, 'Não coube no veículo', 'Removidos de qualquer dia que ainda estão no hub. ' + varrida(), 'Colocar na próxima rota.', ab('prem_naocoube'), 'warn'); var R = S.rem, rm = R && R.motivos || {}, tem = R && R.n != null; return cartao(tem ? rm.naocoube || 0 : null, 'Não coube no veículo', tem ? 'Removidos ontem, ' + dm(R.dia) + '.' + (rm.outro ? ' Outros ' + nf(rm.outro) + ' com motivo a conferir.' : '') : 'Sem leitura dos removidos de ontem.', 'Colocar na próxima rota.', ab('naocoube'), 'warn'); },
    entregues: function () { return cartao(sit('entregue'), 'Entregues no SPX, mas no piso', 'O SPX já marcava entregue quando o pacote foi bipado aqui.', 'Separar e conferir o histórico do BR.', ab('entregues'), 'bad'); },
    insucesso: function () { var r = S.rua, top = r && maior(r.motivos)[0]; return cartao(r ? r.ins : null, 'Voltaram da rota hoje', top ? 'Motivo que mais aparece: ' + motivo(top)[0].toLowerCase() + ' (' + nf(r.motivos[top]) + ').' : r ? semRota() || 'Insucesso de entrega.' : 'Sem leitura das entregas de hoje.', 'Ver os motivos e tratar.', ab('insucesso'), 'warn'); },
    stf: function () { return cartao(sit('stf'), 'STF, Receita Federal', 'Confiscados. Ficam fora da conta de roteirizar.', 'Deixar separados.', ab('stf')); },
    naoRecebido: function () { var P = S.pend; return cartao(P && P.sit.v, 'Voltaram e não foram recebidos', 'Voltaram da rota, de qualquer dia, e ninguém bipou de volta no hub. ' + varrida(), 'Achar no piso e receber.', ab('pVolta'), 'bad'); },
    pendRem: function () { var R = S.pendRem; return cartao(R && R.n, 'Removidos e ainda no hub', 'Tirados da rota, de qualquer dia, e sem saída até agora. ' + varrida(), 'Colocar na próxima rota, do mais antigo para o mais novo.', ab('pRem'), 'warn'); },
    xpt: function () { var P = S.pend, c = P && P.cid || {}, l = maior(c).filter(function (k) { return /^XPT/.test(k); }); return cartao(P && P.listas.xpt, 'XPT no piso', l.length ? 'De todos os dias, somado. ' + nf(P.xptTO || 0) + ' já em TO, ' + nf(P.listas.xpt - (P.xptTO || 0)) + ' ainda fora. ' + l.slice(0, 5).map(function (k) { return k.slice(4) + ' ' + nf(c[k]); }).join(' · ') + '. ' + varrida() : 'De todos os dias. Nenhum. ' + varrida(), 'Mandar na próxima saída do XPT.', ab('pXpt'), 'warn'); },
    removidos: function () { var R = S.rem; return cartao(R && R.n, 'Total removido' + (R ? ' em ' + dm(R.dia) : ''), lendoRem(), 'Voltam para a fila, do mais antigo para o mais novo.', ab('removidos'), 'warn'); }
  };

  /* o que o PC do LM ainda está lendo no SPX. Some sozinho quando tudo termina */
  function carregando() {
    var F = S.fifo, R = S.rem, l = []; if (!S.lista) return '';
    if (F && F.histFalta) l.push('Histórico dos atrasados: ' + nf(F.histLidos || 0) + ' de ' + nf((F.histLidos || 0) + F.histFalta) + ' BRs. O cartão "Roteirizados que não saíram no dia" ainda pode mudar.');
    if (F && !F.rotasLidas) l.push('Rotas abertas de hoje: esperando a vez. "Atrasados sem rota" depende delas.');
    if (F && !F.saidasLidas) l.push('Rotas que saíram hoje: lendo.');
    if (!R || R.dia < dia(Date.now() - D)) l.push('Removidos da rota ontem: esperando a vez.'); else if (R.n == null) l.push('Removidos da rota ontem: ' + nf(R.rotasLidas) + ' de ' + nf(R.rotas) + ' rotas.'); else if (R.lidos < Math.min(R.n, 3000)) l.push('Motivo dos removidos: ' + nf(R.lidos) + ' de ' + nf(R.n) + '.');
    return l.length ? '<div class="fm-kpi ip-ca"><small>Ainda carregando do SPX</small><ul>' + l.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '';
  }
  /* o que foi bipado no piso na última contagem, cada BR uma vez. O SPX põe cada BR num grupo só: backlog, rota ou hub errado, exceção ou liquidação.
   * O grupo 4 (já processado durante a contagem) fica fora; a reversa já está dentro do backlog. */
  function noPisoBR() {
    var t = S.lista && S.lista.tipo; if (!t || t[1] == null) return null;
    var g = { bkl: Number(t[1]) || 0, hub: Number(t[2]) || 0, exc: Number(t[5]) || 0, liq: Number(t[6]) || 0, proc: Number(t[4]) || 0 }; g.n = g.bkl + g.hub + g.exc + g.liq; return g;
  }
  /* Conta do dia (regra do Giovani, 26/12/2026): a receber = o que vem nas carretas + o que já está no hub, cada BR uma vez.
   *   Roteirizados = todo o romaneio, separado em carretas e backlog (LH Trip BACKLOG, ou carreta antiga que só deixou sobra).
   *   Sem rota = XPT previsto + não roteirizados do arquivo (aba Collection Pool menos Romaneio, só BR e LH) + bipados no piso que não estão no arquivo.
   *   XPT previsto = pacotes da carreta no SPX menos os que o arquivo traz dela (regras 13 e 16 do REGRAS-GIA.md). O XPT não vem no arquivo. No fim de semana pode ter OFF junto.
   * Parte sem leitura fica null e entra em "falta": sem todas as partes não há total. */
  var CD = { k: null, v: null };
  function contaDia() {
    var on = (S.ondas || []).filter(function (o) { return !(global.GIA_ROM_REPETIDO || {})[o.id]; }), T = {}, G = global.GIA_ONDAS || {}, lk = G.lhKey || function (x) { return String(x || '').toUpperCase().replace(/\s/g, ''); }; try { T = global.GIA_INV_ROM().turnos || {}; } catch (_) {}
    var L = S.br.piso && S.br.piso.v, hoje = dia(Date.now()), usa = L && L.br && !L.cortado && S.lista && L.id === S.lista.id ? L.br : null, W = on.map(function (o) { var t = T[o.id] || {}; return [o, t.pacotes || [], (t.importStats || {}).naoRot]; });
    var k = [].concat.apply([usa, hoje, S.lista && S.lista.dia], W.map(function (w) { return [w[1], w[2], JSON.stringify([w[0].sobraLH, w[0].parcial, w[0].porNome, (w[0].lhs || []).map(function (i) { return [i.lhId, i.pt, i.prev]; })])]; }));
    if (CD.k && CD.k.length === k.length && CD.k.every(function (x, i) { return x === k[i]; })) return CD.v;
    var u = new Set(), f = new Set(), c = { rom: 0, bk: 0, nr: 0, nrBk: 0, xpt: 0, piso: null, sobrou: null, dup: 0, falta: [], rot: 'XPT' }, ehBk = function (o, lh) { return /backlog/i.test(lh) || !!(o.sobraLH && o.sobraLH[lk(lh)]); };
    c.onda = {}; W.forEach(function (w) { var id = w[0].id, o = c.onda[id] = { n: 0, bk: 0 }; w[1].forEach(function (p) { var b = lk(p.spxTn); if (!b || u.has(b)) return; u.add(b); o.n++; if (ehBk(w[0], p.lhTrip || '')) { c.bk++; o.bk++; } }); }); c.rom = u.size;      // BR que está em duas ondas conta uma vez, na primeira
    if (W.some(function (w) { return w[2] == null; })) c.nr = null;
    if (W.some(function (w) { return !(w[0].lhs || []).length || w[0].parcial || w[0].porNome || w[0].lhs.some(function (i) { return i.pt == null; }); })) c.xpt = null;
    W.forEach(function (w) {
      var o = w[0], n = {};
      if (w[2]) w[2].split(',').forEach(function (x) { var a = x.split('|'), b = a[0]; if (!b) return; n[lk(a[1])] = (n[lk(a[1])] || 0) + 1; if (u.has(b) || f.has(b)) return; f.add(b); if (c.nr != null) { c.nr++; if (ehBk(o, a[1] || '')) c.nrBk++; } });
      if (c.xpt != null && c.nr != null) o.lhs.forEach(function (i) { c.xpt += Math.max(0, i.pt - (i.prev || 0) - (n[lk(i.lhId)] || 0)); });
      try { if (G.rotuloExc && /OFF/.test(G.rotuloExc(o, S.modelo))) c.rot = 'XPT + OFF'; } catch (_) {}
    });
    if (c.nr == null) c.xpt = null;
    /* contagem de hoje já pode ter XPT das carretas de hoje (3º campo "x"): ele está no previsto e não conta de novo */
    if (usa && u.size) { c.piso = 0; usa.split(',').forEach(function (x) { var a = x.split('|'); if (!a[0] || a[1] === '4') return; if (u.has(a[0])) c.dup++; else if (!f.has(a[0]) && !(a[2] === 'x' && S.lista.dia === hoje)) c.piso++; }); }
    /* contagem do próprio dia é feita depois da operação: mostra o que sobrou, não o que havia a processar. Fica à parte e não entra em conta nenhuma */
    if (c.piso != null && S.lista.dia === hoje) { c.sobrou = c.piso; c.piso = 0; }
    if (c.xpt == null) c.falta.push(c.nr == null ? 'a lista de não roteirizados do arquivo' : 'o total de pacotes de todas as carretas'); if (c.piso == null) c.falta.push('a lista de BRs da contagem do piso');
    c.semRota = c.falta.length ? null : c.xpt + c.nr + c.piso; c.total = c.semRota == null ? null : c.rom + c.semRota; c.hub = c.semRota == null ? null : c.bk + c.nrBk + c.piso;
    CD = { k: k, v: c }; return c;
  }
  /* Número do topo (regra do Giovani, 28/12/2026): o que o hub tem a processar hoje é o roteirizado, cada BR uma vez, separado por onda.
   * Embaixo, os dois lados da produção, que não se somam: o total das carretas, com o XPT DENTRO dele (nunca por cima), e o backlog que já está no hub. */
  function destaque(E, rp) {
    var g = noPisoBR(), tem = E.rom != null; if (!g && !tem) return '';
    if (V().registra) { V().registra('invdia', detalheDia); setTimeout(function () { V().atualiza('invdia'); }, 0); }
    if (tem && g) carregaBR('piso');
    var c = tem ? contaDia() : null; S.noRom = c && c.piso != null ? c.dup : null;     // backlog que já veio no romaneio, BR por BR: aparece no bloco dos atrasados
    var parte = function (n, t, l) { return '<div><b>' + nf(n) + '</b><strong>' + t + '</strong><ul>' + l.map(function (x) { return '<li><span>' + x[1] + '</span><i>' + nf(x[0]) + '</i></li>'; }).join('') + '</ul></div>'; };
    var rom = c && c.rom ? c.rom : E.rom, ondas = c && c.onda ? Object.keys(c.onda).filter(function (k) { return c.onda[k].n; }).map(function (k) { return k + ' ' + nf(c.onda[k].n); }).join(' · ') : E.porOnda, pisoDe = S.lista ? ' (contagem de ' + dm(S.lista.dia) + ')' : '', prod = c && c.rom && c.xpt != null ? c.rom - c.bk + c.xpt + c.nr - c.nrBk : null;
    return '<div class="fm-kpi ip-dd" role="button" tabindex="0" data-gx="invdia:total" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click()}"><small>' + (tem ? 'A processar hoje (roteirizados)' : 'Recebidos sem roteirização') + '</small><b>' + (tem ? nf(rom) : nf(g.n)) + '</b><span>' +
      (!tem ? 'Tudo que foi bipado no piso, cada BR uma vez. Sem romaneio carregado hoje.' : esc(ondas || '') + '. Cada BR uma vez' + (c.bk ? ', e ' + nf(c.bk) + ' deles já estavam no hub (backlog).' : '.')) + '</span>' +
      (tem ? '<div class="ip-pt">' + parte(prod, 'Total das carretas, com o ' + c.rot, c.rom ? [[c.rom - c.bk, 'Com rota'], [c.xpt, c.rot + ' previsto'], [c.nr == null ? null : c.nr - c.nrBk, 'No arquivo, sem rota']] : []) + parte(c.rom ? c.bk + (c.nrBk || 0) + (c.piso || 0) : null, 'Backlog no hub, à parte', c.rom ? [[c.bk, 'Com rota'], [c.nr == null ? null : c.nrBk, 'No arquivo, sem rota']].concat(c.sobrou == null ? [[c.piso, 'No piso e fora do arquivo' + pisoDe]] : []) : []) + '</div>' +
        '<span class="ip-o">' + (c.rom ? nf(rom) + ' = ' + nf(c.rom - c.bk) + ' das carretas + ' + nf(c.bk) + ' do backlog, só pacote com rota. O XPT já está dentro do total das carretas: não soma por cima.' : '') + (c.falta.length ? ' Falta ' + esc(c.falta.join(' e ')) + '.' : '') + '</span>' + (c.sobrou ? '<span class="ip-o">Sobrou no piso depois da operação, fora do arquivo: ' + nf(c.sobrou) + pisoDe + '. Não soma.</span>' : '') : '') +
      '</div>';
  }
  /* toque no número principal: de que dia é, como ele se divide e o que fica de fora. Tudo vem da leitura; parte sem leitura não aparece */
  function detalheDia() {
    var g = noPisoBR(), l = S.lista, E = entrada(), tem = E.rom != null, c = tem ? contaDia() : null; if (!g && !tem) return null;
    var z = V(), fora = [], cs = l && l.conts || [], x = xptTO(), it = function (v, t, cor) { return { l: t, v: v, c: cor }; };
    var lin = function (t, v, sub) { return '<li><span>' + t + '<small>' + sub + '</small></span><b>' + v + '</b></li>'; };
    if (S.np) fora.push(lin('Rotas que não saíram (noshow)', nf(S.np.l.reduce(function (t, r) { return t + r.q; }, 0)), nf(S.np.l.length) + ' rotas, em pacotes · lidas ' + quando(S.np.at)));
    if (x != null) fora.push(lin('XPT em TO no piso', nf(x), 'De todos os dias, até sair'));
    if (g && l.tipo[3] != null) fora.push(lin('Esperados e não bipados', nf(l.tipo[3]), 'O SPX esperava no piso, mas ninguém bipou na contagem'));
    if (g && g.proc) fora.push(lin('Processados durante a contagem', nf(g.proc), 'O SPX já marcava como processados quando foram bipados'));
    var rom = c && c.rom ? c.rom : E.rom, on = c && c.onda ? Object.keys(c.onda).filter(function (k) { return c.onda[k].n; }) : [];
    return { t: tem ? 'A processar hoje (roteirizados)' : 'Recebidos sem roteirização', hora: tem ? 'romaneios de hoje' : 'contagem do piso de ' + dm(l.dia), v: tem ? nf(rom) : nf(g.n), sub: 'pacotes, cada BR uma vez',
      corpo: (tem ? z.deitadas('Roteirizados por onda', on.map(function (k) { return it(c.onda[k].n, k + (c.onda[k].bk ? ' (' + nf(c.onda[k].bk) + ' do backlog)' : ''), '#38bdf8'); })) +
        /* os dois cartões que repetiam este número (aprovado pelo Giovani em 28/12/2026): ficam aqui, dentro do detalhe, e não somam */
        '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Dentro dos ' + nf(rom) + ', sem somar</div><ul class="ip-fo">' +
          lin('Roteirizados no romaneio', nf(E.rom), esc(E.porOnda || '') + ' · <a href="javascript:void 0" onclick="GIA_INV_PISO.ir(\'view-romaneio\')">abrir o romaneio</a>') +
          (S.noRom != null ? lin('Backlog dentro do romaneio', nf(S.noRom), 'Estavam no piso na contagem de ' + dm(l.dia) + ' e foram roteirizados hoje. Já contam nos roteirizados.') : E.bkl != null ? lin('Backlog dentro do romaneio', nf(E.bkl), 'Linhas BACKLOG do romaneio. Já contam nos roteirizados.') : '') +
        '</ul></div>' +
        '<div style="margin-top:12px">' + z.deitadas('Sem rota (não soma nos roteirizados; o ' + c.rot + ' já está dentro das carretas)', [it(c.xpt, c.rot + ' previsto', '#fbbf24'), it(c.nr, 'Não roteirizados do arquivo', '#fbbf24'), it(c.sobrou != null ? c.sobrou : c.piso, (c.sobrou != null ? 'Sobrou no piso depois da operação' : 'No piso e fora do arquivo') + (l ? ' (contagem de ' + dm(l.dia) + ')' : ''), '#fbbf24')]) + '</div>' +
        (c.falta.length ? nota('Fora do romaneio sem número por enquanto. Falta ' + esc(c.falta.join(' e ')) + '.') : '') : '') +
        (g ? '<div style="margin-top:12px">' + z.deitadas((tem ? 'O piso na contagem: ' : 'Como se divide: ') + nf(g.n), [it(g.bkl, 'Backlog, com a reversa', '#fb923c'), it(g.hub, 'De outro hub (rota errada)', '#fb923c'), it(g.exc, 'Exceções', '#fb923c'), it(g.liq, 'Liquidação', '#fb923c')]) + '</div>' +
          nota('Contagem feita no SPX em ' + dm(l.dia) + ', terminada às ' + (cs.length > 1 ? cs.map(function (k) { return hora(k.fim); }).join(' e ') + ' (' + cs.length + ' contagens, sem repetir BR)' : hora(l.fim)) + '. É a última que terminou: o número só muda quando o hub fizer outra.') : '') +
        '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">O que fica de fora</div>' + (fora.length ? '<ul class="ip-fo">' + fora.join('') + '</ul>' : '') + nota('Rotas que não saíram e XPT em TO também estão no hub, mas não entram neste número.') + '</div>' };
  }
  function xptTO() { try { var X = global.GIA_DESC && GIA_DESC.state && GIA_DESC.state.npAt ? GIA_DESC.xptConta() : null; return X ? X.emTo : null; } catch (_) { return null; } }
  /* rotas que não saíram: a mesma lista vista por dois lados, o motivo (o SPX mostra motorista ou não) e a conferência na mesa. Cada lado soma o total; os dois não se somam */
  function rotasDe() {
    var g = { com: [], sem: [], conf: [], falta: [], nao: [] }; if (!S.np) return null;
    S.np.l.forEach(function (x) { (x.m ? g.com : g.sem).push(x); (x.conf === 1 ? g.conf : x.conf === 0 ? g.falta : g.nao).push(x); }); return g;
  }
  /* ---------- o que ficou das rotas e por quê (pedido do Giovani, 28/12/2026) ----------
   * Fonte: a conferência das mesas (lmAud: i planejado, m faltantes, vo os que voltaram para a rota depois de fechar, nc não coube, ou outros; lmAudBR: os BRs, com os que voltaram em v), os incorretos do dia e a contagem do piso feita depois.
   * Vale o último dia com rota conferida, até 5 dias atrás, sempre com a data. Cada pacote que ficou de uma rota tem um motivo só, e os motivos somam o total. */
  var FIC = { piso: ['Estava no piso e a mesa não achou', 'Faltou na rota e foi bipado no piso depois', '#fbbf24', 'Separar na rua certa antes de abrir a rota.'], outra: ['Foi parar em outra rota', 'Faltou na rota dele e apareceu em outra', '#fb7185', 'Rever a separação: o pacote entrou na gaiola errada.'], sumiu: ['Sem localização', 'Faltou na rota e não apareceu no piso nem em outra rota', '#ef4444', 'Procurar no hub. Alguns podem ter subido depois da conferência.'],
    falta: ['Faltou na rota', 'Faltou na rota. Ainda não houve contagem do piso depois', '#fbbf24', 'O motivo sai depois da contagem do piso.'], coube: ['Não coube no veículo', 'Não coube no veículo', '#f97316', 'Colocar na próxima rota.'], outro: ['Outro motivo', 'Tirado da rota por outro motivo do SPX', '#94a3b8', 'Conferir no SPX.'], lendo: ['Motivo ainda não lido', 'O SPX ainda não entregou os BRs', '#64748b', ''] };
  var FO = ['piso', 'outra', 'sumiu', 'falta', 'coube', 'outro', 'lendo'];
  function carregaFic() {
    var d = db(); if (!d || S.ficB || Date.now() - (S.ficAt || 0) < 600000) return; S.ficB = true; S.ficAt = Date.now();
    var le = function (p) { return d.ref(p).once('value').then(function (s) { return s.val(); }); }, acha = function (n) { var k = dia(Date.now() - n * D); return le('giaFm/lmAud/' + k + '/r').then(function (r) { return r && Object.keys(r).some(function (a) { return r[a] && Number(r[a].s) === 4; }) ? [k, r] : n >= 5 ? null : acha(n + 1); }); };
    acha(0).then(function (x) { return x && Promise.all([le('giaFm/lmAudBR/' + x[0]).catch(function () { return null; }), le('giaFm/incorretos/' + x[0]).catch(function () { return null; })]).then(function (y) { return { dia: x[0], r: x[1], b: y[0] || {}, inc: y[1], at: Date.now() }; }); })
      .then(function (v) { S.ficB = false; if (v) S.fic = v; redesenha(); }).catch(function () { S.ficB = false; S.ficAt = Date.now() - 480000; });       // sem conexão ou sem permissão: tenta de novo em 2 min, a última leitura boa continua
  }
  var FM = { k: [], v: null };
  function ficM() {
    var F = S.fic; if (!F) return null; var l = S.lista, P = S.br.piso && S.br.piso.v, dep = P && P.br && l && P.id === l.id && l.dia === F.dia ? P : null, k = [F, dep];
    if (FM.v && k.every(function (x, i) { return x === FM.k[i]; })) { S.br.fic = FM.v.br; return FM.v; }
    var no = {}, inc = {}, u = {}, o = { dia: F.dia, dep: !!dep, plan: 0, n: 0, mais5: 0, abertas: 0, conf: 0, mot: {}, rua: {}, rotas: [], inc: F.inc ? 0 : null, rep: 0 }, li = [], brs = function (t) { return String(t || '').split(',').filter(Boolean).map(function (x) { return x.split('|')[0].toUpperCase(); }); };
    if (dep) dep.br.split(',').forEach(function (x) { no[x.split('|')[0]] = 1; });
    Object.keys(F.inc || {}).forEach(function (c) { var v = F.inc[c]; if (!v || !v.br) return; var b = String(v.br).toUpperCase(); if (!inc[b]) { o.inc++; inc[b] = String(v.detectado || '?'); } });
    Object.keys(F.r).forEach(function (at) {
      var x = F.r[at], b = F.b[at] || {}, m = {}, g; if (!x || x.i == null) return; if (Number(x.s) !== 4) { o.abertas++; return; }
      var vt = {}; brs(b.v).forEach(function (y) { vt[y] = 1; });       // faltantes que voltaram para a mesma rota depois de a mesa fechar: subiram
      var q = { f: (Number(x.m) || 0) - Math.min(Number(x.vo) || 0, Number(x.m) || 0), c: Number(x.nc) || 0, x: Number(x.ou) || 0 }, n = q.f + q.c + q.x; g = x.g || at; o.conf++; o.plan += Number(x.i) || 0; o.n += n; if (n > 5) o.mais5++;
      var poe = function (br, t, r) { m[t] = (m[t] || 0) + 1; o.mot[t] = (o.mot[t] || 0) + 1; if (u[br]) o.rep++; u[br] = 1; li.push(br + '|' + g + '|' + t + '|' + (r || '') + '|' + at); };
      ['f', 'c', 'x'].forEach(function (z) {
        var l = brs(b[z]).filter(function (y) { return z !== 'f' || !vt[y]; }).slice(0, q[z]); l.forEach(function (br) { if (z === 'c') return poe(br, 'coube'); if (z === 'x') return poe(br, 'outro'); inc[br] ? poe(br, 'outra', inc[br]) : no[br] ? poe(br, 'piso') : poe(br, dep ? 'sumiu' : 'falta'); });
        if (l.length < q[z]) { m.lendo = (m.lendo || 0) + q[z] - l.length; o.mot.lendo = (o.mot.lendo || 0) + q[z] - l.length; }
      });
      var rua = /^[A-Z]+/i.exec(g); if (n && rua) o.rua[rua[0].toUpperCase()] = (o.rua[rua[0].toUpperCase()] || 0) + n;
      if (n) o.rotas.push({ at: at, g: g, c: x.c || '', i: Number(x.i) || 0, n: n, m: m, ms: x.ms || '', o: x.o || '', nm: x.n || '' });
    });
    o.rotas.sort(function (a, b) { return b.n - a.n; }); o.br = { at: 9e15, v: { br: li.join(',') } }; S.br.fic = o.br;
    FO.forEach(function (t) { ABRE['fic_' + t] = [FIC[t][0], ['fic'], function (a) { return a[2] === t; }]; });
    FM = { k: k, v: o }; return o;
  }
  var ficDe = function (F) { return 'Rotas conferidas em ' + dm(F.dia) + (F.abertas ? ', ' + nf(F.abertas) + ' ainda por conferir' : '') + '.'; };
  function telaFicou() {
    carregaFic(); carregaBR('piso'); var F = ficM(); if (!F) return nota('Sem leitura da conferência das mesas agora.');
    var ts = FO.filter(function (t) { return F.mot[t]; }), rs = maior(F.rua).slice(0, 12);
    return '<div class="ip-g">' + cartao(F.n, 'Ficaram das rotas', ficDe(F) + ' De ' + nf(F.plan) + ' planejados, ' + nf(F.plan - F.n) + ' subiram.', 'Ver rota por rota.', vai('ficourotas'), 'bad') + cartao(F.mais5, 'Rotas com mais de 5 a menos', 'De ' + nf(F.conf) + ' rotas conferidas.', '', vai('ficourotas'), 'warn') +
      cartao(F.inc, 'Pacotes incorretos', 'Bipados na rota errada na conferência de ' + dm(F.dia) + '. Cada BR uma vez.', '', '', 'warn') + '</div>' +
      '<div class="ip-t"><span><b>Por que ficaram</b><small>Os motivos somam os ' + nf(F.n) + '</small></span></div><div class="ip-g">' + ts.map(function (t) { return cartao(F.mot[t], FIC[t][0], pc(F.mot[t] / F.n * 100) + ' do que ficou.', FIC[t][3], t === 'lendo' ? '' : ab('fic_' + t), t === 'sumiu' || t === 'outra' ? 'bad' : t === 'piso' || t === 'falta' ? 'warn' : ''); }).join('') + '</div>' +
      graficos([grafico('Ficaram, por motivo', ts.length, function () { return V().donut(ts.map(function (t) { return { l: FIC[t][0], v: F.mot[t], c: FIC[t][2] }; }), 'pacotes'); }), grafico('Ruas que mais deixaram pacote', rs.length, function () { return V().bars(rs.map(function (x) { return { l: 'Rua ' + x, v: F.rua[x], c: '#38bdf8' }; }), '#38bdf8', 'pacotes'); })]) +
      nota((F.dep ? 'O piso é o da contagem feita no mesmo dia, depois das rotas: parte destes pacotes também está no backlog, por isso não some os dois.' : 'Ainda não há contagem do piso feita depois destas rotas. Quando houver, o motivo de cada faltante aparece aqui.') + (F.rep ? ' ' + nf(F.rep) + ' BRs ficaram de duas rotas e contam em cada uma.' : ''));
  }
  function telaFicouRotas() {
    carregaFic(); carregaBR('piso'); var F = ficM(); if (!F) return nota('Sem leitura da conferência das mesas agora.'); var lim = S.limR || 40, cur = { piso: 'no piso', outra: 'em outra rota', sumiu: 'sem localização', falta: 'faltou', coube: 'não coube', outro: 'outro motivo', lendo: 'motivo não lido' };
    return '<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">' + esc(ficDe(F)) + '</div><div class="fm-glass ip-rl">' + F.rotas.slice(0, lim).map(function (x) {
      return '<button type="button" onclick="GIA_INV_PISO.rota(\'' + esc(x.at) + '\')"><span><b>' + esc(x.g) + '</b> ' + esc(x.c) + '<small>' + nf(x.i) + ' planejados, ' + nf(x.i - x.n) + ' subiram · ' + FO.filter(function (t) { return x.m[t]; }).map(function (t) { return nf(x.m[t]) + ' ' + cur[t]; }).join(' · ') + '</small>' + (x.o || x.ms ? '<small>Conferiu: ' + esc([x.nm, x.o].filter(Boolean).join(', ') || '—') + (x.ms ? ' · ' + esc(x.ms) : '') + '</small>' : '') + '</span><b class="ip-rn' + (x.n > 5 ? ' r' : '') + '">' + nf(x.n) + '</b></button>'; }).join('') + '</div>' +
      (F.rotas.length > lim ? '<button type="button" class="btn btn-secondary" style="width:100%;margin-top:10px" onclick="GIA_INV_PISO.maisRotas()">Mostrar todas as ' + nf(F.rotas.length) + ' rotas</button>' : '');
  }

  /* ---------- o que ficou sem rota ---------- */
  /* só para varredura antiga, sem a divisão por situação */
  function cruzaSPX() {
    var P = S.pend, l = S.lista; if (!P || !P.cont || !l || P.cont.dia !== l.dia || msAt(P.at) < msAt(l.fim)) return null;
    return P.listas.naoBip != null ? { so: P.listas.naoBip, at: P.at } : null;
  }
  /* 30/12/2026: a leitura parou às 08:16, as varreduras das 08:30 e das 20:00 não rodaram e a tela dizia "está no piso" com o hub das 04:04, cheio de rotas que iam sair.
   * Devolve a hora da varredura automática que devia ter vindo depois desta leitura e não veio (45 min de folga), ou '' */
  function varrFaltou(at) {
    var h = new Date(dia(Date.now()) + 'T00:00:00-04:00').getTime(), l = [[h - 4 * 36e5, 'das 20:00 de ontem'], [h + 8.5 * 36e5, 'das 08:30 de hoje'], [h + 20 * 36e5, 'das 20:00 de hoje']].filter(function (x) { return Date.now() > x[0] + 45 * 6e4; }).pop();
    return l && msAt(at) < l[0] ? l[1] : '';
  }
  /* REGRA do Giovani (31/12/2026): o número grande é só pacote SEM ROTA que não vai sair hoje: perdeu a rota, nunca teve, ou a rota saiu e ele não está em nenhuma outra
   * (erro de etiqueta, por exemplo). XPT e Mobile só entram se o caminhão ou a van da cidade já saiu hoje. Rota separada ou aguardando conferência, TO, devolução e quem
   * voltou sem ser recebido ficam à parte, sem somar. Também à parte o que o SPX diz estar aqui desde antes da última contagem e ela não achou (listas.naoBip): pode nem estar no hub.
   * Tudo sai da mesma varredura, então as partes fecham. Devolve null sem a divisão e { lendo } enquanto as listas de XPT e Mobile não chegam. */
  var cidN = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(XPT|MB)-/i, '').toLowerCase().trim(); };
  function saiuHoje(at) {
    var x = {}, m = {}, G = global.GIA_DESC, F = S.fic; try { (G && G.xptConta ? G.xptConta().saiu : []).forEach(function (t) { if (t.f * 1000 <= msAt(at)) x[cidN(G.cidade(t))] = 1; }); } catch (_) {}
    if (F && F.dia === dia(Date.now())) Object.keys(F.r).forEach(function (a) { var r = F.r[a]; if (r && r.c && r.a >= 3 && !(r.sai && r.sai * 1000 > msAt(at))) m[cidN(r.c)] = 1; });
    return { XPT: x, MB: m };
  }
  function semRotaPiso() {
    var P = S.pend, L = P && P.listas; if (!P || !P.sit || P.sit.h == null || !L || L.naoBip == null || !P.cont) return null;
    var h = Number(P.sit.h) || 0, nao = Number(L.naoBip) || 0; if (nao > h) return null;
    var o = { nao: nao, r: Number(P.sit.r) || 0, t: Number(P.sit.t) || 0, d: Number(P.sit.d) || 0, v: Number(P.sit.v) || 0, at: P.at, fica: { XPT: 0, MB: 0 }, espera: { XPT: 0, MB: 0 } }, l = ['!naoBip', '!xpt', '!mobile'].map(function (g) { carregaBR(g); var v = S.br[g] && S.br[g].v; return v && v.br != null && v.at === P.at && !v.cortado ? v.br : null; });
    if (l.some(function (x) { return x == null; })) { o.lendo = 1; return o; }
    var sem = {}, saiu = saiuHoje(P.at); l[0].split(',').forEach(function (x) { if (x) sem[x.split('|')[0]] = 1; });
    (l[1] + ',' + l[2]).split(',').forEach(function (x) { var p = x.split('|'), k = String(p[2] || '').split('-')[0]; if (p[3] === 'h' && !sem[p[0]] && o.fica[k] != null) (saiu[k][cidN(p[2])] ? o.fica : o.espera)[k]++; });
    o.n = h - nao - o.espera.XPT - o.espera.MB; o.cg = o.n - o.fica.XPT - o.fica.MB; return o.cg < 0 ? null : o;
  }
  /* por que ficaram: leitura própria (lmPend/agora), com a hora dela; só vale a do mesmo dia da varredura */
  function porqueFicou(at) {
    var A = S.agora, r = A && A.rot; if (!r || dia(msAt(A.at)) !== dia(msAt(at)) || r.n == null) return '';
    var l = [[r.f, 'faltaram na conferência da mesa'], [r.c, 'não couberam no veículo'], [r.x, 'foram retirados da rota'], [r.s, 'sem motivo registrado']].filter(function (x) { return x[0]; });
    return l.length ? '<span class="ip-o">Do romaneio de ' + dm(A.dia) + ', ficaram fora de rota: ' + l.map(function (x) { return nf(x[0]) + ' ' + x[1]; }).join(', ') + '. Leitura ' + quando(A.at) + '.</span>' : '';
  }
  function topoPiso() {
    var X = semRotaPiso(), g = noPisoBR(), lid = g ? g.n + g.proc : null, tit = '<div class="fm-kpi ip-dd ip-ps"><small>Sem rota, não vão sair hoje</small><b>';
    if (!X) {
      if (!g) return ''; var Y = cruzaSPX();
      return '<div class="fm-kpi ip-dd ip-ps"><small>Bipado no piso</small><b>' + nf(lid) + '</b><span>Pelo Parcel Sweeper, cada BR uma vez. Contagem de ' + dm(S.lista.dia) + ', terminada às ' + hora(S.lista.fim) + '.</span>' + (Y ? '<span class="ip-o">No SPX, mais ' + nf(Y.so) + ' estão recebidos, sem rota, e não foram bipados (varredura ' + quando(Y.at) + ').</span>' : '') + '</div>';
    }
    var falta = varrFaltou(X.at);
    if (falta) return tit + '—</b><span>Sem leitura atual. A última varredura foi ' + quando(X.at) + ', e a ' + falta + ' não rodou.</span><span class="ip-o">O número volta sozinho quando a extensão ler o hub de novo. Confira se o SPX está aberto e com login no PC da extensão.</span>' + (g ? '<span class="ip-o">Bipados no Parcel Sweeper: ' + nf(lid) + '. Contagem de ' + dm(S.lista.dia) + ', terminada às ' + hora(S.lista.fim) + '.</span>' : '') + '</div>';
    var hr = Number(hora(msAt(X.at)).slice(0, 2)), linhas = function (l) { return '<ul>' + l.filter(function (x) { return x[0]; }).map(function (x) { return '<li' + (x[2] ? ' role="button" tabindex="0" onclick="' + x[2] + '"' : '') + '><span>' + x[1] + '</span><i>' + nf(x[0]) + '</i></li>'; }).join('') + '</ul>'; };
    return tit + (X.lendo ? '—' : nf(X.n)) + '</b><span>' + (X.lendo ? 'Lendo as listas de XPT e Mobile.' : 'Recebidos no hub e fora de qualquer rota. Varredura ' + quando(X.at) + '.' + (hr < 8 ? ' A expedição ainda estava andando nessa hora.' : '')) + '</span>' +
      (X.lendo ? '' : '<div class="ip-fa">' + linhas([[X.cg, 'Campo Grande e pacotes de outro hub'], [X.fica.MB, 'Mobile, a van já saiu'], [X.fica.XPT, 'XPT, o caminhão já saiu']]) + '</div>' + porqueFicou(X.at)) +
      '<div class="ip-fa"><small>À parte, não entram no número</small>' + linhas([[X.r, 'Em rota separada que não saiu', vai('pendentes')], [X.espera.MB, 'Mobile sem saída de van lida hoje'], [X.espera.XPT, 'XPT sem saída de caminhão lida hoje'], [X.t, 'Em TO'], [X.d, 'Em devolução'], [X.nao, 'O SPX diz que está aqui, e a contagem de ' + dm(S.pend.cont.dia) + ' não achou', ab('pNao')], [X.v, 'Voltaram da rota sem ser recebidos', ab('pVolta')]]) + '</div></div>';
  }
  /* rotas prontas e lista de roteirizar: moram em Pendentes no piso */
  function esperaSair() {
    var G = rotasDe(), pac = function (l) { return nf(l.reduce(function (t, x) { return t + x.q; }, 0)) + ' pacotes'; };
    return bloco('Rotas e lista de roteirizar', (G ? [rotasPresas(''), cartao(G.sem.length, 'Sem motorista', pac(G.sem) + '. Fazem parte das rotas que não saíram.', 'Pedir motorista à frota.', '', 'warn'), cartao(G.com.length, 'Com motorista escalado', pac(G.com) + '. O SPX mostra um motorista na rota, e ela ainda está no piso.', 'Confirmar o motorista e expedir.', '', 'warn')] : []).concat([
      cartao(S.pool && S.pool.hub, 'Esperando roteirizar, já no hub', S.pool ? 'Sem rota e já recebidos no hub.' + (S.pool.hub != null && S.pool.n > S.pool.hub ? ' Outros ' + nf(S.pool.n - S.pool.hub) + ' da lista do SPX ainda não constam como recebidos.' : '') + ' Lista lida ' + quando(S.pool.at) + '.' : 'Sem leitura da lista de roteirizar.', '', vai('atrasados'), 'warn')]), '', S.np ? 'Rotas lidas ' + quando(S.np.at) : '');
  }
  function rotasPresas(clique) {
    var G = rotasDe(); if (!G) return ''; var q = S.np.l.reduce(function (t, x) { return t + x.q; }, 0), tem = G.nao.length < S.np.l.length;
    return cartao(S.np.l.length, 'Rotas que não saíram', !S.np.l.length ? 'Nenhuma rota de outro dia esperando sair.' : nf(q) + ' pacotes, de outros dias. Não voltam no romaneio.' + (tem ? ' Conferidas na mesa: ' + nf(G.conf.length) + ' · sem conferir: ' + nf(G.falta.length) + (G.nao.length ? ' · sem leitura da conferência: ' + nf(G.nao.length) : '') + '.' : ' Conferidas ou sem conferir: ainda sem leitura desses dias.'), '', clique, 'bad');
  }
  /* Visão do inventário. Regra do Giovani (28/12/2026): só o que ficou para trás, tudo à vista, nenhum número somado por cima de outro cartão. Atrasados por dia moram na aba deles */
  function resumo() {
    carregaFic(); carregaBR('piso');
    var g = noPisoBR(), T = global.GIA_INV_TURNO, rp = T && T.resumo ? T.resumo(redesenha) : null, N = T && T.state && (!T.state.dia || T.state.dia === dia(Date.now())) ? T.state.num : null, F = ficM(), E = entrada(), ct = S.lista ? 'Contagem de ' + dm(S.lista.dia) : '';
    var doRep = function (t) { var x = (rp || []).filter(function (c) { return c[0] === t; })[0]; return x || [t, null, '']; }, M = doRep('Mobile Hub no backlog'), X = doRep('XPT no backlog');
    var hub = g && (doPiso('outroHub') === g.hub ? 'outroHub' : doPiso('rotaErrada') === g.hub ? 'rotaErrada' : ''), soc = N && N.pac != null && N.desc != null ? N.pac - N.desc : null;
    var K = bkAgora();
    return topoPiso() + (S.pend || euAdmin() ? varrLinha() : '') + carregando() +
      bloco('O que foi bipado no piso', g ? [K ? cartao(K.c.bom, 'Backlog para roteirizar', 'No hub, sem rota, reversa, liquidação ou avaria. ' + bkDe(K), 'Ver por dias e tratar.', vai('parados'), 'bad') : cartao(g.bkl, 'Backlog', 'Todos atrasados. Mobile, XPT e reversa que ficaram já estão aqui dentro.', 'Ver por dias e tratar.', vai('parados'), 'bad'), cartao(g.hub, 'Pacote de outro hub', 'Outro hub ou rota errada.', 'Mandar para a estação certa.', hub ? ab(hub) : '', 'warn'), cartao(g.exc, 'Exceções', 'O SPX marcou exceção na contagem.', 'Conferir no SPX.', doPiso('excecao') === g.exc ? ab('excecao') : vai('tratativas'), 'warn'), cartao(g.liq, 'Liquidação no piso', 'O SPX pede processo de liquidação.', 'Separar para liquidação.', doPiso('liquidacao') === g.liq ? ab('liquidacao') : vai('reversa')), cartao(g.proc, 'Já processados', 'O SPX já marcava como processados quando foram bipados.', '', '')] : [], '', g ? ct + ' · somam os ' + nf(g.n + g.proc) + ' bipados' + (K ? ', junto com os que mudaram' : '') : '') +
      (K ? bloco('Já saíram do backlog', bkMudou(K), '', 'Cada pacote num cartão só. Muda sozinho quando a situação muda no SPX') : '') +
      bloco(K ? 'Dentro do backlog da contagem' : 'Dentro do backlog', [cartao(M[1], 'Mobile que ficou', M[2], '', vai('turno'), 'warn'), cartao(X[1], 'XPT que ficou', X[2], '', vai('turno'), 'warn'), K ? '' : cartao(somaReversa(), 'Reversa', 'Voltam para o SoC ou para o vendedor.', 'Separar e despachar.', ab('reversa'))], '', 'Já contados no backlog, não some') +
      bloco('Avarias e o que já tem destino', [C.tickets(), C.tratTudo(), C.avaria(), rotasPresas(vai('pendentes')), cartao(xptTO(), 'XPT em TO no piso', 'Pacotes em TO, de todos os dias, até sair.', 'Mandar na próxima saída do XPT.', '', 'warn')], '', 'Fora da divisão da contagem') +
      (F ? bloco('Ficaram das rotas', [cartao(F.n, 'Ficaram das rotas', 'De ' + nf(F.plan) + ' planejados. Parte já está no backlog acima.', 'Ver o motivo de cada um.', vai('ficou'), 'bad'), cartao(F.mais5, 'Rotas com mais de 5 a menos', 'De ' + nf(F.conf) + ' rotas conferidas.', 'Ver rota por rota.', vai('ficourotas'), 'warn'), cartao(F.inc, 'Pacotes incorretos', 'Bipados na rota errada. Cada BR uma vez.', '', vai('ficou'), 'warn')], '', ficDe(F)) : '') +
      (N ? bloco('Produzido no dia', [cartao(N.desc, 'Liquidação produzida', 'Pacotes em TO com etiqueta de liquidação.', '', vai('turno'), 'ok'), cartao(soc, 'Enviados ao SoC', 'Pacotes em TO, sem a liquidação.', '', vai('turno'), 'ok')], '', N.dia ? dm(N.dia) : '') : '') +
      bloco('O que chega hoje', [E.rom == null ? cartao('Sem romaneio', 'Roteirizados no romaneio', 'Nenhum carregado hoje. Em dia sem processo é normal.', '', "GIA_INV_PISO.ir('view-romaneio')") : '',
        cartao(E.falta, 'Pacotes das LHs a processar', E.falta == null ? 'Sem leitura das LHs.' : E.faltaOnda + (E.sem ? ' · ' + E.sem + ' LH sem leitura, fora desta conta' : ''), E.falta ? 'Descarregar primeiro a carreta que chegou antes.' : '', "GIA_INV_PISO.ir('view-descarga')", 'warn')], '', 'Hoje, ' + dm(dia(Date.now()))) +
      (E.rom != null ? '<div style="margin-top:18px">' + destaque(E, rp) + '</div>' : '') +
      nota('Toque num cartão para ver os BRs.');
  }
  /* destino do backlog do dia: o ponto de partida é o do romaneio e não muda; cada BR numa situação só, pela conferência e pela saída da rota dele. Sem romaneio ou sem conferência de hoje: null */
  var DT = { k: [], v: null };
  function destinoDia() {
    var F = S.fic, hoje = dia(Date.now()), E = entrada(); if (E.rom == null || !F || F.dia !== hoje) return null;
    var c = contaDia(), T = {}; try { T = global.GIA_INV_ROM().turnos || {}; } catch (_) {} var k = [F, c]; if (DT.v && DT.k[0] === F && DT.k[1] === c) return DT.v;
    var lk = global.GIA_ONDAS && GIA_ONDAS.lhKey || function (x) { return String(x || '').toUpperCase().replace(/\s/g, ''); }, fora = {}, u = {}, o = { saiu: 0, espera: 0, ficou: 0, rota: 0, sem: 0, temSai: false };
    Object.keys(F.r).forEach(function (a) { var r = F.r[a]; if (r && (r.sai || r.a >= 3)) o.temSai = true; });
    Object.keys(F.b).forEach(function (a) { var b = F.b[a] || {}, s = fora[lk(a)] = {}; [b.f, b.c, b.x].forEach(function (l) { String(l || '').split(',').forEach(function (x) { if (x) s[lk(x.split('|')[0])] = 1; }); }); String(b.v || '').split(',').forEach(function (x) { if (x) delete s[lk(x.split('|')[0])]; }); });
    S.ondas.filter(function (w) { return !(global.GIA_ROM_REPETIDO || {})[w.id]; }).forEach(function (w) { ((T[w.id] || {}).pacotes || []).forEach(function (p) {
      var b = lk(p.spxTn), lh = p.lhTrip || ''; if (!b || u[b]) return; u[b] = 1; if (!(/backlog/i.test(lh) || w.sobraLH && w.sobraLH[lk(lh)])) return;
      var at = lk(p.at), r = F.r[at]; if (fora[at] && fora[at][b]) o.ficou++; else if (r && (r.sai || r.a >= 3)) o.saiu++; else o.espera++;
    }); });
    o.sem = c.nr == null ? null : c.nrBk; o.tot = o.saiu + o.espera + o.ficou + (o.sem || 0); o.at = F.at; DT = { k: k, v: o }; return o;
  }
  /* Pacotes atrasados: todo o backlog da contagem, dividido por dias no hub. Regra do Giovani (28/12/2026): uma aba só, o total é o backlog e cada pacote cai numa faixa só */
  function telaAtrasados() {
    carregaFic(); carregaBR('parados'); var l = S.lista, g = noPisoBR(), i = l && l.idade, L = S.br.parados && S.br.parados.v, bk = g && g.bkl, sm = i ? soma(i) : null, n = function (k) { return i ? k.split('+').reduce(function (t, x) { return t + (i[x] || 0); }, 0) : null; };
    var naLista = function (k) { return L && L.br && !L.cortado ? String(L.br).split(',').filter(function (x) { return x && ABRE[k][2](x.split('|')); }).length : null; };
    var fx = [['d8', '8 dias ou mais', 'd8', 'bad', '#ef4444'], ['d4', '4 a 7 dias', 'd47', 'bad', '#fb7185'], ['d2', '2 a 3 dias', 'd23', 'warn', '#f59e0b'], ['d1', '1 dia', 'd1', 'warn', '#fbbf24'], ['h24', 'Menos de 1 dia', '', '', '#34d399'], ['sem', 'Sem o tempo no SPX', '', '', '#64748b']];
    var faixas = i ? fx.map(function (f) { var v = n(f[0]), q = f[2] ? naLista(f[2]) : null, ok = q === v; return v || f[0] !== 'sem' ? cartao(v, 'Atrasados: ' + f[1].toLowerCase(), f[0] === 'h24' ? 'Ficaram na última operação.' : f[0] === 'sem' ? 'O SPX não informou há quanto tempo estão aqui.' : bk ? pc(v / bk * 100) + ' do backlog.' : '', !q ? '' : ok ? 'Abrir e tratar.' : 'Abrir os ' + nf(q) + ' que ainda precisam de ação.', q ? ab(f[2]) : '', f[3]) : ''; }) : [];
    var B = entrada().rom != null ? backlogBR() : null, Q = destinoDia(), W = S.fifo, on = W && W.onde || {}, a = daFila('semrota'), b = daFila('comrota1'), c = daFila('comrota2'), saiu = daFila('saiu'), ac = l && l.acaoParado || {}, cor = { piso: '#38bdf8', motorista: '#a78bfa', avaria: '#fb7185', entregue: '#34d399', conferir: '#94a3b8', lendo: '#64748b' };
    var K = bkAgora();
    if (K) return origem() + '<div class="ip-g">' + cartao(K.c.bom, 'Bons para roteirizar', BKN.bom[1] + ' ' + bkDe(K), 'Roteirizar, do mais antigo para o mais novo.', K.c.bom ? ab('bk_bom') : '', 'bad') + '</div>' +
      bloco('Há quanto tempo estão no hub', fx.slice(0, 5).map(function (f) { var q = f[0] === 'h24' ? 'h24' : f[2], v = K.fx[q]; return cartao(v, 'Atrasados: ' + f[1].toLowerCase(), v && K.c.bom ? pc(v / K.c.bom * 100) + ' dos bons para roteirizar.' : '', '', v ? ab('bkf_' + q) : '', f[3]); }), '', 'Tempo na contagem · somam os ' + nf(K.c.bom)) +
      bloco('Já saíram do backlog', bkMudou(K), '', 'Com os ' + nf(K.c.bom) + ' de cima, somam os ' + nf(K.n) + ' da contagem') +
      bloco('Vistos por outro lado', [C.alerta(), cartao(l ? l.voltou || 0 : null, 'Já voltaram da rota', 'Pelo menos 1 insucesso antes.', '', '')], '', 'Já contados acima, não some') +
      graficos([grafico('Onde está o backlog da contagem', true, function () { var cr = { bom: '#fb7185', rota: '#34d399', to: '#22d3ee', fora: '#38bdf8', volta: '#f59e0b', rev: '#a78bfa', liq: '#fbbf24', ava: '#ef4444' }; return V().donut(Object.keys(BKN).filter(function (k) { return K.c[k]; }).map(function (k) { return { l: BKN[k][0], v: K.c[k], c: cr[k] }; }), 'pacotes'); })]) +
      nota('O pacote sai daqui sozinho quando é roteirizado, sai do hub ou vira reversa, liquidação ou avaria. A leitura do SPX é de hora em hora; na operação, vale também o romaneio de hoje e a saída da rota.');
    return origem() + '<div class="ip-g">' + cartao(bk, 'Pacotes atrasados', 'Todo o backlog da contagem de ' + (l ? dm(l.dia) : '—') + '. Cada pacote está numa faixa só.', quantos('parados') ? 'Abrir os ' + nf(quantos('parados')) + ' que precisam de ação.' : '', quantos('parados') ? ab('parados') : '', 'bad') + '</div>' +
      bloco('Há quanto tempo estão no hub', faixas, '', sm != null && bk != null ? sm === bk ? 'Do mais antigo para o mais novo · somam os ' + nf(bk) : 'O SPX informou o tempo de ' + nf(sm) + ' dos ' + nf(bk) : '') +
      (Q ? bloco('O que aconteceu com o backlog de hoje', [cartao(Q.tot, 'Começou o dia', 'Backlog do romaneio de hoje. Não muda até o fim do dia.', '', ''), Q.temSai ? cartao(Q.saiu, 'Saiu em rota', pc(Q.saiu / Q.tot * 100) + ' do que começou o dia.', '', '', 'ok') : '', cartao(Q.espera, Q.temSai ? 'Em rota que ainda não saiu' : 'Em rota, saída sem leitura', 'Já tem rota de hoje.', '', '', 'warn'), cartao(Q.ficou, 'Não subiu na rota', 'A mesa não achou, não coube ou foi tirado.', 'Ver as rotas.', vai('ficou'), 'bad'), Q.sem ? cartao(Q.sem, 'Ficou sem rota', 'Veio no arquivo sem rota.', '', '', 'bad') : ''], '', 'Romaneio de ' + dm(dia(Date.now())) + ', conferência lida às ' + hora(Q.at / 1000) + ' · as partes somam o começo do dia') : '') +
      bloco('Em que pé estão', [B && cartao(B.sim, 'Atrasados roteirizados hoje', 'De ' + nf(B.n) + (W && !W.rotasLidas && B.g === 'parados' ? ' atrasados.' : ' que estavam sem rota.') + (B.sim ? ' ' + ['AM1', 'AM2', 'PM'].filter(function (o) { return B.onda[o]; }).map(function (o) { return o + ' ' + nf(B.onda[o]); }).join(' · ') + '.' : ''), 'Ver onda e gaiola de cada um.', ab('romBk'), 'ok') || '', B ? cartao(B.nao, 'Atrasados não roteirizados', B.nao ? 'Fora do romaneio de hoje. O mais antigo está há ' + nf(B.velho) + (B.velho === 1 ? ' dia.' : ' dias.') : 'Todos entraram no romaneio.', 'Roteirizar, do mais antigo para o mais novo.', ab('semBk'), 'bad') : C.semrota(),
        cartao(c, 'Atrasados há 2 dias ou mais, com rota', 'Já mapeados numa rota que ainda não saiu.', 'Conferir se saem hoje.', ab('comrota'), 'warn'), cartao(b, 'Com 1 dia de atraso e já roteirizados', 'Só o número: se não sair no dia, vira alerta.', '', '', 'ok'), C.alerta(), cartao(l ? l.voltou || 0 : null, 'Já voltaram da rota', 'Pelo menos 1 insucesso antes.', '', '')], '', 'Os mesmos pacotes vistos por outro lado, não some') +
      graficos([grafico('O que fazer com os atrasados', l && maior(ac).length, function () { return barras(maior(ac).map(function (k) { return [(ACAO[k] || ACAO.outra)[1], ac[k], '#38bdf8', '']; })); }),
        grafico('Atrasados, com e sem rota', a != null, function () { return V().donut([{ l: 'Sem rota', v: a, c: '#fb7185' }, { l: '2 dias ou mais, com rota', v: c, c: '#fbbf24' }, { l: '1 dia, com rota', v: b, c: '#34d399' }], 'atrasados'); }),
        grafico('Onde estão os que não saíram no dia', maior(on).length, function () { return V().donut(maior(on).filter(function (k) { return on[k]; }).map(function (k) { var t = k === 'lendo' ? 'lendo onde está' : ONDE[k] || k; return { l: t.charAt(0).toUpperCase() + t.slice(1), v: on[k], c: cor[k] || '#94a3b8' }; }), 'roteirizados'); })]) +
      (saiu ? nota(nf(saiu) + ' dos atrasados já saíram para rota depois da contagem.') : '') + nota('O tempo conta desde o primeiro recebimento no hub: bipar de novo não zera.');
  }
  function telaTratativas() {
    var l = S.lista, av = avariaVarr(), pr = [['Entregues, no piso', sit('entregue')], ['Avaria', av ? av.n : sit('avaria')], ['Perdidos achados', sit('perdido')], ['Rota ou hub errado', doPiso('rotaErrada')], ['Outro hub', mesmoHub() ? 0 : doPiso('outroHub')], ['Outras exceções', doPiso('excecao')]].filter(function (x) { return x[1]; }).sort(function (a, b) { return b[1] - a[1]; });
    return C.trat() + (S.trat ? '<div style="height:14px"></div>' : '') + origem() + '<div class="ip-g">' + C.entregues() + C.tickets() + C.avaria() + cartao(sit('perdido'), 'Perdidos achados no piso', 'O SPX marca perdido, mas o pacote foi bipado aqui.', 'Separar e corrigir no SPX.', ab('perdido'), 'warn') + cartao(doPiso('rotaErrada'), 'Rota ou hub errado', mesmoHub() ? 'Achados fora do lugar na contagem. São os mesmos do pacote de outro hub.' : 'Achados fora do lugar na contagem.', 'Levar para o lugar certo.', ab('rotaErrada'), 'warn') + (mesmoHub() ? '' : C.outroHub()) + cartao(doPiso('excecao'), 'Outras exceções da contagem', 'O SPX marcou exceção na contagem.', 'Conferir no SPX.', ab('excecao'), 'warn') + '</div>' +
      graficos([grafico('Tratativas por tipo', l, function () { return pr.length ? barras(pr.map(function (x) { return [x[0], x[1], '#f59e0b', '']; })) : '<p style="font-size:12px;color:var(--text-muted)">Nenhuma tratativa nesta contagem.</p>'; })]) +
      nota('O G.ia só informa. Quem tira a restrição ou abre a tratativa é a pessoa, no SPX.');
  }
  /* auto add AO VIVO (pedido do Giovani, 30/12/2026). Com a aba aberta, o total do dia chega sozinho; a lista e a gaiola só são relidas quando ele muda.
   * A gaiola vem da conferência (lmAud/<dia>/r). Rota sem gaiola lida aparece como "Gaiola —", nunca some da conta. */
  function aaVivo() {
    var d = db(), k = dia(Date.now()); if (!d || S.aaOn === k) return; if (S.aaRef) S.aaRef.off('value', S.aaFn);
    S.aaOn = k; S.aaRef = d.ref('giaFm/lmPend/autoAdd/' + k);
    S.aaFn = function (s) { var v = s.val(); if (!v || !v.at || v.atr == null || S.aa && msAt(S.aa.at) >= msAt(v.at)) return; S.aa = v; if (S.br['!autoadd']) S.br['!autoadd'].at = 0; tela(); redesenha(); };
    S.aaRef.on('value', S.aaFn, function () {});
  }
  function aaLista() { var x = S.br['!autoadd'], v = x && x.v; return v && v.br != null ? String(v.br).split(',').filter(Boolean).map(function (l) { return l.split('|'); }) : null; }
  function aaGaiolas(l) {
    var G = S.gai = S.gai || { v: {}, at: 0 }, d = db(); if (!d || G.busy || Date.now() - G.at < 60000 || !l.some(function (a) { return a[1] && !G.v[a[1]]; })) return;
    G.busy = true; G.at = Date.now();
    d.ref('giaFm/lmAud/' + S.aa.dia + '/r').once('value').then(function (s) { var r = s.val() || {}; Object.keys(r).forEach(function (at) { if (r[at] && r[at].g) G.v[at] = String(r[at].g); }); G.busy = false; tela(); redesenha(); }).catch(function () { G.busy = false; });
  }
  function aaPorGaiola() {
    var T = S.aa; if (!T || !T.atr || T.dia !== dia(msAt(T.at))) return ''; carregaBR('!autoadd'); var l = aaLista(); if (!l) return ''; aaGaiolas(l);
    var f = l.filter(function (a) { return a[3] !== 's'; }), m = {}, v = S.gai && S.gai.v || {}; f.forEach(function (a) { var g = v[a[1]] ? 'Gaiola ' + v[a[1]] : 'Gaiola —, rota ' + (a[1] || '—'); m[g] = (m[g] || 0) + 1; });
    var g = maior(m), u = f.reduce(function (x, a) { return Math.max(x, Number(a[2]) || 0); }, 0); if (!g.length) return '';
    return graficos([grafico('Ainda não saíram, por gaiola', T, function () { return barras(g.slice(0, 15).map(function (k) { return [k, m[k], '#f59e0b', '']; })) + '<p style="color:var(--text-muted);font-size:12px">' + (g.length > 15 ? 'E mais ' + (g.length - 15) + ' gaiolas. ' : '') + 'Último pacote posto em rota ' + tkQd(u) + '. Toque em Ainda não saíram para ver os BRs.</p>'; })]) + '<div style="height:14px"></div>';
  }
  /* auto add: atribuídos = saíram + ficaram. O número só abre a lista quando ela é do mesmo dia */
  function autoAdd() {
    var T = S.aa; if (!T) return ''; var fim = T.fic != null, q = 'Dia ' + dm(T.dia) + '. Lido ' + quando(T.at) + '.', cl = function (g, n) { return n && T.dia === dia(msAt(T.at)) ? ab(g) : ''; };
    return bloco('Auto add', [cartao(T.atr, 'Atribuídos a uma rota', 'Voltaram, foram recebidos e o SPX já pôs em rota. ' + q, '', cl('aaTudo', T.atr)), cartao(T.sai, 'Saíram com o motorista', T.atr ? Math.round(T.sai / T.atr * 100) + '% dos atribuídos.' : '', '', cl('aaSai', T.sai), 'ok'),
      cartao(fim ? T.fic : T.ab, fim ? 'Ficaram como backlog' : 'Ainda não saíram', fim ? 'Atribuídos, mas não chegaram ao motorista a tempo.' : 'O total do dia fecha na varredura das 20:00.', fim ? '' : 'Levar para a mesa da rota.', cl('aaFic', fim ? T.fic : T.ab), 'warn')], '', 'Saíram e ' + (fim ? 'ficaram' : 'ainda não saíram') + ' somam os atribuídos') +
      (T.furo > 10 ? nota('O PC do LM ficou ' + (T.furo >= 60 ? Math.floor(T.furo / 60) + ' h ' + (T.furo % 60 ? T.furo % 60 + ' min' : '') : T.furo + ' min') + ' sem ler o auto add neste dia. Pode faltar pacote no total.') : '') + '<div style="height:14px"></div>' + aaPorGaiola();
  }
  /* "Auto add e mesas" (pedido do Giovani, 30/12/2026): a tela de quem leva os pacotes, uma só com duas abinhas. Sem quantidade nem gráfico: cada pacote com a rota e a mesa.
   * Quem desenha é gia-incorretos.js; os números do auto add continuam em Voltaram da rota */
  function telaLevar() {
    if (!global.GIA_INC || !GIA_INC.levar) return ''; aaVivo();
    var m = S.vAba === 'mesas', T = S.aa, ok = T && T.dia === dia(Date.now()), l = null; if (ok) { carregaBR('!autoadd'); l = T.atr ? aaLista() : []; }
    var corpo = GIA_INC.levar(m ? 'mesas' : 'aa', l, ok ? { at: T.at, atraso: T.atraso } : null);
    var b = function (id, k, t, on) { return '<button type="button" role="tab" aria-selected="' + on + '"' + (on ? ' class="on"' : '') + ' onclick="GIA_INV_PISO.abaLevar(\'' + id + '\')">' + t + '<span id="inc-levar-n-' + k + '">' + GIA_INC.levarN(k, l) + '</span></button>'; };
    return '<div class="gia-abas" role="tablist">' + b('auto', 'aa', 'Auto add', !m) + b('mesas', 'mesas', 'Notificações das mesas', m) + '</div>' + corpo;
  }
  function telaVoltas() {
    var r = S.rua, m = r && r.motivos || {}, gr = {}; Object.keys(m).forEach(function (k) { var g = motivo(k)[1]; gr[g] = (gr[g] || 0) + m[k]; });
    var vz = '<p style="color:var(--text-muted);font-size:12px">Nenhum insucesso lido hoje.</p>';
    var P = S.pend, pm = P && P.mot || {};
    aaVivo();
    return autoAdd() + '<div class="ip-g">' + C.naoRecebido() + C.endereco() + C.insucesso() + '</div>' + graficos([grafico('De onde vem o insucesso', r, function () { return maior(gr).length ? V().donut(maior(gr).map(function (k) { return { l: k === 'Conferir' ? 'Conferir (regra a definir)' : k, v: gr[k], c: GCOR[k] }; }), 'voltaram') : vz; }),
      grafico('Motivo dos que não foram recebidos', P, function () { return maior(pm).length ? barras(maior(pm).slice(0, 10).map(function (k) { var x = motivo(k); return [x[0], pm[k], GCOR[x[1]], x[1]]; })) : '<p style="color:var(--text-muted);font-size:12px">Nenhum.</p>'; }),
      grafico('Motivo do insucesso hoje', r, function () { return maior(m).length ? barras(maior(m).map(function (k) { var x = motivo(k); return [x[0], m[k], GCOR[x[1]], x[1]]; })) : vz; })]) + nota((r ? 'Lido ' + quando(r.at) + '. ' : '') + 'O G.ia só informa. Quem tira a restrição ou abre a tratativa é a pessoa, no SPX.');
  }
  /* on hold: cada pacote num motivo só; a soma dos cartões de motivo é o total de pendentes */
  function telaOnhold() {
    var T = S.oh, li = 'Lido ' + quando(T.at) + '.', M = T.mot || {}, out = 0, l = []; Object.keys(M).forEach(function (k) { if (OH[k]) l.push([k, M[k]]); else out += M[k]; });
    l.sort(function (a, b) { return b[1] - a[1]; });
    return '<div class="ip-g">' + cartao(T.pend, 'Recebimento pendente', 'Em on hold no SPX e ainda sem recebimento no hub. ' + li, 'Procurar e receber.', T.pend ? ab('ohTudo') : '', T.pend ? 'bad' : '') + cartao(T.rec, 'Já recebidos', 'Estavam em on hold e o hub já recebeu. ' + li, '', '', 'ok') + '</div>' +
      bloco('Pendentes por motivo', l.map(function (x) { return cartao(x[1], OH[x[0]], '', '', ab('oh_' + x[0]), 'warn'); }).concat(out ? [cartao(out, 'Outros motivos', 'Sem nome no G.ia ainda.', '', ab('ohOut'), 'warn')] : []), '', 'Somam os ' + nf(T.pend) + ' pendentes') +
      nota('Parte destes pacotes pode aparecer também em Voltaram da rota. São telas diferentes do SPX: não some os dois.');
  }
  function telaQuem() {
    var T = S.qt, l = String(T.pes || '').split(',').filter(Boolean).map(function (x) { return x.split('|'); }), so = function (i) { return l.reduce(function (t, a) { return t + (Number(a[i]) || 0); }, 0); }, de = (T.dia === dia(Date.now()) ? 'Hoje' : 'Em ' + dm(T.dia)) + '. Lido ' + quando(T.at) + '.';
    /* com a lista (extensão 1.9.84), o cartão abre os registros dele e a linha abre os da pessoa */
    var qb = function (g, n) { return T.lista && n ? ab(g) : ''; }, qc = function (i, cor) { return cartao(so(i), QT[i][0], de, '', qb('qt_' + i, so(i)), cor); };
    l.forEach(function (a) { if (/^OPS\d+$/.test(a[0])) ABRE['qp_' + a[0]] = [a[1] || a[0], ['!tratdia'], function (x) { return x[4] === a[0]; }]; });
    var nome = function (a) { var t = '<b>' + esc(a[1] || '—') + '</b><br><span style="color:var(--text-muted);font-size:12px">' + esc(a[0]) + '</span>', c = ABRE['qp_' + a[0]] && podeLista('qp_' + a[0]) ? qb('qp_' + a[0], 1) : ''; return c ? '<button type="button" onclick="' + c + '" style="all:unset;cursor:pointer;display:block;min-height:44px;width:100%" aria-label="Ver o que ' + esc(a[1] || a[0]) + ' tratou">' + t + ' <span aria-hidden="true" style="color:var(--text-muted)">›</span></button>' : t; };
    return '<div class="ip-g">' + qc(4, 'ok') + qc(2) + qc(3) + qc(5) + '</div>' +
      '<div class="ip-t" style="margin-top:14px">Por pessoa</div><div style="overflow-x:auto"><table class="ip-q" style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>' + ['OPS e nome', 'Resolveu', 'Recebeu', 'Lançou', 'Pacotes'].map(function (h, i) { return '<th style="text-align:' + (i ? 'right' : 'left') + ';padding:8px 6px;color:var(--text-muted);font-weight:600">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
      l.map(function (a) { return '<tr style="border-top:1px solid rgba(148,163,184,.16)"><td style="padding:8px 6px">' + nome(a) + '</td>' + [4, 2, 3, 6].map(function (i) { return '<td style="text-align:right;padding:8px 6px">' + nf(Number(a[i]) || 0) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
      nota((T.lista ? 'Toque num cartão ou numa pessoa para ver os pacotes. ' : '') + (T.fora ? nf(T.fora) + ' registros vieram sem OPS e ficam fora da tabela. ' : '') + 'Um pacote pode ter mais de um registro. A coluna Pacotes conta cada BR uma vez por pessoa.');
  }
  /* TOs com etiqueta de liquidação ou descarte no SPX. Scuttle não aparece: o SPX deixa esse campo vazio */
  var TOSIT = { 0: 'criada', 2: 'embalada', 6: 'recebida no SoC', 10: 'na carreta' };
  function liqSoc() {
    var T = S.liq; if (!T) return ''; var um = function (l, n) { l = l || []; var t = l.reduce(function (a, x) { return a + (Number(x[1]) || 0); }, 0), c = {}; l.forEach(function (x) { var k = TOSIT[x[2]] || 'em outra situação'; c[k] = (c[k] || 0) + 1; }); return cartao(t, n, l.length ? l.length + (l.length === 1 ? ' TO: ' : ' TOs: ') + Object.keys(c).map(function (k) { return c[k] + ' ' + k; }).join(', ') + '.' : 'Nenhuma TO.', '', ''); };
    return bloco('Enviado ao SoC nos últimos ' + (T.dias || 7) + ' dias', [um(T.liq, 'Pacotes de liquidação'), um(T.desc, 'Pacotes de descarte')], '', 'Lido ' + quando(T.at));
  }
  function telaReversa() {
    var l = S.lista, v = [['Voltar ao SoC', doPiso('soc'), '#38bdf8'], ['Devolução', doPiso('devolucao'), '#a78bfa'], ['Liquidação', doPiso('liquidacao'), '#fbbf24'], ['STF', sit('stf'), '#94a3b8']];
    var K = bkAgora();  if (K) return origem() + '<div class="ip-g">' + bkMudou(K, ['rev', 'liq']).join('') + (noPisoBR() && noPisoBR().liq ? cartao(noPisoBR().liq, 'Liquidação fora do backlog', 'O SPX já separou como liquidação na contagem de ' + dm(K.dia) + '.', '', '') : '') + C.stf() + '</div>' + liqSoc() + nota('Só o que ainda está no hub: quem já foi enviado sai daqui sozinho. Reversa e liquidação não contam no backlog nem nos atrasados. ' + bkDe(K));
    return origem() + '<div class="ip-g">' + cartao(v[0][1], 'Voltar ao SoC', 'Próxima ação no SPX.', 'Mandar de volta ao SoC.', ab('soc')) + cartao(v[1][1], 'Devolução', 'Próxima ação no SPX.', 'Separar para devolução.', ab('devolucao')) + C.liquidacao() + C.stf() + '</div>' + liqSoc() +
      graficos([grafico('Para onde vão', l, function () { return V().donut(v.map(function (x) { return { l: x[0], v: x[1] || 0, c: x[2] }; }), 'pacotes'); })]) +
      nota('Reserva e liquidação são pacotes que voltam para o SoC ou para o vendedor. O nome do vendedor não é guardado nem mostrado. O STF fica separado: não entra em parados nem na conta de roteirizar.');
  }
  function telaRua() {
    var r = S.rua, tot = r ? r.rua + r.ent + r.ins + r.out : null, q = function (n) { return tot ? pc(n / tot * 100) + ' do que saiu.' : 'Sem leitura.'; }, velha = r && S.dia !== dia(Date.now());
    return (velha ? aviso('Esta leitura é de ' + dm(S.dia) + '.') : '') + '<div class="ip-g">' + cartao(r && r.rua, 'Na rua agora', r ? 'Saíram e ainda sem retorno. Lido ' + quando(r.at) + '.' : 'Sem leitura.', '', '', 'warn') + cartao(r && r.ent, 'Entregues hoje', r ? q(r.ent) : 'Sem leitura.', '', '', 'ok') + cartao(r && r.ins, 'Voltaram da rota', r ? q(r.ins) : 'Sem leitura.', 'Ver os motivos.', vai('voltas'), 'bad') + cartao(r && r.ats, 'Rotas que saíram', r ? nf(r.saiu) + ' na rua · ' + nf(r.completas) + ' encerradas' : 'Sem leitura.', '', '') + '</div>' +
      graficos([grafico('Situação dos pacotes que saíram hoje', r, function () { return V().donut([{ l: 'Entregues', v: r.ent, c: '#34d399' }, { l: 'Na rua', v: r.rua, c: '#38bdf8' }, { l: 'Voltaram', v: r.ins, c: '#fb7185' }, { l: 'Outra situação', v: r.out, c: '#64748b' }], 'pacotes'); }),
        grafico('Rotas de hoje', r, function () { return V().donut([{ l: 'Na rua', v: r.saiu, c: '#38bdf8' }, { l: 'Encerradas', v: r.completas, c: '#34d399' }], 'rotas'); })]) +
      nota('Só rotas do LM Campo Grande que já saíram. Atualiza de hora em hora.');
  }
  function telaRemovidos() {
    var R = S.rem, Q = S.pendRem, rm = (Q ? Q.mot : R && R.motivos) || {}, l = maior(rm).filter(function (k) { return rm[k] && REM[k]; });
    return '<div class="ip-g">' + C.pendRem() + C.removidos() + l.map(function (k) { return cartao(rm[k], REM[k][0], Q ? 'De qualquer dia, ainda no hub.' : 'Motivo da remoção no histórico do SPX.', '', ab((Q ? 'prem_' : 'rem_') + k), k === 'naocoube' || k === 'endereco' || k === 'etiqueta' ? 'warn' : k === 'faltante' || k === 'avaria' ? 'bad' : ''); }).join('') + '</div>' +
      graficos([grafico('Por que saíram da rota', l.length, function () { return barras(l.map(function (k) { return [REM[k][0], rm[k], REM[k][1], '']; })); })]);
  }
  /* o que a varredura (20:00 ou pelo botão) achou no hub. Continua aqui até sair ou ser resolvido, com ou sem operação */
  function telaPendentes() {
    var P = S.pend, L = P && P.listas || {}, de = P && P.desde || {}, ds = Object.keys(de).sort(), hj = dia(Date.now()), c = P && P.cid || {}, mb = maior(c).filter(function (k) { return /^MB/.test(k); });
    var fx = [['Hoje', 0, 0, '#34d399'], ['1 dia', 1, 1, '#fbbf24'], ['2 a 3 dias', 2, 3, '#f59e0b'], ['4 a 7 dias', 4, 7, '#fb7185'], ['8 ou mais', 8, 9999, '#ef4444']].map(function (f) { return { l: f[0], c: f[3], v: ds.reduce(function (t, d) { var n = Math.max(0, Math.round((Date.parse(hj) - Date.parse(d)) / D)); return t + (n >= f[1] && n <= f[2] ? de[d] : 0); }, 0) }; });
    var velha = P && Date.now() - Date.parse(P.at) > 36 * 3600000;
    return varrLinha() + (velha ? aviso('A última varredura foi ' + quando(P.at) + '. Ela roda sozinha todo dia às 20:00, com o PC do LM ligado e o SPX aberto. O botão acima pede uma na hora.') : '') + (P ? '<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">Varredura do hub inteiro, terminada <b>' + quando(P.at) + '</b>.' + (P.seguem != null ? ' Desde a anterior: ' + nf(P.novos) + ' entraram, ' + nf(P.sairam) + ' saíram ou foram resolvidos e ' + nf(P.seguem) + ' continuam.' : '') + '</div>' : '') +
      '<div class="ip-g">' + cartao(P && P.total, 'Pendentes no hub', 'Tudo o que ainda não saiu, de qualquer dia. Cada pacote conta uma vez.', '', '', 'warn') + cartao(P && P.sit.h, 'Recebidos e sem rota', 'Estão no hub e fora de qualquer rota ou TO.', 'Roteirizar, do mais antigo para o mais novo.', '', 'warn') + cartao(P && P.sit.r, 'Já em rota e ainda no hub', 'Inclui as rotas já montadas para o próximo dia.', '', '') + cartao(P ? L.velhos : null, 'No hub desde outro dia', 'Já deveriam ter saído.', 'Começar pelo mais antigo.', ab('pVelho'), 'bad') + C.naoRecebido() +
      cartao(P && L.naoBip != null ? L.naoBip : null, 'Sem bipe na última contagem', P && P.cont ? 'O SPX diz que estão no hub, mas a contagem de ' + dm(P.cont.dia) + ' não bipou.' + (P.depois ? ' Fora ' + nf(P.depois) + ' que chegaram depois dela.' : '') : 'Sem leitura.', 'Procurar no piso e bipar.', ab('pNao'), 'bad') + C.xpt() +
      cartao(P ? L.mobile : null, 'Mobile Hub no piso', mb.length ? 'De todos os dias: ' + mb.map(function (k) { return destino(k).slice(11) + ' ' + nf(c[k]); }).join(' · ') + '.' : 'Nenhum agora.', '', ab('pMob'), 'warn') + C.endereco() + C.pendRem() + '</div>' + esperaSair() +
      graficos([grafico('Há quanto tempo estão pendentes', P, function () { return V().bars(fx, '#38bdf8', 'BRs'); }), grafico('Em que situação estão', P, function () { var t = P.sit; return V().donut([{ l: 'Sem rota', v: t.h || 0, c: '#fbbf24' }, { l: 'Em rota, ainda no hub', v: t.r || 0, c: '#38bdf8' }, { l: 'Em TO que não saiu', v: t.t || 0, c: '#a78bfa' }, { l: 'Voltaram, não recebidos', v: t.v || 0, c: '#fb7185' }, { l: 'Devolução iniciada', v: t.d || 0, c: '#94a3b8' }], 'pacotes'); })]) +
      nota('O pacote fica aqui até sair ou ser resolvido, com ou sem operação no dia. O dia conta desde a primeira vez que o G.ia viu o pacote no hub: bipar de novo não zera. Um BR pode estar em mais de um cartão, então não some os números.');
  }
  function telaContagens() {
    var c = S.piso ? S.piso.contagens : [], ult = c[0], u = c.filter(bipadas)[0] || ult, l = S.lista, ops = l && l.ops || {}, ant = u ? c.slice(c.indexOf(u) + 1).filter(function (t) { return t.dia < u.dia && bipadas(t); })[0] : null, dif = u && u.pct != null && ant ? u.pct - ant.pct : null;
    var fim = c.filter(function (t) { return t.st === 5 && t.pct != null; }).slice(0, 10).reverse(), tab = c.slice(0, 10).map(function (t) { return '<tr><td><b>' + dm(t.dia) + '</b> ' + hora(t.ini) + '</td><td>' + (t.st === 5 ? pc(t.pct) : 'em andamento') + '</td><td>' + nf(t.esp) + '</td><td>' + nf(t.lid) + '</td><td>' + nf(t.falta) + '</td><td>' + nf(t.exc) + '</td></tr>'; }).join('');
    return '<div class="ip-g">' + cartao(u ? (u.st === 5 ? pc(u.pct) : 'Em andamento') : null, 'Contagem do piso', u ? 'Do esperado bipado, ' + dm(u.dia) + ' às ' + hora(u.ini) + '.' + (dif != null && u.st === 5 ? ' ' + (dif >= 0 ? '+' : '−') + Math.abs(dif).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' pontos contra ' + dm(ant.dia) + '.' : '') + (ult !== u ? ' A das ' + hora(ult.ini) + (ult.st === 5 ? ' parou em ' + pc(ult.pct) + '.' : ' está em andamento.') : '') : 'Sem leitura.', '', '', u && u.pct >= 90 ? 'ok' : 'warn') +
      cartao(u ? u.lid : null, 'Bipados na contagem', u ? 'Esperados: ' + nf(u.esp) + '.' : 'Sem leitura.', '', '') + cartao(u ? u.falta : null, 'Faltaram bipar', u ? 'Inclui o que já saiu para rota. Não é perda.' : 'Sem leitura.', '', '', 'warn') +
      cartao(doPiso('semBipe'), 'Recebidos e sem bipe na contagem', 'Seguem como "recebido no hub", mas ninguém bipou.' + (l && l.semBipeRep ? ' ' + nf(l.semBipeRep) + ' já faltavam numa contagem anterior.' : ''), 'Procurar no piso e bipar.', ab('semBipe'), 'warn') + '</div>' +
      graficos([grafico('Quanto do piso foi bipado (%)', fim.length, function () { return V().bars(fim.map(function (t) { return { l: dm(t.dia) + ' ' + hora(t.ini).slice(0, 2) + 'h', v: Math.round(t.pct), c: t.pct >= 90 ? '#34d399' : t.pct >= 50 ? '#38bdf8' : '#f59e0b' }; }), '#38bdf8', '% do esperado'); }),
        grafico('Quem bipou na última contagem', maior(ops).length, function () { return barras(maior(ops).slice(0, 8).map(function (k) { return [k, ops[k], '#38bdf8', '']; })); })]) +
      (tab ? '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Contagens anteriores</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Contagem</th><th>% bipado</th><th>Esperado</th><th>Bipado</th><th>Faltaram</th><th>Exceção</th></tr></thead><tbody>' + tab + '</tbody></table></div></div>' : '');
  }
  var TELA = { resumo: resumo, pendentes: telaPendentes, parados: telaAtrasados, tratativas: telaTratativas, levar: telaLevar, voltas: telaVoltas, reversa: telaReversa, emrota: telaRua, removidos: telaRemovidos, contagens: telaContagens, ficou: telaFicou, ficourotas: telaFicouRotas, onhold: telaOnhold, quemtratou: telaQuem };
  /* tamanhos do cartão clicável; cor e vidro vêm do FM. No celular, dois por linha */
  var CSS = '.ip-dd{cursor:pointer;position:relative;margin-bottom:12px;border-color:#fb923c}.ip-dd>b{font-size:34px;color:#fb923c}.ip-dd::after{content:"";position:absolute;right:16px;top:18px;width:7px;height:7px;border:solid var(--text-muted);border-width:1.5px 1.5px 0 0;transform:rotate(45deg)}.ip-dd:hover,.ip-dd:focus-visible{border-color:#fdba74;outline:none}.ip-fo{list-style:none;margin:8px 0 0;padding:0}.ip-fo li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:14px}.ip-fo small{display:block;font-size:12px;color:var(--text-muted)}.ip-pt{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}.ip-pt>div{border-left:3px solid #38bdf8;padding-left:10px}.ip-pt>div+div{border-color:#fbbf24}.ip-dd .ip-pt b{display:block;font-size:26px;line-height:1.2;color:var(--text-main)}.ip-pt strong{display:block;font-size:14px}.ip-pt ul{list-style:none;margin:6px 0 0;padding:0}.ip-pt li{display:flex;justify-content:space-between;gap:8px;max-width:300px;font-size:13px;line-height:1.35;padding:2px 0}.ip-dd .ip-pt li span{margin:0;font-size:13px;line-height:1.35}.ip-pt i{font-style:normal;font-weight:700}.ip-dd .ip-o{display:block;margin-top:8px}.ip-t small{display:block;font-size:12px;color:var(--text-muted);margin-top:2px}.ip-ps{cursor:default}.ip-fa{margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.12)}.ip-fa ul{list-style:none;margin:6px 0 0;padding:0}.ip-fa li{display:flex;justify-content:space-between;gap:12px;padding:7px 0;font-size:14px;line-height:1.35}.ip-fa li[onclick]{cursor:pointer}.ip-fa li span{margin:0;font-size:14px}.ip-fa li[onclick] span{text-decoration:underline;text-underline-offset:3px}.ip-fa i{font-style:normal;font-weight:700}.ip-ps::after{display:none}.ip-ps:hover{border-color:#fb923c}.ip-rl button{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;text-align:left;color:inherit;background:transparent;border:0;border-top:1px solid rgba(255,255,255,.1);padding:10px 2px;cursor:pointer;font:inherit;font-size:14px}.ip-rl button:first-child{border-top:0}.ip-rl small{display:block;font-size:12px;line-height:1.5;color:var(--text-muted)}.ip-rn{font-size:20px}.ip-rn.r{color:#fb7185}.ip-ca{margin-bottom:12px;font-size:13px}.ip-ca ul{margin:6px 0 0;padding-left:18px;line-height:1.6}.ip-t .btn{white-space:nowrap}.ip-g+.fm-gridc2,.ip-g+.it-m,#inv-turno .ip-g{margin-top:12px}.ip-t{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:18px 2px 8px;font-size:14px;min-height:30px}.ip-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(188px,1fr));gap:12px}.ip-k{box-sizing:border-box;display:flex;flex-direction:column;width:100%;min-width:0}.ip-k span{line-height:1.4}.ip-k em{font-style:normal;font-size:12px;line-height:1.4;margin-top:auto;padding-top:8px;color:var(--text-main)}@media (max-width:820px){.ip-g{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ip-k{padding:12px}.fm-kpi.ip-k b{font-size:23px}.ip-k small{overflow-wrap:anywhere}}';

  if (global.document) { var est = global.document.createElement('style'); est.id = 'ip-css'; est.textContent = CSS; global.document.head.appendChild(est); }
  global.GIA_INV_PISO = {
    tem: function (id) { return !!TELA[id]; }, veio: vi,
    mostra: function (id) { if (!S.lido) try { carrega(); } catch (_) { S.busy = false; } return mostra(id); },
    peca: peca, barras: barras, motivo: motivo,
    html: function (id) { try { carrega(); } catch (_) { S.busy = false; } return semLeitura() + TELA[id](); },
    aoMudar: function (f) { redesenha = f; },
    abaLevar: function (a) { S.vAba = a; redesenha(); },
    /* lista de roteirizar: mesma tela cheia, com os BRs do dia escolhido */
    abrePool: function (d, cat, titulo) { ABRE.pool = [titulo, ['@' + d + '/' + cat]]; this.abre('pool'); },
    dona: dona,
    abre: function (g) { if (!ABRE[g] || !podeLista(g)) return; S.ab = { g: g }; S.q = ''; tela(); },
    verBR: function (b, denovo) { var k = global.document.querySelector('#inv-tela .ip-c'); if (!S.ab) S.ab = {}; else if (!S.ab.br && k) S.ab.y = k.scrollTop; verBR(b, denovo); },
    rota: function (at) { var F = ficM(), x = F && F.rotas.filter(function (r) { return r.at === at; })[0]; if (!x) return; ABRE.ficR = ['Rota ' + x.g + ': ' + nf(x.i) + ' planejados, ' + nf(x.i - x.n) + ' subiram', ['fic'], function (a) { return a[4] === at; }]; this.abre('ficR'); },
    maisRotas: function () { S.limR = 999; redesenha(); },
    /* BR como botão em qualquer tela: o toque abre o trajeto, que mostra onde o SPX registrou o pacote por último */
    br: function (b) { b = String(b || ''); return /^[A-Za-z0-9]{6,40}$/.test(b) ? '<button type="button" title="Ver onde está" style="border:0;background:none;padding:6px 0;color:#38bdf8;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer" onclick="GIA_INV_PISO.verBR(\'' + b + '\')">' + b + '</button>' : '<b>' + esc(b) + '</b>'; },
    volta: function () { solta(); if (S.ab) S.ab.br = ''; tela(); },
    fecha: function () { solta(); S.ab = null; tela(); if (global.document.getElementById('gx-tela')) global.document.body.style.overflow = 'hidden'; },
    ir: function (v) { var n = global.document.querySelector('.nav-item[onclick*="' + v + '"]'); if (n) n.click(); },
    mais: function () { if (S.ab) { S.ab.max = (S.ab.max || 100) + 100; tela(); } },
    busca: function (v) { S.q = v; if (S.ab) S.ab.max = 100; clearTimeout(S.t); S.t = setTimeout(tela, 300); },
    copia: function () { if (navigator.clipboard) navigator.clipboard.writeText(S.copia || ''); },
    pedeVarr: pedeVarr,
    state: S, tentativas: tentativas
  };
})(typeof window !== 'undefined' ? window : globalThis);
