/* G.ia (LM) — Planejamento de volume (pedido do Giovani, 28/12/2026): o que vem dentro das carretas de cada produção, com motorista e a marca de descarregada.
 *
 * Fica no Descarregamento, em duas abas: "Planejamento de volume" (totais) e "Carretas da produção" (lista). Também devolve o "Carregando no SoC" à aba Na estrada.
 * SÓ LÊ o que a extensão grava em giaFm/lmDescarga/<dia>/<pc>.viagens[] e as contas de GIA_DESC e GIA_ONDAS. Não grava nada no banco.
 *
 * CONTEÚDO: campo pack_type do SPX ("Tipo de Embalagem de Entrada Pendente"), gravado em `vol`, por exemplo "13Saca,6Scuttle,2Scuttle Volumoso".
 *   - Conferido no SPX em 28/12: a soma dos tipos é o total de TOs da carreta (13+6+2 = 21; 1+276+8+6 = 291). Cada saca, scuttle ou pallet é 1 unidade; não são pacotes.
 *   - É o que FALTA descarregar: diminui durante a descarga e fica vazio quando a viagem é concluída. Por isso vale sempre a MAIOR leitura da viagem:
 *     `volm` (guardado pela extensão), as leituras de outros dias e PCs no banco e a deste PC (localStorage). Leitura menor que o total de TOs sai marcada como parcial.
 *   - Sem leitura nenhuma a carreta fica fora da soma e a tela diz quantas são. Nunca zero.
 *
 * PRODUÇÃO (regra do Giovani, 28/12): a carreta é do romaneio em que está (AM1, AM2 ou PM), não importa o dia nem a hora da descarga.
 *   Sem romaneio com ela, o dia é o da chegada prevista (STA), com a virada às 20:00 do Descarregamento, e ela fica em "Ainda sem romaneio".
 *   O nome da viagem NÃO serve: a data e o AM/PM dele são da saída do SoC (conferido em 28/12: a 1226..._PM103 estava no AM1 do dia 28).
 *   Carreta que ainda não foi descarregada passa para a produção de hoje. Cada viagem conta uma vez. */
