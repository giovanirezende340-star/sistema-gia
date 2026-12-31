/* G.ia — Escalas & Produção dos auxiliares (LM). Líder, supervisor, gestor e admin veem e editam tudo; analista, Parcel e auxiliar de inventário só preenchem as ruas (nome e OPS), sem ver nota de ninguém (pedido do Giovani, 30/12/2026).
 * O mesmo quadro das ruas abre dentro de Erros de Sorting e Etiqueta (#err-escala). Cada rua é gravada sozinha: várias pessoas preenchem ao mesmo tempo sem apagar a rua da outra.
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
  var pode = function () { var r = role(); return !isMesa() && (r === 'ADMIN' || r === 'LIDER' || r === 'LÍDER' || r === 'SUPERVISOR' || r === 'GESTOR'); };
  var podeRuas = function () { return pode() || (!isMesa() && role() === 'ANALISTA' && !outroHub()); };
  /* login de outro hub não grava escala, metas nem nomes de Campo Grande */
  var outroHub = function () { var c = global.GIA_CENTRAL; return !!(c && c.outroHub && c.outroHub()); };
  var barrado = function () { if (!outroHub()) return false; alert('O seu login é de outro hub. A escala de Campo Grande não pode ser alterada por ele.'); return true; };
  var hoje = function () { return GIA_VIRADA.dia(); };
  var opsKey = function (v) { var d = String(v || '').replace(/\D/g, ''); return d ? 'ops' + d : ''; };
  var gdb = function () { try { return typeof db !== 'undefined' ? db : null; } catch (_) { return null; } };

  var FUN = [
    { id: 'bip', nome: 'Bipador (recebimento)', un: 'pacotes/h', meta: 1000, auto: true },
    { id: 'etiq', nome: 'Etiquetador (recebimento)', un: 'pacotes/h', meta: 1000 },
    { id: 'rua', nome: 'Rua (gaiolas)', un: 'pacotes/h', meta: 250 },
    { id: 'exped', nome: 'Expedição / conferência', un: 'pacotes/h', meta: 300 },
    { id: 'vol', nome: 'Volumoso', un: 'volumosos/h', meta: 60 }
  ];
  /* o AM começa quando o dia da operação começa: 21:00 da véspera (gia-virada.js) ou 00:00, antes da troca */
  function turnoDe(t) { var x = TURNO[t || S.turno], n = GIA_VIRADA.noite(S.day); return { ini: x.ini === '00:00' && n < 24 ? n + ':00' : x.ini, fim: x.fim }; }
  var TURNO = { AM: { ondas: ['AM1', 'AM2'], ini: '00:00', fim: '09:00' }, PM: { ondas: ['PM'], ini: '09:00', fim: '20:00' } };
  var S = { day: hoje(), turno: 'AM', esc: null, meta: null, nomes: {}, bound: '', off: null, dirty: false, mud: {}, rem: null, extra: {}, msg: '', diaMao: false };
  S.turno = turnoAgora();
  function turnoAgora() { var h = new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }) % 24; return h < 9 || h >= GIA_VIRADA.noite(hoje()) ? 'AM' : 'PM'; }          // depois da virada das 21h é o AM do dia seguinte
  /* segundos de "HH:MM" nesse dia: às 22:00 do dia 31 é a noite do dia 30 */
  function segDe(v) { var p = String(v || '00:00').split(':'); return GIA_VIRADA.hora(S.day, p[0]) / 1000 + Number(p[1] || 0) * 60; }
  function troca() { S.bound = ''; S.dirty = false; S.mud = {}; S.esc = S.rem = null; S.extra = {}; S.msg = ''; bind(); render(); }

  function bind() {
    var d = fbdb(); if (!d || !podeRuas()) return;
    var key = S.day + '/' + S.turno; if (S.bound === key) return; S.bound = key;
    if (S.off) { try { S.off(); } catch (_) {} }
    var r = d.ref('giaFm/escalas/' + key), f = function (sn) {   // o que chega do banco entra; o que a pessoa está digitando fica
      S.lido = key; S.rem = sn.val() || {}; var n = JSON.parse(JSON.stringify(S.rem)), v = S.esc || {};
      Object.keys(S.mud).forEach(function (m) { if (m.indexOf('rua:') === 0) { n.ruas = n.ruas || {}; n.ruas[m.slice(4)] = (v.ruas || {})[m.slice(4)] || []; } else n[m] = v[m]; });
      S.esc = n; render();
    };
    S.lido = ''; r.on('value', f, function () { S.msg = 'O banco não deixou ler a escala.'; render(); }); S.off = function () { r.off('value', f); };
    if (!S.meta && pode()) d.ref('giaFm/escalaMeta').on('value', function (sn) { S.meta = sn.val() || {}; render(); }, function () {});
    if (!S.nomesOn) { S.nomesOn = true; d.ref('giaFm/opsNomes').on('value', function (sn) { S.nomes = sn.val() || {}; render(); }, function () {}); }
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
    var t = (S.esc && S.esc.ini) ? S.esc : turnoDe(), a = segDe(t.ini), b = segDe(t.fim); if (b <= a) b += 86400; return [a, b];
  }
  function horasPessoa(p, jw) {
    var a = p && p.ent ? segDe(p.ent) : jw[0], b = p && p.sai ? segDe(p.sai) : jw[1]; if (b <= a) b += 86400;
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
  /* ruas para preencher: as do romaneio, as já gravadas e as acrescentadas à mão. Aparelho sem romaneio também mostra a escala. */
  function ruasEscala() {
    var l = ruasDoRomaneio(), tem = {}; l.forEach(function (r) { tem[r.l] = 1; });
    Object.keys((S.esc && S.esc.ruas) || {}).concat(Object.keys(S.extra)).forEach(function (k) { if (!tem[k]) { tem[k] = 1; l.push({ l: k, pac: null, rotas: null }); } });
    return l.sort(function (a, b) { return a.l.length - b.l.length || a.l.localeCompare(b.l); });
  }
  function recebidoNoTurno(jw) {
    try { var m = global.GIA_CENTRAL.hourlyModel(), t = m.team || [], s = 0; for (var h = 0; h < 24; h++) { var meio = GIA_VIRADA.hora(S.day, h) / 1000 + 1800; if (meio >= jw[0] && meio < jw[1]) s += Number(t[h] || 0); } return s; } catch (_) { return null; }
  }
  function bipadores(jw) {
    try {
      var m = global.GIA_CENTRAL.hourlyModel();
      return (m.operators || []).map(function (o) { var tot = 0, hs = 0; for (var h = 0; h < 24; h++) { var meio = GIA_VIRADA.hora(S.day, h) / 1000 + 1800; if (meio >= jw[0] && meio < jw[1] && o.h[h] > 0) { tot += o.h[h]; hs++; } } return { ops: o.ops, nome: o.name, tot: tot, horas: Math.max(1, hs) }; }).filter(function (x) { return x.tot > 0; });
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
  function slot(func, i, p, simples) {
    p = p || {}; var extra = ' autocomplete="off"';
    if (simples) return '<div style="display:flex;gap:6px;margin:6px 0"><input class="form-control" style="width:38%;min-width:0;min-height:44px" inputmode="numeric" placeholder="OPS" aria-label="OPS" value="' + esc(p.ops || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="ops"' + extra + '><input class="form-control" style="flex:1;min-width:0;min-height:44px" placeholder="Nome" aria-label="Nome" value="' + esc(p.nome || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="nome"' + extra + '></div>';
    return '<div style="display:flex;gap:6px;align-items:center;margin:3px 0;flex-wrap:wrap"><input class="form-control" style="width:120px" placeholder="OPS" value="' + esc(p.ops || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="ops"' + extra + '>' +
      '<input class="form-control" style="width:200px" placeholder="Nome (vem sozinho)" value="' + esc(p.nome || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="nome"' + extra + '>' +
      '<input class="form-control" style="width:90px" type="time" title="entrada (vazio = início do turno)" value="' + esc(p.ent || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="ent"' + extra + '>' +
      '<input class="form-control" style="width:90px" type="time" title="saída (vazio = fim do turno)" value="' + esc(p.sai || '') + '" data-esc-f="' + func + '" data-esc-i="' + i + '" data-esc-k="sai"' + extra + '></div>';
  }
  function lista(func, arr, minimo, simples) { var a = (arr || []).slice(); while (a.length < minimo) a.push({}); return a.map(function (p, i) { return slot(func, i, p, simples); }).join('') + '<button class="btn btn-sm btn-secondary" data-esc-add="' + func + '">+ pessoa</button>'; }
  function aviso() { return '<div aria-live="polite" style="font-size:13px;margin-top:6px;color:' + (S.erro ? '#fca5a5' : '#86efac') + '">' + esc(S.msg) + '</div>'; }
  function salva() { return '<div data-esc-estado>' + estado() + '</div>'; }
  function estado() {
    var E = S.esc || {};
    if (S.dirty) return '<div style="font-size:12px;color:#fcd34d">Há mudança sem salvar.</div>';
    return E.at ? '<div style="font-size:12px;color:var(--text-muted)">Última gravação: ' + esc(E.by || '—') + ' em ' + new Date(E.at).toLocaleString('pt-BR', { timeZone: TZ }) + '</div>' : '<div style="font-size:12px;color:#fcd34d">' + (S.lido ? 'Escala deste turno ainda não salva.' : 'Lendo a escala…') + '</div>';
  }
  function blocoRuas(simples) {
    var ruas = ruasEscala(), E = S.esc || {};
    return (ruas.length ? ruas.map(function (r) { return '<div style="margin:8px 0;padding:6px 8px;border:1px solid rgba(255,255,255,.08);border-radius:8px"><b>Rua ' + esc(r.l) + '</b>' + (r.pac == null ? '' : ' <small style="color:var(--text-muted)">' + nf(r.pac) + ' pacotes · ' + r.rotas + ' rotas</small>') + lista('rua:' + r.l, (E.ruas || {})[r.l], 2, simples) + '</div>'; }).join('') : '<p style="color:var(--text-muted)">O romaneio deste turno ainda não chegou neste aparelho. Acrescente as ruas pela letra.</p>') +
      '<div style="display:flex;gap:6px;align-items:center;margin-top:8px"><input class="form-control" style="width:90px;text-transform:uppercase" maxlength="2" placeholder="Letra" aria-label="Letra da rua" data-esc-letra><button type="button" class="btn btn-sm btn-secondary" data-esc-nova>+ rua</button></div>';
  }
  function selTurno() { return '<select class="form-control" style="width:auto" aria-label="Turno" data-esc-turno><option value="AM"' + (S.turno === 'AM' ? ' selected' : '') + '>Turno AM</option><option value="PM"' + (S.turno === 'PM' ? ' selected' : '') + '>Turno PM</option></select>'; }
  /* só as ruas: para quem não é da liderança e para a tela de erros */
  function quadroRuas() {
    var bt = '<button type="button" class="btn btn-primary" style="min-height:44px" data-esc-save>Salvar escala</button>';
    return '<div class="fm-glass"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><b style="font-size:18px">Escala das ruas</b><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="date" class="form-control" style="width:auto" aria-label="Dia da escala" value="' + esc(S.day) + '" data-esc-day>' + selTurno() + bt + '</span></div>' + salva() + aviso() +
      '<div style="font-size:13px;color:var(--text-muted);margin-top:6px">Digite o OPS e o nome aparece, se o G.ia já conhecer a pessoa. Se não, escreva o nome.</div>' + blocoRuas(true) + '<div style="margin-top:12px">' + bt + '</div></div>';
  }
  function ativa(v) { var e = $(v); return !!(e && e.classList.contains('active')); }
  function render() {
    var foco0 = doc.activeElement; if (foco0 && foco0.getAttribute && (foco0.getAttribute('data-esc-f') || foco0.hasAttribute('data-esc-letra'))) return;
    var err = $('err-escala'); if (err && ativa('view-erros') && !err.hidden) { err.innerHTML = podeRuas() ? quadroRuas() : ''; return; }
    var root = $('escalas-root'); if (!root || !ativa('view-escalas')) return;
    if (!podeRuas()) { root.innerHTML = '<div class="fm-glass">A escala é preenchida por líder, supervisor, gestor, analista e auxiliar de inventário.</div>'; return; }
    if (!pode()) { root.innerHTML = quadroRuas(); return; }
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
      selTurno() +
      'Início <input type="time" class="form-control" style="width:auto" value="' + esc(E.ini || turnoDe().ini) + '" data-esc-ini> Fim <input type="time" class="form-control" style="width:auto" value="' + esc(E.fim || TURNO[S.turno].fim) + '" data-esc-fim>' +
      '<button class="btn btn-primary btn-sm" data-esc-save>Salvar escala</button></span></div>' +
      salva() + aviso() + '</div>' +
      '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Produção do turno ' + esc(S.turno) + ' — nota justa por função</div><div style="overflow:auto"><table class="data-table"><thead><tr><th>Função</th><th>Auxiliar</th><th>Produção</th><th>Horas</th><th>Por hora</th><th>Como foi medido</th><th>Nota (meta da função)</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" style="color:var(--text-muted)">Monte a escala na aba "Montar a escala". O bipador aparece sozinho quando o SPX tiver leitura do turno.</td></tr>') + '</tbody></table></div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-top:6px">Nota = produção por hora ÷ meta da função × 100. Vai até 100%; quem passa ganha ⭐ +x%. Cada função tem a sua meta, então 100% vale o mesmo para todos. Horas = entrada/saída da pessoa (ou o turno inteiro).</div>' +
      '<details style="margin-top:8px"><summary style="cursor:pointer;font-size:13px">Metas por função (editáveis)</summary><div style="margin-top:6px">' + metaRow + '<button class="btn btn-sm btn-secondary" data-esc-metasave>Salvar metas</button></div></details></div>' +
      '<div class="fm-glass" style="margin-top:12px"><div class="fm-gt">Montar a escala · digite o OPS e o nome aparece</div>' +
      '<div class="fm-gridc2"><div><b>Etiquetador (recebimento)</b>' + lista('etiq', E.etiq, 1) + '<div style="height:10px"></div><b>Expedição / conferência</b>' + lista('exped', E.exped, 1) + '<div style="height:10px"></div><b>Volumoso</b>' + lista('vol', E.vol, 1) + '<p style="font-size:12px;color:var(--text-muted)">O bipador do recebimento não precisa entrar: vem do SPX.</p></div>' +
      '<div><b>Ruas</b> <small style="color:var(--text-muted)">(letras das gaiolas do romaneio do turno, 2 auxiliares por rua)</small>' + blocoRuas(false) + '</div></div></div></div>';
  }

  /* ---------- edição ---------- */
  function diz(t, erro) { S.msg = t; S.erro = !!erro; render(); }
  function pedeSalvar() { diz('Salve a escala antes de trocar o dia ou o turno.', true); }
  function novaRua() { var c = doc.querySelector('.view-section.active [data-esc-letra]'), l = c ? c.value.toUpperCase().trim() : ''; if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur(); if (!/^[A-Z]{1,2}$/.test(l)) { diz('Escreva só a letra da rua.', true); return; } S.extra[l] = 1; diz(''); }
  doc.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target && e.target.hasAttribute && e.target.hasAttribute('data-esc-letra')) { e.preventDefault(); novaRua(); } });
  function arrDe(func) { var E = S.esc = S.esc || {}; if (func.indexOf('rua:') === 0) { var l = func.slice(4); E.ruas = E.ruas || {}; return E.ruas[l] = E.ruas[l] || []; } return E[func] = E[func] || []; }
  doc.addEventListener('input', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return; var f = t.getAttribute('data-esc-f'); if (!f) return;
    S.dirty = true; S.mud[f] = 1; S.msg = ''; doc.querySelectorAll('[data-esc-estado]').forEach(function (x) { x.innerHTML = estado(); }); var a = arrDe(f), i = Number(t.getAttribute('data-esc-i')), k = t.getAttribute('data-esc-k'); a[i] = a[i] || {}; a[i][k] = t.value;
    if (k === 'ops') { var n = nomeDe(t.value); var box = t.parentNode.querySelector('[data-esc-k="nome"]'); if (box && (!box.value || box.value === box.getAttribute('data-auto')) && box.value !== n) { box.value = n; a[i].nome = n; box.setAttribute('data-auto', n); } }
  }, true);
  doc.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-esc-day')) { if (S.dirty) { pedeSalvar(); return; } S.day = t.value || hoje(); S.diaMao = S.day !== hoje(); troca(); }
    if (t.hasAttribute('data-esc-turno')) { if (S.dirty) { pedeSalvar(); return; } S.turno = t.value; troca(); }
    if (t.hasAttribute('data-esc-ini')) { S.esc = S.esc || {}; S.esc.ini = t.value; S.dirty = true; S.mud.ini = 1; }
    if (t.hasAttribute('data-esc-fim')) { S.esc = S.esc || {}; S.esc.fim = t.value; S.dirty = true; S.mud.fim = 1; }
  }, true);
  doc.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    var add = t.getAttribute('data-esc-add'); if (add) { var ad = arrDe(add); while (ad.length < (add.indexOf('rua:') ? 1 : 2)) ad.push({}); ad.push({}); var f0 = doc.activeElement; if (f0 && f0.blur) f0.blur(); render(); return; }
    if (t.hasAttribute('data-esc-nova')) { novaRua(); return; }
    if (t.hasAttribute('data-esc-save')) { if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur(); salvar(); return; }
    if (t.hasAttribute('data-esc-metasave')) { if (barrado()) return; var m = {}; doc.querySelectorAll('[data-esc-meta]').forEach(function (x) { var v = Number(x.value); if (v > 0) m[x.getAttribute('data-esc-meta')] = v; }); var d = fbdb(); if (d) d.ref('giaFm/escalaMeta').set(m).then(function () { alert('Metas salvas.'); }).catch(function (er) { alert('Não salvou: ' + er.message); }); }
  }, true);
  function limpa(a) { return (a || []).filter(function (p) { return p && (p.ops || p.nome); }).map(function (p) { return { ops: opsKey(p.ops) || String(p.ops || '').slice(0, 20), nome: String(p.nome || nomeDe(p.ops) || '').slice(0, 60), ent: p.ent || '', sai: p.sai || '' }; }); }
  /* grava só o que a pessoa mudou: cada rua (e cada função) é um pedaço separado */
  function salvar() {
    if (barrado()) return; var d = fbdb(); if (!d || !podeRuas()) return; var E = S.esc || {}, u = curUser(), mud = Object.keys(S.mud), key = S.day + '/' + S.turno, turno = S.turno, up = {}, nomes = {}, antes = {};
    if (!mud.length) { diz('Nada mudou desde a última gravação.'); return; }
    if (S.lido !== key) { diz('A escala ainda não foi lida do banco. Confira a internet e tente de novo.', true); return; }
    var valor = function (f) { return f === 'ini' || f === 'fim' ? (S.esc || {})[f] : limpa(f.indexOf('rua:') ? (S.esc || {})[f] : ((S.esc || {}).ruas || {})[f.slice(4)]); };
    mud.forEach(function (f) {
      var v = valor(f); antes[f] = JSON.stringify(v); up[f.indexOf('rua:') ? f : 'ruas/' + f.slice(4)] = v && v.length ? v : null;
      if (Array.isArray(v)) v.forEach(function (p) { var k = opsKey(p.ops); if (k && p.nome && S.nomes[k] !== p.nome) nomes[k] = p.nome; });
    });
    if (!E.at) { up.ini = E.ini || turnoDe(turno).ini; up.fim = E.fim || TURNO[turno].fim; }
    up.by = String((u && (u.name || u.username)) || ''); up.at = new Date().toISOString();
    diz('Salvando… Não feche esta tela.');
    d.ref('giaFm/escalas/' + key).update(up).then(function () {
      if (Object.keys(nomes).length) d.ref('giaFm/opsNomes').update(nomes).catch(function () {});
      if (S.day + '/' + S.turno !== key) return;
      mud.forEach(function (f) { if (JSON.stringify(valor(f)) === antes[f]) delete S.mud[f]; }); S.dirty = Object.keys(S.mud).length > 0;
      diz('Escala do turno ' + turno + ' salva. Já aparece para todos.');
    }).catch(function (er) { diz('Não salvou: ' + er.message, true); });
  }

  /* ---------- menu ---------- */
  function inject() {
    if (!$('view-escalas')) { var holder = doc.querySelector('.content-scroll') || ($('view-auditoria-alertas') && $('view-auditoria-alertas').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="view-escalas" class="view-section"><div id="escalas-root" data-gia-no-translate></div></section>'); }
    var anchor = doc.querySelector('.nav-item[onclick*="view-recebimento"]'), btn = doc.querySelector('[data-esc-nav]');
    if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-esc-nav', '1'); btn.setAttribute('onclick', "openView('view-escalas','Produtividade / Escalas & Produção',this)"); btn.textContent = 'Escalas & Produção'; anchor.parentNode.insertBefore(btn, anchor.nextSibling); }
    if (btn) btn.style.display = podeRuas() ? '' : 'none';
    if (typeof global.openView === 'function' && !global.openView.__esc) {
      var p0 = global.openView, w = function (v) { var r = p0.apply(this, arguments); if (v === 'view-escalas') { try { bind(); render(); } catch (er) { console.warn('[GIA-ESC]', er); } } return r; };
      w.__esc = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function tick() { try { inject(); } catch (_) {} try { var err = $('err-escala'), vendo = ativa('view-escalas') || (err && !err.hidden && ativa('view-erros'));
    /* tela aberta desde ontem: passa para o dia de hoje, senão a escala ia para o dia errado */
    if (!S.dirty && !S.diaMao && S.day !== hoje()) { S.day = hoje(); S.turno = turnoAgora(); if (S.bound) troca(); }
    if (pode()) { bind(); aprenderNomes(); } else if (vendo) bind(); } catch (_) {} }
  setInterval(tick, 5000); setTimeout(tick, 2800);
  setInterval(function () { try { if (!S.dirty) render(); } catch (_) {} }, 20000);
  global.GIA_ESCALAS = { render: function () { bind(); render(); }, nomeDe: nomeDe, podeRuas: podeRuas };
})(typeof window !== 'undefined' ? window : globalThis);
