/* G.ia (LM) — Perfil de carga das carretas, na aba Resumo do Descarregamento (pedido do Giovani, 28/12/2026).
 *
 * O que vem dentro de cada carreta é o campo "Volume" da viagem no SPX (pack_type), que a extensão já grava em
 * giaFm/lmDescarga/<dia>/<pc>.viagens[].vol, por exemplo "13Saca,6Scuttle,2Scuttle Volumoso". O motorista é viagens[].mot.
 * Este arquivo SÓ LÊ o que o gia-descarga.js já juntou (GIA_DESC.listas / merged / carreta): não grava no banco, não muda número
 * nenhum do Descarregamento e não mexe no que já existe. Só ACRESCENTA, depois de cada desenho da tela:
 *   - na aba Resumo, o bloco "Perfil de carga do dia": um cartão por tipo de carga, o perfil (volumoso ou pacotinhos) e a lista de carretas com motorista;
 *   - no bloco "4. Na estrada", a parte "Carregando no SoC" (saiu da tela em 22/12; volta só com carreta que de fato começou a carregar);
 *   - na faixa de cima, o cartão "Carregando no SoC".
 *
 * Unidades, não pacotes: uma Saca e um Pallet contam 1 cada. O SPX não dá pacotes por tipo.
 * Limite visto no SPX em 28/12/2026: viagem concluída (status 90) chega com o campo vazio. Vale então a leitura anterior da mesma viagem
 * que ainda está no banco (o nó de ontem) e, sem ela, o último conteúdo visto neste PC (localStorage, só número da viagem e o texto, 5 dias).
 * Sem leitura nenhuma = "sem leitura", nunca zero.
 *
 * Regra do perfil (provisória, a confirmar com o Giovani): volumoso = Scuttle Volumoso + Pallet + MangaPallet;
 * pacotinhos = Saca + Saca Sorter + Scuttle. Dia volumoso quando os volumosos passam de LIMITE_VOL % das unidades lidas.
 * Para mudar a regra, muda-se GRUPO e LIMITE_VOL aqui. */
