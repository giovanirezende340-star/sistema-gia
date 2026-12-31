/* G.ia — Incorretos na conferência (pacote achado na rota errada).
 * SOMA ao sistema: não altera nada existente. Só LÊ o que a extensão grava (somente leitura do SPX) e escreve avisos/ações dentro do G.ia.
 * Dados no Firebase (giaFm/...):
 *   incorretos/<dia>/<VT>__<BR>  extensão: br, achadoEm, ops, nome, detectado, rotaCertaSpx, resultado{BUSCADO|NAO_BUSCADO_PROVISORIO}
 *                                extensão ou G.ia: rotaCerta e rotaCertaAt (romaneio), foraRomaneio, outraOnda, mesmaRota (valem até aparecer a rota certa)
 *                                G.ia: peguei{by,at}, salvamento{by,at}
 *                                mesa: avisado{at,mesa,ops,nome} e avisoOrigem{...}, a 1ª vez que o aviso chegou na tela (quem usa é gia-avisos.js)
 *   vtRotas/<dia>/<pc>           extensão: rotas da VT [rota, AT, status, ops, nome, fim]
 *   incorretosDiag/<dia>/<pc>    extensão: rotas em conferência e quantos incorretos cada uma tem
 *   lmApiEstado/<dia>/<pc>       extensão: saúde da leitura (sessão do SPX)
 *   mesaOps/<dia>/<ops>          G.ia: quem está logado em qual mesa (login da mesa)
 * Sem dados de cliente em nenhum desses caminhos. */
