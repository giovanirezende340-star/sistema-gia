/* G.ia — Escalas & Produção dos auxiliares (LM). Só líder/admin/supervisor vê e edita.
 * Escala por dia e turno (AM / PM). Funções: Bipador (automático pelo SPX), Etiquetador, Rua (letra das gaiolas, 2 auxiliares),
 * Expedição/conferência (mesas do G.ia) e Volumoso. Digitar o OPS traz o nome (cadastro giaFm/opsNomes).
 * Nota justa: % = produção por hora ÷ meta da função × 100 (máx. 100%; acima disso marca ⭐ +x%). Cada função tem a sua meta,
 * então 100% vale o mesmo em qualquer função. Firebase: giaFm/escalas/<dia>/<turno>, giaFm/escalaMeta, giaFm/opsNomes. */
(function (global) {
  'use strict';
  if (global.GIA_ESCALAS) return;
  var doc = document, TZ = 'America/Campo_Grande';
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Math.round(Number(n)).toLocaleString('pt-BR'); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var role = function () { var u = curUser(); return String((u && u.role) || '').toUpperCase(); };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var pode = function () { var r = role(); return !isMesa() && !giaOutroHub() && (r === 'ADMIN' || r === 'LIDER' || r === 'LÍDER' || r === 'SUPERVISOR' || r === 'GESTOR'); };
  /* login de outro hub não grava escala, metas nem nomes de Campo Grande */
  var outroHub = function () { var c = global.GIA_CENTRAL; return !!(c && c.outroHub && c.outroHub()); };
  var barrado = function () { if (!outroHub()) return false; alert('O seu login é de outro hub. A escala de Campo Grande não pode ser alterada por ele.'); return true; };
  var hoje = function () { return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); };
  var opsKey = function (v) { var d = String(v || '').replace(/\D/g, ''); return d ? 'ops' + d : ''; };
  var gdb = function () { try { return typeof db !== 'undefined' ? db : null; } catch (_) { return null; } };

  var FUN = [
    { id: 'bip', nome: 'Bipador (recebimento)', un: 'pacotes/h', meta: 1000, auto: true },
    { id: 'etiq', nome: 'Etiquetador (recebimento)', un: 'pacotes/h', meta: 1000 },
    { id: 'rua', nome: 'Rua (gaiolas)', un: 'pacotes/h', meta: 250 },
    { id: 'exped', nome: 'Expedição / conferência', un: 'pacotes/h', meta: 300 },
    { id: 'vol', nome: 'Volumoso', un: 'volumosos/h', meta: 60 }
  ];
  var TURNO = { AM: { ondas: ['AM1', 'AM2'], ini: '00:00', fim: '09:00' }, PM: { ondas: ['PM'], ini: '09:00', fim: '20:00' } };
  var S = { day: hoje(), turno: new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }) < '09' ? 'AM' : 'PM', esc: null, meta: null, nomes: {}, bound: '', off: null, dirty: false };

  function bind() {
    var d = fbdb(); if (!d || !pode()) return;
    var key = S.day + '/' + S.turno; if (S.bound === key) return; S.bound = key;
    if (S.off) { try { S.off(); } catch (_) {} }
    var r = d.ref('giaFm/escalas/' + key), f = function (sn) { if (!S.dirty) { S.esc = sn.val() || {}; render(); } };
    r.on('value', f, function () {}); S.off = function () { r.off('value', f); };
    if (!S.meta) d.ref('giaFm/escalaMeta').on('value', function (sn) { S.meta = sn.val() || {}; render(); }, function () {});
    if (!S.nomesOn) { S.nomesOn = true; d.ref('giaFm/opsNomes').on('value', function (sn) { S.nomes = sn.val() || {}; }, function () {}); }
  }
  function meta(id) { var m = S.meta && Number(S.meta[id]); if (m > 0) return m; return FUN.filter(function (f) { return f.id === id; })[0].meta; }
  /* cadastro de nomes: aprende com quem aparece no SPX (recebimento) e com o que o líder digita */
  function nomeDe(ops) {
    var k = opsKey(ops); if (!k) return '';
    if (S.nomes[k]) return S.nomes[k];
    try { var m = global.GIA_CENTRAL.hourlyModel(); var o = (m.operators || []).filter(function (x) { return opsKey(x.ops) === k; })[0]; if (o && o.name) return o.name; } catch (_) {}
    return '';
  }
  function aprenderNomes() {
    var d = fbdb(); if (!d || outroHub()) return; var up = {};
    try { (global.GIA_CENTRAL.hourlyModel().operators || []).forEach(function (o) { var k = opsKey(o.ops); if (k && o.name && S.nomes[k] !== o.name) up[k] = String(o.name).slice(0, 60); }); } catch (_) {}
    if (Object.keys(up).length) d.ref('giaFm/opsNomes').update(up).catch(function () {});
  }

  /* janela do turno (s) */
  function janela() {
    var t = (S.esc && S.esc.ini) ? S.esc : TURNO[S.turno], base = Date.parse(S.day + 'T00:00:00-04:00') / 1000;
    var hs = function (v) { var p = String(v || '00:00').split(':'); return Number(p[0]) * 3600 + Number(p[1] || 0) * 60; };
    var a = base + hs(t.ini), b = base + hs(t.fim); if (b <= a) b += 86400; return [a, b];
  }
  function horasPessoa(p, jw) {
    var base = Date.parse(S.day + 'T00:00:00-04:00') / 1000, hs = function (v) { var x = String(v || '').split(':'); return x.length > 1 ? Number(x[0]) * 3600 + Number(x[1]) * 60 : null; };
    var a = p && p.ent ? base + hs(p.ent) : jw[0], b = p && p.sai ? base + hs(p.sai) : jw[1]; if (b <= a) b += 86400;
    var agora = Date.now() / 1000; if (S.day === hoje() && b > agora) b = Math.max(a + 900, agora);
    return Math.max(0.25, (b - a) / 3600);
  }
  /* dados do G.ia / SPX */
  function pacotesTurno() {
    var g = gdb(); if (!g || !g.turnos) return [];
    var out = []; TURNO[S.turno].ondas.forEach(function (w) { var t = g.turnos[w]; if (t && (!t.operationDay || t.operationDay === S.day)) out = out.concat(t.pacotes || []); }); return out;
  }
  function rotasTurno() {
    var g = gdb(); if (!g || !g.turnos) return [];
    var out = []; TURNO[S.turno].ondas.forEach(function (w) { var t = g.turnos[w]; if (t && (!t.operationDay || t.operationDay === S.day)) out = out.concat(t.rotas || []); }); return out;
  }
  function ruasDoRomaneio() {
    var m = {}; pacotesTurno().forEach(function (p) { var c = String(p.cageOriginal || p.rotaAtual || '').toUpperCase(); var l = (c.match(/^([A-Z]+)-?\d/) || [])[1]; if (l) m[l] = (m[l] || 0) + 1; });
    var val = {}; rotasTurno().forEach(function (r) { var l = (String(r.cage || '').toUpperCase().match(/^([A-Z]+)-?\d/) || [])[1]; if (!l) return; val[l] = val[l] || { tot: 0, ok: 0 }; val[l].tot++; if (r.auditStatus === 'VALIDATED') val[l].ok++; });
    return Object.keys(m).sort().map(function (l) { return { l: l, pac: m[l], rotas: val[l] ? val[l].tot : 0, ok: val[l] ? val[l].ok : 0 }; });
  }
  function recebidoNoTurno(jw) {
    try { var m = global.GIA_CENTRAL.hourlyModel(), t = m.team || [], base = Date.parse(S.day + 'T00:00:00-04:00') / 1000, s = 0; for (var h = 0; h < 24; h++) { var meio = base + h * 3600 + 1800; if (meio >= jw[0] && meio < jw[1]) s += Number(t[h] || 0); } return s; } catch (_) { return null; }
  }
  function bipadores(jw) {
    try {
      var m = global.GIA_CENTRAL.hourlyModel(), base = Date.parse(S.day + 'T00:00:00-04:00') / 1000;
      return (m.operators || []).map(function (o) { var tot = 0, hs = 0; for (var h = 0; h < 24; h++) { var meio = base + h * 3600 + 1800; if (meio >= jw[0] && meio < jw[1] && o.h[h] > 0) { tot += o.h[h]; hs++; } } return { ops: o.ops, nome: o.name, tot: tot, horas: Math.max(1, hs) }; }).filter(function (x) { return x.tot > 0; });
    } catch (_) { return []; }
  }
  function expedicao() {
    var g = gdb(), cages = {}; rotasTurno().forEach(function (r) { cages[String(r.cage || '').toUpperCase()] = 1; });
    var por = {}; ((g && g.historicoRotasMesa) || []).forEach(function (h) { if (Object.keys(cages).length && !cages[String(h.rota || '').toUpperCase()]) return; var k = opsKey(h.ops) || String(h.ops || ''); var r = por[k] || (por[k] = { ops: h.ops, rotas: 0, pac: 0, seg: 0, falt: 0, inc: 0 }); r.rotas++; r.pac += Number(h.done || h.total || 0); r.seg += Number(h.durationSec || 0); r.falt += Number(h.falt || 0); r.inc += Number(h.inc || 0); });
    return por;
  }
  function volumosos() { return pacotesTurno().filter(function (p) { return /^VOLUMOSO/.test(String(p.tipo || '')); }).length; }

  /* nota justa */
  function nota(rate, id) { if (rate == null) return null; var p = rate / meta(id) * 100; return { p: p, show: Math.min(100, p), extra: p > 100 ? p - 100 : 0 }; }
  function notaHtml(n) {
    if (!n) return '<span style="color:var(--text-muted)">—</span>';
    var c = n.p >= 90 ? '#22c55e' : n.p >= 70 ? '#f59e0b' : '#fb7185';
    return '<div style="min-width:120px"><div style="height:8px;border-radius:6px;background:rgba(255,255,255,.08);overflow:hidden"><div style="width:' + n.show.toFixed(0) + '%;height:100%;background:' + c + '"></div></div><b style="color:' + c + '">' + nf(n.show) + '%</b>' + (n.extra ? ' <span title="acima da meta">⭐ +' + nf(n.extra) + '%</span>' : '') + '</div>';
  }
  function linhaPessoa(f, p, prod, horas, detalhe) {
    var rate = prod != null ? prod / horas : null;
    return '<tr><td>' + esc(f) + '</td><td><b>' + esc(p.nome || nomeDe(p.ops) || '—') + '</b><br><small style="color:var(--text-muted)">' + esc(p.ops || '') + '</small></td><td>' + (prod == null ? '—' : nf(prod)) + '</td><td>' + (horas ? (Math.round(horas * 10) / 10).toString().replace('.', ',') + ' h' : '—') + '</td><td>' + (rate == null ? '—' : nf(rate)) + '</td><td>' + esc(detalhe || '') + '</td><td>' + notaHtml(nota(rate, f === 'Bipador (recebimento)' ? 'bip' : f === 'Etiquetador (recebimento)' ? 'etiq' : /^Rua/.test(f) ? 'rua' : f === 'Expedição / conferência' ? 'exped' : 'vol')) + '</td></tr>';
  }

  /* ---------- tela ---------- */
  function slot(func, i, p, extra) {
    p = p || {};
    return '<div style="display:flex;gap:6px;align-items:center;margin:3px 0;flex-wrap:wrap"><input class="form-control" style="width:120px" placeholder="OPS" value="' + esc(p.ops || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="ops"' + (extra || '') + '>' +
      '<input class="form-control" style="width:200px" placeholder="Nome (vem sozinho)" value="' + esc(p.nome || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="nome"' + (extra || '') + '>' +
      '<input class="form-control" style="width:90px" type="time" title="entrada (vazio = início do turno)" value="' + esc(p.ent || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="ent"' + (extra || '') + '>' +
      '<input class="form-control" style="width:90px" type="time" title="saída (vazio = fim do turno)" value="' + esc(p.sai || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="sai"' + (extra || '') + '></div>';
  }
  function lista(func, arr, minimo) { var a = (arr || []).slice(); while (a.length < minimo) a.push({}); return a.map(function (p, i) { return slot(func, i, p); }).join('') + '<button class="btn btn-sm btn-secondary" data-esc-add="' + func + '">+ pessoa</button>'; }
  function render() {
    var root = $('escalas-root'); if (!root || !$('view-escalas') || !$('view-escalas').classList.contains('active')) return;
    if (!pode()) { root.innerHTML = '<div class="fm-glass">Acesso só para líder, supervisor e admin.</div>'; return; }
    var foco = doc.activeElement; if (foco && foco.getAttribute && foco.getAttribute('data-esc-f')) return;
    var E = S.esc || {}, jw = janela(), ruas = ruasDoRomaneio();
    var rec = recebidoNoTurno(jw), bips = bipadores(jw), exp = expedicao(), nVol = volumosos();
    var rows = '';
    bips.forEach(function (b) { rows += linhaPessoa('Bipador (recebimento)', { ops: b.ops, nome: b.nome }, b.tot, b.horas, 'automático pelo SPX'); });
    var et = (E.etiq || []).filter(function (p) { return p.ops || p.nome; });
    et.forEach(function (p) { var h = horasPessoa(p, jw); rows += linhaPessoa('Etiquetador (recebimento)', p, rec == null ? null : Math.round(rec / et.length), h, 'recebido no turno ÷ ' + et.length + ' etiquetador(es)'); });
    ruas.forEach(function (r) { var ps = ((E.ruas || {})[r.l] || []).filter(function (p) { return p.ops || p.nome; }); var feito = r.rotas ? Math.round(r.pac * r.ok / r.rotas) : 0; ps.forEach(function (p) { rows += linhaPessoa('Rua ' + r.l, p, Math.round(feito / ps.length), horasPessoa(p, jw), r.ok + '/' + r.rotas + ' rotas validadas · ' + nf(r.pac) + ' pacotes na rua ÷ ' + ps.length); }); });
    (E.exped || []).filter(function (p) { return p.ops || p.nome; }).forEach(function (p) { var x = exp[opsKey(p.ops)] || exp[p.ops] || null; rows += linhaPessoa('Expedição / conferência', p, x ? x.pac : 0, horasPessoa(p, jw), x ? x.rotas + ' rotas · média ' + nf(x.seg / x.rotas / 60) + ' min/rota' + (x.falt ? ' · ' + x.falt + ' faltas' : '') : 'sem rota conferida nas mesas'); });
    var vl = (E.vol || []).filter(function (p) { return p.ops || p.nome; });
    vl.forEach(function (p) { rows += linhaPessoa('Volumoso', p, Math.round(nVol / vl.length), horasPessoa(p, jw), nf(nVol) + ' volumosos no turno ÷ ' + vl.length); });
    var metaRow = FUN.map(function (f) { return '<label style="font-size:12px;display:inline-flex;flex-direction:column;margin-right:10px">' + esc(f.nome) + '<input class="form-control" style="width:110px" type="number" min="1" value="' + meta(f.id) + '" data-esc-meta="' + f.id + '"><small style="color:var(--text-muted)">' + esc(f.un) + '</small></label>'; }).join('');
    root.innerHTML =
      '<div class="fm-main"><div class="fm-glass"><div class="fm-gt"><span style="font-size:20px">Escalas & Produção</span><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
      '<input type="date" class="form-control" style="width:auto" value="' + esc(S.day) + '" data-esc-day>' +
      '<select class="form-control" style="width:auto" data-esc-turno><option value="AM"' + (S.turno === 'AM' ? ' selected' : '') + '>Turno AM</option><option value="PM"' + (S.turno === 'PM' ? ' selected' : '') + '>Turno PM</option></select>' +
      'Início <input type="time" class="form-control" style="width:auto" value="' + esc(E.ini || TURNO[S.turno].ini) + '" data-esc-ini> Fim <input type="time" class="form-control" style="width:auto" value="' + esc(E.fim || TURNO[S.turno].fim) + '" data-esc-fim>' +
      '<button class="btn btn-primary btn-sm" data-esc-save>Salvar escala</button></span></div>' +
      (E.at ? '<div style="font-size:12px;color:var(--text-muted)">salva por ' + esc(E.by || '—') + ' em ' + new Date(E.at).toLocaleString('pt-BR', { timeZone: TZ }) + '</div>' : '<div style="font-size:12px;color:#fcd34d">Escala deste turno ainda não salva.</div>') + '</div>' +
      '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Produção do turno ' + esc(S.turno) + ' — nota justa por função</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Função</th><th>Auxiliar</th><th>Produção</th><th>Horas</th><th>Por hora</th><th>Como foi medido</th><th>Nota (meta da função)</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" style="color:var(--text-muted)">Monte a escala na aba "Montar a escala". O bipador aparece sozinho quando o SPX tiver leitura do turno.</td></tr>') + '</tbody></table></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Nota = produção por hora ÷ meta da função × 100. Vai até 100%; quem passa ganha ⭐ +x%. Cada função tem a sua meta, então 100% vale o mesmo para todos. Horas = entrada/saída da pessoa (ou o turno inteiro).</div>' +
      '<details style="margin-top:8px"><summary style="cursor:pointer;font-size:13px">Metas por função (editáveis)</summary><div style="margin-top:6px">' + metaRow + '<button class="btn btn-sm btn-secondary" data-esc-metasave>Salvar metas</button></div></details></div>' +
      '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Montar a escala · digite o OPS e o nome aparece</div>' +
      '<div class="fm-gridc2"><div><b>Etiquetador (recebimento)</b>' + lista('etiq', E.etiq, 1) + '<div style="height:10px"></div><b>Expedição / conferência</b>' + lista('exped', E.exped, 1) + '<div style="height:10px"></div><b>Volumoso</b>' + lista('vol', E.vol, 1) + '<p style="font-size:12px;color:var(--text-muted)">O bipador do recebimento não precisa entrar: vem do SPX.</p></div>' +
      '<div><b>Ruas</b> <small style="color:var(--text-muted)">(letras das gaiolas do romaneio do turno, 2 auxiliares por rua)</small>' + (ruas.length ? ruas.map(function (r) { return '<div style="margin:8px 0;padding:6px 8px;border:1px solid rgba(255,255,255,.08);border-radius:8px"><b>Rua ' + esc(r.l) + '</b> <small style="color:var(--text-muted)">' + nf(r.pac) + ' pacotes · ' + r.rotas + ' rotas</small>' + lista('rua:' + r.l, (E.ruas || {})[r.l], 2) + '</div>'; }).join('') : '<p style="color:var(--text-muted)">Carregue o romaneio do turno para aparecerem as ruas.</p>') + '</div></div></div></div>';
  }

  /* ---------- edição ---------- */
  function arrDe(func) { var E = S.esc = S.esc || {}; if (func.indexOf('rua:') === 0) { var l = func.slice(4); E.ruas = E.ruas || {}; return E.ruas[l] = E.ruas[l] || []; } return E[func] = E[func] || []; }
  doc.addEventListener('input', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return; var f = t.getAttribute('data-esc-f'); if (!f) return;
    S.dirty = true; var a = arrDe(f), i = Number(t.getAttribute('data-esc-i')), k = t.getAttribute('data-esc-k'); a[i] = a[i] || {}; a[i][k] = t.value;
    if (k === 'ops') { var n = nomeDe(t.value); var box = t.parentNode.querySelector('[data-esc-k="nome"]'); if (n && box && !box.value) { box.value = n; a[i].nome = n; } }
  }, true);
  doc.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-esc-day')) { S.day = t.value || hoje(); S.bound = ''; S.dirty = false; S.esc = null; bind(); render(); }
    if (t.hasAttribute('data-esc-turno')) { S.turno = t.value; S.bound = ''; S.dirty = false; S.esc = null; bind(); render(); }
    if (t.hasAttribute('data-esc-ini')) { S.esc = S.esc || {}; S.esc.ini = t.value; S.dirty = true; }
    if (t.hasAttribute('data-esc-fim')) { S.esc = S.esc || {}; S.esc.fim = t.value; S.dirty = true; }
  }, true);
  doc.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    var add = t.getAttribute('data-esc-add'); if (add) { arrDe(add).push({}); S.dirty = true; var f0 = doc.activeElement; if (f0 && f0.blur) f0.blur(); render(); return; }
    if (t.hasAttribute('data-esc-save')) { salvar(); return; }
    if (t.hasAttribute('data-esc-metasave')) { if (barrado()) return; var m = {}; doc.querySelectorAll('[data-esc-meta]').forEach(function (x) { var v = Number(x.value); if (v > 0) m[x.getAttribute('data-esc-meta')] = v; }); var d = fbdb(); if (d) d.ref('giaFm/escalaMeta').set(m).then(function () { alert('Metas salvas.'); }).catch(function (er) { alert('Não salvou: ' + er.message); }); }
  }, true);
  function limpa(a) { return (a || []).filter(function (p) { return p && (p.ops || p.nome); }).map(function (p) { return { ops: opsKey(p.ops) || String(p.ops || '').slice(0, 20), nome: String(p.nome || nomeDe(p.ops) || '').slice(0, 60), ent: p.ent || '', sai: p.sai || '' }; }); }
  function salvar() {
    if (barrado()) return; var d = fbdb(); if (!d || !pode()) return; var E = S.esc || {}, u = curUser();
    var out = { ini: E.ini || TURNO[S.turno].ini, fim: E.fim || TURNO[S.turno].fim, etiq: limpa(E.etiq), exped: limpa(E.exped), vol: limpa(E.vol), ruas: {}, by: String((u && (u.name || u.username)) || ''), at: new Date().toISOString() };
    Object.keys(E.ruas || {}).forEach(function (l) { var a = limpa(E.ruas[l]); if (a.length) out.ruas[l] = a; });
    var nomes = {}; [].concat(out.etiq, out.exped, out.vol).concat([].concat.apply([], Object.keys(out.ruas).map(function (l) { return out.ruas[l]; }))).forEach(function (p) { var k = opsKey(p.ops); if (k && p.nome) nomes[k] = p.nome; });
    d.ref('giaFm/escalas/' + S.day + '/' + S.turno).set(out).then(function () { if (Object.keys(nomes).length) d.ref('giaFm/opsNomes').update(nomes); S.dirty = false; alert('Escala do turno ' + S.turno + ' salva.'); }).catch(function (er) { alert('Não salvou: ' + er.message); });
  }

  /* ---------- menu ---------- */
  function inject() {
    if (!$('view-escalas')) { var holder = doc.querySelector('.content-scroll') || ($('view-auditoria-alertas') && $('view-auditoria-alertas').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-escalas" class="view-section"><div id="escalas-root" data-gia-no-translate></div></section>'); }
    var anchor = doc.querySelector('.nav-item[onclick*="view-recebimento"]'), btn = doc.querySelector('[data-esc-nav]');
    if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-esc-nav', '1'); btn.setAttribute('onclick', "openView('view-escalas','Produtividade / Escalas & Produção',this)"); btn.textContent = 'Escalas & Produção'; anchor.parentNode.insertBefore(btn, anchor.nextSibling); }
    if (btn) btn.style.display = pode() ? '' : 'none';
    if (typeof global.openView === 'function' && !global.openView.__esc) {
      var p0 = global.openView, w = function (v) { var r = p0.apply(this, arguments); if (v === 'view-escalas') { try { bind(); render(); } catch (er) { console.warn('[GIA-ESC]', er); } } return r; };
      w.__esc = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function tick() { try { inject(); } catch (_) {} try { if (pode()) { bind(); aprenderNomes(); } } catch (_) {} }
  setInterval(tick, 5000); setTimeout(tick, 2800);
  setInterval(function () { try { if (!S.dirty) render(); } catch (_) {} }, 20000);
  global.GIA_ESCALAS = { render: render, nomeDe: nomeDe };
})(typeof window !== 'undefined' ? window : globalThis);
