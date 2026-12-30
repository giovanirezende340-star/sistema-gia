/* G.ia (LM) — Devolução dos motoristas (pedido do Giovani, 28/12/2026): do que saiu no dia, o que não foi entregue, com quem está e o que o hub já recebeu de volta.
 * Duas sub-abas do Inventário: "devolucao" (cartões e gráficos) e "devolmot" (lista por motorista). O menu é do gia-inventario.js, que só chama GIA_DEVOL.html(sub).
 * Só lê, e só com a tela aberta:
 *   giaDevol/dia/<dia da saída>              { at, ats, lidas, m: { <matrícula>: { n nome, ats, t saiu, e entregue no dia, d entregue em outro dia, r na rua, v marcou que não entregou e o hub não recebeu,
 *                                               h devolvidos no hub, a dos devolvidos, os do auto add (no histórico: 5 volta, 1 recebido pelo OPS e 49 em até 5 s), as dos do auto add, os que saíram na rota, af dos do auto add, os que não saíram porque a rota foi embora sem eles (viraram backlog; a - as - af = a rota ainda não saiu),
 *                                               o dos devolvidos, os que ficaram em on hold, x de dias anteriores ainda com ele, xd dia do mais antigo } } }
 *   giaDevol/br/<dia>/<matrícula>         { at, br: 'BR|situação|código do motivo|hora em segundos|dia da saída,...' } só ao abrir o motorista. Situação: r, v, h, a, as, af, o (os entregues não vão na lista)
 * h, a, as, af e o são opcionais: sem leitura o campo não vem, e o cartão não aparece. Nunca zero no lugar de "não lido". A extensão 1.9.79 não lê o: aí o resto dos devolvidos sai junto, como "on hold ou backlog".
 * No SPX "voltou" é a marca do motorista: não prova onde o pacote está. A tela diz isso e serve para achar pacote, sem nota nem comparação entre motoristas.
 * De pessoa, só nome e matrícula. Nada de contato, nem de cliente. */