(function (global) {
  'use strict';
  if (global.GIA_CARGA) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var hm = function (u) { return u > 0 ? new Date(u * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };

  /* ---------- tipos de carga (nomes como o SPX escreve) ---------- */
  var TIPOS = [['saca', 'Saca'], ['saca sorter', 'Saca Sorter'], ['scuttle', 'Scuttle'], ['scuttle volumoso', 'Scuttle Volumoso'], ['pallet', 'Pallet'], ['mangapallet full', 'MangaPallet Full']];
  var NOME = {}; TIPOS.forEach(function (t) { NOME[t[0]] = t[1]; });
  var GRUPO = { 'saca': 'pac', 'saca sorter': 'pac', 'scuttle': 'pac', 'scuttle volumoso': 'vol', 'pallet': 'vol', 'mangapallet full': 'vol' };
  var LIMITE_VOL = 25;
  var COR = { 'saca': '#38bdf8', 'saca sorter': '#06b6d4', 'scuttle': '#a78bfa', 'scuttle volumoso': '#f59e0b', 'pallet': '#fb7185', 'mangapallet full': '#ef4444' };
  var chave = function (s) { var k = String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); return /^manga\s*pallet/.test(k) ? 'mangapallet full' : k; };
  /* "13Saca,6Scuttle,2Scuttle Volumoso" -> { saca: 13, scuttle: 6, 'scuttle volumoso': 2 }. "NA" ou vazio = null (sem leitura). */
  function le(txt) {
    var s = String(txt || '').trim(); if (!s || /^n\/?a$/i.test(s)) return null;
    var o = {}, tem = false;
    s.split(',').forEach(function (p) { var m = /^\s*(\d+)\s*(.+?)\s*$/.exec(p); if (!m) return; var k = chave(m[2]); if (k === 'na') return; o[k] = (o[k] || 0) + Number(m[1]); tem = true; if (!NOME[k]) NOME[k] = m[2].trim(); });
    return tem ? o : null;
  }

  /* ---------- memória do conteúdo neste PC (o SPX esvazia o campo quando a viagem é concluída) ---------- */
  var MEM_K = 'giaCargaVol', MEM_DIAS = 5, mem = null, memSig = '';
  function memLe() { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(MEM_K) || '{}') || {}; } catch (_) { mem = {}; } return mem; }
  function memGuarda(trips) {
    var m = memLe(), agora = Date.now(), mudou = false;
    trips.forEach(function (t) { var v = String(t.vol || '').trim(); if (!t.n || !le(v)) return; var a = m[t.n]; if (!a || a.v !== v) { m[t.n] = { v: v.slice(0, 120), t: agora }; mudou = true; } });
    Object.keys(m).forEach(function (k) { if (!(agora - (m[k].t || 0) < MEM_DIAS * 86400000)) { delete m[k]; mudou = true; } });
    if (!mudou) return; var sig = JSON.stringify(m); if (sig === memSig) return; memSig = sig;
    try { localStorage.setItem(MEM_K, sig); } catch (_) {}
  }
  /* conteúdo visto em leituras anteriores que ainda estão no banco (o Descarregamento junta ontem, hoje e amanhã):
   * a mesma viagem costuma aparecer com o conteúdo na leitura de ontem e vazia na de hoje, já concluída */
  var hist = { sig: '', map: {} };
  function historico() {
    var G = D(), nodes = (G && G.state && G.state.nodes) || {}, sig = Object.keys(nodes).map(function (n) { var x = nodes[n] || {}; return n + ':' + Object.keys(x).map(function (pc) { return (x[pc] || {}).at; }).join(','); }).join('|');
    if (sig === hist.sig) return hist.map;
    var m = {};
    Object.keys(nodes).forEach(function (n) { var devs = nodes[n] || {}; Object.keys(devs).forEach(function (pc) { var v = devs[pc] || {}, t = Date.parse(v.at || 0) || 0; (v.viagens || []).forEach(function (x) { if (x.n && le(x.vol) && (!m[x.n] || t >= m[x.n].t)) m[x.n] = { v: x.vol, t: t }; }); }); });
    hist = { sig: sig, map: m }; return m;
  }
  /* conteúdo da carreta: o da leitura atual; sem ele, o de uma leitura anterior no banco; sem ela, o último visto neste PC (marcado) */
  function conteudo(v) {
    var agora = le(v.vol); if (agora) return { q: agora, de: 'spx' };
    var h = historico()[v.n], q0 = h && le(h.v); if (q0) return { q: q0, de: 'antes', t: h.t };
    var a = memLe()[v.n]; var q = a && le(a.v); return q ? { q: q, de: 'mem', t: a.t } : null;
  }

  /* ---------- carretas do dia ---------- */
  var D = function () { return global.GIA_DESC; };
  var diaTela = function () { var G = D(); return (G.state && G.state.day) || G.opDayNow(); };
  var ontemDe = function (day) { return new Date(Date.parse(day + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10); };
  /* mesmo filtro do Descarregamento: devolução de XPT e FM/LM não são carretas */
  var ehCarreta = function (t) { return !(/^XPT[_-]/i.test(t.orig || '') || /^FM\b/i.test(t.orig || '') || /LH INTERNO/i.test(t.mot || '') || t.placa === 'AAA1234'); };
  /* Carregando no SoC: só viagem do dia (ou de ontem) que COMEÇOU a carregar na origem (status 10 ou hora de início do carregamento).
   * Viagem só programada (status 5, nada carregado) fica fora: era ela que enchia a lista antiga com carreta que não vinha. */
  function noSoc(day) {
    var G = D(), ag = Math.floor(Date.now() / 1000), ontem = ontemDe(day);
    return G.merged().trips.filter(ehCarreta).map(function (t) { return G.carreta(t, ag); })
      .filter(function (c) { return c.sit === 'Carregando no SoC' && (Number(c.v.st) === 10 || c.v.o_c0 > 0) && (!c.dia || c.dia >= ontem); })
      .sort(function (a, b) { return (a.v.o_c0 || 9e15) - (b.v.o_c0 || 9e15); });
  }
  var SIT = [['fins', 'Descarregada'], ['desc', 'Descarregando'], ['patio', 'No pátio'], ['estrada', 'Na estrada'], ['soc', 'Carregando no SoC']];
  function carretas(day) {
    var L = D().listas(day), out = [];
    L.soc = noSoc(day);
    SIT.forEach(function (s) { (L[s[0]] || []).forEach(function (c) { out.push({ c: c, sit: s[1], k: s[0], ct: conteudo(c.v) }); }); });
    return { lista: out, soc: L.soc };
  }

  /* ---------- conta do perfil ---------- */
  function conta(lista) {
    var tot = {}, nCar = {}, lidas = 0, sem = 0, mem = 0, vol = 0, pac = 0, outro = 0;
    lista.forEach(function (x) {
      if (!x.ct) { sem++; return; } lidas++; if (x.ct.de !== 'spx') mem++;
      Object.keys(x.ct.q).forEach(function (k) { var q = x.ct.q[k]; tot[k] = (tot[k] || 0) + q; nCar[k] = (nCar[k] || 0) + 1; if (GRUPO[k] === 'vol') vol += q; else if (GRUPO[k] === 'pac') pac += q; else outro += q; });
    });
    var uni = vol + pac + outro, pct = uni ? vol / uni * 100 : null;
    return { tot: tot, nCar: nCar, lidas: lidas, sem: sem, mem: mem, vol: vol, pac: pac, outro: outro, uni: uni, pct: pct, perfil: pct == null ? '' : pct > LIMITE_VOL ? 'Volumoso' : 'Pacotinhos' };
  }
  var ordemTipos = function (tot) { var conh = TIPOS.map(function (t) { return t[0]; }); return conh.filter(function (k) { return tot[k]; }).concat(Object.keys(tot).filter(function (k) { return conh.indexOf(k) < 0; })); };
  var composicao = function (ct) {
    if (!ct) return '<span style="color:var(--text-muted)">sem leitura</span>';
    return ordemTipos(ct.q).map(function (k) { return '<span style="display:inline-block;margin:1px 4px 1px 0;padding:1px 8px;border-radius:999px;font-size:11px;background:rgba(255,255,255,.08);border-left:3px solid ' + (COR[k] || '#94a3b8') + '"><b>' + nf(ct.q[k]) + '</b> ' + esc(NOME[k] || k) + '</span>'; }).join('') +
      (ct.de !== 'spx' ? '<br><small style="color:var(--text-muted)">lido ' + (ct.de === 'mem' ? 'neste PC ' : '') + 'em ' + esc(new Date(ct.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ })) + ', antes de a viagem ser concluída</small>' : '');
  };
  var unid = function (ct) { if (!ct) return null; return Object.keys(ct.q).reduce(function (a, k) { return a + ct.q[k]; }, 0); };
  var lhCurta = function (c) { return '<b>' + esc(c.lh) + '</b><br><small>' + esc(c.onda) + ' · ' + esc(String(c.v.orig || '—').replace(/^SoC_/i, 'SoC ')) + '</small>'; };
  var motorista = function (v) { var m = String(v.mot || '').trim(); return m ? esc(m) : '<span style="color:var(--text-muted)">não informado no SPX</span>'; };

  /* ---------- bloco "Perfil de carga do dia" ---------- */
  function tabela(cols, rows, vazio) { return rows.length ? '<div style="overflow:auto"><table class="data-table"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<div style="padding:10px;color:var(--text-muted)">' + vazio + '</div>'; }
  function linhas(lista) {
    return lista.map(function (x) { var c = x.c, u = unid(x.ct); return '<tr><td>' + lhCurta(c) + '</td><td>' + motorista(c.v) + '</td><td>' + esc(x.sit) + '</td><td>' + composicao(x.ct) + '</td><td><b>' + (u == null ? '—' : nf(u)) + '</b></td><td>' + (c.v.esp || '—') + '</td></tr>'; });
  }
  var COLS = ['Carreta · onda · origem', 'Motorista', 'Situação', 'O que vem dentro', 'Unidades', 'TOs'];
  function bloco(day) {
    var Z = global.GIA_VIZ, C = carretas(day), P = conta(C.lista), tipos = ordemTipos(P.tot);
    var cards = tipos.map(function (k) { return Z.cartao('carga:' + k, esc(NOME[k] || k), nf(P.tot[k]), 'em ' + P.nCar[k] + (P.nCar[k] === 1 ? ' carreta' : ' carretas') + (GRUPO[k] === 'vol' ? ' · volumoso' : GRUPO[k] === 'pac' ? ' · pacotinhos' : ''), GRUPO[k] === 'vol' ? 'warn' : ''); }).join('');
    var perfil = P.perfil ? Z.cartao('carga:perfil', 'Perfil do dia', P.perfil, nf(P.vol) + ' volumosos de ' + nf(P.uni) + ' unidades (' + P.pct.toFixed(0).replace('.', ',') + '%)', P.perfil === 'Volumoso' ? 'warn' : 'ok') : Z.kpi('Perfil do dia', '—', 'nenhuma carreta com o conteúdo lido ainda', '');
    var aviso = (P.sem ? P.sem + (P.sem === 1 ? ' carreta' : ' carretas') + ' sem leitura do conteúdo (fora da conta). ' : '') + (P.mem ? P.mem + ' com o conteúdo de uma leitura anterior, porque o SPX esvazia o campo quando a viagem é concluída. ' : '');
    var corpo = '<div class="fm-kpis">' + perfil + cards + '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin:-4px 0 8px">Conta unidades (cada saca, scuttle ou pallet é 1), não pacotes: o SPX não informa pacotes por tipo. ' + P.lidas + ' de ' + C.lista.length + ' carretas do dia com o conteúdo lido. ' + esc(aviso) + '<br>Regra do perfil (provisória): volumoso = Scuttle Volumoso + Pallet + MangaPallet; pacotinhos = Saca + Saca Sorter + Scuttle; dia volumoso acima de ' + LIMITE_VOL + '% de volumosos.</div>' +
      (tipos.length ? Z.graficos([Z.rosca('Unidades por tipo de carga', tipos.map(function (k) { return { l: NOME[k] || k, v: P.tot[k], c: COR[k] || '#94a3b8' }; }), 'unidades'),
        Z.barras('Volumosos × pacotinhos (unidades)', [{ l: 'Volumosos', v: P.vol, c: '#f59e0b' }, { l: 'Pacotinhos', v: P.pac, c: '#38bdf8' }].concat(P.outro ? [{ l: 'Outros', v: P.outro, c: '#94a3b8' }] : []), '#38bdf8', 'unidades')]) : '') +
      '<div style="margin-top:12px">' + tabela(COLS, linhas(C.lista), 'Nenhuma carreta do dia ainda.') + '</div>';
    return { html: '<div class="fm-glass" id="gia-carga" style="margin-top:12px"><div class="fm-gt"><span>Perfil de carga do dia · ' + C.lista.length + (C.lista.length === 1 ? ' carreta' : ' carretas') + '</span><button type="button" class="btn btn-secondary btn-sm" data-carga-csv>Exportar CSV</button></div>' + corpo + '</div>', C: C, P: P };
  }

  /* detalhe do cartão: carretas que trazem aquele tipo, com motorista */
  function detalhe(id) {
    var day = diaTela(), C = carretas(day), P = conta(C.lista), ir = function () { try { global.GIA_ABAS.ir('view-descarga', 'resumo'); } catch (_) {} };
    if (id === 'perfil') return { t: 'Perfil do dia', hora: day.split('-').reverse().join('/'), v: P.perfil || '—', sub: P.uni ? nf(P.vol) + ' volumosos de ' + nf(P.uni) + ' unidades' : '', corpo: '<p style="font-size:13px;color:var(--text-muted)">Volumoso = Scuttle Volumoso + Pallet + MangaPallet. Pacotinhos = Saca + Saca Sorter + Scuttle. Acima de ' + LIMITE_VOL + '% de volumosos, o dia é volumoso. A regra é provisória.</p>' + tabela(COLS, linhas(C.lista.filter(function (x) { return x.ct; })), 'Nenhuma carreta com o conteúdo lido.'), ir: ir };
    var l = C.lista.filter(function (x) { return x.ct && x.ct.q[id]; }).sort(function (a, b) { return b.ct.q[id] - a.ct.q[id]; });
    return { t: NOME[id] || id, hora: day.split('-').reverse().join('/'), v: nf(P.tot[id] || 0), sub: 'unidades em ' + l.length + (l.length === 1 ? ' carreta' : ' carretas'), corpo: tabela(COLS, linhas(l), 'Nenhuma carreta com este tipo.'), ir: ir };
  }

  /* ---------- "Carregando no SoC" dentro de "4. Na estrada" ---------- */
  function socHtml(soc) {
    var rows = soc.map(function (c) { var v = c.v, ct = conteudo(v); return '<tr><td>' + lhCurta(c) + '</td><td>' + motorista(v) + '</td><td>' + hm(v.o_c0) + '</td><td>' + hm(v.o_std) + '</td><td>' + hm(v.sta) + '</td><td>' + (v.esp || '—') + '</td><td>' + composicao(ct) + '</td></tr>'; });
    return '<div id="gia-carga-soc" style="margin-top:14px"><div class="fm-gt"><span>Carregando no SoC · ' + soc.length + '</span></div>' +
      tabela(['Carreta · onda · origem', 'Motorista', 'Começou a carregar', 'Saída prevista (STD)', 'Chegada prevista (STA)', 'TOs', 'O que vem dentro'], rows, 'Nenhuma carreta carregando no SoC agora.') +
      '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Só carreta que já começou a carregar na origem. Fica fora das contas do dia até sair do SoC.</div></div>';
  }

  /* ---------- encaixe na tela (depois de cada desenho do Descarregamento) ---------- */
  var tituloDe = function (e) { var t = e.querySelector('.fm-gt'); return t ? t.textContent.replace(/\s+/g, ' ').trim() : ''; };
  var ultimo = null;
  function encaixa() {
    var root = $('desc-root'), G = D(); if (!root || !G || !global.GIA_VIZ || !root.querySelector('.fm-main')) return;
    var day = diaTela();
    try { memGuarda(G.merged().trips); } catch (_) {}
    var main = root.querySelector('.fm-main'), corpo = main.lastElementChild; if (!corpo) return;
    var caixas = [].slice.call(corpo.children).filter(function (e) { return e.classList && e.classList.contains('fm-glass'); });
    var primeira = caixas.filter(function (e) { return /^1\./.test(tituloDe(e)); })[0], estrada = caixas.filter(function (e) { return /^4\./.test(tituloDe(e)); })[0];
    var b = bloco(day); ultimo = b;
    var velho = $('gia-carga'); if (velho) velho.remove();
    if (primeira) primeira.insertAdjacentHTML('beforebegin', b.html); else corpo.insertAdjacentHTML('beforeend', b.html);
    var vs = $('gia-carga-soc'); if (vs) vs.remove();
    if (estrada) estrada.insertAdjacentHTML('beforeend', socHtml(b.C.soc));
    var faixa = corpo.querySelector('.fm-kpis'), k = $('gia-carga-kpi');
    if (faixa && !k) { faixa.insertAdjacentHTML('beforeend', global.GIA_VIZ.kpi('Carregando no SoC', b.C.soc.length, '', '').replace('class="fm-kpi', 'id="gia-carga-kpi" style="cursor:pointer" class="fm-kpi')); }
    try { global.GIA_VIZ.atualiza('carga'); } catch (_) {}
  }
  function csv() {
    var day = diaTela(), C = carretas(day), tipos = ordemTipos(conta(C.lista).tot);
    var rows = [['LH', 'Onda', 'Origem', 'Motorista', 'Situação', 'TOs', 'Conteúdo lido'].concat(tipos.map(function (k) { return NOME[k] || k; }))];
    C.lista.forEach(function (x) { var v = x.c.v; rows.push([x.c.lh, x.c.onda, v.orig, v.mot, x.sit, v.esp, x.ct ? (x.ct.de === 'spx' ? 'SPX' : x.ct.de === 'mem' ? 'lido antes neste PC' : 'leitura anterior') : 'sem leitura'].concat(tipos.map(function (k) { return x.ct ? x.ct.q[k] || 0 : ''; }))); });
    var t = '\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
    var a = doc.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); a.download = 'perfil-de-carga-' + day + '.csv'; doc.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }
  doc.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    if (t.closest('[data-carga-csv]')) { e.stopPropagation(); csv(); return; }
    if (t.closest('#gia-carga-kpi')) { try { global.GIA_ABAS.ir('view-descarga', 'estrada'); } catch (_) {} }
  });

  /* o Descarregamento troca o conteúdo de #desc-root a cada leitura: o encaixe volta logo depois, antes de aparecer */
  var ligado = null;
  function liga() {
    var root = $('desc-root'); if (!root || ligado === root || !D() || !global.GIA_VIZ) return; ligado = root;
    global.GIA_VIZ.registra('carga', detalhe);
    new MutationObserver(function () { try { encaixa(); } catch (e) { console.warn('[GIA-CARGA]', e); } }).observe(root, { childList: true });
    try { encaixa(); } catch (_) {}
  }
  setInterval(liga, 1500);

  global.GIA_CARGA = { le: le, conta: conta, carretas: carretas, noSoc: noSoc, conteudo: conteudo, ultimo: function () { return ultimo; }, GRUPO: GRUPO, LIMITE_VOL: LIMITE_VOL };
})(typeof window !== 'undefined' ? window : globalThis);
