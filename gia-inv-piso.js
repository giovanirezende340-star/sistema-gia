/* G.ia — Analista de Inventário (LM): o que está errado no piso, por que e o que fazer agora.
 * Módulo separado: só depende do Firebase e do gia-lmviz.js. O gia-inventario.js apenas chama GIA_INV_PISO.html(sub).
 * Lê (nunca grava) o que a extensão 1.9.50 põe em:
 *   giaFm/lmPiso/<dia>/<pc>       totais das contagens do Parcel Sweeper e das entregas do dia
 *   giaFm/lmPisoLista/ultima      resumo da última contagem com pelo menos 20% bipado
 *   giaFm/lmPisoBR/ultima/<grupo> BRs do grupo, só quando a pessoa abre a lista
 * Sem leitura = "—", nunca zero. Sem dado de cliente nem de vendedor. */
(function (global) {
  'use strict';
  if (global.GIA_INV_PISO) return;
  var TZ = 'America/Campo_Grande', D = 86400000;
  var S = { at: 0, busy: false, lido: false, erro: '', dia: '', piso: null, lista: null, br: {}, aberto: '', q: '' };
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
  var FAIXA = [['h24', 'Menos de 1 dia', '#22c55e'], ['d1', '1 dia', '#eab308'], ['d2', '2 a 3 dias', '#f97316'], ['d4', '4 a 7 dias', '#ef4444'], ['d8', '8 dias ou +', '#b91c1c'], ['sem', 'Sem tempo', '#64748b']];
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
      return le('giaFm/lmPisoLista/ultima').then(function (l) {
        var c = recente(r[1], 'contagens'), rua = recente(r[1], 'rua'), err = null, src = r[2] || r[1] || {};
        Object.keys(src).forEach(function (k) { var v = src[k]; if (v && v.erroAt && (!err || v.erroAt > err.erroAt)) err = v; });
        S.dia = r[0]; S.piso = c ? { at: c.at, ver: c.ver, contagens: [].concat(c.contagens).filter(Boolean).sort(function (a, b) { return (b.ini || 0) - (a.ini || 0); }) } : null;
        S.rua = rua ? rua.rua : null; S.falha = err && (!c || Date.parse(err.erroAt) > Date.parse(c.at)) ? err : null;
        if (S.lista && l && S.lista.id !== l.id) { S.br = {}; }
        S.lista = l || null; S.erro = ''; S.lido = true; S.at = Date.now(); S.busy = false; redesenha();
      });
    }).catch(function (e) { S.busy = false; S.at = Date.now() - 90000; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'Seu perfil não tem permissão para esta leitura.' : 'Sem conexão com o banco. Tentando de novo.'; redesenha(); });
  }
  function carregaBR(g) {
    var d = db(), x = S.br[g]; if (!d || x && (x.busy || Date.now() - x.at < 300000)) return;
    S.br[g] = { at: Date.now(), busy: true, v: x && x.v };
    d.ref('giaFm/lmPisoBR/ultima/' + g).once('value').then(function (s) { S.br[g] = { at: Date.now(), v: s.val() || {} }; redesenha(); }).catch(function () { S.br[g] = { at: Date.now() - 270000, erro: true }; redesenha(); });
  }

  /* ---------- peças ---------- */
  var kpi = function (t, v, sub, cls) { return V().kpi(t, v, sub, cls); };
  var nota = function (t) { return '<div style="margin-top:10px;font-size:12px;line-height:1.6;color:var(--text-muted)">' + t + '</div>'; };
  var aviso = function (t) { return '<div style="padding:10px 12px;border-radius:12px;margin-bottom:12px;background:rgba(245,158,11,.14);color:#fcd34d;font-size:13px;line-height:1.5">' + t + '</div>'; };
  var soma = function (o) { return Object.keys(o || {}).reduce(function (t, k) { return t + (Number(o[k]) || 0); }, 0); };
  var bipadas = function (t) { return t && t.st === 5 && t.pct != null && t.pct >= 20; };
  function barras(l) { /* [[rótulo, valor, cor, detalhe]] — barra deitada, cabe no celular */
    var mx = Math.max.apply(null, l.map(function (x) { return x[1]; }).concat([1]));
    return l.map(function (x) { return '<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><span>' + esc(x[0]) + (x[3] ? ' <small style="color:var(--text-muted)">' + esc(x[3]) + '</small>' : '') + '</span><b style="white-space:nowrap">' + nf(x[1]) + '</b></div><div style="height:8px;border-radius:6px;background:rgba(255,255,255,.08);margin-top:4px"><div style="height:8px;border-radius:6px;width:' + Math.max(x[1] ? 1.5 : 0, x[1] / mx * 100) + '%;background:' + x[2] + '"></div></div></div>'; }).join('');
  }
  var caixa = function (t, h) { return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">' + esc(t) + '</div>' + h + '</div>'; };
  function semLeitura() {
    if (S.erro) return aviso(esc(S.erro));
    if (!S.lido) return '<div style="padding:12px;color:var(--text-muted)">Carregando a leitura do piso…</div>';
    if (S.falha) return aviso('A leitura do SPX falhou ' + quando(S.falha.erroAt) + ': ' + esc(S.falha.msg || 'erro') + '. Os números mostram "—" ou a última leitura boa.');
    return S.piso || S.lista ? '' : aviso('Ainda sem leitura do piso. Ela vem do PC do LM, com o SPX aberto e a extensão 1.9.50. Até lá os números mostram "—".');
  }
  function origem() {
    var l = S.lista; if (!l) return '';
    return '<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px">Contagem do piso de <b>' + dm(l.dia) + '</b>, terminada às ' + hora(l.fim) + ' · ' + pc(l.pct) + ' do esperado bipado · lida ' + quando(l.at) + '</div>' + (l.pct < 90 ? aviso('Essa contagem bipou ' + pc(l.pct) + ' do esperado. O que não foi bipado não aparece como parado, então o número real pode ser maior.') : '');
  }
  function lista(g, titulo) {
    var ab = S.aberto === g, l = S.lista, n = g === 'insucesso' ? (S.rua ? S.rua.ins : null) : l && l.listas ? (l.listas[g] || 0) : null;
    var h = '<div class="fm-glass" style="margin-top:12px"><button type="button" class="btn btn-secondary" style="width:100%;text-align:left;white-space:normal" onclick="GIA_INV_PISO.abre(\'' + g + '\')">' + (ab ? '▾ ' : '▸ ') + esc(titulo) + ' · <b>' + nf(n) + '</b></button>';
    if (!ab) return h + '</div>';
    carregaBR(g); var x = S.br[g];
    if (!x || x.busy && !x.v) return h + '<div style="padding:10px;color:var(--text-muted);font-size:13px">Carregando os BRs…</div></div>';
    if (x.erro) return h + '<div style="padding:10px;color:#fcd34d;font-size:13px">Não deu para carregar agora. Tentando de novo.</div></div>';
    var it = String(x.v.br || '').split(',').filter(Boolean).map(function (b) { return b.split('|'); }), q = S.q.toUpperCase().trim();
    if (q) it = it.filter(function (a) { return a.join(' ').toUpperCase().indexOf(q) >= 0; });
    var tempo = function (v) { var n = Number(v); return v === '' || v == null || isNaN(n) ? '—' : n < 24 ? n + ' h' : Math.floor(n / 24) + 'd ' + (n % 24) + 'h'; };
    var cab = g === 'insucesso' ? ['BR', 'Motivo'] : g === 'semBipe' ? ['BR', 'Sem bipe desde'] : ['BR', 'Parado', 'O que fazer', 'Quem bipou'];
    var linhas = it.slice(0, 200).map(function (a) { var c = g === 'insucesso' ? [motivo(a[1])[0]] : g === 'semBipe' ? [a[2] && S.lista && a[2] < S.lista.dia ? 'contagem de ' + dm(a[2]) : 'esta contagem'] : [tempo(a[1]), (ACAO[a[2]] || ACAO.outra)[1], a[3] || '—']; return '<tr><td style="font-family:monospace">' + esc(a[0]) + '</td>' + c.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('');
    S.copia = it.map(function (a) { return a[0]; }).join('\n');
    return h + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><input class="form-control" id="inv-piso-q" placeholder="Procurar BR ou OPS" value="' + esc(S.q) + '" oninput="GIA_INV_PISO.busca(this.value)" style="max-width:240px"><button type="button" class="btn btn-secondary btn-sm" onclick="GIA_INV_PISO.copia()">Copiar ' + nf(it.length) + ' BRs</button></div>' +
      '<div style="overflow:auto;max-height:420px"><table class="data-table"><thead><tr>' + cab.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + (linhas || '<tr><td colspan="' + cab.length + '">Nenhum BR.</td></tr>') + '</tbody></table></div>' + (it.length > 200 ? nota('Mostrando 200 de ' + nf(it.length) + '. Use a busca ou copie tudo.') : '') + (x.v.cortado ? nota('A leitura guardou ' + nf(String(x.v.br).split(',').length) + ' de ' + nf(x.v.n) + ' BRs, do mais antigo para o mais novo.') : '') + '</div>';
  }

  /* ---------- telas ---------- */
  function parados() { var i = S.lista && S.lista.idade; return i ? { d1: i.d1 || 0, d2: i.d2 || 0, d4: (i.d4 || 0) + (i.d8 || 0), tot: (i.d1 || 0) + (i.d2 || 0) + (i.d4 || 0) + (i.d8 || 0) } : null; }
  function resumo() {
    var c = S.piso ? S.piso.contagens : [], ult = c[0], u = c.filter(bipadas)[0] || ult, l = S.lista, ls = l && l.listas ? l.listas : null, p = parados(), r = S.rua;
    var n = function (k) { return ls ? (ls[k] || 0) : null; }, sit = function (k) { return l ? ((l.situacao || {})[k] || 0) : null; };
    var top = r && r.motivos ? Object.keys(r.motivos).sort(function (a, b) { return r.motivos[b] - r.motivos[a]; })[0] : null;
    var itens = [
      [p && p.d4, 'Parados há 4 dias ou mais', 'Foram bipados no piso e seguem no hub.', 'Tratar primeiro, do mais antigo para o mais novo.', 'parados', '#ef4444'],
      [sit('entregue'), 'Entregues no SPX, mas no piso', 'O SPX já marcava entregue quando o pacote foi bipado aqui.', 'Separar e conferir o histórico do BR.', 'tratativas', '#ef4444'],
      [n('semBipe'), 'Recebidos e sem bipe na contagem', 'Seguem como "recebido no hub", mas ninguém bipou.' + (l && l.semBipeRep ? ' ' + nf(l.semBipeRep) + ' já faltavam numa contagem anterior.' : ''), 'Procurar no piso e bipar.', 'parados', '#f97316'],
      [p && p.d1 + p.d2, 'Parados de 1 a 3 dias', 'Passaram do dia: o que entra hoje deveria sair hoje.', 'Seguir a próxima ação de cada BR.', 'parados', '#eab308'],
      [r ? r.ins : null, 'Voltaram da rota hoje', top ? 'Motivo que mais aparece: ' + motivo(top)[0].toLowerCase() + ' (' + nf(r.motivos[top]) + ').' : 'Insucesso de entrega.', 'Ver os motivos e tratar.', 'tratativas', '#eab308'],
      [sit('avaria'), 'Avaria', 'O SPX marca o pacote como danificado.', 'Levar para a área de tratativas.', 'tratativas', '#eab308'],
      [n('rotaErrada'), 'Rota ou hub errado', 'A contagem achou o pacote fora do lugar.', 'Mandar para a rota ou estação certa.', 'tratativas', '#eab308'],
      [ls ? n('soc') + n('devolucao') + n('liquidacao') : null, 'Esperando a volta', 'Vão para o SoC, devolução ou liquidação.', 'Separar e despachar na reversa.', 'reversa', '#38bdf8'],
      [sit('stf'), 'STF, Receita Federal', 'Confiscados. Ficam fora da conta de roteirizar.', 'Deixar separados.', 'stf', '#38bdf8']
    ];
    var linhas = itens.map(function (x) { var z = x[0]; return '<button type="button" onclick="GIA_INV.sub(\'' + x[4] + '\')" style="display:grid;grid-template-columns:74px 1fr;gap:12px;align-items:center;width:100%;text-align:left;color:inherit;background:transparent;border:0;border-top:1px solid rgba(255,255,255,.1);padding:12px 2px;cursor:pointer;font:inherit"><b style="font-size:24px;text-align:right;color:' + (z ? x[5] : '#94a3b8') + '">' + nf(z) + '</b><span><b style="font-size:14px">' + x[1] + '</b><br><small style="color:var(--text-muted)">' + esc(x[2]) + '</small><br><small style="color:#fdba74">' + x[3] + '</small></span></button>'; }).join('');
    var ant = u ? c.slice(1).filter(function (t) { return t.dia < u.dia && bipadas(t); })[0] : null, dif = u && u.pct != null && ant ? u.pct - ant.pct : null;
    var tab = c.slice(0, 10).map(function (t) { return '<tr><td><b>' + dm(t.dia) + '</b> ' + hora(t.ini) + '</td><td>' + (t.st === 5 ? pc(t.pct) : 'em andamento') + '</td><td>' + nf(t.esp) + '</td><td>' + nf(t.lid) + '</td><td>' + nf(t.falta) + '</td><td>' + nf(t.exc) + '</td></tr>'; }).join('');
    return origem() + '<div class="fm-glass"><div class="fm-gt">O que está errado, por que e o que fazer agora</div>' + linhas + '</div>' + nota('Um BR pode estar em mais de uma linha, então não some os números.') +
      '<div class="fm-kpis">' + kpi('Contagem do piso', u ? (u.st === 5 ? pc(u.pct) : 'Em andamento') : '—', u ? 'do esperado bipado · ' + dm(u.dia) + ' às ' + hora(u.ini) + (dif != null && u.st === 5 ? '<br>' + (dif >= 0 ? '+' : '−') + Math.abs(dif).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' pontos contra ' + dm(ant.dia) : '') + (ult !== u ? '<br>A das ' + hora(ult.ini) + (ult.st === 5 ? ' parou em ' + pc(ult.pct) : ' está em andamento') : '') : 'sem leitura', u && u.pct >= 90 ? 'ok' : u && u.pct != null ? 'warn' : '') +
      kpi('Bipados na contagem', u ? nf(u.lid) : '—', u ? 'esperados: ' + nf(u.esp) : 'sem leitura', '') + kpi('Faltaram bipar', u ? nf(u.falta) : '—', u ? 'inclui o que já saiu para rota; não é perda' : 'sem leitura', '') + '</div>' +
      caixa('Contagens anteriores', tab ? '<div style="overflow:auto"><table class="data-table"><thead><tr><th>Contagem</th><th>% bipado</th><th>Esperado</th><th>Bipado</th><th>Faltaram</th><th>Exceção</th></tr></thead><tbody>' + tab + '</tbody></table></div>' : '<p style="color:var(--text-muted);font-size:12px">Sem leitura.</p>');
  }
  function telaParados() {
    var l = S.lista, p = parados(), i = l && l.idade || {}, ac = l && l.acaoParado || {}, ops = l && l.ops || {};
    var acl = Object.keys(ac).sort(function (a, b) { return ac[b] - ac[a]; }).map(function (k) { var a = ACAO[k] || ACAO.outra; return [a[1], ac[k], '#f97316', '']; });
    var ol = Object.keys(ops).sort(function (a, b) { return ops[b] - ops[a]; }).slice(0, 12).map(function (k) { return [k, ops[k], '#38bdf8', '']; });
    var vazio = '<p style="color:var(--text-muted);font-size:12px">Sem leitura.</p>';
    return origem() + '<div class="fm-kpis">' + kpi('Parados há 1 dia ou mais', p ? nf(p.tot) : '—', 'bipados no piso, desde o 1º recebimento no hub', 'warn') + kpi('Há 4 dias ou mais', p ? nf(p.d4) : '—', 'tratar primeiro', 'bad') + kpi('Sem bipe na contagem', l && l.listas ? nf(l.listas.semBipe || 0) : '—', l ? (l.semBipeRep ? nf(l.semBipeRep) + ' já faltavam em contagem anterior' : 'seguem como recebidos no hub') : 'sem leitura', 'warn') + kpi('Já voltaram da rota', l ? nf(l.voltou) : '—', 'pelo menos 1 insucesso antes', '') + '</div>' +
      '<div class="fm-gridc2">' + caixa('Há quanto tempo estão no hub', l ? barras(FAIXA.map(function (f) { return [f[1], i[f[0]] || 0, f[2]]; })) : vazio) + caixa('O que fazer com os parados', l ? (acl.length ? barras(acl) : '<p style="font-size:12px;color:var(--text-muted)">Nenhum parado.</p>') : vazio) + '</div>' +
      lista('parados', 'BRs parados há 1 dia ou mais') + lista('semBipe', 'BRs recebidos e sem bipe na contagem') + caixa('Quem bipou na contagem', l ? (ol.length ? barras(ol) : '<p style="font-size:12px;color:var(--text-muted)">O SPX não informou o OPS.</p>') : vazio) +
      nota('O tempo conta desde o primeiro recebimento no hub: receber de novo não zera. Quem não foi bipado vem sem tempo parado no SPX, por isso fica em lista separada.');
  }
  function telaTratativas() {
    var l = S.lista, r = S.rua, s = l && l.situacao || {}, ls = l && l.listas || {}, v = function (n) { return l ? nf(n || 0) : '—'; };
    var m = r && r.motivos || {}, gr = {}, ml = Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).map(function (k) { var x = motivo(k); gr[x[1]] = (gr[x[1]] || 0) + m[k]; return [x[0], m[k], GCOR[x[1]], x[1]]; });
    var gl = Object.keys(gr).sort(function (a, b) { return gr[b] - gr[a]; }).map(function (k) { return [k === 'Conferir' ? 'Conferir (regra a definir)' : k, gr[k], GCOR[k]]; });
    var vz = '<p style="color:var(--text-muted);font-size:12px">' + (r ? 'Nenhum insucesso lido hoje.' : 'Sem leitura das entregas de hoje.') + '</p>';
    return origem() + '<div class="fm-kpis">' + kpi('Entregues, mas no piso', v(s.entregue), 'separar e conferir o histórico', 'bad') + kpi('Avaria', v(s.avaria), 'marcados como danificados', 'warn') + kpi('Perdidos achados no piso', v(s.perdido), 'o SPX marca perdido, mas foi bipado', 'warn') + kpi('Rota ou hub errado', v(ls.rotaErrada), 'achados fora do lugar', 'warn') + kpi('Voltaram da rota hoje', r ? nf(r.ins) : '—', r ? 'lido ' + quando(r.at) : 'sem leitura', 'warn') + kpi('Tentativas por BR', '—', 'próxima etapa', '') + '</div>' +
      '<div class="fm-gridc2">' + caixa('De onde vem o insucesso', gl.length ? barras(gl) : vz) + caixa('Motivo do insucesso hoje', ml.length ? barras(ml) : vz) + '</div>' +
      lista('entregues', 'BRs entregues no SPX, mas no piso') + lista('avaria', 'BRs com avaria') + lista('perdido', 'BRs perdidos achados no piso') + lista('rotaErrada', 'BRs em rota ou hub errado') + lista('excecao', 'Todas as exceções da contagem') + lista('insucesso', 'BRs que voltaram da rota hoje') +
      nota('O G.ia só informa. Quem tira a restrição ou abre a tratativa é a pessoa, no SPX.');
  }
  function telaReversa() {
    var l = S.lista, ls = l && l.listas || {}, v = function (k) { return l ? nf(ls[k] || 0) : '—'; };
    return origem() + '<div class="fm-kpis">' + kpi('Voltar ao SoC', v('soc'), 'próxima ação no SPX', 'warn') + kpi('Devolução', v('devolucao'), 'próxima ação no SPX', 'warn') + kpi('Liquidação', v('liquidacao'), 'próxima ação no SPX', 'warn') + '</div>' + lista('soc', 'BRs para voltar ao SoC') + lista('devolucao', 'BRs em devolução') + lista('liquidacao', 'BRs em liquidação') +
      nota('Reserva e liquidação são pacotes que voltam para o SoC ou para o vendedor. O nome do vendedor nunca é lido nem mostrado.');
  }
  function telaSTF() {
    var l = S.lista; return origem() + '<div class="fm-kpis">' + kpi('STF no piso', l ? nf((l.situacao || {}).stf || 0) : '—', 'confiscados pela Receita Federal', '') + '</div>' + lista('stf', 'BRs do STF') + nota('Ficam separados: não entram em parados nem na conta de roteirizar.');
  }
  function telaRua() {
    var r = S.rua, tot = r ? r.rua + r.ent + r.ins + r.out : null;
    return '<div class="fm-kpis">' + kpi('Na rua agora', r ? nf(r.rua) : '—', r ? 'saíram e ainda sem retorno · lido ' + quando(r.at) : 'sem leitura', 'warn') + kpi('Entregues hoje', r ? nf(r.ent) : '—', r && tot ? pc(r.ent / tot * 100) + ' do que saiu' : 'sem leitura', 'ok') + kpi('Voltaram', r ? nf(r.ins) : '—', r && tot ? pc(r.ins / tot * 100) + ' do que saiu' : 'sem leitura', 'bad') + kpi('Rotas que saíram', r ? nf(r.ats) : '—', r ? nf(r.saiu) + ' na rua · ' + nf(r.completas) + ' encerradas' : 'sem leitura', '') + '</div>' +
      caixa('Situação dos pacotes que saíram hoje', r ? barras([['Entregues', r.ent, '#22c55e'], ['Na rua', r.rua, '#38bdf8'], ['Voltaram', r.ins, '#ef4444'], ['Outra situação', r.out, '#64748b']]) : '<p style="color:var(--text-muted);font-size:12px">Sem leitura.</p>') +
      nota('Só rotas do LM Campo Grande que já saíram. Atualiza de hora em hora.' + (r && S.dia !== dia(Date.now()) ? ' <b>Esta leitura é de ' + dm(S.dia) + '.</b>' : ''));
  }
  var TELA = { resumo: resumo, parados: telaParados, tratativas: telaTratativas, reversa: telaReversa, stf: telaSTF, emrota: telaRua };

  global.GIA_INV_PISO = {
    tem: function (id) { return !!TELA[id]; },
    html: function (id) { try { carrega(); } catch (_) { S.busy = false; } return semLeitura() + TELA[id](); },
    aoMudar: function (f) { redesenha = f; },
    abre: function (g) { S.aberto = S.aberto === g ? '' : g; S.q = ''; redesenha(); },
    busca: function (v) { S.q = v; clearTimeout(S.t); S.t = setTimeout(function () { redesenha(); }, 300); },
    copia: function () { if (navigator.clipboard) navigator.clipboard.writeText(S.copia || ''); },
    state: S
  };
})(typeof window !== 'undefined' ? window : globalThis);