(function (global) {
  'use strict';
  if (global.GIA_DEVOL) return;
  var TZ = 'America/Campo_Grande', S = { dia: '', at: 0, d: null, lido: false, erro: '', busy: false, q: '', todos: false, atras: false, max: 60, br: {}, n: 0 };
  var redesenha = function () {}, V = function () { return global.GIA_VIZ; };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var pct = function (a, b) { return b > 0 ? (a / b * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—'; };
  var dia = function (ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); };
  var dm = function (d) { return d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '—'; };
  var hm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var db = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var num = function (v) { v = Number(v); return isFinite(v) && v > 0 ? v : 0; }, pac = function (n) { return nf(n) + (n === 1 ? ' pacote' : ' pacotes'); };
  var msg = function (e) { return /permission/i.test(String(e && (e.code || e.message))) ? 'Seu perfil não tem permissão para esta leitura.' : 'Sem conexão com o banco. Tentando de novo.'; };
  var veio = false; try { veio = global.localStorage.getItem('giaDevolVeio') === '1'; } catch (_) {}

  function carrega() {
    var d = db(), q = S.dia || dia(Date.now()); if (!d || S.busy || Date.now() - S.at < 120000) return;
    var n = ++S.n; S.busy = true;
    d.ref('giaDevol/dia/' + q).once('value').then(function (s) {
      if (n !== S.n) return; var v = s.val(); S.d = v && v.m && v.at ? v : null; S.erro = ''; S.nega = false; S.lido = true; S.at = Date.now(); S.busy = false;
      if (S.d && !veio) { veio = true; try { global.localStorage.setItem('giaDevolVeio', '1'); } catch (_) {} }
      redesenha(); if (V()) V().atualiza('dev');
    }).catch(function (e) { if (n !== S.n) return; S.busy = false; S.lido = true; S.at = Date.now() - 90000; S.erro = msg(e); S.nega = /permiss/i.test(String(e && (e.code || e.message))); if (S.nega) { S.d = null; S.br = {}; } redesenha(); });
  }
  function carregaBR(id) {
    var d = db(), k = (S.dia || dia(Date.now())) + '/' + id, x = S.br[k]; if (x && (x.busy || Date.now() - x.at < 120000)) return x; if (!d) return x;
    x = S.br[k] = { at: Date.now(), busy: true, v: x && x.v };
    d.ref('giaDevol/br/' + k).once('value').then(function (s) { S.br[k] = { at: Date.now(), v: s.val() }; V().atualiza('dev'); }).catch(function (e) { S.br[k] = { at: Date.now() - 100000, erro: msg(e) }; V().atualiza('dev'); });
    return x;
  }

  /* fr = pacotes com saída do dia no SPX que não estavam na rota lida do motorista (visto em 29/12/2026: 8 em 3.955; causa não provada). Entram no que saiu, com aviso, para as partes somarem o total. */
  /* dias sem devolver, contados como o Giovani pediu (29/12/2026): saiu ontem e não voltou = 2 dias */
  function dias(de, ate) { var n = Math.round((Date.parse(ate) - Date.parse(de)) / 864e5); return n > 0 ? n + 1 : 0; }
  var ha = function (n) { return 'há ' + nf(n) + ' dias'; };
  /* contas: a mesma para cartão, lista e detalhe. c = está no nome dele: na rua + marcado e não recebido + de dias anteriores */
  function modelo() {
    if (!S.d) return null;
    var T = { t: 0, e: 0, d: 0, r: 0, v: 0, h: 0, a: 0, as: 0, af: 0, o: 0, x: 0 }, tem = {}, FR = 0, l = Object.keys(S.d.m).map(function (id) {
      var m = S.d.m[id] || {}, y = { id: id, n: String(m.n || '').slice(0, 50) || 'Sem nome no SPX', ats: num(m.ats), xd: m.xd || '' };
      Object.keys(T).forEach(function (k) { if (m[k] != null) tem[k] = 1; y[k] = num(m[k]); T[k] += y[k]; }); y.fr = Math.max(0, y.e + y.d + y.r + y.v + y.h - y.t); y.t += y.fr; T.t += y.fr; FR += y.fr; y.b = Math.max(0, y.h - y.a - y.o); y.aw = Math.max(0, y.a - y.as - y.af); y.c = y.r + y.v + y.x; return y;
    });
    l.sort(function (a, b) { return b.c - a.c || (a.n < b.n ? -1 : 1); });
    T.fr = FR; T.b = Math.max(0, T.h - T.a - T.o); T.aw = Math.max(0, T.a - T.as - T.af); T.nao = Math.max(0, T.t - T.e); T.fora = Math.max(0, T.nao - T.d - T.r - T.v - T.h); T.c = T.r + T.v + T.x; T.com = l.filter(function (y) { return y.c; }).length;
    return { l: l, T: T, tem: tem, at: Date.parse(S.d.at) || Number(S.d.at) || 0, ats: S.d.ats, lidas: S.d.lidas };
  }

  var aviso = function (t) { return '<div style="padding:10px 12px;border-radius:12px;margin-bottom:12px;background:rgba(245,158,11,.14);color:#fcd34d;font-size:13px;line-height:1.5">' + t + '</div>'; };
  var nota = function (t) { return '<div style="margin-top:10px;font-size:12px;line-height:1.6;color:var(--text-muted)">' + t + '</div>'; };
  var hoje = function () { return !S.dia || S.dia === dia(Date.now()); };
  if (global.document) { var est = global.document.createElement('style'); est.textContent = '.dv-c .ip-pt li{max-width:none}.dv-c .ip-pt li button{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;padding:7px 0;border:0;border-top:1px solid rgba(255,255,255,.08);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}.dv-c .ip-pt li.dv-s{display:block;padding:0 0 0 14px}.dv-c .dv-s ul{margin:0;border-left:2px solid rgba(52,211,153,.5);padding-left:10px}.dv-c .ip-pt li small{display:block;font-size:12px;color:var(--text-muted);text-transform:none;letter-spacing:0}.dv-c .ip-pt li i{font-size:16px}@media (max-width:520px){.dv-c .ip-pt{grid-template-columns:1fr}}'; global.document.head.appendChild(est); }
  function topo(M) {
    var q = S.dia || dia(Date.now()), velha = M && hoje() && Date.now() - M.at > 90 * 60000;
    return '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--text-muted);margin-bottom:10px"><label>Saída do dia <input type="date" class="form-control" style="width:auto;display:inline-block" max="' + dia(Date.now()) + '" value="' + q + '" onchange="GIA_DEVOL.dia(this.value)"></label>' + (M ? '<span>Lido ' + (dia(M.at) === dia(Date.now()) ? '' : 'em ' + dm(dia(M.at)) + ' ') + 'às <b>' + hm(M.at) + '</b>.</span>' : '') + '</div>' +
      (S.erro ? aviso(esc(S.erro)) : '') + (velha ? aviso('Esta leitura já tem mais de uma hora e meia. O número de agora pode ser outro.') : '') + (M && M.lidas < M.ats ? aviso('Lidas ' + nf(M.lidas) + ' de ' + nf(M.ats) + ' rotas até agora. Os números ainda vão subir.') : '');
  }
  var vazio = function () { return S.erro ? '' : !S.lido ? '<div style="padding:12px;color:var(--text-muted)">Carregando a devolução…</div>' : aviso('Sem leitura da devolução ' + (hoje() ? 'de hoje' : 'de ' + dm(S.dia)) + '. Ela vem do PC do LM, com o SPX aberto.'); };

  /* ---------- aba 1: o dia ---------- */
  /* a conta do Giovani: não entregues = devolvidos no hub (auto add + on hold + backlog) + ainda com os motoristas (na rua + falta devolver). Cada número aparece uma vez */
  function conta(M) {
    var T = M.T, tem = M.tem, li = function (id, t, n, sub) { return '<li><button type="button" data-gx="dev:' + id + '"><span>' + t + (sub ? '<small>' + sub + '</small>' : '') + '</span><i>' + nf(n) + '</i></button></li>'; }, det = tem.a, sub = tem.as && tem.af ? '<li class="dv-s"><ul>' + li('!asai', 'Saíram na rota', T.as) + li('!afic', 'Não saíram a tempo, viraram backlog', T.af) + (T.aw ? li('!aesp', 'A rota ainda não saiu', T.aw) : '') + '</ul></li>' : '';
    var hub = tem.h ? '<div><strong>Devolvidos no hub</strong><b>' + nf(T.h) + '</b><ul>' + (det ? li('!auto', 'Atribuídos a uma rota no auto add', T.a) + sub + (tem.o ? li('!hold', 'Ficaram em on hold', T.o) : '') + li('!bkl', tem.o ? 'Sem rota, ficaram como backlog' : 'Sem rota, em on hold ou backlog', T.b) : li('!rec', 'Recebidos de volta', T.h)) + '</ul></div>' : '<div><strong>Devolvidos no hub</strong><b>—</b><ul><li>Ainda sem leitura.</li></ul></div>';
    var com = '<div><strong>Ainda com os motoristas</strong><b>' + nf(T.r + T.v) + '</b><ul>' + li('!vol', 'Falta devolver no hub', T.v, 'O motorista marcou que não entregou.') + li('!rua', 'Ainda na rua', T.r, 'Sem marca de entrega nem de volta.') + '</ul></div>';
    var fora = [T.d ? nf(T.d) + ' foram entregues em outro dia' : '', T.fora ? nf(T.fora) + ' estão em outra situação no SPX' : ''].filter(Boolean).join(' e ');
    return '<div class="fm-kpi ip-dd ip-ps dv-c"><small>Não entregues no dia</small><b>' + nf(T.nao) + '</b><span>' + pct(T.nao, T.t) + ' do que saiu.' + (T.fr ? ' ' + (T.fr === 1 ? 'Conta 1 que não estava' : 'Conta ' + nf(T.fr) + ' que não estavam') + ' na rota lida do motorista.' : '') + (fora ? ' Fora das duas partes abaixo: ' + fora + '.' : '') + '</span><div class="ip-pt">' + hub + com + '</div></div>';
  }
  function resumo(M) {
    var T = M.T, C = V().cartao, tem = M.tem, h = [];
    h.push(C('dev:!saiu', 'Saíram para entrega', nf(T.t), nf(M.l.filter(function (y) { return y.t; }).length) + ' motoristas.'));
    h.push(C('dev:!ent', 'Entregues ao cliente no dia', nf(T.e), pct(T.e, T.t) + ' do que saiu.', 'ok'));
    if (tem.x) h.push(C('dev:!ant', 'De dias anteriores', nf(T.x), 'Saíram antes e o hub não recebeu de volta. Fora da conta deste dia.', T.x ? 'bad' : ''));
    var g = [V().rosca('Onde está o que não foi entregue', [{ l: 'Falta devolver no hub', v: T.v, c: '#fb7185' }, { l: 'Ainda na rua', v: T.r, c: '#38bdf8' }, { l: 'Auto add', v: tem.h && tem.a ? T.a : null, c: '#34d399' }, { l: 'On hold', v: tem.h && tem.a && tem.o ? T.o : null, c: '#fbbf24' }, { l: tem.o ? 'Backlog' : 'On hold ou backlog', v: tem.h && tem.a ? T.b : null, c: '#a78bfa' }, { l: 'Devolvidos no hub', v: tem.h && !tem.a ? T.h : null, c: '#34d399' }, { l: 'Outra situação', v: T.d + T.fora, c: '#64748b' }], 'não entregues'),
      V().deitadas('Quem tem mais pacotes agora', M.l.filter(function (y) { return y.c; }).slice(0, 8).map(function (y) { return { l: y.n, v: y.c }; }), '#f59e0b')];
    return conta(M) + '<div class="ip-g">' + h.join('') + '</div>' + V().graficos(g) + nota('"Falta devolver" é a marca do motorista no SPX, sem o recebimento do hub. Não prova que o pacote está com ele: pode já estar no hub, esperando o bipe.');
  }
  /* ---------- aba 2: um por um ---------- */
  function linha(y, h) {
    var p = [y.r ? nf(y.r) + ' na rua' : '', y.v ? 'falta devolver ' + nf(y.v) : '', y.x ? nf(y.x) + ' de dias anteriores' + (dias(y.xd, S.dia || dia(Date.now())) ? ', o mais antigo ' + ha(dias(y.xd, S.dia || dia(Date.now()))) : '') : ''].filter(Boolean).join(' · ');
    return '<button type="button" data-gx="dev:' + esc(y.id) + '"><span><b>' + esc(y.n) + '</b> <small style="display:inline">' + esc(y.id) + '</small><small>Saiu com ' + nf(y.t) + ', entregou ' + nf(y.e) + ' no dia' + (h ? ' e devolveu ' + nf(y.h) : '') + '.' + (p ? ' ' + p.charAt(0).toUpperCase() + p.slice(1) + '.' : ' Nada pendente.') + '</small></span><b class="ip-rn">' + nf(S.atras ? y.x : y.c) + '</b></button>';
  }
  function lista(M) {
    var q = S.q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(), base = S.atras ? M.l.filter(function (y) { return y.x; }).sort(function (a, b) { return b.x - a.x || (a.n < b.n ? -1 : 1); }) : M.l, l = base.filter(function (y) { return q ? (y.n.normalize('NFD').replace(/[\u0300-\u036f]/g, '') + ' ' + y.id).toLowerCase().indexOf(q) >= 0 : S.atras || S.todos || y.c; });
    return '<div class="fm-glass"><div class="fm-gt" style="font-size:15px">' + (S.atras ? nf(base.length) + ' motoristas com ' + pac(M.T.x) + ' de dias anteriores' : nf(M.T.com) + ' motoristas com ' + pac(M.T.c)) + '</div><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:8px 0"><input id="inv-dev-q" class="form-control" style="max-width:280px" placeholder="Nome ou matrícula" value="' + esc(S.q) + '" oninput="GIA_DEVOL.busca(this.value)"><label style="font-size:13px"><input type="checkbox" ' + (S.todos ? 'checked ' : '') + 'onchange="GIA_DEVOL.todos(this.checked)"> Mostrar também quem não tem pacote</label>' + (M.T.x ? '<label style="font-size:13px"><input type="checkbox" ' + (S.atras ? 'checked ' : '') + 'onchange="GIA_DEVOL.atrasados(this.checked)"> Só quem passou do dia</label>' : '') + '</div>' +
      '<div class="ip-rl">' + (l.slice(0, S.max).map(function (y) { return linha(y, M.tem.h); }).join('') || '<p style="font-size:13px;color:var(--text-muted)">Nenhum motorista encontrado.</p>') + '</div>' + (l.length > S.max ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_DEVOL.mais()">Mostrar mais ' + nf(Math.min(60, l.length - S.max)) + '</button>' : '') + '</div>' +
      nota('Toque no motorista para ver os BRs. O número é o que o SPX mostra no nome do motorista agora; o pacote pode já estar no hub, esperando o bipe.');
  }

  /* ---------- detalhe ao toque ---------- */
  var CART = { '!saiu': ['Saíram para entrega', 't'], '!ent': ['Entregues ao cliente no dia', 'e'], '!rua': ['Ainda na rua', 'r'], '!vol': ['Falta devolver no hub', 'v'], '!rec': ['Devolvidos no hub', 'h'], '!auto': ['Devolvidos que entraram no auto add', 'a'], '!asai': ['Auto add que saiu na rota', 'as'], '!afic': ['Auto add que não saiu a tempo', 'af'], '!aesp': ['Auto add com a rota ainda no hub', 'aw'], '!hold': ['Devolvidos que ficaram em on hold', 'o'], '!bkl': ['Devolvidos sem rota', 'b'], '!ant': ['De dias anteriores', 'x'] };
  var SIT = [['v', 'Falta devolver no hub'], ['r', 'Ainda na rua'], ['a', 'Devolvidos, em rota pelo auto add'], ['as', 'Auto add que saiu na rota'], ['af', 'Auto add que não saiu a tempo'], ['o', 'Devolvidos, em on hold'], ['h', 'Devolvidos no hub']];
  function detalhe(id) {
    var M = modelo(); if (!M) return null; var hora = 'lido às ' + hm(M.at), ir = function () { global.GIA_INV.sub('devolmot'); }, c = CART[id];
    if (c) {
      var val = function (y) { return y[c[1]]; }, l = M.l.filter(val).sort(function (a, b) { return val(b) - val(a) || (a.n < b.n ? -1 : 1); });
      return { t: c[0], hora: hora, v: nf(M.T[c[1]]), sub: 'pacotes, ' + nf(l.length) + (l.length === 1 ? ' motorista' : ' motoristas'), ir: ir, corpo: '<div class="ip-rl">' + l.slice(0, 100).map(function (y) { return '<button type="button" data-gx="dev:' + esc(y.id) + '"><span><b>' + esc(y.n) + '</b><small>' + esc(y.id) + '</small></span><b class="ip-rn">' + nf(val(y)) + '</b></button>'; }).join('') + '</div>' + (l.length > 100 ? nota('Os 100 com mais pacotes. Todos estão na aba Pacotes por motorista.') : '') };
    }
    var y = M.l.filter(function (z) { return z.id === id; })[0]; if (!y) return null;
    var x = carregaBR(id), brs = x && x.v && x.v.br ? String(x.v.br).split(',').map(function (b) { return b.split('|'); }) : [], h = '<p style="font-size:14px;line-height:1.6">Matrícula ' + esc(y.id) + '. Saiu com ' + pac(y.t) + ' em ' + dm(S.dia || dia(Date.now())) + (y.ats > 1 ? ', em ' + nf(y.ats) + ' rotas' : '') + '. Entregou ' + nf(y.e) + ' no dia' + (y.d ? ' e ' + nf(y.d) + ' em outro dia' : '') + '.' + (M.tem.h ? ' Devolveu ' + nf(y.h) + ' no hub.' : '') + (y.x ? ' Tem ' + nf(y.x) + ' de dias anteriores' + (y.xd ? ', o mais antigo de ' + dm(y.xd) : '') + '.' : '') + '</p>';
    if (x && x.erro) h += aviso(esc(x.erro)); else if (!x || x.busy && !x.v) h += '<p style="color:var(--text-muted)">Carregando os BRs…</p>'; else if (!brs.length) h += y.c ? aviso('A lista de BRs deste motorista ainda não foi lida.') : '';
    var mot = global.GIA_INV_PISO && GIA_INV_PISO.motivo;
    SIT.forEach(function (s) {
      var g = brs.filter(function (b) { return b[1] === s[0]; }).sort(function (a, b) { return (a[4] || '') < (b[4] || '') ? -1 : 1; }); if (!g.length) return;
      h += '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + s[1] + ': ' + nf(g.length) + '</div><div class="gx-rola" style="overflow:auto"><table class="data-table"><thead><tr><th>BR</th><th>Saiu em</th><th>Marcado às</th><th>Motivo no SPX</th></tr></thead><tbody>' + g.map(function (b) { return '<tr><td><b>' + esc(b[0]) + '</b></td><td>' + dm(b[4]) + '</td><td>' + (num(b[3]) ? hm(b[3] * 1000) : '—') + '</td><td>' + (num(b[2]) && mot ? esc(mot(b[2])[0]) : '—') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
    });
    return { t: y.n, hora: hora, v: nf(y.c), sub: y.c === 1 ? 'pacote com este motorista agora' : 'pacotes com este motorista agora', ir: ir, corpo: h };
  }

  /* ---------- aviso diário (pedido do Giovani, 29/12/2026): quem passou do dia e ainda tem pacote no nome ----------
   * Um cartão só, uma vez por dia em cada aparelho, em qualquer tela. Sai a partir do meio-dia e só com leitura feita depois disso: a devolução da véspera entra de manhã,
   * e avisar antes citaria quem ainda está devolvendo. Lê primeiro só a hora da leitura (poucos bytes) e o dia inteiro uma vez. */
  var AV_HORA = 12, avDia = '', avBusy = false, doc = global.document;
  var horaDe = function (ms) { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms))); };
  function avVisto() { try { return global.localStorage.getItem('giaDevolAviso') || ''; } catch (_) { return avDia; } }
  function avPode() { var F = global.GIA_FM, c = global.GIA_CENTRAL; return !!(F && F.podeVer && F.podeVer('view-inventario/devolmot')) && !(c && c.outroHub && c.outroHub()); }
  function avTira() { var b = doc.getElementById('dv-aviso'); if (b) b.remove(); }
  function avisa() {
    var q = dia(Date.now()), d = db(), cx = doc.getElementById('dv-aviso');
    if (cx && (cx.__dia !== q || !avPode())) avTira();
    if (!d || avBusy || avDia === q || avVisto() === q || horaDe(Date.now()) < AV_HORA || !avPode()) return;
    avBusy = true;
    d.ref('giaDevol/dia/' + q + '/at').once('value').then(function (s) {
      var at = Date.parse(s.val()) || 0; if (!at || dia(at) !== q || horaDe(at) < AV_HORA) return null;
      return d.ref('giaDevol/dia/' + q + '/m').once('value').then(function (r) { avDia = q; avMostra(q, at, r.val() || {}); });
    }).catch(function (e) { if (/permiss/i.test(String(e && (e.code || e.message)))) avDia = q; }).then(function () { avBusy = false; });
  }
  function avMostra(q, at, m) {
    var l = Object.keys(m).map(function (id) { var y = m[id] || {}; return { id: id, n: String(y.n || '').slice(0, 50) || 'Matrícula ' + id, x: num(y.x), d: dias(y.xd, q) }; }).filter(function (y) { return y.x; }).sort(function (a, b) { return b.x - a.x || b.d - a.d; });
    if (!l.length || !avPode()) return;
    var pai = doc.getElementById('aud-avisos'), cabe = global.innerWidth < 820 ? 3 : 5, box; avTira();
    if (!pai) { pai = doc.createElement('div'); pai.id = 'aud-avisos'; pai.setAttribute('data-gia-no-translate', ''); doc.body.appendChild(pai); }       /* a mesma pilha dos avisos da Auditoria */
    box = doc.createElement('div'); box.id = 'dv-aviso'; box.__dia = q; box.className = 'aud-toast'; box.style.order = '2'; box.setAttribute('role', 'status');
    box.innerHTML = '<b>Pacotes que passaram do dia sem voltar</b><small>' + pac(l.reduce(function (t, y) { return t + y.x; }, 0)) + ' no nome de ' + nf(l.length) + (l.length === 1 ? ' motorista' : ' motoristas') + ', lido às ' + hm(at) + '. No SPX, o hub ainda não recebeu de volta.</small>' +
      l.slice(0, cabe).map(function (y) { return '<div style="padding:6px 0;border-top:1px solid rgba(255,255,255,.12)"><strong>' + esc(y.n) + '</strong> · <strong>' + pac(y.x) + '</strong>' + (y.d ? '<small>' + (y.x === 1 ? 'Sem devolver ' : 'O mais antigo, sem devolver ') + ha(y.d) + '</small>' : '') + '</div>'; }).join('') +
      (l.length > cabe ? '<div>e mais ' + nf(l.length - cabe) + (l.length - cabe === 1 ? ' motorista' : ' motoristas') + '</div>' : '') + '<p><button type="button" class="btn btn-primary btn-sm" onclick="GIA_DEVOL.verAviso()">Ver todos</button><button type="button" class="btn btn-secondary btn-sm" onclick="GIA_DEVOL.okAviso()">Entendi</button></p>';
    pai.appendChild(box);
  }
  function okAviso() { avDia = dia(Date.now()); try { global.localStorage.setItem('giaDevolAviso', avDia); } catch (_) {} avTira(); }
  if (doc) { setTimeout(avisa, 15000); setInterval(avisa, 10 * 60000); }

  global.GIA_DEVOL = {
    avisa: avisa, okAviso: okAviso,
    verAviso: function () { okAviso(); S.atras = true; S.q = ''; S.max = 60; if (S.dia) this.dia(dia(Date.now())); global.openView('view-inventario', 'Inventário', doc.querySelector('[data-inv-nav]')); global.GIA_INV.sub('devolmot'); },
    atrasados: function (v) { S.atras = !!v; S.max = 60; redesenha(); },
    tem: function (id) { return id === 'devolucao' || id === 'devolmot'; },
    /* a aba só aparece depois da primeira leitura válida */
    mostra: function () { if (!S.lido) carrega(); return veio && !S.nega; }, /* sem permissão no banco, as abas somem em vez de mostrar erro */
    aoMudar: function (f) { redesenha = f; },
    html: function (id) { carrega(); if (V() && !S.reg) { S.reg = 1; V().registra('dev', detalhe); } var M = modelo(); return topo(M) + (!M ? vazio() : id === 'devolmot' ? lista(M) : resumo(M)); },
    dia: function (v) { if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) return; S.dia = v === dia(Date.now()) ? '' : v; S.d = null; S.lido = false; S.busy = false; S.at = 0; S.n++; S.max = 60; redesenha(); },
    busca: function (v) { S.q = v; S.max = 60; clearTimeout(S.tq); S.tq = setTimeout(function () { redesenha(); }, 300); },
    todos: function (v) { S.todos = !!v; redesenha(); }, mais: function () { S.max += 60; redesenha(); },
    modelo: modelo, state: S
  };
})(typeof window !== 'undefined' ? window : globalThis);
