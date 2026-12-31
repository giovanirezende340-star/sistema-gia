/* G.ia (LM) — tela do XPT (view-xpt, Produtividade). Ordem pedida pelo Giovani em 28/12/2026:
 *   1. a quantidade PREVISTA, no alto   2. os outros números   3. o que estão fazendo.
 * Só desenha. As contas têm um dono cada uma e não são refeitas aqui:
 *   previsto por onda   GIA_ONDAS.xptModelo()   total das carretas − romaneio. O XPT já está DENTRO do total da carreta: nunca somar por cima
 *   TOs                 GIA_DESC.xptConta() e merged().xpt
 *   sem TO              GIA_ONDAS.poolPiso()    semTo = só o que já está no hub; caminho = o que ainda vem na carreta
 * O dia aqui é o da operação do LM (vira às 21:00, gia-virada.js), o mesmo de xptConta(). Sem leitura = "—", nunca zero.
 * Cada bloco leva data-aba; quem mostra e esconde é o gia-prod-abas.js. */
(function (global) {
  'use strict';
  if (global.GIA_XPT) return;
  var doc = document, openCity = {}, pronto = false;
  var D = function () { return global.GIA_DESC; }, O = function () { return global.GIA_ONDAS; }, Z = function () { return global.GIA_VIZ; };
  var esc = function (v) { return global.GIA_VIZ.esc(v); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var pl = function (n, um, varios) { return nf(n) + ' ' + (n === 1 ? um : varios); };
  var opNome = function (k) { return String(k || '').replace(/^_?\[?(ops\d+)\]?_?\s*[-·]?\s*/i, '$1 · ').replace(/ · $/, ''); };
  var soma = function (l, f) { return l.reduce(function (a, x) { return a + (f(x) || 0); }, 0); };
  var q = function (t) { return t.q; };
  var fechou = function (t) { return t.fech || t.c; };
  var tab = function (cols, rows, vazio) { return rows.length ? '<div class="gx-rola" style="overflow:auto"><table class="data-table"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="xp-nota">' + vazio + '</div>'; };
  var h2 = function (t) { return '<h3 class="xp-h">' + t + '</h3>'; };

  function hoje() { return typeof giaDayKey === 'function' ? giaDayKey() : D().opDayNow(); }
  /* hora das TOs: a leitura própria delas (extensão 1.9.75) manda; sem ela, vale a das carretas */
  function saude(at) {
    if (!at) return D().health();
    var s = Math.max(0, Math.round((Date.now() - at) / 1000)), hora = D().dm(at / 1000), ok = s <= 360;
    return { ok: ok, parado: !ok, desde: at, msg: ok ? 'TOs lidas do SPX às ' + hora + ' (há ' + (s < 90 ? s + ' s' : Math.round(s / 60) + ' min') + ')' : 'Dados parados desde ' + hora + ', sem leitura nova das TOs há ' + Math.round(s / 60) + ' min.' };
  }
  function dados() {
    var day = D().state.day || hoje(), vivo = day === hoje(), d0 = GIA_VIRADA.ini(day) / 1000, d1 = GIA_VIRADA.fim(day) / 1000, m = D().merged();
    var tos = m.xpt.filter(function (t) { return (t.c >= d0 && t.c < d1) || (vivo ? t.c < d0 && (!(t.f > 0) || t.f >= d0) : t.f >= d0 && t.f < d1); });   // TO de outro dia fica até sair
    var cheias = tos.filter(function (t) { return t.q > 0; });
    var h = saude(m.xptAt), lido = Math.max(h.desde || 0, D().state.npAt || 0) / 1000;
    var pool = null; if (vivo && O()) try { pool = O().poolPiso(); } catch (_) {}
    var mod = null; try { mod = O() && O().xptModelo ? O().xptModelo(day) : null; } catch (e) { console.warn('[GIA-XPT]', e); }
    return { day: day, vivo: vivo, d0: d0, m: m, tos: tos, cheias: cheias, leu: vivo ? !!(m.at || cheias.length) : !!Object.keys(D().state.nodes[day] || {}).length || cheias.length > 0, h: h, lido: lido, pool: pool, prev: previsto(mod),
      feitas: cheias.filter(function (t) { return t.c >= d0 && t.c < d1; }), sairam: cheias.filter(function (t) { return t.f >= d0 && t.f < d1; }), piso: vivo ? cheias.filter(function (t) { return !(t.f > 0); }) : [] };
  }
  /* previsto do dia: soma das ondas. Onda só com estimativa deixa "≈"; onda com carreta sem leitura deixa "≥" (ainda sobe); nenhuma = "—" */
  function previsto(mod) {
    var l = mod ? mod.ondas : [], com = l.filter(function (o) { return o.alvo != null; });
    var est = com.some(function (o) { return o.est; }), falta = com.length < l.length || com.some(function (o) { return o.parcial; });
    return { l: l, n: com.length ? soma(com, function (o) { return o.alvo; }) : null, sinal: est ? '≈ ' : falta ? '≥ ' : '', est: est, falta: falta, bip: l.length ? soma(l, function (o) { return o.bip; }) : null, carretas: l.length && l.every(function (o) { return o.carretas != null && !o.parcial; }) ? soma(l, function (o) { return o.carretas; }) : null, rot: l.some(function (o) { return /OFF/.test(o.rot || ''); }) ? 'XPT + OFF' : 'XPT' };
  }

  /* ---------- 1. previsto ---------- */
  function topo(x) {
    var p = x.prev, feito = x.leu ? (x.vivo && p.bip != null ? p.bip : soma(x.feitas, q)) : null, pct = p.n > 0 && feito != null ? feito / p.n * 100 : null;
    var ondas = p.l.map(function (o) { return '<span class="xp-onda"><small>' + esc(o.id) + '</small><b>' + (o.alvo == null ? '—' : (o.est ? '≈ ' : o.parcial ? '≥ ' : '') + nf(o.alvo)) + '</b></span>'; }).join('');
    var sub = p.n == null ? (x.vivo ? (p.l.length ? 'Aguardando a leitura das carretas no SPX.' : 'Aparece quando o romaneio e as carretas do dia forem lidos.') : 'Este dia não tem o previsto guardado.') :
      p.carretas ? 'Já está dentro dos ' + nf(p.carretas) + ' pacotes das carretas. Não soma por cima.' : 'Já está dentro do total das carretas. Não soma por cima.';
    var aviso = p.n == null ? '' : p.est ? 'Onda sem leitura das carretas entra pela estimativa dos dias anteriores.' : p.falta ? 'Falta ler carreta: o número ainda sobe.' : '';
    var resto = p.n == null || feito == null ? '' : feito > p.n ? 'acima do previsto: pode incluir XPT de carretas de outros dias' : 'pode incluir XPT de carretas de outros dias';        // conferido no SPX em 28/12: 1 em cada 10; por isso não se diz "faltam", o que falta é o cartão No hub, sem TO
    return '<button type="button" class="fm-glass xp-topo" data-aba="resumo" data-gx="xpt:prev"><span class="xp-l"><small>' + p.rot + ' previsto ' + (x.vivo ? 'hoje' : 'no dia') + '</small><b class="xp-n">' + (p.n == null ? '—' : p.sinal + nf(p.n)) + '</b></span>' + (ondas ? '<span class="xp-ondas">' + ondas + '</span>' : '') +
      '<span class="xp-sub">' + sub + (aviso ? ' ' + aviso : '') + '</span>' +
      '<span class="xp-barra"><i><u style="width:' + (pct == null ? 0 : Math.min(100, pct)) + '%"></u></i><span>Já em TO <b>' + nf(feito) + '</b>' + (pct == null ? '' : ' (' + Math.floor(Math.min(100, pct)) + '%)') + (resto ? ' · ' + resto : '') + '</span></span></button>';
  }

  /* ---------- 2. os outros números, na ordem em que o pacote anda ---------- */
  function numeros(x) {
    var c = Z().cartao, P = x.pool, sep = P && P.caminho != null, sem = sep ? P.semTo : null, piso = soma(x.piso, q), antes = soma(x.piso, function (t) { return t.c < x.d0 ? t.q : 0; });
    var s = soma(x.sairam, q), sOutros = soma(x.sairam, function (t) { return t.c < x.d0 ? t.q : 0; });
    var r = [];
    if (x.vivo) {
      r.push(c('xpt:semto', 'No hub, sem TO', nf(sem), sem == null ? (P ? 'falta a lista do que já chegou ao hub' : 'aguardando a leitura do SPX') : (P.caminho ? nf(P.caminho) + ' ainda não chegaram ao hub' : 'nada mais a caminho') + (P.velha ? ' · leitura de ' + esc(P.quando) : ''), sem ? 'warn' : ''));
      r.push(c('xpt:piso', 'Em TO, esperando sair', x.leu ? nf(piso) : '—', x.leu ? pl(x.piso.length, 'TO', 'TOs') + (antes ? ' · ' + nf(antes) + ' de outros dias' : '') : 'sem leitura das TOs', x.leu && piso ? 'warn' : ''));
    }
    r.push(c('xpt:saiu', x.vivo ? 'Já saiu hoje' : 'Saiu no dia', x.leu ? nf(s) : '—', x.leu ? pl(x.sairam.length, 'TO', 'TOs') + (sOutros ? ' · ' + nf(sOutros) + ' de outros dias' : '') : 'sem leitura das TOs', x.leu && s ? 'ok' : ''));
    return '<div class="fm-kpis" data-aba="resumo">' + r.join('') + '</div>';
  }

  /* ---------- 3. o que estão fazendo: conta da última hora LIDA, para leitura parada não virar "ninguém trabalhando" ---------- */
  function movimento(x) {
    var ref = Math.min(Date.now() / 1000, x.lido || 0), de = ref - 3600, g = {};
    var poe = function (quem, faz, t, h) { var k = faz + '|' + (quem || ''), a = g[k] || (g[k] = { quem: quem, faz: faz, q: 0, n: 0, ult: 0, cid: '' }); a.q += t.q; a.n++; if (h > a.ult) { a.ult = h; a.cid = D().cidade(t); } };
    var ts = x.cheias.filter(function (t) { return t.fech ? t.fech >= de && t.fech <= ref + 300 : String(t.st) === '0' && t.c >= x.d0 && !(t.f > 0); });      // fechada na última hora ou ainda aberta de hoje
    var sa = x.cheias.filter(function (t) { return t.s >= de && t.s <= ref + 300; });                                                                       // t.s = hora em que a extensão viu sair
    ts.forEach(function (t) { poe(t.op, 'Pondo na TO', t, fechou(t)); }); sa.forEach(function (t) { poe(t.ex, 'Expedindo', t, t.s); });
    var ult = x.cheias.slice().sort(function (a, b) { return fechou(b) - fechou(a); })[0];
    return { ref: ref, para: soma(ts, q), nPara: ts.length, saiu: soma(sa, q), nSaiu: sa.length, l: Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.ult - a.ult; }), ult: ult };
  }
  function fazendo(x) {
    if (!x.vivo) return '';
    var dm = D().dm, v = movimento(x), corpo;
    if (!x.leu) corpo = '<div class="xp-nota">Sem leitura das TOs do SPX.</div>';
    else {
      var quando = x.h.parado ? 'na última hora antes de a leitura parar (' + dm(v.ref) + ')' : 'na última hora';
      corpo = '<div class="xp-linha"><span><b>' + nf(v.para) + '</b> pacotes postos em TO</span><span><b>' + nf(v.saiu) + '</b> expedidos</span><small>' + quando + '</small></div>' +
        (v.l.length ? tab(['Quem', 'Pacotes', 'Último', 'Fazendo', 'Cidade'], v.l.slice(0, 8).map(function (a) { return ['<b>' + esc(opNome(a.quem) || 'não informado pelo SPX') + '</b>', nf(a.q), dm(a.ult), a.faz, esc(a.cid)]; }), '') + (v.l.length > 8 ? '<div class="xp-nota">Mais ' + (v.l.length - 8) + ' pessoas na última hora.</div>' : '') :
          '<div class="xp-nota">' + (v.ult ? 'Ninguém mexeu no XPT nesse período. Última TO: ' + dm(fechou(v.ult)) + ', ' + esc(D().cidade(v.ult)) + ', ' + esc(opNome(v.ult.op) || 'operador não informado') + '.' : 'Nenhuma TO de XPT ainda.') + '</div>');
    }
    var c = {}; x.piso.forEach(function (t) { var k = D().cidade(t); c[k] = (c[k] || 0) + t.q; });
    var g = Z().deitadas('Esperando sair, por cidade', Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 8).map(function (k) { return { l: k, v: c[k], tx: nf(c[k]) }; }), '#f59e0b');
    return '<div class="xp-duas" data-aba="resumo"><div class="fm-glass"><div class="fm-gt xp-tit">O que estão fazendo</div>' + corpo + '</div>' + g + '</div>';
  }

  /* ---------- aba Por cidade ---------- */
  function cidades(x) {
    var dm = D().dm, cs = {};
    x.tos.forEach(function (t) { var k = t.cod || t.dest, c = cs[k] || (cs[k] = { k: k, nome: D().cidade(t), cod: t.cod, pac: 0, tos: [], st: {}, ini: 0, fim: 0, aberto: false }), s = t.stn || t.st || '—'; c.pac += t.q || 0; c.tos.push(t); c.st[s] = (c.st[s] || 0) + 1; if (t.q > 0 && t.c && (!c.ini || t.c < c.ini)) c.ini = t.c; if (t.f > c.fim) c.fim = t.f; if (!(t.f > 0)) c.aberto = true; });
    var l = Object.keys(cs).map(function (k) { return cs[k]; }).sort(function (a, b) { return b.pac - a.pac; });
    if (!l.length) return '<div class="xp-nota" data-aba="cidades">' + (x.leu ? 'Nenhuma TO de XPT neste dia.' : 'Sem leitura das TOs do SPX.') + '</div>';
    var ini = x.cheias.filter(function (t) { return t.c >= x.d0; }).map(function (t) { return t.c; }), i0 = ini.length ? Math.min.apply(null, ini) : 0, ab = l.some(function (c) { return c.aberto; }), fim = ab ? 0 : Math.max.apply(null, l.map(function (c) { return c.fim; }));
    var cart = l.map(function (c) {
      var open = !!openCity[c.k], det = open ? tab(['TO', 'Pacotes', 'Status', 'Operador', 'Criado', 'Fechada', 'Saída'], c.tos.slice().sort(function (a, b) { return a.c - b.c; }).map(function (t) { return [esc(t.to), t.q || '—', esc(t.stn || t.st || '—'), '<small>' + esc(opNome(t.op) || '—') + '</small>', dm(t.c), dm(t.fech), t.f > 0 ? t.s ? dm(t.s) : 'sim' : 'no piso']; }), '') : '';
      return '<div class="fm-glass xp-cid"><button type="button" data-xp-cid="' + esc(c.k) + '" aria-expanded="' + open + '"><span><b>' + esc(c.nome) + '</b> <small>' + esc(c.cod || '') + '</small></span><small>' + (open ? 'fechar' : 'ver TOs') + '</small></button><div class="xp-pac">' + nf(c.pac) + ' <small>pacotes em ' + pl(c.tos.length, 'TO', 'TOs') + '</small></div>' +
        '<div>' + Object.keys(c.st).map(function (k) { return '<span class="fm-chip wait">' + esc(k) + ' · ' + c.st[k] + '</span>'; }).join(' ') + '</div><div class="xp-nota">Início ' + dm(c.ini) + ' · fim ' + (c.aberto ? 'em andamento' : dm(c.fim)) + (c.ini && c.fim && !c.aberto ? ' · tempo ' + D().dur(c.fim - c.ini) : '') + '</div>' + det + '</div>';
    }).join('');
    var bar = function (t, f, cor, un) { return Z().barras(t, l.slice().sort(function (a, b) { return f(b) - f(a); }).slice(0, 12).map(function (c) { return { l: c.nome, v: f(c) }; }), cor, un); };
    return '<div data-aba="cidades"><div class="xp-nota">' + pl(l.length, 'cidade', 'cidades') + ' · ' + pl(x.tos.length, 'TO', 'TOs') + ' · início da operação ' + dm(i0) + ' · fim ' + (ab ? 'em andamento' : dm(fim) + (i0 && fim > i0 ? ' · tempo total ' + D().dur(fim - i0) : '')) + '</div>' +
      Z().graficos([bar('Pacotes por cidade', function (c) { return c.pac; }, '#06b6d4', 'pacotes'), bar('TOs por cidade', function (c) { return c.tos.length; }, '#a78bfa', 'TOs')]) + '<div class="xp-cids">' + cart + '</div></div>';
  }

  /* ---------- aba Previsto × feito: conferência com o SPX (a tabela por onda é do gia-ondas.js e vem logo abaixo) ---------- */
  function conferencia(x) {
    if (!x.vivo) return '';
    var K = Z().kpi, r = D().xptReal(), tos = soma(x.sairam, q), fora = null; try { fora = O().xptPrevisto(); } catch (_) {}
    var saiu = r.saidas != null ? r.saidas : tos, o = x.m.outros || {}, vaz = x.m.vazios || {}, nv = soma(Object.keys(vaz), function (k) { return vaz[k]; });
    var ou = Object.keys(o).sort(function (a, b) { return o[b].q - o[a].q; }).slice(0, 8).map(function (k) { return esc(k) + ': ' + o[k].tos + ' TOs, ' + nf(o[k].q) + ' pacotes'; }).join(' · ');
    return '<div class="fm-glass"><div class="fm-gt xp-tit">Conferência com o SPX</div><div class="fm-kpis">' +
      K('Saiu pelas viagens do SPX', nf(r.saidas), r.saidas == null ? 'viagens de saída ainda não lidas' + (x.m.saiDiag ? ' (' + esc(x.m.saiDiag) + ')' : '') : r.saidas === tos ? 'igual às TOs' : 'as TOs somam ' + nf(tos) + ', diferença de ' + nf(Math.abs(r.saidas - tos)), '') +
      K('Fora do romaneio (recebido)', fora == null ? '—' : '≈ ' + nf(fora), 'XPT, OFF, próxima onda e sem rota', '') + K('OFF, próxima onda ou sem rota', fora == null || !x.leu ? '—' : '≈ ' + nf(Math.max(0, fora - saiu)), 'fora do romaneio menos o XPT que saiu', '') + '</div>' +
      (ou ? '<div class="xp-nota">Outros destinos: ' + ou + '</div>' : '') + (nv ? '<div class="xp-nota">' + pl(nv, 'TO de XPT criada vazia não entra', 'TOs de XPT criadas vazias não entram') + ' nas contas.</div>' : '') +
      '<div class="xp-nota">O SPX não informa o destino do pacote na entrada. Por isso o previsto é conta (carretas menos romaneio) e o feito vem das TOs.</div></div>';
  }

  /* ---------- toque nos cartões ---------- */
  function detalhe(id) {
    var x = dados(), p = x.prev, dm = D().dm, hora = x.lido ? 'última leitura ' + dm(x.lido) : 'sem leitura', ir = function (a) { return function () { global.GIA_ABAS.ir('view-xpt', a); }; };
    var porCid = function (l) { var c = {}; l.forEach(function (t) { var k = D().cidade(t), a = c[k] || (c[k] = { q: 0, n: 0 }); a.q += t.q; a.n++; }); return tab(['Cidade', 'TOs', 'Pacotes'], Object.keys(c).sort(function (a, b) { return c[b].q - c[a].q; }).map(function (k) { return ['<b>' + esc(k) + '</b>', nf(c[k].n), nf(c[k].q)]; }), 'Nenhuma TO.'); };
    var lista = function (l, saida) { return tab(['TO', 'Cidade', 'Pacotes', 'Colocou na TO', 'Criada', 'Fechada'].concat(saida ? ['Expediu', 'Saiu'] : []), l.slice().sort(function (a, b) { return a.c - b.c; }).map(function (t) { return [esc(t.to), esc(D().cidade(t)), nf(t.q), esc(opNome(t.op) || '—'), dm(t.c), dm(t.fech)].concat(saida ? [esc(opNome(t.ex) || '—'), t.s ? dm(t.s) : 'sim'] : []); }), 'Nenhuma TO.'); };
    if (id === 'prev') return { t: p.rot + ' previsto', hora: hora, v: p.n == null ? '—' : p.sinal + nf(p.n), sub: 'pacotes, já dentro do total das carretas', ir: ir('previsto'),
      corpo: h2('De onde sai o número') + tab(['Onda', 'Total das carretas', 'Romaneio nas carretas', 'XPT previsto', 'Já em TO'], p.l.map(function (o) { return ['<b>' + esc(o.id) + '</b>', nf(o.carretas), nf(o.base), '<b>' + (o.alvo == null ? '—' : (o.est ? '≈ ' : o.parcial ? '≥ ' : '') + nf(o.alvo)) + '</b>', x.vivo ? nf(o.bip) : '—']; }), 'Nenhuma onda com romaneio neste dia.') + '<div class="xp-nota">Previsto = total das carretas menos o romaneio que vem nelas. Backlog não entra. As TOs do dia podem levar também XPT que chegou em carretas de outros dias, por isso podem passar do previsto. O que falta pôr em TO é o cartão No hub, sem TO.</div>' };
    if (id === 'semto') { var P = x.pool, ok = P && P.caminho != null; return { t: 'No hub, sem TO', hora: P ? 'leitura ' + (P.velha ? 'de ' + P.quando : dm(Date.parse(P.p.at) / 1000)) : 'sem leitura', v: ok ? nf(P.semTo) : '—', sub: 'pacotes de XPT que já chegaram e ninguém pôs em TO', ir: ir('previsto'), corpo: (ok && P.porEst ? h2('Por cidade') + tab(['Cidade', 'Pacotes'], Object.keys(P.porEst).filter(function (k) { return P.porEst[k] > 0; }).sort(function (a, b) { return P.porEst[b] - P.porEst[a]; }).map(function (k) { return ['<b>' + esc(D().cidade({ dest: k })) + '</b>', nf(P.porEst[k])]; }), 'Nenhum pacote de XPT esperando TO.') : '') + '<div class="xp-nota">' + (ok ? 'Mais ' + nf(P.caminho) + ' pacotes de XPT estão na lista do SPX, mas ainda não chegaram ao hub. Eles não contam aqui.' : 'A leitura atual não separa o que está no hub do que ainda não chegou.') + '</div>' }; }
    if (id === 'piso') return { t: 'Em TO, esperando sair', hora: hora, v: x.leu ? nf(soma(x.piso, q)) : '—', sub: 'pacotes no piso, de hoje e de outros dias', ir: ir('cidades'), corpo: h2('Por cidade') + porCid(x.piso) + h2('TOs') + lista(x.piso) };
    if (id === 'saiu') return { t: x.vivo ? 'Já saiu hoje' : 'Saiu no dia', hora: hora, v: x.leu ? nf(soma(x.sairam, q)) : '—', sub: 'pacotes expedidos', ir: ir('cidades'), corpo: h2('Por cidade') + porCid(x.sairam) + h2('TOs') + lista(x.sairam, true) };
    return null;
  }

  var CSS = '.xp-lido{padding:8px 12px;border-radius:10px;margin-bottom:12px;font-size:13px}.xp-lido:empty{display:none}.xp-lido.ok{background:rgba(34,197,94,.12);color:#86efac}.xp-lido.bad{background:rgba(239,68,68,.16);color:#fca5a5}.xp-topo{display:grid;grid-template-columns:auto 1fr;gap:6px 28px;align-items:end;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;margin-bottom:12px}.xp-topo:focus-visible{outline:2px solid #7dd3fc}.xp-topo small{display:block;color:var(--text-muted);font-size:12px;text-transform:uppercase;letter-spacing:.04em}.xp-n{display:block;font-size:46px;line-height:1.1;color:#fb923c;font-variant-numeric:tabular-nums}.xp-ondas{display:flex;gap:24px;flex-wrap:wrap;padding-bottom:5px}.xp-onda b{font-size:22px;font-variant-numeric:tabular-nums}.xp-sub,.xp-barra{grid-column:1/-1;font-size:13px}.xp-sub{color:var(--text-muted)}.xp-barra i{display:block;height:10px;border-radius:10px;background:rgba(255,255,255,.1);overflow:hidden;margin:6px 0}.xp-barra u{display:block;height:100%;border-radius:10px;background:#22c55e}.xp-barra b{font-size:16px}' +
    '.xp-duas{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:12px;align-items:start}.xp-duas>:only-child{grid-column:1/-1}.xp-tit{font-size:15px;margin-bottom:8px}.xp-linha{display:flex;gap:6px 20px;flex-wrap:wrap;align-items:baseline;margin-bottom:8px;font-size:13px}.xp-linha b{font-size:20px}.xp-linha small,.xp-nota{color:var(--text-muted)}.xp-nota{font-size:12.5px;line-height:1.5;margin:8px 0}.xp-h{font-size:15px;margin:18px 0 8px}' +
    '.xp-cids{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:12px;margin-top:12px;align-items:start}.xp-cid>button{display:flex;justify-content:space-between;gap:8px;width:100%;background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;text-align:left}.xp-cid small{color:var(--text-muted);font-weight:400;font-size:12px}.xp-pac{font-size:26px;font-weight:700;margin:4px 0}' +
    '@media(max-width:700px){.xp-duas .data-table th,.xp-duas .data-table td{padding:8px 6px;font-size:12px}.xp-duas .data-table{min-width:0}.xp-topo{grid-template-columns:1fr}.xp-n{font-size:40px}.xp-duas{grid-template-columns:minmax(0,1fr)}}';

  function render() {
    var root = doc.getElementById('xpt-root'); if (!root || !D() || !Z()) return;
    if (!pronto) { pronto = true; var s = doc.createElement('style'); s.textContent = CSS; doc.head.appendChild(s); Z().registra('xpt', detalhe); root.addEventListener('click', function (e) { var b = e.target.closest('[data-xp-cid]'); if (!b) return; var k = b.getAttribute('data-xp-cid'); openCity[k] = !openCity[k]; render(); }); }
    var x = dados(), h = x.h, foco = doc.activeElement; if (foco && foco.type === 'date' && root.contains(foco)) return;      // não apaga a data que a pessoa está digitando
    var html = '<div class="fm-main"><div class="fm-gt xp-tit" style="align-items:center;flex-wrap:wrap"><b style="font-size:20px">XPT</b><div style="display:flex;gap:8px;align-items:center"><label style="font-size:12px">Dia <input type="date" value="' + esc(x.day) + '" onchange="this.blur();GIA_DESC.setDay(this.value)" class="form-control" style="width:auto;display:inline-block"></label><button class="btn btn-secondary btn-sm" onclick="GIA_DESC.csvXpt()">Exportar CSV</button></div></div>' +
      '<div class="xp-lido" role="status"></div>' +
      topo(x) + numeros(x) + fazendo(x) + cidades(x) + '</div>';
    if (root.__h !== html) { root.__h = html; root.innerHTML = html; }
    /* a conferência vem depois da tabela por onda, que o gia-ondas.js põe no fim da tela */
    var v = doc.getElementById('view-xpt'), c = doc.getElementById('xpt-conf'), hc = conferencia(x);
    if (!c) { c = doc.createElement('div'); c.id = 'xpt-conf'; c.setAttribute('data-aba', 'previsto'); c.style.marginTop = '12px'; }
    if (v.lastElementChild !== c) v.appendChild(c);
    if (c.__h !== hc) { c.__h = hc; c.innerHTML = hc; }
    /* a hora da leitura muda a toda volta: escreve só nela, sem redesenhar a tela */
    var l = root.querySelector('.xp-lido'), msg = x.vivo ? h.msg : ''; if (l.textContent !== msg) { l.textContent = msg; l.className = 'xp-lido ' + (h.ok ? 'ok' : 'bad'); }
    Z().atualiza('xpt');
  }
  /* as ondas ficam prontas alguns segundos depois da tela: acompanha, só com ela aberta */
  setInterval(function () { var v = doc.getElementById('view-xpt'); if (v && v.classList.contains('active') && !doc.hidden) try { render(); } catch (e) { console.warn('[GIA-XPT]', e); } }, 3000);
  global.GIA_XPT = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
