/* G.ia — Conferência: o G.ia confere os próprios números (regras em REGRAS-GIA.md).
 * SOMA ao sistema: só LÊ o modelo das ondas; não grava no banco, não altera nenhum número. Sem leitura = "—".
 * Peso: grave (✕) · médio (⚠) · leve (i). Cada regra diz o que viu, com os números. */
(function (global) {
  'use strict';
  if (global.GIA_CONF) return;
  var doc = global.document, nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ESPERA_PATIO = 7200;                    // pátio parado: mais de 2h
  var TOL_ROT = 0.15;                         // roteirizado do arquivo × romaneio: 15%

  /* avaliar(M, dash) → { regras: n, falhas: [{id, peso, onda, txt}] }. M = modelo de GIA_ONDAS.model(); dash = { 'dia_onda': números da dashboard } */
  function avaliar(M, dash, espera) {
    var falhas = [], regras = 0, dados = dash || {};
    var add = function (id, peso, onda, txt) { falhas.push({ id: id, peso: peso, onda: onda || '', txt: txt }); };
    if (!M || !M.ondas) return { regras: 0, falhas: [] };
    var car = M.ondas.filter(function (o) { return o.loaded; });
    var dd = function (o) { return dados[M.day + '_' + o.id] || null; };

    /* G1 — o mesmo arquivo/os mesmos números gravados em duas ondas */
    regras++;
    for (var i = 0; i < car.length; i++) for (var j = i + 1; j < car.length; j++) {
      var a = dd(car[i]), b = dd(car[j]);
      if (a && b && a.disponivel != null && a.disponivel === b.disponivel && a.roteirizado === b.roteirizado) add('G1', 'grave', car[i].id + ' + ' + car[j].id, 'Mesmos números da dashboard nas duas ondas (disponível ' + nf(a.disponivel) + ', roteirizado ' + nf(a.roteirizado) + '). Cada onda tem o seu romaneio: carregue o arquivo certo.');
    }
    /* G2 — a mesma LH em duas ondas */
    regras++;
    var vistas = {}; car.forEach(function (o) { o.lhs.forEach(function (l) { var k = String(l.lhId || (l.v && l.v.n) || ''); if (!k) return; if (vistas[k] && vistas[k] !== o.id) add('G2', 'grave', o.id, 'LH ' + esc(k) + ' aparece nas ondas ' + vistas[k] + ' e ' + o.id + '. A LH pertence a uma onda só (a do romaneio).'); else vistas[k] = o.id; }); });
    car.forEach(function (o) {
      var d = dd(o);
      /* G3 — disponível = LH + backlog */
      regras++;
      if (d && d.disponivel != null && d.lh != null && d.backlog != null && Math.abs(d.disponivel - d.lh - d.backlog) > 2) add('G3', 'grave', o.id, 'Disponível ' + nf(d.disponivel) + ' ≠ LH ' + nf(d.lh) + ' + backlog ' + nf(d.backlog) + '. Conferir a dashboard do arquivo.');
      /* G4 — roteirizado do arquivo × romaneio da onda (o roteirizado já inclui o backlog) */
      regras++;
      var rot = d && d.roteirizado != null ? d.roteirizado : null;
      if (rot != null && o.romaneio > 0 && Math.abs(rot - o.romaneio) / o.romaneio > TOL_ROT) add('G4', 'grave', o.id, 'Roteirizado do arquivo ' + nf(rot) + ' × romaneio da onda ' + nf(o.romaneio) + ': diferença acima de ' + Math.round(TOL_ROT * 100) + '%. Provável arquivo de outra onda.');
      /* M1 — dashboard de outro dia */
      regras++;
      if (d && d.expedicao && d.expedicao !== M.day) add('M1', 'medio', o.id, 'A dashboard é da expedição de ' + esc(String(d.expedicao).split('-').reverse().join('/')) + ', não de hoje.');
      /* M2 — carreta descarregada sem total de pacotes */
      regras++;
      var semTot = o.lhs.filter(function (l) { return l.apur && l.pt == null; });
      if (semTot.length) add('M2', 'medio', o.id, semTot.length + ' carreta(s) descarregada(s) sem total de pacotes lido (' + semTot.slice(0, 4).map(function (l) { return esc(String(l.lhId || (l.v && l.v.n))); }).join(', ') + (semTot.length > 4 ? '…' : '') + '). O recebido dela é estimado.');
      /* M3 — LH do romaneio sem leitura do SPX */
      regras++;
      if (o.faltaLeitura && o.faltaLeitura.length) add('M3', 'medio', o.id, o.faltaLeitura.length + ' LH do romaneio sem leitura do SPX (' + o.faltaLeitura.slice(0, 4).map(function (x) { return esc(String(x)); }).join(', ') + (o.faltaLeitura.length > 4 ? '…' : '') + '). O recebido da onda é parcial.');
      /* M4 — onda encerrada à mão com carreta ainda pendente */
      regras++;
      var pend = o.lhs.filter(function (l) { return !l.apur; });
      if (o.finalizado && pend.length) add('M4', 'medio', o.id, 'Onda finalizada com ' + pend.length + ' carreta(s) ainda pendente(s).');
    });
    /* L1 — pátio parado (com e sem romaneio) */
    regras++;
    var parados = []; car.forEach(function (o) { o.lhs.forEach(function (l) { if (l.k === 'patio' && l.c && espera(l) > ESPERA_PATIO) parados.push(l); }); });
    (M.sem || []).forEach(function (l) { if (l.k === 'patio' && l.c && espera(l) > ESPERA_PATIO) parados.push(l); });
    if (parados.length) add('L1', 'leve', '', parados.length + ' carreta(s) no pátio há mais de 2h: ' + parados.slice(0, 4).map(function (l) { return esc(String(l.lhId || (l.v && l.v.n))); }).join(', ') + (parados.length > 4 ? '…' : '') + '.');
    return { regras: regras, falhas: falhas };
  }

  var COR = { grave: ['#ef4444', '✕'], medio: ['#f59e0b', '⚠'], leve: ['#94a3b8', 'i'] };
  function estado() {
    var O = global.GIA_ONDAS, M = O && O.state && O.state.last; if (!M) return null;
    var agora = Math.floor(Date.now() / 1000);
    return avaliar(M, O.state.dash || {}, function (l) { return l.c && l.c.cheg ? agora - l.c.cheg : 0; });
  }
  function html(r) {
    if (!r) return '<div style="font-size:13px;color:var(--text-muted)">Conferência: aguardando as leituras do dia.</div>';
    var g = r.falhas.filter(function (f) { return f.peso === 'grave'; }).length, m = r.falhas.filter(function (f) { return f.peso === 'medio'; }).length;
    var selo = g ? ['#ef4444', '✕ Há erro nos números'] : m ? ['#f59e0b', '⚠ Confira os avisos'] : ['#22c55e', '✓ Números conferidos'];
    var lista = r.falhas.sort(function (a, b) { return ['grave', 'medio', 'leve'].indexOf(a.peso) - ['grave', 'medio', 'leve'].indexOf(b.peso); }).map(function (f) {
      var c = COR[f.peso]; return '<div style="display:flex;gap:8px;padding:6px 0;border-top:1px solid rgba(148,163,184,.15);font-size:13px"><b style="color:' + c[0] + ';min-width:16px">' + c[1] + '</b><span>' + (f.onda ? '<b>' + esc(f.onda) + '</b> · ' : '') + f.txt + ' <small style="color:var(--text-muted)">[' + f.id + ']</small></span></div>';
    }).join('');
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:15px">Conferência do G.ia</b><span style="color:' + selo[0] + ';font-weight:700">' + selo[1] + '</span></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin:2px 0 4px">' + r.regras + ' regras olhadas · ' + g + ' grave(s) · ' + m + ' médio(s). Só leitura: o G.ia aponta, não corrige sozinho.</div>' + lista;
  }
  function render() {
    var v = doc.getElementById('view-dashboard'); if (!v || !v.classList.contains('active')) return;
    var b = doc.getElementById('gia-conf');
    if (!b) { b = doc.createElement('section'); b.id = 'gia-conf'; b.className = 'day-panel'; b.style.cssText = 'margin-bottom:14px;padding:12px 16px'; v.insertBefore(b, v.firstChild); }
    else if (v.firstChild !== b && b.parentNode === v) v.insertBefore(b, v.firstChild);
    var h = html(estado()); if (b.__h !== h) { b.__h = h; b.innerHTML = h; }
  }
  global.GIA_CONF = { avaliar: avaliar, estado: estado, render: render };
  setInterval(function () { try { render(); } catch (e) { console.warn('[GIA-CONF]', e); } }, 7000);
})(typeof window !== 'undefined' ? window : globalThis);