(function (global) {
  'use strict';
  if (global.GIA_CARGA) return;
  var doc = document, TZ = 'America/Campo_Grande', $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var pl = function (n, um, mais) { return nf(n) + ' ' + (n === 1 ? um : mais); };
  var quando = function (u) { return u > 0 ? new Date(u * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ }).replace(',', '') : '—'; };
  var chaveLH = function (s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var D = function () { return global.GIA_DESC; };

  /* ---------- tipos, com os nomes que o SPX escreve ---------- */
  var SEM = 'sem tipo';
  var TIPOS = [['saca', 'Saca', '#38bdf8'], ['saca sorter', 'Saca Sorter', '#06b6d4'], ['scuttle', 'Scuttle', '#a78bfa'], ['scuttle volumoso', 'Scuttle Volumoso', '#f59e0b'], ['pallet', 'Pallet', '#22c55e'], ['pallet volumoso', 'Pallet Volumoso', '#fb7185'], ['mangapallet', 'MangaPallet', '#ef4444'], [SEM, 'Sem tipo no SPX', '#94a3b8']];
  var NOME = {}, COR = {}; TIPOS.forEach(function (t) { NOME[t[0]] = t[1]; COR[t[0]] = t[2]; });
  function le(txt) {
    var s = String(txt || '').trim(), o = {}, tem = false; if (!s) return null;
    s.split(',').forEach(function (p) {
      var m = /^\s*(\d+)\s*(.*?)\s*$/.exec(p); if (!m || !(Number(m[1]) > 0)) return;
      var k = m[2].toLowerCase().replace(/\s+/g, ' '); if (!k || /^n\/?a$/.test(k)) k = SEM; if (/^manga\s*pallet( full)?$/.test(k)) k = 'mangapallet';
      if (!NOME[k]) NOME[k] = m[2]; o[k] = (o[k] || 0) + Number(m[1]); tem = true;
    });
    return tem ? o : null;
  }
  var soma = function (q) { return q ? Object.keys(q).reduce(function (a, k) { return a + q[k]; }, 0) : 0; };
  var ordem = function (tot) { var c = TIPOS.map(function (t) { return t[0]; }); return c.filter(function (k) { return tot[k] && k !== SEM; }).concat(Object.keys(tot).filter(function (k) { return c.indexOf(k) < 0; }), tot[SEM] ? [SEM] : []); };

  /* ---------- maior leitura de cada viagem ---------- */
  var MEM = 'giaCargaVol', mem = null;
  function memoria() { if (!mem) { try { mem = JSON.parse(localStorage.getItem(MEM) || '{}') || {}; } catch (_) { mem = {}; } } return mem; }
  function guarda() {
    var m = memoria(), h = historico(), ag = Date.now(), mudou = false;
    Object.keys(h).forEach(function (n) { if (!m[n] || soma(le(m[n].v)) < h[n].s) { m[n] = { v: h[n].v, t: ag }; mudou = true; } });
    Object.keys(m).forEach(function (n) { if (!(ag - m[n].t < 5 * 86400000)) { delete m[n]; mudou = true; } });
    if (mudou) try { localStorage.setItem(MEM, JSON.stringify(m)); } catch (_) {}
  }
  var hist = { sig: '', map: {} };
  function historico() {
    var nodes = (D().state || {}).nodes || {}, dias = Object.keys(nodes), m = {};
    var sig = dias.map(function (d) { return d + Object.keys(nodes[d] || {}).map(function (p) { return p + (nodes[d][p] || {}).at; }).join(); }).join('|'); if (sig === hist.sig) return hist.map;
    dias.forEach(function (d) { Object.keys(nodes[d] || {}).forEach(function (p) { ((nodes[d][p] || {}).viagens || []).forEach(function (x) { [x.volm, x.vol].forEach(function (t) { var s = soma(le(t)); if (s && (!m[x.n] || s > m[x.n].s)) m[x.n] = { v: t, s: s }; }); }); }); });
    hist = { sig: sig, map: m }; return m;
  }
  function conteudo(v) {
    var a = historico()[v.n], b = memoria()[v.n], q = le(a && a.v), q2 = le(b && b.v); if (soma(q2) > soma(q)) q = q2; if (!q) return null;
    var s = soma(q), esp = v.esp || 0; return { q: q, n: s, parcial: esp > s };
  }

  /* ---------- de que produção é cada carreta ---------- */
  var ONDAS = ['AM1', 'AM2', 'PM'], FORA = 'Ainda sem romaneio';
  /* mesmo filtro do Descarregamento: devolução de XPT e FM/LM não são carretas */
  var ehCarreta = function (t) { return !(/^XPT[_-]/i.test(t.orig || '') || /^FM\b/i.test(t.orig || '') || /LH INTERNO/i.test(t.mot || '') || t.placa === 'AAA1234'); };
  var rom = { at: 0, r: null };
  function romaneio() {
    var ag = Date.now(); if (rom.r && ag - rom.at < 10000) return rom.r;
    var r = { dia: '', lh: {}, ondas: {}, falta: [] }, M = null;
    try { r.dia = giaDayKey(); M = global.GIA_ONDAS && (global.GIA_ONDAS.state.last || global.GIA_ONDAS.model()); } catch (_) {}
    ((M && M.ondas) || []).forEach(function (o) {
      if (!o.loaded) return; r.ondas[o.id] = 1;
      o.lhs.forEach(function (i) { r.lh[chaveLH(i.v.n)] = o.id; });
      (o.faltaLeitura || []).forEach(function (n) { r.falta.push({ n: n, onda: o.id }); });
    });
    rom = { at: ag, r: r }; return r;
  }
  function producao(v, R) {
    var o = R.lh[chaveLH(v.n)]; if (o) return { dia: R.dia, onda: o, rom: true };
    var G = D(), t = v.sta || v.eta || v.ata || 0, dia = t ? new Date((t + (24 - ((G.state || {}).corte || 20)) * 3600) * 1000).toLocaleDateString('en-CA', { timeZone: TZ }) : G.opdia(v), hoje = G.opDayNow();
    if (!feita(v) && !velha(v, hoje)) { if (dia < hoje) dia = hoje; if (dia === R.dia && R.ondas.PM) dia = amanha(dia); }     // o romaneio do PM é o último do dia: quem não está nele fica para o próximo
    return { dia: dia, onda: FORA, rom: false };
  }
  var amanha = function (d) { return new Date(Date.parse(d + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10); };
  /* chegou (ou devia ter chegado) antes de ontem e nunca foi descarregada: fica à vista, fora do total */
  var velha = function (v, hoje) { var t = v.ata || v.sta || v.eta || 0; return t > 0 && t < D().limiteDia(hoje); };
  /* mesma regra de "apurada" de gia-ondas.js: descarga terminada */
  var feita = function (v) { return v.st >= 90 || v.d1 > 0 || (v.esp > 0 && v.desc >= v.esp && !(v.ped > 0)); };
  var comecou = function (v) { return Number(v.st) === 10 || v.o_c0 > 0; };
  var noPatioSoc = function (v) { return v.o_ata > 0 && !(v.o_atd > 0); };
  function modelo(day) {
    var G = D(), R = romaneio(), ag = Math.floor(Date.now() / 1000), o = { day: day, l: [], soc: [], prog: 0, antes: [], falta: day === R.dia ? R.falta : [], temRom: day === R.dia && Object.keys(R.ondas).length > 0 };
    G.merged().trips.filter(ehCarreta).forEach(function (v) {
      var p = producao(v, R), c = G.carreta(v, ag), x = { v: v, c: c, p: p, ok: feita(v), ct: conteudo(v), pac: null }, noSoc = c.sit === 'Carregando no SoC' && !x.ok;
      try { x.pac = global.GIA_ONDAS.pacotesDe(v); } catch (_) {}
      x.sit = x.ok ? 'Descarregada' : c.sit === 'Aguardando' ? 'No pátio' : c.sit;
      if (noSoc && p.dia >= day) { if (comecou(v) || noPatioSoc(v)) o.soc.push(x); else if (p.dia === day && !p.rom) o.prog++; }
      if (p.dia === day && (!noSoc || p.rom)) o.l.push(x);
      else if (p.dia < day && !x.ok && (c.sit === 'Aguardando' || c.sit === 'Descarregando')) o.antes.push(x);          // o que está no pátio não some na virada do dia
    });
    var peso = { 'Descarregando': 0, 'No pátio': 1, 'Na estrada': 2, 'Carregando no SoC': 3, 'Descarregada': 4 };
    o.l.sort(function (a, b) { return peso[a.sit] - peso[b.sit] || (a.c.ref || 9e15) - (b.c.ref || 9e15); }); o.soc.sort(function (a, b) { return (a.v.o_std || 9e15) - (b.v.o_std || 9e15); });
    o.grupos = ONDAS.concat(FORA).map(function (g) { return { g: g, l: o.l.filter(function (x) { return x.p.onda === g; }), falta: o.falta.filter(function (f) { return f.onda === g; }) }; }).filter(function (g) { return g.l.length || g.falta.length; });
    o.t = conta(o.l, o.falta.length); return o;
  }
  function conta(l, falta) {
    var t = { n: l.length + (falta || 0), ok: 0, tipos: {}, feito: {}, sem: falta || 0, parcial: 0, pac: 0, semPac: falta || 0, uni: 0, lidas: 0 };
    l.forEach(function (x) {
      if (x.ok) t.ok++; if (x.pac == null) t.semPac++; else t.pac += x.pac;
      if (!x.ct) { t.sem++; return; } t.lidas++; t.uni += x.ct.n; if (x.ct.parcial) t.parcial++;
      Object.keys(x.ct.q).forEach(function (k) { t.tipos[k] = (t.tipos[k] || 0) + x.ct.q[k]; if (x.ok) t.feito[k] = (t.feito[k] || 0) + x.ct.q[k]; });
    });
    if (t.semPac === t.n) t.pac = null; return t;
  }

  /* ---------- desenho ---------- */
  var MUDO = 'color:var(--text-muted)';
  var tab = function (cols, rows, vazio) { return rows.length ? '<div style="overflow:auto"><table class="data-table"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<div style="padding:10px;' + MUDO + '">' + vazio + '</div>'; };
  var caixa = function (t, corpo, extra) { return '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt"><span>' + t + '</span>' + (extra || '') + '</div>' + corpo + '</div>'; };
  var dentro = function (x) { if (!x.ct) return '<span style="' + MUDO + '">sem leitura</span>'; return ordem(x.ct.q).map(function (k) { return '<span style="display:inline-block;white-space:nowrap;margin:1px 4px 1px 0;padding:1px 8px;border-radius:999px;font-size:12px;background:rgba(255,255,255,.08);border-left:3px solid ' + (COR[k] || '#94a3b8') + '"><b>' + nf(x.ct.q[k]) + '</b> ' + esc(NOME[k]) + '</span>'; }).join('') + (x.ct.parcial ? '<br><small style="color:#fcd34d">leitura parcial: ' + nf(x.ct.n) + ' de ' + nf(x.v.esp) + ' TOs</small>' : ''); };
  var mot = function (v) { return v.mot ? esc(v.mot) : '<span style="' + MUDO + '">não informado</span>'; };
  var selo = function (s) { var c = { 'Descarregada': '#22c55e', 'Descarregando': '#38bdf8', 'No pátio': '#f59e0b' }[s] || '#94a3b8'; return '<b style="white-space:nowrap;color:' + c + '">' + (s === 'Descarregada' ? '✓ ' : '') + s + '</b>'; };
  var COLS = ['Carreta', 'Motorista', 'Situação', 'O que vem dentro', 'TOs', 'Pacotes'];
  function linha(x) { var v = x.v, h = x.ok ? v.d1 : v.ata || v.eta; return '<tr><td><b>' + esc(v.n) + '</b><br><small>' + esc(v.orig || '—') + '</small></td><td>' + mot(v) + '</td><td>' + selo(x.sit) + (h > 0 ? '<br><small>' + (x.ok ? 'terminou ' : v.ata > 0 ? 'chegou ' : 'previsão ') + quando(h) + '</small>' : '') + '</td><td style="min-width:210px">' + dentro(x) + '</td><td>' + (v.esp > 0 ? nf(v.esp) : '—') + '</td><td><b>' + nf(x.pac) + '</b></td></tr>'; }
  var linhaFalta = function (f) { return '<tr><td><b>' + esc(f.n) + '</b></td><td colspan="5" style="' + MUDO + '">está no romaneio, sem leitura no SPX</td></tr>'; };
  var dataBR = function (d) { return d.split('-').reverse().join('/'); };
  var aviso = function (o) { var a = []; if (o.t.sem) a.push(pl(o.t.sem, 'carreta sem leitura do conteúdo, fora da soma', 'carretas sem leitura do conteúdo, fora da soma')); if (o.t.parcial) a.push(pl(o.t.parcial, 'carreta com leitura parcial', 'carretas com leitura parcial')); return a.length ? '<div style="font-size:13px;color:#fcd34d;margin:8px 0 0">' + a.join(' · ') + '.</div>' : ''; };
  /* sem nenhuma viagem lida (página abrindo ou extensão parada) não dá para dizer que não há carreta */
  var semLeitura = function () { return !D().merged().trips.length; };
  function telaVolume(o) {
    var Z = global.GIA_VIZ, t = o.t, tipos = ordem(t.tipos), abre = o.soc.filter(function (x) { return comecou(x.v); }).length;
    if (!o.l.length && !o.falta.length) return caixa('Planejamento de volume · ' + dataBR(o.day), '<div style="padding:10px;' + MUDO + '">' + (semLeitura() ? '— Sem leitura do SPX ainda.' : 'Nenhuma carreta desta produção no SPX ainda.') + '</div>');
    var cards = Z.cartao('carga:carretas', 'Carretas descarregadas', nf(t.ok) + ' de ' + nf(t.n), t.n - t.ok ? 'faltam ' + nf(t.n - t.ok) : 'todas descarregadas', t.ok === t.n ? 'ok' : '') +
      Z.cartao('carga:pacotes', 'Pacotes nas carretas', nf(t.pac), t.semPac ? pl(t.semPac, 'carreta sem leitura', 'carretas sem leitura') : 'volume total', '') +
      tipos.map(function (k) { return Z.cartao('carga:' + k, esc(NOME[k]), nf(t.tipos[k]), nf(t.feito[k] || 0) + ' em carretas já descarregadas', /volumoso/.test(k) ? 'warn' : ''); }).join('');
    var quadro = !tipos.length ? '' : caixa('Por produção', tab(['Produção', 'Carretas'].concat(tipos.map(function (k) { return esc(NOME[k]); }), 'Pacotes'), o.grupos.map(function (g) { var c = conta(g.l, g.falta.length); return '<tr><td><b>' + g.g + '</b></td><td>' + nf(c.ok) + ' de ' + nf(c.n) + '</td>' + tipos.map(function (k) { return '<td>' + (c.lidas ? nf(c.tipos[k] || 0) : '—') + '</td>'; }).join('') + '<td><b>' + nf(c.pac) + '</b></td></tr>'; })));
    return '<div class="fm-kpis" style="margin-top:12px">' + cards + '</div>' + aviso(o) + quadro +
      Z.graficos([Z.deitadas('Unidades por tipo', tipos.map(function (k) { return { l: NOME[k], v: t.tipos[k], c: COR[k] }; })), Z.rosca('Carretas', [{ l: 'Descarregadas', v: t.ok, c: '#22c55e' }, { l: 'Faltam', v: t.n - t.ok, c: '#f59e0b' }], 'carretas')]) +
      '<div style="font-size:12px;' + MUDO + ';margin-top:10px">Produção de ' + dataBR(o.day) + (o.temRom ? ', pelo romaneio' : ', pela chegada prevista (romaneio deste dia ainda não carregado)') + '. Cada saca, scuttle ou pallet conta 1; o SPX não informa quantos pacotes há em cada tipo.' + (abre ? ' ' + pl(abre, 'carreta carregando no SoC fica', 'carretas carregando no SoC ficam') + ' na aba Na estrada.' : '') + '</div>';
  }
  function telaLista(o) {
    var h = o.grupos.map(function (g) { var c = conta(g.l, g.falta.length); return caixa(g.g + ' · ' + nf(c.ok) + ' de ' + pl(c.n, 'descarregada', 'descarregadas'), tab(COLS, g.l.map(linha).concat(g.falta.map(linhaFalta)))); }).join('') || caixa('Carretas da produção', '<div style="padding:10px;' + MUDO + '">' + (semLeitura() ? '— Sem leitura do SPX ainda.' : 'Nenhuma carreta desta produção no SPX ainda.') + '</div>');
    return h + (o.antes.length ? caixa('De outro dia, ainda no pátio · ' + o.antes.length, tab(COLS, o.antes.map(linha)) + '<div style="font-size:12px;' + MUDO + ';margin-top:6px">Fora do total desta produção.</div>') : '');
  }
  function telaSoc(o) {
    if (semLeitura()) return '<div class="fm-gt"><span>Carregando no SoC · —</span></div><div style="padding:10px;' + MUDO + '">Sem leitura do SPX ainda.</div>';
    var q = function (v, k) { var n = (v.oq || {})[k]; return n > 0 ? n : null; };
    return '<div class="fm-gt"><span>Carregando no SoC · ' + o.soc.filter(function (x) { return comecou(x.v); }).length + (o.soc.some(function (x) { return !comecou(x.v); }) ? ' · esperando carregar · ' + o.soc.filter(function (x) { return !comecou(x.v); }).length : '') + '</span></div>' + tab(['Carreta', 'Motorista', 'Começou a carregar', 'Saída prevista', 'Chegada prevista', 'Carregado até agora', 'O que vem dentro'], o.soc.map(function (x) { var v = x.v, a = q(v, 'to_loaded_quantity'), b = q(v, 'order_loaded_quantity'); return '<tr><td><b>' + esc(v.n) + '</b><br><small>' + esc(v.orig || '—') + '</small></td><td>' + mot(v) + '</td><td>' + (comecou(v) ? quando(v.o_c0) : 'ainda não<br><small>no SoC desde ' + quando(v.o_ata) + '</small>') + '</td><td>' + quando(v.o_std) + '</td><td>' + quando(v.eta || v.sta) + '</td><td>' + nf(a) + ' TOs<br><small>' + nf(b) + ' pacotes</small></td><td>' + dentro(x) + '</td></tr>'; }), 'Nenhuma carreta no SoC para o hub agora.') +
      (o.prog ? '<div style="font-size:12px;' + MUDO + ';margin-top:6px">Mais ' + pl(o.prog, 'viagem programada', 'viagens programadas') + ' para esta produção que ainda não ' + (o.prog === 1 ? 'começou' : 'começaram') + ' a carregar.</div>' : '');
  }
  function detalhe(id) {
    var o = modelo(dia()), t = o.t, l = o.l, r = { hora: 'produção de ' + dataBR(o.day), ir: function () { global.GIA_ABAS.ir('view-descarga', 'carretas'); } };
    if (id === 'carretas') { r.t = 'Carretas descarregadas'; r.v = nf(t.ok) + ' de ' + nf(t.n); r.sub = 'carretas'; }
    else if (id === 'pacotes') { r.t = 'Pacotes nas carretas'; r.v = nf(t.pac); r.sub = 'pacotes'; l = l.slice().sort(function (a, b) { return (b.pac || 0) - (a.pac || 0); }); }
    else { l = l.filter(function (x) { return x.ct && x.ct.q[id]; }).sort(function (a, b) { return b.ct.q[id] - a.ct.q[id]; }); r.t = NOME[id] || id; r.v = nf(t.tipos[id]); r.sub = 'em ' + pl(l.length, 'carreta', 'carretas'); }
    r.corpo = tab(COLS, l.map(linha).concat(id === 'carretas' || id === 'pacotes' ? o.falta.map(linhaFalta) : []), 'Nenhuma carreta.'); return r;
  }

  /* ---------- encaixe: o Descarregamento troca o conteúdo de #desc-root a cada leitura, e os blocos voltam no mesmo instante ---------- */
  var dia = function () { return (D().state || {}).day || D().opDayNow(); };
  function encaixa() {
    var root = $('desc-root'), main = root && root.querySelector('.fm-main'), corpo = main && main.lastElementChild; if (!corpo || !global.GIA_VIZ || $('gia-carga-volume')) return;
    var o = modelo(dia()); guarda();
    corpo.lastElementChild.insertAdjacentHTML('beforebegin', '<div id="gia-carga-volume" class="gia-carga">' + telaVolume(o) + '</div><div id="gia-carga-lista" class="gia-carga">' + telaLista(o) + '</div>');
    var est = [].slice.call(corpo.children).filter(function (e) { var t = e.querySelector('.fm-gt'); return t && /^\s*4\./.test(t.textContent); })[0];
    if (est) est.insertAdjacentHTML('beforeend', '<div id="gia-carga-soc" style="margin-top:16px">' + telaSoc(o) + '</div>');
    global.GIA_VIZ.atualiza('carga');
  }
  var ligado = null;
  function liga() {
    var root = $('desc-root'); if (!root || ligado === root || !D() || !global.GIA_VIZ) return; ligado = root; global.GIA_VIZ.registra('carga', detalhe);
    var f = function () { try { encaixa(); } catch (e) { console.warn('[GIA-CARGA]', e); } };
    new MutationObserver(f).observe(root, { childList: true }); f();
  }
  liga(); setInterval(liga, 1500);
  global.GIA_CARGA = { le: le, modelo: modelo, conta: conta, producao: producao, dia: dia };
})(typeof window !== 'undefined' ? window : globalThis);
