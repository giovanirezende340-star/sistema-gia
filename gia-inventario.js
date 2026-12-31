/* G.ia (LM) — aba "Inventário" (somente leitura do que a extensão grava).
 * As telas do analista (o que está errado, parados, tratativas, reversa, STF, em rota) ficam em gia-inv-piso.js; aqui ficam o menu e as leituras de pool, mês e viagens.
 * É o módulo Inventário: um botão só no menu. Tela de outro arquivo que faz parte dele entra em ENCAIXES: o código e o dado continuam lá, aqui só se abre a tela no lugar da sub-aba.
 * Regras: BRs únicos como número principal (ocorrências à parte); sem dado ≠ zero; uma sub-aba nunca soma outra; horário de Campo Grande. */
(function (global) {
  'use strict';
  if (global.GIA_INV) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var COR = { atraso: '#f59e0b', avaria: '#ef4444', sumido: '#a855f7', bipe: '#3b82f6', retido: '#64748b', outroHub: '#06b6d4', ok: '#22c55e' };
  var S = { ym: '', dia: '', inv: {}, sub: 'resumo', rec: {}, recAt: 0, miss: {}, missAt: 0, missBusy: false, unsubs: [], bound: '', pool: {}, poolAt: 0, poolBusy: false };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var cgDate = function (ms) { var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; }); return p.year + '-' + p.month + '-' + p.day; };
  var hm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var nf = function (n) { return n == null ? '—' : Number(n).toLocaleString('pt-BR'); };
  var daysOf = function (ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), a = []; for (var i = 1; i <= n; i++) a.push(ym + '-' + String(i).padStart(2, '0')); return a; };
  var prevYm = function (ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var ymLabel = function (ym) { return MESES[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4); };
  var nowYm = function () { return cgDate(Date.now()).slice(0, 7); };

  /* ---------- sub-abas ---------- */
  /* 1º grupo: Analista de Inventário (gia-inv-piso.js). Os outros são as leituras que já existiam, no mesmo lugar do código. */
  var GRUPOS = [
    ['Robô analista', [['robo', 'O que fazer'], ['robodia', 'Operação do dia'], ['robofecha', 'Passagem de turno'], ['robospx', 'SPX x G.ia'], ['roborep', 'O que se repete'], ['roboplan', 'Planilhas']]], /* gia-robo.js, gia-robo-dia.js e gia-robo-planilha.js */
    ['Analista', [['resumo', 'Visão do inventário'], ['parados', 'Pacotes atrasados'], ['ficou', 'Ficaram das rotas'], ['ficourotas', 'Rotas a menos'], ['pendentes', 'Pendentes no piso'], ['tratativas', 'Tratativas'], ['onhold', 'On hold'], ['quemtratou', 'Quem tratou'], ['reversa', 'Reversa e STF'], ['emrota', 'Em rota'], ['levar', 'Auto add e mesas'], ['voltas', 'Voltaram da rota'], ['devolucao', 'Devolução dos motoristas'], ['devolmot', 'Pacotes por motorista'], ['removidos', 'Removidos da rota'], ['contagens', 'Contagens do piso'], ['turno', 'Reporte de turno']]],
    ['Backlog e roteirização', [['backlog', 'Backlog por AT'], ['atrasados', 'Coleta antiga'], ['retidos', 'Não recebidos'], ['off', 'OFF (comercial)'], ['outrohub', 'Outro hub'], ['endereco', 'Endereço sem tipo']]],
    ['Mês e viagens', [['visao', 'Visão do mês'], ['missort', 'Missort'], ['devxpt', 'Devoluções XPT'], ['fmlm', 'FM/LM']]],
    ['Falta captar', [['semfonte', 'Ainda sem leitura']]] /* não vai para o menu enquanto não houver leitura (ver visivel) */
  ];
  /* telas de outros arquivos que moram neste módulo: [sub-aba, nome, tela, botão próprio no menu]. Sem o arquivo publicado, a sub-aba não aparece.
   * Quem não vê o módulo mas tem acesso à tela avulsa continua com o botão próprio dela. */
  var ENCAIXES = [['erros', 'Sorting e etiqueta', 'view-erros', '[data-err-nav]']];
  /* nomes antigos que hoje moram dentro das telas novas: um atalho antigo continua abrindo no lugar certo */
  var MUDOU = { fila: 'parados', stf: 'reversa', bipe: 'contagens', sweeper: 'contagens', avarias: 'tratativas', trat: 'tratativas', lost: 'tratativas', liquidez: 'reversa', retorno: 'voltas', reemb: 'semfonte', dupl: 'semfonte', descarte: 'semfonte', espera: 'voltas', coube: 'removidos', autoadd: 'semfonte' };
  var SEMFONTE = [['reemb', 'Reembalados'], ['dupl', 'Duplicados'], ['descarte', 'Descarte'], ['autoadd', 'Auto-add']];
  var FONTE = {
    atrasados: ['F2 Rastreio de pedidos + F4 Detalhes de ocorrências', 'Pedidos › Rastreio de pedidos (#/orderTracking), Station Atual = LM Campo Grande'],
    backlog: ['F5 Parcel Sweeper Report + F9 bipes vermelhos', 'Parcel Sweeper › Report (#/parcelSweeperManagement/parcelSweeperReport)'],
    bipe: ['F2 Rastreio + F3 Detalhe do pedido', 'Detalhe do pedido (#/orderDetail/<BR>/order_info)'],
    sweeper: ['F6 Parcel Sweeper + F5 Report', 'Parcel Sweeper (#/parcelSweeperManagement/parcelSweeper)'],
    avarias: ['F1 Pedido de Exceção + F2 + F3', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    reemb: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    dupl: ['F1 Pedido de Exceção + F9 bipe repetido', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    trat: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    retidos: ['F1 + F2', 'Pedido de Exceção e Rastreio de pedidos'],
    outrohub: ['F2 Rastreio + F1', 'Rastreio de pedidos (Estação destino ≠ Campo Grande)'],
    reversa: ['F2 Rastreio + F1', 'Rastreio de pedidos (canal SPX Reverse Logistics)'],
    liquidez: ['F2 + F1', 'Rastreio de pedidos e Pedido de Exceção'],
    descarte: ['F1 + F2', 'Pedido de Exceção e Rastreio de pedidos'],
    lost: ['F2 + F1', 'Rastreio de pedidos (status Lost) e Pedido de Exceção'],
    endereco: ['F1 + F2 + F4', 'Pedido de Exceção, Rastreio e Detalhes de ocorrências (#/exceptionOnholdList)'],
    espera: ['F4 Detalhes de ocorrências', 'Tratativa de exceção › Detalhes de ocorrências (#/exceptionOnholdList)'],
    coube: ['F1 Pedido de Exceção', 'Tratativa de exceção › Pedido de Exceção (#/exceptionOrder)'],
    retorno: ['Delivery V3.0 (lista de ATs, detalhe da AT) + histórico do BR', 'Painel › Entrega/Devolução › Delivery(V3.0) (#/driverOverview/delivery/v3)'],
    autoadd: ['F3 Detalhe do pedido + F9 captura do recebimento', 'Detalhe do pedido (operador "Polygon Auto Add") e bipes verdes do recebimento']
  };
  var EXPLICA = {
    robo: 'O robô lê a última varredura, junta a causa provável e cobra até sair. No SPX, quem faz é a pessoa.', robospx: 'O que está diferente entre os dois e por quê. Sem prova, ele diz que não sabe.', roboplan: 'Excel e Google Sheets: filtrar, comparar, calcular e automatizar.', robofecha: 'Resumo das 09:00 e da troca de turno, pronto para mandar.', robodia: 'Do começo ao fim: onde a operação está, o que parou e se a leitura é confiável.', roborep: 'O que volta a acontecer nos últimos 7 dias.',
    backlog: 'Pacotes de backlog que entraram nas ATs de hoje, contados pelo romaneio.',
    erros: 'Bipe o BR e toque no motivo: sorting, etiqueta ou XPT.',
    resumo: 'O que ficou no hub, o que ficou das rotas e o que foi produzido. Toque num cartão para abrir.',
    parados: 'Todo o backlog do piso, do mais antigo para o mais novo, e o que aconteceu com ele.',
    ficou: 'O que estava planejado nas rotas e não subiu, e por quê.',
    onhold: 'Pacotes em on hold no SPX, por motivo.',
    quemtratou: 'O que cada pessoa fez na área de tratativas no dia.',
    ficourotas: 'Da rota que mais deixou pacote para a que menos deixou. Toque numa rota para ver os BRs.',
    tratativas: 'Tudo o que está aberto no SPX, avaria, entregue mas no piso, perdido achado e pacote no lugar errado.',
    pendentes: 'Tudo o que ficou no hub e desde que dia. Só sai daqui quando sai do hub ou é resolvido.',
    devolucao: 'Do que saiu no dia, o que não foi entregue e se o hub já recebeu de volta.',
    devolmot: 'Quantos pacotes estão no nome de cada motorista e se ele entregou no dia.',
    levar: 'Para quem leva os pacotes: a rota de cada um e a mesa que está conferindo.',
    voltas: 'Quem voltou da rota, hoje e nos outros dias, e o motivo de cada volta.',
    removidos: 'O que foi tirado das rotas e ainda está no hub, e por quê.',
    contagens: 'Quanto do piso foi bipado em cada contagem e quem bipou.',
    reversa: 'O que volta para o SoC, para o vendedor ou vai para liquidação, e os confiscados pela Receita Federal.',
    emrota: 'O que saiu hoje, o que foi entregue e o que voltou.',
    turno: 'Números do SPX, respostas do responsável e troca de turno. Gera a imagem para o grupo.',
    semfonte: 'O que ainda falta o SPX entregar ao G.ia.',
    visao: 'Resumo do mês corrente (dia 1 até hoje), só LM 5838. Cada cartão conta o seu próprio número; nada é somado entre si.',
    devxpt: 'Viagens que os XPTs do interior mandam de volta ao hub (TOs/sacas com pacotes não entregues). Nível viagem; detalhe por TO/BR aguardando captura.',
    fmlm: 'Transferência interna: pacotes que o FM recebe dos vendedores e manda ao LM. É recebimento normal, não devolução.',
    missort: 'Pacotes que a conferência marcou como incorretos (rota errada), BRs únicos. Vem da auditoria do SPX, lida pela extensão.'
  };

  /* ---------- Firebase ---------- */
  function bind() {
    var d = fbdb(); if (!d) return; var ym = S.ym || nowYm(); if (S.bound === ym) return;
    S.unsubs.forEach(function (u) { try { u(); } catch (_) {} }); S.unsubs = []; S.rec = {}; S.bound = ym;
    [ym, prevYm(ym)].forEach(function (m) { var r = d.ref('giaFm/invResumo/' + m), h = r.on('value', function (sn) { S.rec[m] = sn.val() || {}; S.recAt = Date.now(); render(); }, function () {}); S.unsubs.push(function () { r.off('value', h); }); });
    var ri = d.ref('giaFm/invViagens/' + ym), hi = ri.on('value', function (sn) { S.inv[ym] = sn.val() || {}; render(); }, function () {}); S.unsubs.push(function () { ri.off('value', hi); });
    S.miss = {}; S.missAt = 0;
  }
  function loadMiss(ym) {
    var d = fbdb(); if (!d || S.missBusy || Date.now() - S.missAt < 300000) return; S.missBusy = true;
    var hoje = cgDate(Date.now()), dias = daysOf(ym).filter(function (x) { return x <= hoje; }), out = {}, n = 0;
    dias.forEach(function (dia) { d.ref('giaFm/incorretos/' + dia).once('value').then(function (sn) { out[dia] = sn.val() || null; }).catch(function () { out[dia] = null; }).then(function () { if (++n === dias.length) { S.miss = out; S.missAt = Date.now(); S.missBusy = false; render(); } }); });
  }
  /* ---------- Pool do SPX (Roteirizar › Pedidos para roteirizar): contagens por filtro gravadas pela extensão em giaFm/lmPool/<dia>/<pc> ---------- */
  function loadPool(ym) {
    var d = fbdb(); if (!d || S.poolBusy || Date.now() - S.poolAt < 120000) return; S.poolBusy = true;
    var hoje = cgDate(Date.now()), dias = daysOf(ym).filter(function (x) { return x <= hoje; }), out = {}, n = 0;
    var newest = function (o) { var b = null; Object.keys(o || {}).forEach(function (pc) { var v = o[pc]; if (v && (!b || Date.parse(v.at || 0) > Date.parse(b.at || 0))) b = v; }); return b; };
    d.ref('giaFm/lmPoolEstado/' + hoje).once('value').then(function (sn) { S.poolEst = newest(sn.val()); }).catch(function () {});
    d.ref('giaFm/lmApiEstado/' + hoje).once('value').then(function (sn) { S.apiEst = newest(sn.val()); render(); }).catch(function () {});
    dias.forEach(function (dia) { d.ref('giaFm/lmPool/' + dia).once('value').then(function (sn) { var devs = sn.val() || null, best = null; if (devs) Object.keys(devs).forEach(function (pc) { var v = devs[pc]; if (v && (!best || Date.parse(v.at || 0) > Date.parse(best.at || 0))) best = v; }); out[dia] = best; }).catch(function () { out[dia] = null; }).then(function () { if (++n === dias.length) { S.pool = out; S.poolAt = Date.now(); S.poolBusy = false; render(); } }); });
  }
  var somaK = function (o, re) { var t = 0; Object.keys(o || {}).forEach(function (k) { if (re.test(k)) t += Number(o[k]) || 0; }); return t; };
  var CAT = {
    backlog: { t: 'Backlog na pool (esperando roteirizar)', f: function (p) { return p.total; } },
    atrasados: { t: 'Atrasados (coleta antes de hoje)', f: function (p) { return p.atrasados != null ? p.atrasados : null; }, br: 'atrasados' },
    retidos: { t: 'Não recebidos no hub (status ≠ LMHub_Received)', f: function (p) { if (!p.status) return null; var t = 0; Object.keys(p.status).forEach(function (k) { if (k !== 'LMHub_Received') t += p.status[k] || 0; }); return t; }, br: 'naoRecebido' },
    outrohub: { t: 'De outra estação (XPT / outro hub)', f: function (p) { var t = 0; Object.keys(p.estacao || {}).forEach(function (k) { if (!/^LM Hub_MS_Campo Grande$/i.test(k)) t += p.estacao[k] || 0; }); return t; }, br: 'outrohub' },
    endereco: { t: 'Endereço sem tipo (Unknown)', f: function (p) { return p.endereco ? (p.endereco.Unknown || 0) : null; }, br: 'semEndereco' },
    off: { t: 'OFF, endereço comercial (Office)', f: function (p) { return p.endereco ? (p.endereco.Office || 0) : null; }, br: 'off' }
  };
  function poolDiag() {
    var hm = function (iso) { var t = Date.parse(iso || 0); if (!t) return '—'; var m = Math.round((Date.now() - t) / 60000); return new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' }) + ' (há ' + m + ' min)'; };
    var a = S.apiEst, e = S.poolEst, l = [], vn = function (x) { return String(x || '0').split('.').reduce(function (t, n) { return t * 1000 + (Number(n) || 0); }, 0); }, NOVA = vn('1.9.40');
    if (!a) l.push('<b style="color:#f87171">Extensão LM sem enviar dados hoje</b> — confira se o PC do LM está ligado com o SPX aberto.');
    else { var ver = String(a.ver || '?'); l.push('Extensão no PC do LM: <b>versão ' + esc(ver) + '</b> · última leitura ' + hm(a.at)); if (vn(ver) < NOVA) l.push('<b style="color:#f87171">Essa versão não lê a pool.</b> Instale a 1.9.40 (copie os arquivos por cima da pasta da extensão e recarregue em chrome://extensions).'); }
    if (e) l.push('Pool: ' + (e.ok ? 'lida, ' + (e.lidos != null ? nf(e.lidos) + ' de ' + nf(e.total) + ' BRs' : '') : '<b style="color:#fbbf24">' + esc(e.msg || 'erro') + '</b>') + ' · ' + hm(e.at));
    if (e && e.aprendido) l.push('Filtros aprendidos: ' + esc([].concat(e.aprendido).join(' · ') || 'nenhum ainda'));
    if (e && e.errMsg && e.errMsg.length) l.push('Erros: ' + esc([].concat(e.errMsg).join(' · ')));
    else if (a && vn(a.ver) >= NOVA) l.push('<b style="color:#fbbf24">Pool: 1ª leitura em andamento</b> (leva uns 6 min).');
    return '<div style="font-size:13px;margin-bottom:8px;padding:8px;border-radius:8px;background:rgba(255,255,255,.05);line-height:1.6">' + l.join('<br>') + '</div>';
  }
  /* Backlog pelas ATs do romaneio: linha com LH Trip = BACKLOG. Não usa a pool nem pesquisa no SPX. */
  function backlogAT() {
    var T; try { T = typeof giaDayInput === 'function' ? giaDayInput().turnos : {}; } catch (_) { T = {}; }
    var ats = {}, tot = 0, geral = 0, ondas = {}, q = (S.brq || '').toUpperCase().trim(), visto = new Set();
    ['AM1', 'AM2', 'PM'].forEach(function (id) {
      ((T[id] || {}).pacotes || []).forEach(function (p) {
        var b = String(p.spxTn || '').toUpperCase().replace(/\s/g, ''); if (!b || visto.has(b)) return; visto.add(b);      // BR em duas ondas conta uma vez, na primeira (regra do Giovani, 28/12/2026)
        var k = id + '|' + p.at, a = ats[k] || (ats[k] = { k: k, onda: id, at: p.at, cage: p.cageOriginal, rota: p.rotaNome, n: 0, br: [] }); a.n++; geral++;
        if (/backlog/i.test(p.lhTrip || '')) { a.br.push(p.spxTn); tot++; ondas[id] = (ondas[id] || 0) + 1; }
      });
    });
    if (!geral) return '<div class="fm-glass"><div style="padding:8px"><div style="font-size:18px;font-weight:700;margin-bottom:6px">Backlog por AT</div><div style="color:#fcd34d">Nenhum romaneio carregado hoje. Carregue o romaneio da onda e o backlog aparece sozinho aqui.</div></div></div>';
    var l = Object.keys(ats).map(function (k) { return ats[k]; }).filter(function (a) { return a.br.length && (!q || a.at.toUpperCase().indexOf(q) >= 0 || String(a.cage).toUpperCase().indexOf(q) >= 0 || String(a.rota).toUpperCase().indexOf(q) >= 0 || a.br.some(function (b) { return b.indexOf(q) >= 0; })); }).sort(function (a, b) { return b.br.length - a.br.length; });
    var linhas = l.map(function (a) {
      var ab = S.btAt === a.k || (q.length > 6 && l.length === 1);
      return '<tr style="cursor:pointer" onclick="GIA_INV.at(\'' + esc(a.k) + '\')"><td><b>' + esc(a.cage) + '</b></td><td>' + a.onda + '</td><td>' + esc(a.rota) + '</td><td>' + esc(a.at) + '</td><td><b>' + nf(a.br.length) + '</b></td><td>' + nf(a.n) + '</td><td>' + Math.round(a.br.length / a.n * 100) + '%</td></tr>' +
        (ab ? '<tr><td colspan="7"><button class="btn btn-secondary btn-sm" onclick="navigator.clipboard&&navigator.clipboard.writeText(\'' + a.br.map(esc).join('\\n') + '\')">Copiar ' + nf(a.br.length) + ' BRs</button><div style="font-family:monospace;font-size:12px;line-height:1.9;column-width:150px;margin-top:8px">' + a.br.map(function (b) { return '<div>' + esc(b) + '</div>'; }).join('') + '</div></td></tr>' : '');
    }).join('');
    var rk = {}; Object.keys(ats).forEach(function (k) { var a = ats[k]; if (a.br.length) rk[a.cage + ' · ' + a.onda] = (rk[a.cage + ' · ' + a.onda] || 0) + a.br.length; });
    var tops = Object.keys(rk).sort(function (a, b) { return rk[b] - rk[a]; }).slice(0, 8), P = global.GIA_INV_PISO;
    var gra = !tot ? '' : '<div class="fm-gridc2" style="margin-top:12px">' + V().chart('Backlog por onda', V().donut(Object.keys(ondas).map(function (o) { return { l: o, v: ondas[o], c: { AM1: '#38bdf8', AM2: '#a78bfa', PM: '#fbbf24' }[o] }; }), 'pacotes')) + (P ? V().chart('Gaiolas com mais backlog', P.barras(tops.map(function (k) { return [k, rk[k], '#f59e0b', '']; }))) : '') + '</div>';
    return '<div class="ip-g">' + kpi('Backlog nas ATs de hoje', nf(tot), Object.keys(ondas).map(function (o) { return o + ' ' + nf(ondas[o]); }).join(' · ') || 'nenhum', COR.atraso) + kpi('ATs com backlog', nf(Object.keys(ats).filter(function (k) { return ats[k].br.length; }).length), 'de ' + nf(Object.keys(ats).length) + ' ATs', '#64748b') + kpi('Do total roteirizado', Math.round(tot / geral * 100) + '%', nf(tot) + ' de ' + nf(geral) + ' pacotes', COR.bipe) + '</div>' +
      gra + '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Backlog por AT</div><input class="form-control" id="inv-bt-q" placeholder="Procurar BR, AT, gaiola ou rota" value="' + esc(S.brq || '') + '" oninput="GIA_INV.brq(this.value)" style="max-width:300px;margin:6px 0"><div style="overflow:auto;max-height:560px"><table class="data-table"><thead><tr><th>Gaiola</th><th>Onda</th><th>Rota</th><th>AT</th><th>Backlog</th><th>Pacotes</th><th>%</th></tr></thead><tbody>' + (linhas || '<tr><td colspan="7">Nada encontrado.</td></tr>') + '</tbody></table></div><div style="font-size:12px;color:var(--text-muted);margin-top:6px">Clique na linha para ver os BRs. Vem do romaneio carregado: diz em qual AT o backlog está, não se ele já foi bipado hoje.</div></div>';
  }
  function poolSub(id) {
    var c = CAT[id], ym = S.ym || nowYm(), dias = daysOf(ym), hoje = cgDate(Date.now()), comLeitura = dias.filter(function (d) { return d <= hoje && S.pool[d]; }).pop(), dia = S.dia && S.dia.slice(0, 7) === ym ? S.dia : comLeitura || (ym === nowYm() ? hoje : ym + '-01');      /* sem leitura hoje: fica a última, com o dia dela */
    var temAlgum = Object.keys(S.pool).some(function (k) { return S.pool[k]; }), p = S.pool[dia];
    if (!S.poolAt) return '<div style="padding:12px;color:var(--text-muted)">Carregando a pool do SPX…</div>';
    if (!temAlgum) return '<div class="fm-glass"><div style="padding:8px"><div style="font-size:18px;font-weight:700;margin-bottom:6px">' + esc(c.t) + '</div><div style="color:#fcd34d;margin-bottom:6px">Sem leitura da lista de roteirizar do SPX neste mês.</div>' + poolDiag() + '</div></div>';
    var vals = dias.map(function (d) { var x = S.pool[d]; if (d > hoje || !x) return null; var v = c.f(x); return v == null ? null : v; });
    var v = p ? c.f(p) : null, tot = p ? p.total : null;
    var tabela = function (titulo, obj, filtro) { var it = Object.keys(obj || {}).filter(filtro || function () { return true; }).map(function (k) { return [k, obj[k]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }); return it.length ? V().chart(titulo, hbars(it.slice(0, 12), COR[id === 'outrohub' ? 'outroHub' : id === 'retidos' ? 'retido' : 'atraso'] || COR.atraso)) : ''; };
    var det = '';
    if (id === 'retidos') det = tabela('Por status (código do SPX)', p && p.status, function (k) { return k !== 'LMHub_Received'; });
    else if (id === 'outrohub') det = tabela('Por estação de destino', p && p.estacao, function (k) { return !/^LM Hub_MS_Campo Grande$/i.test(k); });
    else if (id === 'endereco') det = tabela('Rótulo de sucesso de endereço (código)', p && p.etiqueta);
    else if (id === 'off') det = tabela('Tipo de endereço (todos)', p && p.endereco);
    else if (id === 'backlog' || id === 'atrasados') det = tabela('Por idade da coleta', p && p.idade) + tabela('Por status', p && p.status);
    var porLH = p && p.lh ? Object.keys(p.lh).map(function (k) { return [k, p.lh[k]]; }).sort(function (a, b) { return (b[1].t || 0) - (a[1].t || 0); }).slice(0, 20) : [];
    var tLH = porLH.length && (id === 'off' || id === 'outrohub' || id === 'backlog') ? '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Pacotes de hoje na pool por carreta (LH)</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>LH</th><th>Na pool</th><th>Recebidos</th><th>Office (OFF)</th><th>Outra estação</th></tr></thead><tbody>' + porLH.map(function (x) { var o = x[1]; return '<tr><td><b>' + esc(x[0]) + '</b></td><td>' + nf(o.t) + '</td><td>' + nf(o.rec) + '</td><td>' + nf(o.off) + '</td><td>' + nf(o.outra) + '</td></tr>'; }).join('') + '</tbody></table></div></div>' : '';
    return '<div style="margin-bottom:8px;font-size:12px">Dia: <input type="date" value="' + esc(dia) + '" class="form-control" style="width:auto;display:inline-block" onchange="GIA_INV.dia(this.value)"> ' + (p ? '<span style="color:var(--text-muted)">· leitura da pool às ' + hm(Date.parse(p.at)) + (dia < hoje && dia === comLeitura && ym === nowYm() ? ', a última que chegou' : '') + '</span>' : '<span style="color:#fcd34d">· sem leitura neste dia</span>') + '</div>' +
      (p && p.falta && p.falta.length ? '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:rgba(245,158,11,.12);color:#fcd34d;font-size:12px">Filtros que a extensão ainda não aprendeu: <b>' + esc(p.falta.join(', ')) + '</b>. No SPX do PC do LM, abra a pool, escolha um valor desse filtro e clique Pesquisar uma vez.</div>' : '') +
      '<div class="ip-g">' + kpi(c.t, v == null ? '—' : nf(v), p ? 'pedidos na pool agora · ' + (tot ? (v / tot * 100).toFixed(1).replace('.', ',') + '% da pool' : '') : 'sem dados neste dia', COR.atraso, c.br && v ? "GIA_INV_PISO.abrePool('" + dia + "','" + c.br + "','" + c.t.replace(/'/g, '') + "')" : '') + kpi('Pool total', tot == null ? '—' : nf(tot), 'esperando roteirização (todos os dias)', '#64748b') + (p && p.recHoje != null ? kpi('Recebidos hoje na pool', nf(p.recHoje), 'LMHub_Received com chegada hoje', COR.bipe) : '') + '</div>' +
      '<div class="fm-gridc2">' + V().chart(c.t + ' por dia (última leitura do dia)', vals.some(function (x) { return x != null; }) ? barsDia(dias, vals, COR.atraso, 'pedidos') : '<p style="color:var(--text-muted);font-size:12px">Sem dados no mês.</p>') + det + '</div>' + tLH +
      '<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">A pool só tem pacotes que ainda não entraram em rota nem em TO de XPT. Um pacote pode aparecer em mais de uma sub-aba (ex.: Office e atrasado); nunca some sub-abas. Endereço "Low/Unknown" é suspeita, não confirmação de endereço errado. Sem nome, endereço ou CEP de cliente.</div>';
  }

  /* mês: melhor leitura de recebidos por dia (a mais recente entre PCs); dia ausente = null (sem dado, nunca 0) */
  function recMes(ym) {
    var devs = S.rec[ym] || {}, dias = {}, at = 0, ult = 0;
    Object.keys(devs).forEach(function (pc) { var v = devs[pc]; if (!v || !v.dias) return; var t = Date.parse(v.at || 0) || 0; if (t > ult) ult = t; Object.keys(v.dias).forEach(function (d) { var x = v.dias[d]; if (!dias[d] || (!!x.lista === !!dias[d].lista ? t >= dias[d].__t : !x.lista)) { dias[d] = { lista: x.lista, rec: x.rec, tarefas: x.tarefas, tt: x.tt, fwd: x.fwd, ret: x.ret, liq: x.liq, dsp: x.dsp, semDet: x.semDet, __t: t }; } }); });
    return { dias: dias, at: ult };
  }
  function missMes() {
    var porDia = {}, rotas = {}, uniq = {}, ocorr = 0;
    Object.keys(S.miss).forEach(function (dia) { var o = S.miss[dia]; if (o == null) { porDia[dia] = null; return; } var set = {}; Object.keys(o).forEach(function (k) { var r = o[k]; if (!r || !r.br) return; ocorr++; set[r.br] = 1; if (!uniq[r.br]) { uniq[r.br] = 1; var rt = r.achadoEm || '—'; rotas[rt] = (rotas[rt] || 0) + 1; } }); porDia[dia] = Object.keys(set).length; });
    return { porDia: porDia, rotas: rotas, unicos: Object.keys(uniq).length, ocorr: ocorr, lidos: Object.keys(S.miss).length > 0 };
  }

  /* ---------- gráficos SVG (sem biblioteca; mesmas cores em todo o G.ia) ---------- */
  var V = function () { return global.GIA_VIZ; };
  function lineChart(dias, vals, cor, media) { var it = []; dias.forEach(function (d, i) { if (vals[i] != null) it.push({ l: d.slice(8), v: vals[i] }); }); return V().line(it, cor, '', media || 0); }
  function barsDia(dias, vals, cor, unit) { var it = []; dias.forEach(function (d, i) { if (vals[i] != null) it.push({ l: d.slice(8), v: vals[i] }); }); return V().bars(it.slice(-31), cor, unit || ''); }
  function hbars(items, cor) { return V().bars(items.map(function (i) { return { l: i[0], v: i[1] }; }), cor); }
  var kpi = function (t, v, sub, cor, abre) { var cls = cor === COR.ok ? 'ok' : cor === COR.avaria ? 'bad' : cor === COR.atraso ? 'warn' : ''; return global.GIA_INV_PISO ? GIA_INV_PISO.peca(t, v, sub || '', cls, abre) : V().kpi(t, v, sub, cls); };

  /* ---------- telas ---------- */
  function visao() {
    var ym = S.ym || nowYm(), dias = daysOf(ym), hoje = cgDate(Date.now()), rm = recMes(ym), rp = recMes(prevYm(ym)), ms = missMes();
    var vals = dias.map(function (d) { return d > hoje ? null : (rm.dias[d] ? rm.dias[d].rec : null); });
    var tem = vals.filter(function (v) { return v != null; }), total = tem.length ? tem.reduce(function (a, b) { return a + b; }, 0) : null, media = tem.length ? total / tem.length : 0;
    var totPrev = null; Object.keys(rp.dias).forEach(function (d) { totPrev = (totPrev || 0) + rp.dias[d].rec; });
    var sum = function (k) { var t = 0, ok = false; Object.keys(rm.dias).forEach(function (d) { if (rm.dias[d][k] != null) { t += rm.dias[d][k]; ok = true; } }); return ok ? t : null; };
    var fwd = sum('fwd'), ret = sum('ret'), liq = sum('liq'), dsp = sum('dsp'), pendDet = sum('semDet');
    var detSub = fwd == null ? 'sem o detalhe de entrega e devolução' : 'entrega ' + nf(fwd) + ' · devolução ' + nf(ret) + (pendDet ? ' · detalhe pendente em ' + pendDet + ' tarefa(s)' : '') + ' · liquidação ' + nf(liq) + ' · descarte ' + nf(dsp) + ' (à parte)';
    var semDados = dias.filter(function (d) { return d <= hoje && !rm.dias[d]; }).length;
    var pior = tem.length ? vals.indexOf(Math.max.apply(null, tem)) : -1;
    var vari = total != null && totPrev ? ((total - totPrev) / totPrev * 100).toFixed(1).replace('.', ',') + '% vs mês anterior (parcial)' : 'sem mês anterior para comparar';
    var temMiss = ms.lidos, missSub = temMiss ? (ms.ocorr !== ms.unicos ? ms.ocorr + ' ocorrências' : 'BRs únicos') : 'carregando…';
    return '<div class="ip-g">' +
      kpi('Recebidos no mês', nf(total), total == null ? 'sem leitura do recebimento' : detSub + '<br>' + vari, COR.ok) +
      (function () { var p = S.pool[cgDate(Date.now())]; return p ? kpi('Atrasados na pool (coleta antes de hoje)', nf(CAT.atrasados.f(p)), 'OFF ' + nf(CAT.off.f(p)) + ' · on hold ' + nf(CAT.retidos.f(p)) + ' · outra estação ' + nf(CAT.outrohub.f(p)) , COR.atraso) : ''; })() +
      kpi('Incorretos na conferência (Missort)', temMiss ? nf(ms.unicos) : '—', missSub, COR.bipe) + '</div>' +
      '<div class="fm-gridc2">' + V().chart('Recebidos por dia · média ' + (media ? nf(Math.round(media)) : '—') + '/dia (linha tracejada)', (tem.length ? lineChart(dias, vals, COR.ok, media) : '<p style="color:var(--text-muted);font-size:12px">Sem dados de recebimento neste mês ainda.</p>') +
      '<div style="font-size:12px;color:var(--text-muted)">' + (semDados ? semDados + ' dia(s) sem leitura (ficam vazios no gráfico, não zero). ' : '') + (rm.at ? 'Última leitura: ' + hm(rm.at) + ' (' + new Date(rm.at).toLocaleDateString('pt-BR', { timeZone: TZ }) + ')' : '') + (pior >= 0 ? ' · Melhor dia: ' + dias[pior].slice(8) + ' com ' + nf(vals[pior]) : '') + '</div>') +
      V().chart('Missort por dia (BRs únicos)', temMiss ? barsDia(dias, dias.map(function (d) { return d > hoje ? null : (ms.porDia[d] == null ? null : ms.porDia[d]); }), COR.bipe, 'BRs') : '<p style="color:var(--text-muted);font-size:12px">Carregando…</p>') + '</div>' +
      '';
  }
  function missort() {
    var ym = S.ym || nowYm(), ms = missMes(), dias = daysOf(ym), hoje = cgDate(Date.now());
    if (!ms.lidos) return '<div style="padding:12px;color:var(--text-muted)">Carregando incorretos do mês…</div>';
    var rotas = Object.keys(ms.rotas).map(function (k) { return [k, ms.rotas[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10);
    var hojeN = ms.porDia[hoje];
    return '<div class="ip-g">' + kpi('BRs incorretos no mês', nf(ms.unicos), 'BRs únicos', COR.bipe) + kpi('Ocorrências', nf(ms.ocorr), 'um BR pode repetir em VTs diferentes', '#64748b') + kpi('Hoje', hojeN == null ? '—' : nf(hojeN), hojeN == null ? 'sem dados' : 'BRs únicos', COR.bipe) + '</div>' +
      '<div class="fm-gridc2">' + V().chart('Incorretos por dia (BRs únicos)', barsDia(dias, dias.map(function (d) { return d > hoje ? null : (ms.porDia[d] == null ? null : ms.porDia[d]); }), COR.bipe, 'BRs')) +
      V().chart('Rotas onde mais apareceu (top 10)', rotas.length ? hbars(rotas, COR.bipe) : '<p style="color:var(--text-muted);font-size:12px">Nenhum no mês.</p>') + '</div>' +
      '<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">Quem buscou / quem não buscou está na aba <b>Incorretos na conferência</b>. Os motivos de tratativa "Miss Sorting 3PL" (F1) entram quando a fonte for capturada.</div>';
  }

  /* ---------- Devoluções XPT e FM/LM (nível viagem; vem da lista de viagens do SPX) ---------- */
  var STSPX = { 5: 'Pendente', 10: 'Pendente', 40: 'Em trânsito', 50: 'Arrived', 60: 'Unseal', 90: 'Completed' };
  function invViagens(ym, k) {
    var devs = S.inv[ym] || {}, mapa = {}; Object.keys(devs).forEach(function (pc) { var v = devs[pc]; if (!v || !v.v) return; var t = Date.parse(v.at || 0) || 0; Object.keys(v.v).forEach(function (lh) { var x = v.v[lh]; if (x.k !== k) return; if (!mapa[lh] || t >= mapa[lh].__t) { x.__t = t; x.lh = lh; mapa[lh] = x; } }); });
    return Object.keys(mapa).map(function (l) { return mapa[l]; });
  }
  var hmdm = function (u) { if (!(u > 0)) return '—'; return new Date(u * 1000).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  function tagV(x) {
    var falta = Math.max(0, (x.e || 0) - (x.r || 0));
    if (x.st >= 90) return '<span style="padding:2px 8px;border-radius:999px;background:rgba(34,197,94,.18);color:#86efac;font-size:11px">finalizada</span>';
    if (falta > 0 || x.p > 0) return '<span style="padding:2px 8px;border-radius:999px;background:rgba(239,68,68,.2);color:#fca5a5;font-size:11px">faltam ' + falta + ' TOs' + (x.p ? ' / ' + x.p + ' pedidos' : '') + '</span>';
    if (x.c > 0 && x.e > 0) return '<span style="padding:2px 8px;border-radius:999px;background:rgba(148,163,184,.22);font-size:11px">recebida, falta finalizar no SPX</span>';
    return '<span style="font-size:11px;color:var(--text-muted)">ainda não chegou</span>';
  }
  function viagensSub(k, titulo) {
    var ym = S.ym || nowYm(), hoje = cgDate(Date.now()), dia = S.dia || hoje; if (dia.slice(0, 7) !== ym) dia = ym === nowYm() ? hoje : ym + '-01';
    var tem = !!S.inv[ym] && Object.keys(S.inv[ym]).length, mes = invViagens(ym, k), doDia = mes.filter(function (x) { return x.dia === dia; });
    if (!tem) return '<div class="fm-glass"><div style="padding:6px;color:var(--text-muted)">Sem dados (viagens ' + esc(titulo) + '): a extensão 1.9.36 no PC do LM ainda não enviou. Nunca mostro 0 no lugar de "sem dados".</div></div>';
    var soma = function (a, f) { return a.reduce(function (t, x) { return t + (x[f] || 0); }, 0); };
    var card = function (nome, a) { var rec = a.filter(function (x) { return x.c > 0; }), e = soma(rec, 'e'), r = soma(rec, 'r'), fal = Math.max(0, e - r), ped = soma(rec, 'p');
      return kpi('Viagens ' + nome, a.length ? rec.length + ' recebidas' : 'sem dados', a.length ? a.length + ' no total (inclui as que ainda não chegaram)' : '', COR.ok) + kpi('TOs recebidas / esperadas ' + nome, a.length ? nf(r) + ' / ' + nf(e) : '—', a.length ? 'BRs únicos: aguardando captura do detalhe por TO' : '', COR.bipe) + kpi('Faltando ' + nome, a.length ? fal + ' TOs · ' + ped + ' pedidos' : '—', 'ainda sem chegar ao hub', fal || ped ? COR.avaria : '#64748b'); };
    var porX = {}; doDia.forEach(function (x) { var o = porX[x.x] || (porX[x.x] = { n: 0, e: 0, r: 0 }); o.n++; o.e += x.e || 0; o.r += x.r || 0; });
    var chips = k === 'x' ? Object.keys(porX).map(function (n) { return '<span style="padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.07);margin:0 6px 6px 0;font-size:12px;display:inline-block">' + esc(n) + ' · ' + porX[n].n + ' viag. · ' + porX[n].r + '/' + porX[n].e + ' TOs</span>'; }).join('') : '';
    var dias = daysOf(ym), serie = dias.map(function (d) { if (d > hoje) return null; var a = mes.filter(function (x) { return x.dia === d && x.c > 0; }); return a.length ? soma(a, 'r') : null; });
    var linhas = doDia.slice().sort(function (a, b) { return (b.c || 0) - (a.c || 0); }).map(function (x) {
      return '<tr><td><b>' + esc(x.lh) + '</b>' + (k === 'x' ? '<br><small>' + esc(x.x) + '</small>' : '') + '</td><td>' + hmdm(x.c) + '</td><td><b>' + (x.r || 0) + '/' + (x.e || 0) + '</b></td><td>' + (x.p || 0) + '</td><td>' + (Math.max(0, (x.e || 0) - (x.r || 0))) + '</td><td>' + esc(x.vo || '—') + '</td>' + (k === 'f' ? '<td>' + (x.o ? esc(x.o.o) + ' · ' + esc(x.o.n) : '—') + '</td>' : '') + '<td>' + esc(STSPX[x.st] || x.st) + '</td><td>' + tagV(x) + '</td></tr>'; }).join('');
    return '<div style="margin-bottom:8px;font-size:12px">Dia (pela chegada, Campo Grande): <input type="date" value="' + esc(dia) + '" class="form-control" style="width:auto;display:inline-block" onchange="GIA_INV.dia(this.value)"></div>' +
      '<div style="font-size:11px;color:var(--text-muted)">Cartões do DIA ' + dia.slice(8) + '/' + dia.slice(5, 7) + '</div><div class="ip-g">' + card('do dia', doDia) + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted)">Cartões do MÊS (' + esc(ymLabel(ym)) + ')</div><div class="ip-g">' + card('do mês', mes) + '</div>' +
      (chips ? '<div style="margin-bottom:10px"><div style="font-size:11px;color:var(--text-muted);margin-bottom:4px">Por XPT no dia</div>' + chips + '</div>' : '') +
      '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + esc(titulo) + ' do dia · ' + doDia.length + '</div>' + (linhas ? '<div style="overflow:auto"><table class="data-table"><thead><tr><th>LH</th><th>Chegada</th><th>TOs rec./esp.</th><th>Pedidos pend.</th><th>Faltam TOs</th><th>Embalagem pend.</th>' + (k === 'f' ? '<th>Recebeu</th>' : '') + '<th>Status SPX</th><th></th></tr></thead><tbody>' + linhas + '</tbody></table></div>' : '<div style="padding:10px;color:var(--text-muted)">Nenhuma viagem neste dia.</div>') + '</div>' +
      '<div class="fm-gridc2">' + V().chart('TOs recebidas por dia', serie.some(function (v) { return v != null; }) ? barsDia(dias, serie, k === 'x' ? COR.outroHub : COR.ok, 'TOs') : '<p style="color:var(--text-muted);font-size:12px">Sem dados no mês.</p>') + V().chart('Situação das viagens do dia', V().donut([{ l: 'Finalizadas', v: doDia.filter(function (x) { return x.st >= 90; }).length, c: COR.ok }, { l: 'Com TOs faltando', v: doDia.filter(function (x) { return x.st < 90 && (((x.e || 0) - (x.r || 0)) > 0 || x.p > 0) && x.c > 0; }).length, c: COR.avaria }, { l: 'Recebidas — finalizar no SPX', v: doDia.filter(function (x) { return x.st < 90 && x.c > 0 && ((x.e || 0) - (x.r || 0)) <= 0 && !(x.p > 0); }).length, c: COR.retido }, { l: 'Ainda não chegaram', v: doDia.filter(function (x) { return !(x.c > 0); }).length, c: COR.atraso }], 'viagens')) + '</div>' +
      '<div style="margin-top:10px;font-size:12px;color:var(--text-muted)">Detalhe por TO e por BR (motivo da devolução): <b>aguardando captura</b> — fontes: Entrada › Lista de TO (#/hubToManagement) e histórico do BR. ' + (k === 'x' ? 'Pacote de devolução XPT não entra de novo em Recebidos; a sobra (TOs faltando) não vira Sumidos sozinha.' : 'Os pacotes FM/LM contam em Recebidos (recebimento normal); nunca viram devolução, Sumidos ou Backlog só por virem do FM.') + ' A viagem 100% recebida e aberta é finalizada por você no SPX; este sistema nunca finaliza.</div>';
  }
  function semFonte() {
    return '<div class="ip-g">' + SEMFONTE.map(function (x) { return kpi(x[1], '—', 'fonte: ' + esc((FONTE[x[0]] || ['—', '—'])[1]), '#64748b'); }).join('') + '</div><div style="font-size:12px;color:var(--text-muted)">Estes assuntos ainda não têm leitura do SPX. Mostram "—" até ter, nunca zero.</div>';
  }
  function piso(id) {
    var P = global.GIA_INV_PISO; if (!P) return '<div style="padding:12px;color:var(--text-muted)">Carregando…</div>';
    P.aoMudar(render); return P.html(P.tem(id) ? id : 'resumo');
  }
  function turno() {
    var T = global.GIA_INV_TURNO; if (!T) return '<div style="padding:12px;color:var(--text-muted)">Carregando…</div>';
    T.aoMudar(render); return T.html();
  }
  /* ---------- encaixe das telas de outros arquivos ---------- */
  function encaixe(id) { return ENCAIXES.filter(function (e) { return e[0] === id || e[2] === id; })[0]; }
  /* acesso por módulos (gia-fm.js): sem ele publicado, vale só a regra do perfil */
  function libera(view) { var f = global.GIA_FM; return !(f && f.podeVer && !f.podeVer(view)); }
  /* só vale se a tela existe e o próprio arquivo dela liberou o botão para este login */
  function encaixado(e) { var b = doc.querySelector(e[3]); return !!(libera(e[2]) && $(e[2]) && b && b.style.display !== 'none'); }
  /* só a sub-aba liberada em Permissões (gia-modulos.js). Sem o arquivo, vale o módulo inteiro */
  var MOD = function () { return global.GIA_MODULOS; };
  function pode(id) { return !(MOD() && MOD().podeAba) || MOD().podeAba('view-inventario', id) || id === 'parados' && MOD().podeAba('view-inventario', 'fila') || id === 'levar' && MOD().podeAba('view-inventario', 'voltas'); }
  function padrao() { if (pode('resumo')) return 'resumo'; var g = grupos()[0]; return g ? g[1][0][0] : ''; }
  if (MOD() && MOD().abas) MOD().abas('view-inventario', [].concat.apply([], GRUPOS.map(function (g) { return g[1]; })).filter(function (x) { return x[0] !== 'semfonte'; }));
  /* aba que nunca teve leitura não aparece: decisão do Giovani, 25/12 */
  function visivel(id) { var P = global.GIA_INV_PISO, DV = global.GIA_DEVOL; if (/^robo/.test(id)) return !!global.GIA_ROBO && (/^robo(plan|dia)$/.test(id) || !P || P.veio('robo', P.state.pend)); if (/^devol(ucao|mot)$/.test(id)) return !!DV && DV.mostra(); if (P && CAT[id] && id !== 'backlog') return P.veio('Esperando roteirizar no SPX', P.state.pool || Object.keys(S.pool).some(function (d) { return S.pool[d]; })); if (P && (id === 'devxpt' || id === 'fmlm')) return P.veio('aba ' + id, invViagens(S.ym || nowYm(), id === 'devxpt' ? 'x' : 'f').length); return id === 'semfonte' ? false : P && P.tem(id) ? P.mostra(id) : true; }
  function grupos() { var base = GRUPOS.map(function (g) { return [g[0], g[1].filter(function (x) { return pode(x[0]) && visivel(x[0]); })]; }).filter(function (g) { return g[1].length; }); var l = ENCAIXES.filter(encaixado).map(function (e) { return [e[0], e[1]]; }); return l.length ? (function (k) { return base.slice(0, k).concat([['Erros', l]], base.slice(k)); })(base[0] && base[0][0] === 'Robô analista' ? 2 : 1) : base; }
  function devolve() { var h = doc.querySelector('.content-scroll'); ENCAIXES.forEach(function (e) { var v = $(e[2]); if (h && v && v.closest('#inv-root')) { v.classList.remove('active'); h.appendChild(v); } }); }
  /* passa pelo openView para a tela ligar e desligar as leituras dela, como se fosse aberta pelo menu */
  function passa(view) { S.passa = true; try { global.openView(view); } finally { S.passa = false; } }
  function monta(e) {
    var vaga = $('inv-encaixe'), v = $(e[2]), casa = $('view-inventario'); if (!vaga || !v) return;
    vaga.appendChild(v); passa(e[2]); casa.classList.add('active');
    if (!v.classList.contains('active')) vaga.innerHTML = '<div class="fm-glass">Esta tela não abriu para o seu acesso.</div>';
  }
  function nomeSub(id) { var n = id; grupos().forEach(function (g) { g[1].forEach(function (s) { if (s[0] === id) n = s[1]; }); }); return n; }
  function render() {
    var root = $('inv-root'), v = $('view-inventario'); if (!root || !v || !v.classList.contains('active')) return;
    var enc = encaixe(S.sub); if (enc && !encaixado(enc)) { S.sub = padrao(); enc = null; }
    if (!enc && !pode(S.sub)) { S.sub = padrao(); enc = encaixe(S.sub) || null; }
    if (enc && $('inv-encaixe') && $('inv-encaixe').firstChild) return; /* a tela encaixada se redesenha sozinha: não mexer, para não perder o que está sendo digitado */
    if (S.sub === 'turno' && global.GIA_INV_TURNO && GIA_INV_TURNO.digitando()) return; /* não apaga o que a pessoa está escrevendo */
    devolve();
    var P = global.GIA_INV_PISO; if (P) P.aoMudar(render);
    if (S.sub === 'semfonte' || P && P.state.lido && !visivel(S.sub)) S.sub = padrao();
    if (!S.sub) { root.innerHTML = '<div class="fm-main"><div class="fm-glass">A aba liberada para você ainda não teve leitura. Ela aparece aqui sozinha quando a primeira chegar.</div></div>'; return; }
    var ym = S.ym || nowYm(), mes = S.sub !== 'backlog' && CAT[S.sub] || /^(visao|missort|devxpt|fmlm)$/.test(S.sub); /* só estas leem o mês escolhido */
    var tabs = []; grupos().forEach(function (g) { tabs.push({ sep: g[0] }); g[1].forEach(function (x) { tabs.push([x[0], x[1], '']); }); });
    var menu = V().side(tabs, S.sub, 'GIA_INV.sub');
    var campo = doc.activeElement && /^inv-(bt|piso|dev|robo)-q$/.test(doc.activeElement.id) ? doc.activeElement.id : '', foco = campo ? doc.activeElement.selectionStart : -1, rolagem = (root.querySelector('.fm-side') || {}).scrollLeft || 0;
    var body = enc ? '<div id="inv-encaixe"></div>' : S.sub === 'backlog' ? backlogAT() : CAT[S.sub] ? poolSub(S.sub) : S.sub === 'visao' ? visao() : S.sub === 'missort' ? missort() : S.sub === 'devxpt' ? viagensSub('x', 'Devoluções XPT') : S.sub === 'fmlm' ? viagensSub('f', 'Viagens FM/LM') : S.sub === 'semfonte' ? semFonte() : S.sub === 'turno' ? turno() : global.GIA_ROBO && GIA_ROBO.tem(S.sub) ? (GIA_ROBO.aoMudar(render), GIA_ROBO.html(S.sub)) : global.GIA_DEVOL && GIA_DEVOL.tem(S.sub) ? (GIA_DEVOL.aoMudar(render), GIA_DEVOL.html(S.sub)) : piso(S.sub);
    root.innerHTML = '<div class="fm-main"><div class="fm-glass" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div><div style="font-size:20px;font-weight:800">' + esc(nomeSub(S.sub)) + '</div><div style="font-size:12px;color:var(--text-muted)">' + esc(EXPLICA[S.sub] || 'Cada sub-aba conta o seu próprio número; um BR pode aparecer em mais de uma (nunca some sub-abas).') + (mes ? ' · ' + esc(ymLabel(ym)) : '') + '</div></div>' + (!mes ? '' : '<label style="font-size:12px">Mês <input type="month" value="' + esc(ym) + '" onchange="GIA_INV.mes(this.value)" class="form-control" style="width:auto;display:inline-block"></label>') + '</div>' +
      (tabs.length > 2 ? '<div class="fm-layout">' + menu : '<div>') + '<div style="min-width:0">' + body + '</div></div></div>';
    if (MOD() && MOD().semAtalho) MOD().semAtalho(root, 'view-inventario', function (f) {
      var m = /GIA_INV\.sub\('([^']+)'/.exec(f), g = /GIA_INV_PISO\.abre\('([^']+)'/.exec(f), P = global.GIA_INV_PISO;
      return g && P && P.dona ? P.dona(g[1]) : m && !encaixe(m[1]) ? MUDOU[m[1]] || m[1] : '';
    });
    if (enc) setTimeout(function () { try { if (S.sub === enc[0] && v.classList.contains('active')) monta(enc); } catch (er) { console.warn('[GIA-INV]', er); } }, 0); /* depois do openView em curso, senão a tela desliga as leituras logo em seguida */
    if (foco >= 0 && $(campo)) { $(campo).focus(); $(campo).setSelectionRange(foco, foco); }
    /* celular: o menu é uma faixa que rola; mantém a posição e nunca esconde a sub-aba aberta */
    var faixa = root.querySelector('.fm-side'), on = faixa && faixa.querySelector('.fm-tabbtn.on');
    if (faixa) { faixa.scrollLeft = rolagem; if (on) { var a = on.getBoundingClientRect(), f = faixa.getBoundingClientRect(); if (a.left < f.left || a.right > f.right) faixa.scrollLeft += a.left - f.left - 12; } }
    if (S.sub !== 'backlog' && CAT[S.sub] || S.sub === 'visao') { try { loadPool(ym); } catch (e) { S.poolBusy = false; } }
    if (S.sub === 'visao' || S.sub === 'missort') { try { loadMiss(ym); } catch (e) { S.missBusy = false; console.warn('[GIA-INV]', e); } }
  }
  global.GIA_INV = {
    sub: function (id) {
      if (!encaixe(MUDOU[id] || id) && !pode(MUDOU[id] || id)) return;
      var antes = encaixe(S.sub), v = $('view-inventario'); S.sub = MUDOU[id] || id;
      if (antes && S.sub !== antes[0] && v && v.classList.contains('active')) { devolve(); passa('view-inventario'); }
      render();
    },
    dia: function (v) { if (v) { S.dia = v; render(); } },
    at: function (k) { S.btAt = S.btAt === k ? '' : k; render(); },
    brq: function (v) { S.brq = v; clearTimeout(S.brqT); S.brqT = setTimeout(render, 300); },
    mes: function (v) { if (v) { S.ym = v; S.bound = ''; S.miss = {}; S.missAt = 0; S.pool = {}; S.poolAt = 0; bind(); render(); } },
    state: S, invViagens: invViagens, recMes: recMes, missMes: missMes, daysOf: daysOf
  };

  function canSee() { var u = curUser(); if (!u || isMesa() || !libera('view-inventario')) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  function inject() {
    if (!$('view-inventario')) { var holder = doc.querySelector('.content-scroll'); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-inventario" class="view-section"><div id="inv-root"></div></section>'); }
    var btn = doc.querySelector('[data-inv-nav]'), anchor = doc.querySelector('[data-xpt-nav]') || doc.querySelector('.nav-item[onclick*="view-recebimento"]');
    if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-inv-nav', '1'); btn.setAttribute('onclick', "openView('view-inventario','Inventário',this)"); btn.textContent = 'Inventário'; anchor.parentNode.insertBefore(btn, anchor.nextSibling); }
    if (btn) btn.style.display = canSee() ? '' : 'none';
    if (!$('inv-css')) { var css = doc.createElement('style'); css.id = 'inv-css'; css.textContent = ENCAIXES.map(function (e) { return 'body.gia-inv-modulo ' + e[3]; }).join(',') + '{display:none!important}'; doc.head.appendChild(css); }
    doc.body.classList.toggle('gia-inv-modulo', canSee());
    if (typeof global.openView === 'function' && !global.openView.__inv) {
      var p0 = global.openView, w = function (v) {
        if (S.passa) return p0.apply(this, arguments);
        var e = canSee() && encaixe(v); /* atalho para a tela encaixada abre o módulo já nela */
        if (e && encaixado(e)) { S.sub = e[0]; return global.openView('view-inventario', 'Inventário', doc.querySelector('[data-inv-nav]')); }
        devolve();
        var r = p0.apply(this, arguments); if (v === 'view-inventario') { try { bind(); render(); } catch (e) { console.warn('[GIA-INV]', e); } } return r; };
      w.__inv = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  setInterval(function () { try { inject(); } catch (_) {} try { if (fbdb() && canSee()) bind(); } catch (_) {} }, 5000); setTimeout(function () { try { inject(); } catch (_) {} }, 2800);
  setInterval(function () { try { var v = $('view-inventario'); if (v && v.classList.contains('active')) render(); } catch (_) {} }, 20000);
})(typeof window !== 'undefined' ? window : globalThis);
