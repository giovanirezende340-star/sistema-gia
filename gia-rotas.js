/* G.ia (LM) — "Separação por AT" na aba Rotas & Gaiolas: pesquisa (A-1, AT, rota, BR) e abre a rota com os pacotes por LH.
 * Só leitura: romaneio do dia (cada onda separada, A-1 do AM1 nunca soma com A-1 do PM) + conferência já lida do SPX. Sem endereço nem CEP. */
(function (global) {
  'use strict';
  if (global.GIA_ROTAS) return;
  var doc = document, S = { q: '', onda: '', ab: '', html: '' };
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return Number(n || 0).toLocaleString('pt-BR'); };
  var bk = function (p) { return /backlog/i.test(p.lhTrip || ''); };
  var cache = { k: [], v: null };
  function rotas() {
    var T; try { T = giaDayInput().turnos; } catch (_) { return []; }
    var ids = ['AM1', 'AM2', 'PM'], k = ids.map(function (i) { return (T[i] || {}).pacotes; });
    if (cache.v && k.every(function (x, i) { return x === cache.k[i] || (!(x || []).length && !(cache.k[i] || []).length); })) return cache.v;
    var m = {}, out = [];
    ids.forEach(function (id) { ((T[id] || {}).pacotes || []).forEach(function (p) {
      var key = id + '|' + p.at, r = m[key]; if (!r) { r = m[key] = { k: key, onda: id, at: String(p.at || ''), cage: String(p.cageOriginal || p.rotaAtual || '—'), rota: String(p.rotaNome || ''), p: [], bk: 0, vol: 0 }; out.push(r); }
      r.p.push(p); if (bk(p)) r.bk++; if (p.plannedVolumoso) r.vol++;
    }); });
    var ord = function (c) { var x = /^([A-Z]+)\D*(\d+)/i.exec(c); return x ? x[1].toUpperCase().padStart(3, ' ') + x[2].padStart(5, '0') : 'ZZZ' + c; };
    out.sort(function (a, b) { return ord(a.cage) < ord(b.cage) ? -1 : ord(a.cage) > ord(b.cage) ? 1 : ids.indexOf(a.onda) - ids.indexOf(b.onda); });
    cache = { k: k, v: out }; return out;
  }
  var norm = function (t) { return String(t || '').toUpperCase().replace(/\s+/g, ''); };
  var gaiola = function (t) { return norm(t).replace(/-0*/g, '-').replace(/^([A-Z]+)0*(\d+)$/, '$1-$2'); };   // "a1", "A 1", "A-01" = A-1
  function achar(l) {
    var q = norm(S.q); if (S.onda) l = l.filter(function (r) { return r.onda === S.onda; }); if (!q) return l;
    var g = gaiola(S.q), ex = l.filter(function (r) { return gaiola(r.cage) === g; }); if (ex.length) return ex;           // A-1 traz só a A-1, não A-10, A-11...
    if (/^[A-Z]$/.test(q)) return l.filter(function (r) { return norm(r.cage).charAt(0) === q; });                             // só a letra = a rua inteira
    var br = /^BR/.test(q) && q.length > 6;
    return l.filter(function (r) { return norm(r.cage).indexOf(q) >= 0 || norm(r.at).indexOf(q) >= 0 || norm(r.rota).indexOf(q) >= 0 || (br && r.p.some(function (p) { return norm(p.spxTn).indexOf(q) >= 0; })); });
  }
  /* Conferência de uma AT. O "ao vivo" traz só a tarefa (VT) que a extensão está lendo agora; quando a VT troca, as rotas da anterior somem dele.
   * Por isso, o que falta no ao vivo vem do acumulado do dia (giaLive/dayAudit, já lido pela página): tem situação e total final, sem OPS nem horário (hist = true).
   * null = sem leitura desta rota, que é diferente de "não conferida". */
  var idx = { d: null, s: [], m: {} };
  function conf(at) {
    var d = [], sn = [], dia = giaDayKey();
    try { d = (db.auditLive && db.auditLive.details) || []; sn = Object.values(db.overviewAuditSnapshots || {}).filter(function (s) { return s && s.day === dia; }); } catch (_) {}
    if (idx.d !== d || idx.s.length !== sn.length || sn.some(function (s, i) { return s !== idx.s[i]; })) {
      var m = {};
      sn.forEach(function (s) { (s.details || []).forEach(function (r) {
        var k = norm(r && r.atTo), q = String((r && r.capturedAt) || s.capturedAt || ''); if (!k || (m[k] && m[k].capturedAt >= q)) return;
        var f = r.finalTotal; m[k] = { atTo: r.atTo, corridor: r.corridor, statusKey: r.statusKey, status: r.status, scanned: f == null || f === '' ? null : Number(f), capturedAt: q, hist: true };
      }); });
      d.forEach(function (r) { var k = norm(r && r.atTo); if (k) m[k] = r; });
      idx = { d: d, s: sn, m: m };
    }
    /* leitura nova de todas as conferências do dia (gia-auditoria.js): entra quando a antiga não tem a rota ou só tem o total */
    var a = idx.m[norm(at)] || null, n = (!a || a.hist) && global.GIA_AUD ? global.GIA_AUD.conf(at) : null;
    return n || a;
  }
  var bip = function (a) { return a.scanned == null ? '—' : nf(a.scanned); };
  function detalhe(r) {
    var lh = {}, q = norm(S.q); r.p.forEach(function (p) { var k = bk(p) ? 'BACKLOG' : (p.lhTrip || 'Sem LH'); (lh[k] = lh[k] || []).push(p); });
    var ks = Object.keys(lh).sort(function (a, b) { return lh[b].length - lh[a].length; }), a = conf(r.at);
    return '<tr><td colspan="8" style="background:rgba(56,189,248,.05)"><div style="display:flex;gap:8px 22px;flex-wrap:wrap;font-size:13px;margin-bottom:10px"><span><b>' + nf(r.p.length) + '</b> pacotes</span><span><b>' + nf(r.p.length - r.bk) + '</b> de LH</span><span><b>' + nf(r.bk) + '</b> backlog</span><span><b>' + nf(r.vol) + '</b> volumosos</span>' +
      (a ? '<span>Conferência: <b>' + bip(a) + '</b> bipados' + (a.missing ? ' · faltam <b>' + nf(a.missing) + '</b>' : '') + (a.misclassified ? ' · incorretos <b>' + nf(a.misclassified) + '</b>' : '') + (a.auditOperator ? ' · ' + esc(a.auditOperator) : '') + '</span>' : '<span style="color:var(--text-muted)">Sem leitura da conferência desta rota</span>') +
      '<button class="btn btn-secondary btn-sm" onclick="GIA_ROTAS.copiar(\'' + esc(r.k) + '\')">Copiar todos os BRs</button></div>' +
      ks.map(function (k) { return '<div style="margin-bottom:10px"><b' + (k === 'BACKLOG' ? ' style="color:var(--yellow-vol)"' : '') + '>' + esc(k) + '</b> · ' + nf(lh[k].length) + ' pacotes<div style="font-family:monospace;font-size:12px;line-height:1.9;column-width:165px;margin-top:4px">' + lh[k].map(function (p) { return '<div' + (/^BR/.test(q) && norm(p.spxTn).indexOf(q) >= 0 ? ' style="background:rgba(250,204,21,.3)"' : '') + '>' + esc(p.spxTn) + (p.plannedVolumoso ? ' <span style="color:var(--yellow-vol)">vol.</span>' : '') + '</div>'; }).join('') + '</div></div>'; }).join('') + '</td></tr>';
  }
  function render() {
    var b = $('gia-rt-body'), v = $('view-rotas'); if (!b || !v || !v.classList.contains('active')) return;
    var todas = rotas(), l = achar(todas), soma = function (f) { return l.reduce(function (t, r) { return t + f(r); }, 0); };
    var h = !todas.length ? '<div style="color:var(--text-muted);font-size:13px;padding:8px 0">Nenhum romaneio carregado hoje.</div>' :
      '<div style="font-size:13px;margin:4px 0 8px">' + nf(l.length) + (l.length === 1 ? ' AT · <b>' : ' ATs · <b>') + nf(soma(function (r) { return r.p.length; })) + '</b> pacotes · ' + nf(soma(function (r) { return r.p.length - r.bk; })) + ' de LH · ' + nf(soma(function (r) { return r.bk; })) + ' backlog</div>' +
      '<div style="overflow:auto;max-height:620px"><table class="data-table"><thead><tr><th>Gaiola</th><th>Onda</th><th>Pacotes</th><th>LH</th><th>Backlog</th><th>Conferência</th><th>Rota</th><th>AT</th></tr></thead><tbody>' +
      (l.map(function (r) { var a = conf(r.at), ab = S.ab === r.k || (S.ab !== '-' && S.q && l.length === 1);
        return '<tr style="cursor:pointer" onclick="GIA_ROTAS.abrir(\'' + esc(r.k) + '\',' + ab + ')"><td><b>' + (ab ? '▾ ' : '▸ ') + esc(r.cage) + '</b></td><td>' + r.onda + '</td><td><b>' + nf(r.p.length) + '</b></td><td>' + nf(r.p.length - r.bk) + '</td><td>' + nf(r.bk) + '</td><td>' + (a ? esc(a.status || '—') + ' · ' + bip(a) : '—') + '</td><td>' + esc(r.rota) + '</td><td>' + esc(r.at) + '</td></tr>' + (ab ? detalhe(r) : ''); }).join('') || '<tr><td colspan="8">Nenhuma rota encontrada.</td></tr>') + '</tbody></table></div>';
    if (h !== S.html || !b.firstChild) { var sc = b.querySelector('div[style*="max-height"]'), y = sc ? sc.scrollTop : 0; b.innerHTML = S.html = h; sc = b.querySelector('div[style*="max-height"]'); if (sc) sc.scrollTop = y; }
  }
  function inject() {
    var v = $('view-rotas'); if (!v || $('gia-rt')) return;
    v.insertAdjacentHTML('afterbegin', '<div class="panel-box" id="gia-rt"><div class="panel-title"><span>Separação por AT</span><div style="display:flex;gap:8px;flex-wrap:wrap"><input type="text" id="gia-rt-q" class="form-control" style="width:230px" placeholder="Rota A-1, AT ou BR" oninput="GIA_ROTAS.q(this.value)"><select class="form-control" style="width:180px" onchange="GIA_ROTAS.onda(this.value)"><option value="">Todas as ondas</option><option>AM1</option><option>AM2</option><option>PM</option></select></div></div><div id="gia-rt-body"></div></div>');
  }
  global.GIA_ROTAS = {
    rotas: rotas, conf: conf,
    q: function (t) { S.q = t; S.ab = ''; clearTimeout(S.t); S.t = setTimeout(render, 200); },
    onda: function (o) { S.onda = o; S.ab = ''; render(); },
    abrir: function (k, aberto) { S.ab = aberto ? '-' : k; render(); },
    copiar: function (k) { var r = rotas().filter(function (x) { return x.k === k; })[0]; if (r && navigator.clipboard) navigator.clipboard.writeText(r.p.map(function (p) { return p.spxTn; }).join('\n')); }
  };
  inject(); setInterval(function () { inject(); render(); }, 1500);
})(window);