(function (global) {
  'use strict';
  if (global.GIA_INC) return;
  var doc = document, TZ = 'America/Campo_Grande', VIEW = 'view-incorretos';
  var S = { day: '', recs: {}, mesaOps: {}, vtRotas: {}, diag: {}, lmApi: {}, started: false, unsubs: [], f: { sit: '', rota: '', mesa: '', ops: '' }, openDiag: false, romSig: '', notified: {} };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var normOps = function (v) { return String(v || '').toLowerCase().replace(/^\s*ops\s*/, '').replace(/\s+/g, ''); };
  var hhmm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—'; };
  var dayKey = function (v) { try { if (typeof giaDayKey === 'function') return giaDayKey(v); } catch (_) {} var p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v || Date.now())); return p; };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var gdb = function () { try { return typeof db !== 'undefined' ? db : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var mesaSess = function () { try { return typeof mesaSession !== 'undefined' ? mesaSession : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var who = function () { var u = curUser(), m = mesaSess(); return m ? m.mesa + ' (' + m.ops + ')' : (u ? (u.name || u.id || 'G.ia') : 'G.ia'); };
  var dur = function (ms) { if (!(ms >= 0)) return '—'; var m = Math.floor(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min'; };

  /* ---------- Firebase ---------- */
  function bind() {
    var d = fbdb(); if (!d) return;
    var day = S.day || dayKey();
    if (S.started && S.boundDay === day) return;
    S.unsubs.forEach(function (u) { try { u(); } catch (_) {} }); S.unsubs = []; S.started = true; S.boundDay = day;
    var on = function (path, apply) { var r = d.ref(path); var h = r.on('value', function (sn) { apply(sn.val() || {}); renderAll(); }, function () {}); S.unsubs.push(function () { r.off('value', h); }); };
    on('giaFm/incorretos/' + day, function (v) { S.recs = v; });
    on('giaFm/mesaOps/' + day, function (v) { S.mesaOps = v; });
    on('giaFm/vtRotas/' + day, function (v) { S.vtRotas = v; });
    on('giaFm/incorretosDiag/' + day, function (v) { S.diag = v; });
    on('giaFm/lmApiEstado/' + day, function (v) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = { at: v[k] && v[k].at, estado: v[k] && v[k].estado, ver: v[k] && v[k].ver, station: v[k] && v[k].station }; }); S.lmApi = o; });
  }
  function write(path, value) { var d = fbdb(); if (!d) return Promise.reject(new Error('sem Firebase')); return value === null ? d.ref(path).remove() : d.ref(path).set(value); }
  var base = function () { return 'giaFm/incorretos/' + (S.boundDay || dayKey()); };

  /* ---------- login da mesa -> Firebase (mesa + OPS) ---------- */
  function publishMesa() {
    var m = mesaSess(); if (!m || !m.ops || !fbdb()) return;
    var day = dayKey();
    write('giaFm/mesaOps/' + day + '/' + normOps(m.ops).replace(/[.#$\/\[\]]/g, '_'), { mesa: m.mesa, ops: m.ops, at: Date.now() }).catch(function () {});
  }
  function clearMesa(m) {
    if (!m || !m.ops || !fbdb()) return;
    write('giaFm/mesaOps/' + dayKey() + '/' + normOps(m.ops).replace(/[.#$\/\[\]]/g, '_'), null).catch(function () {});
  }
  function wrapMesaLogin() {
    if (typeof global.entrarNaMesa === 'function' && !global.entrarNaMesa.__inc) {
      var a = global.entrarNaMesa; var w = function () { var r = a.apply(this, arguments); setTimeout(publishMesa, 200); return r; }; w.__inc = true; global.entrarNaMesa = w;
    }
    if (typeof global.sairDaMesa === 'function' && !global.sairDaMesa.__inc) {
      var b = global.sairDaMesa; var w2 = function () { var m = mesaSess(); var r = b.apply(this, arguments); clearMesa(m); return r; }; w2.__inc = true; global.sairDaMesa = w2;
    }
  }

  /* ---------- rota certa pelo romaneio (só nome da rota vai ao Firebase, nunca endereço) ---------- */
  /* A extensão já faz isso sozinha (1.9.54). Aqui é a reserva, para quando ela não consegue ler o romaneio.
   * "Fora do romaneio" nunca é definitivo: o romaneio da onda pode chegar depois da bipagem. */
  var ONDAS = ['AM1', 'AM2', 'PM'];
  function atsDaVt() { var v = vtAtual(), m = {}; ((v && v.rotas) || []).forEach(function (x) { m[String(x[1]).toUpperCase()] = x[0]; }); return m; }
  function resolveRotas() {
    if (isMesa() || !fbdb()) return;
    /* romaneio de outro hub não serve para dizer a rota certa de Campo Grande */
    var c = global.GIA_CENTRAL, t = (gdb() || {}).turnos || {}, dia = S.boundDay || dayKey();
    if ((c && c.outroHub && c.outroHub()) || Object.keys(t).some(function (k) { return t[k] && t[k].deOutroHub && (t[k].pacotes || []).length; })) return;
    var ondas = ONDAS.filter(function (o) { return t[o] && (t[o].pacotes || []).length && (t[o].operationDay || dia) === dia; });
    var falta = Object.keys(S.recs).filter(function (k) { var r = S.recs[k]; return r && r.br && !r.rotaCerta && !r.rotaCertaSpx && !r.resultado && !r.salvamento; }).slice(0, 80);
    if (!ondas.length || !falta.length) return;
    var ats = atsDaVt(), sig = falta.join() + '|' + ondas.map(function (o) { return o + (t[o].syncVersion || '') + t[o].pacotes.length; }).join() + '|' + Object.keys(ats).join();
    if (S.romSig === sig) return; S.romSig = sig;                                             // nada mudou: não percorre o romaneio de novo
    var quero = {}, bate = {}, upd = {}; falta.forEach(function (k) { quero[String(S.recs[k].br).toUpperCase()] = []; });
    ondas.forEach(function (o) { t[o].pacotes.forEach(function (p) {
      var at = String(p.at || '').trim().toUpperCase(); if (at && ats[at]) bate[o] = 1;
      var l = quero[String(p.spxTn || '').toUpperCase().replace(/\s/g, '')], rota = String(p.cageOriginal || p.rotaAtual || '').trim(); if (l && rota) l.push({ o: o, rota: rota, at: at });
    }); });
    falta.forEach(function (k) {
      var r = S.recs[k], l = quero[String(r.br).toUpperCase()], a = l.filter(function (x) { return x.at && ats[x.at]; })[0], v = l.filter(function (x) { return bate[x.o]; }), u = v.pop() || l[l.length - 1], n = {};
      if (a) { if (a.at === String(r.at || '').toUpperCase()) n.mesmaRota = true; else { n.rotaCerta = ats[a.at] || a.rota; n.rotaCertaAt = a.at; } }
      else if (u && !bate[u.o] && /^AT/.test(u.at)) n.outraOnda = u.o + ' · ' + u.rota;                                  // mesma gaiola em outra onda: não avisar a mesa errada
      else if (u) n.rotaCerta = u.rota;
      else n.foraRomaneio = true;
      if (n.rotaCerta) { n.rotaCertaFonte = 'romaneio'; n.foraRomaneio = n.outraOnda = n.mesmaRota = null; }
      else if (r.outraOnda || r.mesmaRota) return;                                             // a extensão já sabe mais
      Object.keys(n).forEach(function (f) { if ((r[f] == null ? null : r[f]) !== n[f]) upd[k + '/' + f] = n[f]; });
    });
    if (Object.keys(upd).length) fbdb().ref(base()).update(upd).catch(function () { S.romSig = ''; });
  }

  /* ---------- estado derivado de cada incorreto ---------- */
  function vtAtual() { var b = null; Object.keys(S.vtRotas).forEach(function (pc) { var v = S.vtRotas[pc]; if (v && Array.isArray(v.rotas) && (!b || Date.parse(v.at || 0) > Date.parse(b.at || 0))) b = v; }); return b; }
  function rotaInfo(rota, at) {
    var best = null;
    Object.keys(S.vtRotas).forEach(function (pc) {
      var v = S.vtRotas[pc]; if (!v || !Array.isArray(v.rotas)) return;
      if (best && Number(best.t) >= Date.parse(v.at || 0)) return;
      var hit = v.rotas.filter(function (x) { return at ? String(x[1]).toUpperCase() === at : x[0] === rota; })[0];
      if (hit) best = { t: Date.parse(v.at || 0), at: hit[1], status: hit[2], ops: hit[3], nome: hit[4], fim: hit[5] };
    });
    return best;
  }
  function mesaDe(ops) {
    var e = S.mesaOps[normOps(ops)]; if (!e) return null;
    if (e.at && Date.now() - Number(e.at) > 45 * 60000) return null;           // sem sinal há 45 min: considera deslogado
    return e;
  }
  function derive(key, r) {
    var certa = r.rotaCertaSpx || r.rotaCerta || '';
    var rc = certa ? rotaInfo(certa, r.rotaCertaSpx ? '' : r.rotaCertaAt) : null;
    var onde = mesaDe(r.ops);
    var o = { key: key, r: r, certa: certa, rc: rc, ondeMesa: onde && onde.mesa, quem: '', destMesa: null, destOps: '', tipo: '' };
    if (!certa) { o.tipo = 'FORA'; o.quem = r.outraOnda ? 'É de outra onda: ' + r.outraOnda : r.mesmaRota ? 'O romaneio diz que é desta mesma rota: conferir' : r.foraRomaneio ? 'Fora do romaneio de hoje (até agora)' : 'Procurando a rota certa'; }
    else if (!rc || rc.status === 1 || rc.status === 0) { o.tipo = 'AGUARDA'; o.quem = 'Aguardando conferência (avisa a mesa quando abrir)'; }
    else if (rc.status === 4) { o.tipo = 'FINAL'; o.quem = 'Rota finalizada ' + hhmm((rc.fim || 0) * 1000) + ' — já saiu'; }
    else {
      o.destOps = rc.ops; var dm = mesaDe(rc.ops);
      if (dm) { o.tipo = 'MESA'; o.destMesa = dm.mesa; o.quem = dm.mesa + ' · [ops' + rc.ops + '] ' + rc.nome; }
      else { o.tipo = 'SEMMESA'; o.quem = 'Operador sem mesa no G.ia · [ops' + rc.ops + '] ' + rc.nome; }
    }
    var res = r.resultado && r.resultado.tipo;
    o.det = Date.parse(r.detectado || 0) || 0;
    // rota certa já tinha fechado quando o pacote foi achado: não há mais como buscar antes de finalizar (decidido aqui, sem esperar a extensão)
    o.jaSaiu = o.tipo === 'FINAL' && rc.fim > 0 && rc.fim * 1000 <= o.det;
    o.sit = res === 'BUSCADO' ? 'Resolvido (saiu na rota certa)' : r.salvamento ? 'Levado ao salvamento' : r.peguei ? 'Peguei'
      : o.jaSaiu ? 'Rota já saiu (tratar)' : res === 'NAO_BUSCADO_PROVISORIO' || o.tipo === 'FINAL' ? 'Não buscado' : o.tipo === 'FORA' ? 'Sem rota certa' : 'Pendente';
    o.aberto = o.sit === 'Pendente' || o.sit === 'Sem rota certa' || o.sit === 'Rota já saiu (tratar)';
    o.fimMs = r.salvamento ? r.salvamento.at : r.peguei ? r.peguei.at : (r.resultado && Date.parse(r.resultado.em || 0)) || 0;
    return o;
  }
  function all() { return Object.keys(S.recs).map(function (k) { return derive(k, S.recs[k] || {}); }).filter(function (o) { return o.r && o.r.br; }).sort(function (a, b) { return b.det - a.det; }); }

  /* ---------- ações (só dentro do G.ia) ---------- */
  function act(key, kind) { var c = global.GIA_CENTRAL; if (c && c.outroHub && c.outroHub()) { alert('O seu login é de outro hub. Os incorretos de Campo Grande não podem ser alterados por ele.'); return; } write(base() + '/' + key + '/' + kind, { by: who(), at: Date.now() }).catch(function (e) { console.warn('[GIA-INC]', e); }); }
  global.giaIncAct = act;
  global.giaIncFilter = function (k, v) { S.f[k] = v; renderLeader(); };
  global.giaIncExport = function () {
    var rows = [['BR', 'Achado na rota', 'OPS', 'Nome', 'Mesa onde foi achado', 'Rota certa', 'Quem está com a rota certa', 'Situação', 'Detectado', 'Resolvido/Peguei']];
    all().forEach(function (o) { rows.push([o.r.br, o.r.achadoEm, o.r.ops, o.r.nome, o.ondeMesa || '', o.certa || 'Sem rota certa', o.quem, o.sit, o.det ? new Date(o.det).toLocaleString('pt-BR', { timeZone: TZ }) : '', o.fimMs ? new Date(o.fimMs).toLocaleString('pt-BR', { timeZone: TZ }) : '']); });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
    var a = doc.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'incorretos-' + (S.boundDay || dayKey()) + '.csv'; doc.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  };
  global.giaIncDay = function (v) { if (v) { S.day = v; S.recs = {}; bind(); renderAll(); } };

  /* ---------- tela do líder / inventário ---------- */
  var COLORS = { 'Pendente': '#f59e0b', 'Rota já saiu (tratar)': '#f97316', 'Peguei': '#38bdf8', 'Levado ao salvamento': '#a78bfa', 'Resolvido (saiu na rota certa)': '#22c55e', 'Não buscado': '#ef4444', 'Sem rota certa': '#94a3b8' };
  function health() {
    var best = null; Object.keys(S.lmApi).forEach(function (k) { var v = S.lmApi[k]; if (v && v.at && (!best || Date.parse(v.at) > Date.parse(best.at))) best = v; });
    if (!best) return { ok: false, msg: 'Sem sinal da extensão do LM (nenhum PC enviou leitura).' };
    var age = Date.now() - Date.parse(best.at);
    if (best.estado && best.estado.ok === false) return { ok: false, msg: 'Monitor de incorretos parado — ' + (best.estado.tipo === 'SESSAO' ? 'sessão do SPX caiu' : best.estado.tipo === 'ESTACAO' ? 'SPX está em outra estação' : (best.estado.msg || 'erro de leitura')) + ' (' + hhmm(Date.parse(best.at)) + ').' };
    if (age > 3 * 60000) return { ok: false, msg: 'Monitor de incorretos SEM SINAL há ' + dur(age) + ' — confira a extensão no PC do LM (popup: Guardião e SPX direto).' };
    return { ok: true, msg: 'Monitor ativo · última leitura ' + hhmm(Date.parse(best.at)) + ' (há ' + Math.round(age / 1000) + ' s) · atraso esperado de ~30–60 s.' };
  }

  function vtSummary() {
    var best = null; Object.keys(S.vtRotas).forEach(function (pc) { var v = S.vtRotas[pc]; if (v && Array.isArray(v.rotas) && (!best || Date.parse(v.at || 0) > Date.parse(best.at || 0))) best = v; });
    if (!best) return null;
    var r = best.rotas, c = { conf: [], aguarda: 0, fim: 0, total: r.length };
    r.forEach(function (x) { if (x[2] === 2) c.conf.push(x); else if (x[2] === 4) c.fim++; else c.aguarda++; });
    c.at = Date.parse(best.at || 0); c.vt = best.vt; return c;
  }
  function stat(list) {
    var by = function (f) { return list.filter(f).length; };
    return { det: list.length, buscados: by(function (o) { return o.sit.indexOf('Resolvido') === 0; }), nao: by(function (o) { return o.sit === 'Não buscado' || o.sit === 'Rota já saiu (tratar)'; }), pend: by(function (o) { return o.sit === 'Pendente'; }), fora: by(function (o) { return o.tipo === 'FORA'; }), aguarda: by(function (o) { return o.tipo === 'AGUARDA' && o.aberto; }), semmesa: by(function (o) { return o.tipo === 'SEMMESA' && o.aberto; }), pegos: by(function (o) { return o.sit === 'Peguei'; }), salv: by(function (o) { return o.sit === 'Levado ao salvamento'; }) };
  }
  function rank(list, keyFn, title, cols) {
    var m = {}; list.forEach(function (o) { var k = keyFn(o); if (!k) return; (m[k] = m[k] || []).push(o); });
    var rows = Object.keys(m).map(function (k) { return { k: k, n: m[k].length, l: m[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 12);
    return '<div class="panel-box" style="flex:1;min-width:260px"><div class="panel-title"><span>' + title + '</span></div>' + (rows.length ? '<table><thead><tr><th>' + cols[0] + '</th><th>' + cols[1] + '</th>' + (cols[2] ? '<th>' + cols[2] + '</th>' : '') + '</tr></thead><tbody>' + rows.map(function (r) {
      var extra = ''; if (cols[2]) { var b = r.l.filter(function (o) { return o.sit.indexOf('Resolvido') === 0; }); var nb = r.l.filter(function (o) { return o.sit === 'Não buscado'; }); var tempos = b.map(function (o) { return o.fimMs - o.det; }).filter(function (x) { return x >= 0; }); extra = '<td>' + b.length + ' buscou · ' + nb.length + ' não · ' + (tempos.length ? 'média ' + dur(tempos.reduce(function (a, c) { return a + c; }, 0) / tempos.length) : '—') + '</td>'; }
      return '<tr><td>' + esc(r.k) + '</td><td>' + r.n + '</td>' + extra + '</tr>'; }).join('') + '</tbody></table>' : '<div style="color:var(--text-muted)">Sem dados.</div>') + '</div>';
  }

  /* a extensão precisa ler o romaneio para achar a rota certa sozinha: se não consegue, o líder fica sabendo */
  function romAviso() {
    var b = null; Object.keys(S.diag).forEach(function (pc) { var d = S.diag[pc]; if (d && d.rom && (!b || String(d.at) > String(b.at))) b = d; });
    var o = b && b.rom.ondas ? Object.keys(b.rom.ondas) : [], t = !b ? '' : b.rom.erro ? 'A extensão não conseguiu ler o romaneio: ' + b.rom.erro + '. Enquanto isso, deixe um G.ia aberto com o romaneio.' : !o.length ? 'Romaneio de hoje ainda não está na nuvem. Sem ele, a mesa só é avisada quando o SPX disser a rota certa.' : '';
    return t ? '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:rgba(245,158,11,.12);color:#fcd34d">' + esc(t) + '</div>' : '';
  }
  function vtPanel() {
    var v = vtSummary(); if (!v) return '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:rgba(148,163,184,.12)">Rotas da VT: sem leitura ainda.</div>';
    var age = Math.max(0, Math.round((Date.now() - v.at) / 1000)), stale = age > 90;
    var chip = function (n, l, col) { return '<span style="display:inline-flex;gap:6px;align-items:baseline;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.07);margin-right:8px"><strong style="font-size:20px;color:' + col + '">' + n + '</strong><small>' + l + '</small></span>'; };
    var inc = {}; Object.keys(S.diag).forEach(function (pc) { var d = S.diag[pc]; if (d && Array.isArray(d.emConferencia)) d.emConferencia.forEach(function (x) { inc[x.rota] = x.incorretos || 0; }); });
    var rows = v.conf.map(function (x) { var m = mesaDe(x[3]); return '<tr><td><strong>' + esc(x[0]) + '</strong></td><td>[ops' + esc(x[3]) + '] ' + esc(x[4]) + '</td><td>' + esc(m ? m.mesa : 'sem mesa no G.ia') + '</td><td>' + (inc[x[0]] == null ? '—' : inc[x[0]]) + '</td></tr>'; }).join('');
    return '<div style="margin-bottom:12px"><div style="margin-bottom:8px">' + chip(v.conf.length, 'em conferência', '#38bdf8') + chip(v.aguarda, 'aguardando conferência', '#f59e0b') + chip(v.fim, 'finalizadas (já saíram)', '#94a3b8') +
      '<small style="color:' + (stale ? '#fca5a5' : 'var(--text-muted)') + '">VT ' + esc(v.vt || '') + ' · atualizado há ' + age + ' s' + (stale ? ' — leitura atrasada' : '') + '</small></div>' +
      (v.conf.length ? '<div style="overflow:auto"><table><thead><tr><th>Rota em conferência</th><th>Quem confere</th><th>Mesa no G.ia</th><th>Incorretos lidos</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') + '</div>';
  }
  function renderLeader() {
    var root = $('inc-root'); if (!root) return;
    var list = all(), st = stat(list), h = health(), f = S.f;
    var shown = list.filter(function (o) { return (!f.sit || o.sit === f.sit) && (!f.rota || (o.r.achadoEm + ' ' + o.certa).toLowerCase().indexOf(f.rota.toLowerCase()) >= 0) && (!f.mesa || String((o.ondeMesa || '') + ' ' + (o.destMesa || '')).toLowerCase().indexOf(f.mesa.toLowerCase()) >= 0) && (!f.ops || (String(o.r.ops) + ' ' + String(o.destOps)).indexOf(normOps(f.ops)) >= 0); });
    var card = function (n, l, c) { return '<div class="stat-card" style="min-width:120px"><div style="font-size:11px;color:var(--text-muted)">' + l + '</div><div style="font-size:26px;font-weight:700;' + (c ? 'color:' + c : '') + '">' + n + '</div></div>'; };
    var sits = Object.keys(COLORS);
    var diagRows = []; Object.keys(S.diag).forEach(function (pc) { var d = S.diag[pc]; if (d && Array.isArray(d.emConferencia)) d.emConferencia.forEach(function (r) { diagRows.push([r.rota, r.nome ? '[ops' + r.ops + '] ' + r.nome : '—', r.incorretos || 0, r.inicio ? hhmm(r.inicio * 1000) : '—', (mesaDe(r.ops) || {}).mesa || 'sem mesa no G.ia']); }); });
    var rowsHtml = shown.map(function (o) {
      var age = o.aberto ? Date.now() - o.det : (o.fimMs ? o.fimMs - o.det : 0), bar = !o.aberto ? 'transparent' : age > 30 * 60000 ? '#ef4444' : age > 10 * 60000 ? '#f59e0b' : '#22c55e';
      var btn = o.sit === 'Pendente' || o.sit === 'Não buscado' || o.sit === 'Sem rota certa' || o.sit === 'Rota já saiu (tratar)' ? '<button class="btn btn-secondary btn-sm" onclick="giaIncAct(\'' + esc(o.key) + '\',\'peguei\')">Peguei</button> <button class="btn btn-secondary btn-sm" onclick="giaIncAct(\'' + esc(o.key) + '\',\'salvamento\')">Levado ao salvamento</button>' : '';
      return '<tr style="border-left:3px solid ' + bar + '"><td><strong>' + esc(o.r.br) + '</strong></td><td>' + esc(o.r.achadoEm) + ' · ' + esc(o.ondeMesa || 'sem mesa') + '<br><small>[ops' + esc(o.r.ops) + '] ' + esc(o.r.nome) + '</small></td><td>' + esc(o.certa || '—') + '</td><td>' + esc(o.quem) + '</td><td><span style="color:' + (COLORS[o.sit] || '#fff') + ';font-weight:600">' + esc(o.sit) + '</span></td><td><small>detectado ' + hhmm(o.det) + (o.fimMs ? '<br>fechou ' + hhmm(o.fimMs) : '') + '<br>' + (o.aberto ? 'aberto há ' + dur(age) : (o.sit === 'Não buscado' ? 'rota fechou sem ele' : 'levou ' + dur(age))) + '</small></td><td>' + btn + '</td></tr>';
    }).join('');
    root.innerHTML =
      '<div class="panel-box"><div class="panel-title"><span>Incorretos na conferência</span><span style="display:flex;gap:8px;align-items:center"><input type="date" value="' + esc(S.boundDay || dayKey()) + '" onchange="giaIncDay(this.value)" class="form-control" style="width:auto"><button class="btn btn-secondary btn-sm" onclick="giaIncExport()">Exportar CSV</button></span></div>' +
      '<div style="padding:8px 12px;border-radius:10px;margin-bottom:10px;background:' + (h.ok ? 'rgba(34,197,94,.12)' : 'rgba(239,68,68,.16)') + ';color:' + (h.ok ? '#86efac' : '#fca5a5') + '">' + esc(h.msg) + '</div>' +
      romAviso() + vtPanel() +
      '<div style="padding:6px 12px;border-radius:10px;margin-bottom:10px;background:rgba(245,158,11,.12);color:#fcd34d">Relatório <strong>provisório</strong> — o resultado de quem não buscou só fecha depois da confirmação do piso (Parcel Sweeper ou backlog do dia seguinte).</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">' + card(st.det, 'Detectados') + card(st.buscados, 'Buscados', '#22c55e') + card(st.nao, 'Não buscados / rota já saiu', '#ef4444') + card(st.pend, 'Pendentes', '#f59e0b') + card(st.aguarda, 'Aguardando conferência') + card(st.semmesa, 'Operador sem mesa') + card(st.fora, 'Sem rota certa', '#94a3b8') + card(st.pegos + st.salv, 'Peguei / salvamento') + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><select class="form-control" style="width:auto" onchange="giaIncFilter(\'sit\',this.value)"><option value="">Todas as situações</option>' + sits.map(function (s) { return '<option' + (f.sit === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<input class="form-control" style="width:130px" placeholder="Rota" value="' + esc(f.rota) + '" onchange="giaIncFilter(\'rota\',this.value)"><input class="form-control" style="width:130px" placeholder="Mesa" value="' + esc(f.mesa) + '" onchange="giaIncFilter(\'mesa\',this.value)"><input class="form-control" style="width:130px" placeholder="OPS" value="' + esc(f.ops) + '" onchange="giaIncFilter(\'ops\',this.value)"></div>' +
      '<div style="overflow:auto"><table><thead><tr><th>BR</th><th>Onde foi achado</th><th>Rota certa</th><th>Quem está com a rota certa</th><th>Situação</th><th>Horários</th><th></th></tr></thead><tbody>' + (rowsHtml || '<tr><td colspan="7" style="color:var(--text-muted)">Nenhum incorreto detectado neste dia.</td></tr>') + '</tbody></table></div></div>' +
      '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px">' +
      rank(list, function (o) { return o.r.nome ? '[ops' + o.r.ops + '] ' + o.r.nome : ''; }, 'Quem bipou o incorreto (origem do erro)', ['Operador', 'Qtd']) +
      rank(list.filter(function (o) { return o.rc && o.rc.nome; }), function (o) { return '[ops' + o.rc.ops + '] ' + o.rc.nome; }, 'Quem deveria buscar (rota certa)', ['Operador', 'Qtd', 'Resultado']) +
      rank(list, function (o) { return o.r.achadoEm; }, 'Rotas que mais mandam incorretos', ['Rota', 'Qtd']) +
      rank(list, function (o) { return o.certa; }, 'Rotas que mais recebem incorretos', ['Rota', 'Qtd']) + '</div>' +
      '<details style="margin-top:12px"' + (S.openDiag ? ' open' : '') + ' ontoggle="GIA_INC.setDiag(this.open)"><summary style="cursor:pointer">Diagnóstico: rotas em conferência agora (comparar com o SPX)</summary><div style="overflow:auto"><table><thead><tr><th>Rota</th><th>Quem confere</th><th>Incorretos lidos</th><th>Início</th><th>Mesa no G.ia</th></tr></thead><tbody>' + (diagRows.length ? diagRows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') : '<tr><td colspan="5" style="color:var(--text-muted)">Nenhuma rota em conferência.</td></tr>') + '</tbody></table></div></details>';
  }

  /* ---------- card de vidro na mesa certa (só quem está conferindo a rota certa recebe) ---------- */
  function beep() { try { var C = global.AudioContext || global.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination); o.start(); setTimeout(function () { o.stop(); c.close(); }, 220); } catch (_) {} }
  function renderMesaCards() {
    var m = mesaSess(); var host = $('inc-mesa-cards');
    if (!m || !isMesa()) { if (host) host.remove(); return; }
    var mine = normOps(m.ops);
    var list = all().filter(function (o) { return o.tipo === 'MESA' && normOps(o.destOps) === mine && o.sit === 'Pendente'; });
    if (!host) { host = doc.createElement('div'); host.id = 'inc-mesa-cards'; host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;flex-direction:column;gap:10px;max-width:380px'; doc.body.appendChild(host); }
    var fresh = list.filter(function (o) { return !S.notified[o.key]; });
    if (fresh.length) { fresh.forEach(function (o) { S.notified[o.key] = 1; if (!o.r.avisado) fbdb().ref(base() + '/' + o.key + '/avisado').transaction(function (v) { return v ? undefined : { at: firebase.database.ServerValue.TIMESTAMP, mesa: m.mesa, ops: mine, nome: (o.rc && o.rc.nome) || '' }; }, null, false).catch(function () {}); }); beep(); }
    host.innerHTML = list.map(function (o) {
      return '<div style="background:rgba(30,41,59,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.35);color:#fff">' +
        '<div style="font-weight:700;margin-bottom:4px">📦 ' + esc(o.r.br) + ' foi bipado na ' + esc(o.ondeMesa || 'mesa não identificada') + ' (rota ' + esc(o.r.achadoEm) + ') por [ops' + esc(o.r.ops) + '] ' + esc(o.r.nome) + '.</div>' +
        '<div style="font-size:13px;opacity:.9;margin-bottom:8px">Após finalizar a rota <strong>' + esc(o.certa) + '</strong>: caso ninguém tenha levado o pacote até você, favor buscar. Detectado há ' + dur(Date.now() - o.det) + '.</div>' +
        '<button class="btn btn-primary btn-sm" onclick="giaIncAct(\'' + esc(o.key) + '\',\'peguei\')">Peguei</button></div>'; }).join('');
  }

  /* ---------- pacotes errados para levar: a mesma lista da Triagem (mesa.html), dentro da tela do auto add (Inventário, "Voltaram da rota"; pedido do Giovani, 30/12/2026) ----------
     Quem leva os pacotes vê de qual mesa pegar e para qual mesa vai. "Levei" grava o mesmo "peguei" das mesas: some daqui e das duas mesas. */
  function paraLevar() {
    var vt = vtAtual(), t = Date.now(), l = { ja: [], espera: 0 };
    all().forEach(function (o) {
      var r = o.r, f = o.rc && Number(o.rc.fim) * 1000 || 0;
      if (!o.certa || !o.rc || r.peguei || r.salvamento || (r.resultado && r.resultado.tipo === 'BUSCADO') || normOps(o.rc.ops) === normOps(r.ops)) return;
      if (vt && r.vt && vt.vt && r.vt !== vt.vt && (r.rotaCertaSpx || !r.rotaCertaAt)) return;      // a gaiola se repete na outra onda
      if (o.rc.status === 2) l.ja.push(o); else if (o.rc.status === 4) { if (t - Math.max(f, Math.min(o.det, t)) < 10 * 60000) { o.fechou = true; l.ja.push(o); } } else l.espera++;
    });
    l.ja.sort(function (a, b) { return (a.fechou ? 1 : 0) - (b.fechou ? 1 : 0) || b.det - a.det; }); return l;
  }
  function levarHtml() {
    var vazio = function (t) { return '<div class="fm-glass"><div class="fm-gt">Notificações das mesas</div><div style="color:var(--text-muted);font-size:13px">' + t + '</div></div>'; };
    if (S.day && S.day !== dayKey()) return vazio('A tela Incorretos está aberta em outro dia. Volte para hoje para ver os avisos de agora.');
    if (!vtAtual()) return vazio('Ainda não há leitura da conferência de hoje.');
    var l = paraLevar(), v = vtAtual(), velha = v && Date.now() - Date.parse(v.at || 0) > 3 * 60000;
    var um = function (rot, ops, nome, fim) { var m = mesaDe(ops); return '<div style="flex:1;min-width:190px"><div style="font-size:12px;color:#fecaca">' + rot + '</div><div style="font-size:34px;line-height:1.15;font-weight:800;color:#fde047">' + (m ? esc(m.mesa.toUpperCase()) : '<span style="font-size:18px">Mesa não informada</span>') + '</div><div style="font-size:13px;color:#fff">' + esc(nome || 'sem nome no SPX') + ' · OPS ' + esc(normOps(ops) || '—') + fim + '</div></div>'; };
    return '<div class="fm-glass" style="margin-bottom:14px"><div class="fm-gt">Notificações das mesas: pacotes para levar' + (l.ja.length ? ' (' + l.ja.length + ')' : '') + '</div>' +
      '<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">Bipados na rota errada, por erro de sorting ou de etiqueta. Pegue na gaiola de erros da mesa que bipou e leve para a mesa da rota certa.' + (velha ? ' A leitura do SPX parou às ' + hhmm(Date.parse(v.at || 0)) + '.' : '') + '</div>' +
      (l.ja.slice(0, S.levarTudo ? 200 : 6).map(function (o) {
        return '<div style="display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;border:1px solid #ef4444;background:rgba(127,29,29,.55);border-radius:12px;padding:12px 14px;margin-top:8px"><div style="min-width:110px"><div style="font-size:12px;color:#fecaca">Rota</div><div style="font-size:34px;line-height:1.15;font-weight:800;color:#fde047;white-space:nowrap">' + esc(o.certa) + '</div><div style="font-size:13px;color:#fff">bipado na ' + esc(o.r.achadoEm || '—') + '</div></div>' + um('Pegar na gaiola de erros da', o.r.ops, o.r.nome, '') + um('Levar para', o.rc.ops, o.rc.nome, '') +
          '<div style="min-width:170px;font-size:13px;color:#fff"><b>' + esc(o.r.br) + '</b><br>' + (o.fechou ? 'Rota finalizada: leve logo' : 'Rota ainda aberta') + '</div><button class="btn btn-success btn-sm" onclick="this.disabled=true;giaIncAct(\'' + esc(o.key) + '\',\'peguei\')">Levei</button></div>';
      }).join('') || '<div style="color:var(--text-muted);font-size:13px">Nenhum para levar agora.</div>') +
      (l.ja.length > 6 ? '<button class="btn btn-secondary btn-sm" style="margin-top:10px" onclick="GIA_INC.levarTudo()">' + (S.levarTudo ? 'Mostrar menos' : 'Ver os ' + l.ja.length) + '</button>' : '') +
      (l.espera ? '<div style="font-size:12px;color:var(--text-muted);margin-top:10px">Mais ' + l.espera + ' esperando a rota certa abrir.</div>' : '') + '</div>';
  }
  function levar() { S.levarH = levarHtml(); return '<div id="inc-levar">' + S.levarH + '</div>'; }
  function levarN() { var n = vtAtual() && (!S.day || S.day === dayKey()) ? paraLevar().ja.length : 0; return n ? ' (' + n + ')' : ''; }
  function renderLevar() { var c = $('inc-levar-n'), t = c && levarN(); if (c && c.textContent !== t) c.textContent = t; var e = $('inc-levar'); if (!e) return; var h = levarHtml(); if (h !== S.levarH) { S.levarH = h; e.innerHTML = h; } }

  function renderAll() { try { renderLevar(); } catch (e) { console.warn('[GIA-INC]', e); } try { renderLeader(); } catch (e) { console.warn('[GIA-INC]', e); } try { renderMesaCards(); } catch (e) { console.warn('[GIA-INC]', e); } }

  /* ---------- integração: seção, botão de menu e gancho de abertura (só adiciona) ---------- */
  function canSee() { var u = curUser(); if (!u || isMesa()) return false; var r = String(u.role || '').toUpperCase(); return r !== 'OPERADOR' && r !== 'OPERADOR_CURSO' && r !== 'EXT'; }
  function inject() {
    if (!$(VIEW)) { var holder = doc.querySelector('.content-scroll') || ($('view-auditoria-alertas') && $('view-auditoria-alertas').parentElement); if (holder) holder.insertAdjacentHTML('beforeend', '<section id="' + VIEW + '" class="view-section"><div id="inc-root"></div></section>'); }
    var anchor = doc.querySelector('.nav-item[onclick*="view-auditoria-alertas"]');
    var btn = doc.querySelector('[data-inc-nav]');
    if (anchor && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-inc-nav', '1'); btn.setAttribute('onclick', "openView('" + VIEW + "','Auditoria / Incorretos na conferência',this)"); btn.textContent = 'Incorretos na conferência'; anchor.parentNode.insertBefore(btn, anchor.nextSibling); }
    if (btn) btn.style.display = canSee() ? '' : 'none';
    if (typeof global.openView === 'function' && !global.openView.__inc) {
      var prev = global.openView; var w = function (v) { var r = prev.apply(this, arguments); if (v === VIEW) { try { bind(); renderAll(); } catch (e) { console.warn('[GIA-INC]', e); } } return r; };
      w.__inc = true; Object.keys(prev).forEach(function (k) { try { w[k] = prev[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function tick() {
    try { inject(); wrapMesaLogin(); } catch (_) {}
    try { if (fbdb() && (canSee() || (isMesa() && mesaSess()))) { if (S.boundDay && !S.day && S.boundDay !== dayKey()) S.boundDay = ''; bind(); } } catch (_) {}
    try { var m = mesaSess(); if (m && m.ops && fbdb()) { var sig = m.mesa + '|' + m.ops + '|' + dayKey(); if (S.pubSig !== sig) { S.pubSig = sig; publishMesa(); } } } catch (_) {}   // sessão da mesa que já existia ao abrir a página
    try { resolveRotas(); } catch (_) {}
  }
  if (typeof document !== 'undefined') {
    setInterval(tick, 5000); setTimeout(tick, 2500);
    setInterval(function () { try { publishMesa(); } catch (_) {} }, 10 * 60000);           // sinal de vida do login da mesa
    setInterval(function () { try { var s = $(VIEW); if (s && s.classList.contains('active')) renderLeader(); renderMesaCards(); renderLevar(); } catch (_) {} }, 10000);
  }
  global.GIA_INC = { derive: derive, state: S, setDiag: function (v) { S.openDiag = !!v; }, normOps: normOps, publishMesa: publishMesa, tick: tick, renderAll: renderAll, levar: levar, levarN: levarN, levarTudo: function () { S.levarTudo = !S.levarTudo; renderLevar(); } };
})(typeof window !== 'undefined' ? window : globalThis);
