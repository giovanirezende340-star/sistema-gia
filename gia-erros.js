/* G.ia — Erros de Sorting e Etiqueta (no lugar da planilha).
 * Bipou o BR, tocou no motivo, gravou. O resto o G.ia completa sozinho:
 *   Sorting  -> gaiola certa no romaneio do dia -> letra da gaiola = rua -> dupla da escala do turno. É mapeamento da rua, não culpa de uma pessoa.
 *   Etiqueta -> OPS e nome de quem bipou o BR no recebimento (a etiqueta é colada ali).
 *   XPT      -> etiqueta errada de pacote XPT: entra na conta de etiqueta, com OPS e nome, e aparece marcado como XPT.
 * Turno do erro = romaneio em que o BR está, igual à produção: AM1 e AM2 = AM, PM = PM. BR nos dois turnos: a pessoa escolhe. Fora dos romaneios do dia (comum em XPT) = hora do bipe na aba: antes do corte (11:00, ajustável) = AM, depois = PM; aparece como "pela hora" e dá para mudar à mão.
 * Firebase:
 *   giaFm/erros/<dia>/<BR>   grava {br, tipo, at, por, onda, gaiola, rec:{ops, nome, t, vz}}; sem romaneio: turno e tf ('hora' ou 'mao'). A chave é o BR: bipar de novo não conta duas vezes.
 *   giaFm/errosCfg/corte     hora em que o PM começa para BR sem romaneio, "11:00"
 *   giaFm/escalas/<dia>      lê a dupla de cada rua e o etiquetador do turno (gia-escalas.js)
 *   giaFm/lmTrajPedido/<BR>  pede ao PC do LM o histórico do BR no SPX; a resposta vem em giaFm/lmTraj/<BR> (extensão 1.9.52 ou mais nova)
 *   giaLive/receivePackages/<dia>/<BR>  tarefa de recebimento do BR, quando a tela dela já foi aberta no SPX
 * Sem internet: o registro fica guardado no aparelho e vai para o banco quando a conexão volta. Nenhum dado de cliente aqui. */
(function (global) {
  'use strict';
  if (global.GIA_ERROS) return;
  var doc = document, TZ = 'America/Campo_Grande', VIEW = 'view-erros', FILA = 'GIA_ERROS_FILA_V1';
  var $ = function (id) { return doc.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var hoje = function () { return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); };
  var hhmm = function (ms) { return ms ? new Date(ms).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var quando = function (ms) { return ms ? new Date(ms).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'; };
  var diaBr = function (d) { return d.split('-').reverse().join('/'); };
  var fbdb = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var gdb = function () { try { return typeof db !== 'undefined' ? db : null; } catch (_) { return null; } };
  var curUser = function () { try { return typeof currentUser !== 'undefined' ? currentUser : null; } catch (_) { return null; } };
  var isMesa = function () { try { return typeof isMesaMode !== 'undefined' && !!isMesaMode; } catch (_) { return false; } };
  var outroHub = function () { var c = global.GIA_CENTRAL; return !!(c && c.outroHub && c.outroHub()); };
  var pode = function () { var u = curUser(); return !isMesa() && !outroHub() && /^(ADMIN|GESTOR|L[IÍ]DER|SUPERVISOR|ANALISTA)$/.test(String((u && u.role) || '').toUpperCase()); };
  var opsKey = function (v) { var d = String(v || '').replace(/\D/g, ''); return d ? 'ops' + d : ''; };
  var turnoDe = function (onda) { return onda ? (onda === 'PM' ? 'PM' : 'AM') : ''; };
  var turnoHora = function (ms) { return new Date(ms).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) < S.corte ? 'AM' : 'PM'; };
  var turnoErro = function (r) { return turnoDe(r.onda) || r.turno || turnoHora(r.at); };   // o romaneio vale primeiro
  var ruaDe = function (g) { return (String(g || '').toUpperCase().match(/^([A-Z]+)-?\d/) || [])[1] || ''; };

  var TIPOS = {
    SORT: { nome: 'Sorting', sub: 'gaiola errada', cor: '#fb923c' },
    ETIQ: { nome: 'Etiqueta', sub: 'etiqueta errada', cor: '#38bdf8' },
    XPT: { nome: 'XPT', sub: 'etiqueta errada no XPT', cor: '#a78bfa' }
  };
  var S = { dia: '', bound: '', off: [], recs: {}, escala: {}, fila: {}, voando: {}, pend: [], ultimo: null, aviso: '', negado: false, leituraNegada: false, semRede: false,
    f: '', corte: '11:00', esc: {}, busca: [], buscando: {}, falhou: {}, confirma: '', romSig: '' };
  try { S.corte = localStorage.getItem('GIA_ERROS_CORTE') || S.corte; } catch (_) {}
  try { S.fila = JSON.parse(localStorage.getItem(FILA) || '{}') || {}; } catch (_) { S.fila = {}; }

  /* ---------- romaneio do dia ---------- */
  function ondasHoje() {
    var t = (gdb() || {}).turnos || {}, dia = hoje();
    return ['AM1', 'AM2', 'PM'].filter(function (w) { var x = t[w]; return x && !x.deOutroHub && (x.pacotes || []).length && x.operationDay === dia; }).map(function (w) { return { w: w, p: t[w].pacotes }; });
  }
  /* {onda, gaiola, outra} ou {duvida: [AM, PM]} quando o BR está nos dois turnos e ninguém escolheu ainda. AM1 e AM2 são o mesmo turno: vale a mais nova. */
  function achaRomaneio(br, turno) {
    var t = {}, l;
    ondasHoje().forEach(function (o) {
      for (var i = 0; i < o.p.length; i++) { var p = o.p[i]; if (String(p.spxTn || '').toUpperCase().trim() === br) { var g = String(p.cageOriginal || p.rotaAtual || '').toUpperCase().trim(), k = turnoDe(o.w); if (g) t[k] = { onda: o.w, gaiola: g, outra: t[k] && t[k].gaiola !== g ? t[k].gaiola + ' (' + t[k].onda + ')' : '' }; return; } }
    });
    l = Object.keys(t).map(function (k) { return t[k]; });
    return l.length > 1 ? t[turno] || { duvida: l } : l[0] || null;
  }
  function pacotesPorRua() {   // "AM|A" -> pacotes do romaneio, para o "por mil"
    var sig = ondasHoje().map(function (o) { return o.w + o.p.length; }).join(); if (S.ruaSig === sig) return S.ruaPac;
    var m = {}; ondasHoje().forEach(function (o) { o.p.forEach(function (p) { var r = ruaDe(p.cageOriginal || p.rotaAtual); if (r) { var k = turnoDe(o.w) + '|' + r; m[k] = (m[k] || 0) + 1; } }); });
    S.ruaSig = sig; return S.ruaPac = m;
  }

  /* ---------- gravação com fila no aparelho ---------- */
  function guardaFila() { try { localStorage.setItem(FILA, JSON.stringify(S.fila)); } catch (_) { S.aviso = 'A memória deste aparelho está cheia: não feche o G.ia antes de a internet voltar.'; } }
  function grava(dia, br, val) { S.fila[dia + '/' + br] = val || 0; guardaFila(); S.negado = false; envia(); }   // 0 = desfeito
  function envia() {
    var d = fbdb(); if (!d || S.negado || !pode()) return;
    Object.keys(S.fila).forEach(function (k) {
      if (S.voando[k]) return; S.voando[k] = 1;
      var v = S.fila[k], r = d.ref('giaFm/erros/' + k);
      (v ? r.set(v) : r.remove()).then(function () { delete S.voando[k]; if (S.fila[k] === v) { delete S.fila[k]; guardaFila(); } else if (k in S.fila) envia(); pinta(); })
        .catch(function () { delete S.voando[k]; S.negado = true; pinta(); });
    });
  }
  /* o que está no banco + o que ainda está na fila deste aparelho */
  function registros() {
    var o = {}, dia = S.bound || hoje(); Object.keys(S.recs).forEach(function (b) { if (S.recs[b] && TIPOS[S.recs[b].tipo]) o[b] = S.recs[b]; });
    Object.keys(S.fila).forEach(function (k) { var p = k.split('/'); if (p[0] !== dia) return; if (S.fila[k]) o[p[1]] = S.fila[k]; else delete o[p[1]]; });
    return o;
  }
  function lista() { var o = registros(); return Object.keys(o).map(function (b) { return o[b]; }).sort(function (a, b) { return b.at - a.at; }); }

  /* ---------- bipe ---------- */
  function bipa(txt) {
    var m = String(txt || '').toUpperCase().replace(/\s/g, '').match(/BR[A-Z0-9]{9,20}/);
    if (!m) { S.aviso = txt ? 'Isso não parece um BR: ' + String(txt).slice(0, 30) : ''; pinta(); return; }
    S.aviso = ''; if (S.bound !== hoje()) { S.dia = ''; liga(); }
    if (S.pend.indexOf(m[0]) < 0) S.pend.push(m[0]);                       // bipou outro antes de responder: espera a vez
    pinta();
  }
  function romDe(br, velho) { return achaRomaneio(br, S.esc[br] || turnoDe(velho && velho.onda)); }
  function responde(tipo) {
    var br = S.pend[0]; if (!br || !TIPOS[tipo]) return;
    var u = curUser() || {}, velho = registros()[br], rom = romDe(br, velho); if (rom && rom.duvida) return;
    S.pend.shift(); delete S.esc[br];
    var r = { br: br, tipo: tipo, at: velho ? velho.at : Date.now(), por: String(u.name || u.id || '').slice(0, 60) };
    if (rom) { r.onda = rom.onda; r.gaiola = rom.gaiola; if (rom.outra) r.outra = rom.outra; } else if (velho && velho.gaiola) { r.onda = velho.onda; r.gaiola = velho.gaiola; }
    if (!r.onda) { r.turno = (velho && velho.turno) || turnoHora(r.at); r.tf = (velho && velho.tf) || 'hora'; }
    if (velho && velho.rec) r.rec = velho.rec;
    S.ultimo = { br: br, antes: velho || null }; grava(hoje(), br, r);
    if (precisaRec(r)) procura(br);
    pinta(); foco();
  }
  function mudaTurno(br) { var r = registros()[br]; if (r && !r.onda) grava(S.bound || hoje(), br, Object.assign({}, r, { turno: turnoErro(r) === 'AM' ? 'PM' : 'AM', tf: 'mao' })); pinta(); }
  function desfaz(br, volta) { grava(S.bound || hoje(), br, volta || null); if (S.ultimo && S.ultimo.br === br) S.ultimo = null; S.confirma = ''; pinta(); foco(); }
  function foco() { try { if (global.matchMedia('(pointer:fine)').matches) $('err-br').focus(); } catch (_) {} }   // no celular não abre o teclado sozinho

  /* romaneio que chegou depois do bipe completa a gaiola */
  function completaRomaneio() {
    if (S.bound !== hoje()) return; var sig = ondasHoje().map(function (o) { return o.w + o.p.length; }).join(); if (!sig) return;
    var f = lista().filter(function (r) { return !r.gaiola; }), chave = sig + '|' + f.length; if (S.romSig === chave) return; S.romSig = chave;
    f.forEach(function (r) { var x = achaRomaneio(r.br); if (x && !x.duvida) grava(S.bound, r.br, Object.assign({}, r, { onda: x.onda, gaiola: x.gaiola })); });
  }

  /* ---------- quem bipou no recebimento ---------- */
  function deEtiqueta(r) { return r.tipo === 'ETIQ' || r.tipo === 'XPT'; }
  function precisaRec(r) { return deEtiqueta(r) && !r.rec; }
  function procura(br) { delete S.falhou[br]; if (!S.buscando[br] && S.busca.indexOf(br) < 0) S.busca.push(br); proxima(); }
  function proxima() { while (S.busca.length && Object.keys(S.buscando).length < 5) { var b = S.busca.shift(); S.buscando[b] = 1; umaBusca(b, S.bound || hoje()); } }
  function fechaBusca(br, dia, rec, erro) {
    delete S.buscando[br]; var r = dia === (S.bound || hoje()) ? registros()[br] : null;
    if (rec && r) grava(dia, br, Object.assign({}, r, { rec: rec })); else if (erro) S.falhou[br] = erro;
    proxima(); pinta();
  }
  function umaBusca(br, dia) {
    var d = fbdb(); if (!d) { fechaBusca(br, dia, null, 'sem conexão'); return; }
    /* 1) a tarefa de recebimento já lida hoje; 2) o histórico do BR no SPX, pelo PC do LM */
    var fim = false, espera = setTimeout(function () { acaba(null, 'o PC do LM não respondeu'); S.busca.splice(0).forEach(function (b) { S.falhou[b] = 'o PC do LM não respondeu'; }); pinta(); }, 180000), ref = d.ref('giaFm/lmTraj/' + br), ouvindo = null;
    function acaba(rec, erro) { if (fim) return; fim = true; clearTimeout(espera); if (ouvindo) ref.off('value', ouvindo); fechaBusca(br, dia, rec, erro); }
    function pede() {
      if (fim) return; var base = null;
      ouvindo = ref.on('value', function (sn) {
        var v = sn.val();
        if (base === null) { base = v ? v.at || 1 : 0; if (!v || Date.now() - Number(v.at) > 30 * 60000) { d.ref('giaFm/lmTrajPedido/' + br).set({ at: firebase.database.ServerValue.TIMESTAMP }).catch(function () { acaba(null, 'o banco recusou o pedido'); }); return; } }
        else if (!v || v.at === base) return;
        if (!v.ok) { acaba(null, 'o SPX não respondeu'); return; }
        acaba(doTrajeto(v.ev), null);
      }, function () { acaba(null, 'o banco recusou a leitura'); });
    }
    d.ref('giaLive/receivePackages/' + dia + '/' + br).once('value').then(function (sn) {
      var v = sn.val(), m = v && v.receiptId && global.GIA_CENTRAL && GIA_CENTRAL.hourlyModel(), rt = m && (m.rts || []).filter(function (x) { return x.id === String(v.receiptId).toUpperCase(); })[0];
      if (rt && opsKey(rt.o)) acaba({ ops: opsKey(rt.o), nome: String(rt.n || '').slice(0, 60), t: Date.parse(v.receivedAt) || 0, vz: 1 }); else pede();
    }).catch(pede);
  }
  /* vale o último recebimento no hub: é o da etiqueta que está no pacote agora */
  function doTrajeto(ev) {
    var l = (Array.isArray(ev) ? ev : Object.values(ev || {})).filter(function (e) { return e && e.s === 1; }), e = l[l.length - 1];
    if (!e) return { nada: true, vz: 0 };
    var m = String(e.o || '').match(/^ops\s*(\d+)\s*(.*)$/i);
    return { ops: m ? 'ops' + m[1] : '', nome: m ? m[2].slice(0, 60) : '', t: Number(e.t) * 1000 || 0, vz: l.length };
  }

  /* ---------- contas ---------- */
  function dupla(turno, rua) { var e = S.escala[turno]; return ((e && e.ruas && e.ruas[rua]) || []).filter(function (p) { return p && (p.nome || p.ops); }); }
  function nomes(l) { return l.map(function (p) { return p.nome || p.ops; }).join(' e '); }
  var mil = function (n, tot) { return tot > 0 ? (n / tot * 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'; };
  var FILTRO = { AM: 'AM', PM: 'PM' };
  function doFiltro(r, f) { return !f || turnoErro(r) === f; }
  function resumo(f) {
    if (f === undefined) f = S.f;
    var l = lista().filter(function (r) { return doFiltro(r, f); }), n = { SORT: 0, ETIQ: 0, XPT: 0, hora: { SORT: 0, ETIQ: 0 } }, ruas = {}, aux = {}, pac = S.bound === hoje() ? pacotesPorRua() : {}, rec = {};
    if (S.bound === hoje() && !f) try { (GIA_CENTRAL.hourlyModel().operators || []).forEach(function (o) { rec[opsKey(o.ops)] = o.total; }); } catch (_) {}
    l.forEach(function (r) {
      n[r.tipo]++; if (!r.onda && r.tf !== 'mao') n.hora[r.tipo === 'SORT' ? 'SORT' : 'ETIQ']++;
      if (r.tipo === 'SORT') { var t = turnoErro(r), a = ruaDe(r.gaiola), k = t + '|' + a, x = ruas[k] || (ruas[k] = { turno: t, rua: a, n: 0, g: {}, pac: pac[k] || 0 }); x.n++; if (r.gaiola) x.g[r.gaiola] = (x.g[r.gaiola] || 0) + 1; }
      if (deEtiqueta(r)) { var q = (r.rec && r.rec.ops) || '', y = aux[q] || (aux[q] = { ops: q, nome: '', n: 0, xpt: 0, tot: rec[q] || 0 }); y.n++; if (r.tipo === 'XPT') y.xpt++; if (r.rec && r.rec.nome) y.nome = r.rec.nome; }
    });
    var ord = function (o, c) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return !a[c] - !b[c] || b.n - a.n || String(a[c]).localeCompare(b[c]); }); };
    return { l: l, n: n, ruas: ord(ruas, 'rua'), aux: ord(aux, 'ops') };
  }

  /* ---------- tela ---------- */
  var CSS = '#err-br{font-size:22px;padding:14px 16px;width:100%;text-transform:uppercase}' +
    '#erros-root{display:flex;flex-direction:column;gap:12px}#erros-root .fm-glass{min-width:0;backdrop-filter:none;-webkit-backdrop-filter:none}#err-res a{text-decoration:none}' +
    '.err-bts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.err-bts button{border:2px solid;border-radius:16px;background:rgba(17,25,46,.9);color:#fff;font-weight:700;font-size:17px;min-height:52px;cursor:pointer}' +
    '.err-bts button:last-child{grid-column:1/-1;font-size:22px;min-height:76px}.err-bts button.g{font-size:24px;min-height:92px}.err-bts small{display:block;font-size:13px;font-weight:400;opacity:.85}.err-bts button:focus-visible{outline:3px solid #fff}' +
    '.err-n{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.err-n div{background:rgba(17,25,46,.9);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:10px 14px}.err-n b{display:block;font-size:28px;font-variant-numeric:tabular-nums}' +
    '.err-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}@media(max-width:900px){.err-2{grid-template-columns:minmax(0,1fr)}}' +
    '.err-n button{text-align:left;color:#fff;font:inherit;cursor:pointer;background:rgba(17,25,46,.9);border:2px solid rgba(255,255,255,.12);border-radius:14px;padding:10px 14px}.err-n button[aria-pressed=true]{border-color:#38bdf8;background:rgba(56,189,248,.14)}.err-n button:focus-visible{outline:3px solid #fff}.err-n button>b{font-size:20px}.err-l{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.err-l b{font-size:24px}.err-tn{display:flex;gap:10px;flex-wrap:wrap;margin:8px 0}.err-tn button{border:2px solid #facc15;border-radius:12px;background:rgba(17,25,46,.9);color:#fff;font-size:18px;font-weight:700;min-height:52px;padding:6px 18px;cursor:pointer}.err-t{width:100%;border-collapse:collapse}.err-t th{text-align:left;font-size:12px;color:var(--text-muted);font-weight:400;padding:6px 8px}.err-t td{padding:8px;border-top:1px solid rgba(255,255,255,.08);vertical-align:top}.err-t .d{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '.err-i{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-top:1px solid rgba(255,255,255,.08)}.err-i>div{flex:1;min-width:0;overflow-wrap:anywhere}.err-m{font-size:13px;color:var(--text-muted)}' +
    '.err-av{padding:10px 14px;border-radius:12px;background:rgba(245,158,11,.16);color:#fde68a}#err-res{position:fixed;inset:0;z-index:9998;background:rgba(3,7,18,.92);display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;overflow:auto}#err-res img{max-width:min(100%,560px);max-height:calc(100vh - 150px);border-radius:12px}';
  function casca() {
    var root = $('erros-root'); if (!root || $('err-br')) return;
    if (!$('err-css')) { var st = doc.createElement('style'); st.id = 'err-css'; st.textContent = CSS; doc.head.appendChild(st); }
    root.innerHTML = '<div class="fm-glass"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span style="font-size:20px;font-weight:700">Erros de Sorting e Etiqueta</span><span style="display:flex;gap:8px;flex-wrap:wrap"><input type="date" id="err-dia" class="form-control" style="width:auto" aria-label="Dia"><button class="btn btn-primary btn-sm" data-err="resumo" data-v="ETIQ" id="err-s1"></button><button class="btn btn-primary btn-sm" data-err="resumo" data-v="SORT" id="err-s2"></button></span></div>' +
      '<form id="err-form" style="margin-top:12px"><label for="err-br" class="err-m">Bipe ou digite o BR</label><input id="err-br" class="form-control" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" placeholder="BR..."></form><div id="err-perg" aria-live="polite"></div></div>' +
      '<div id="err-aviso"></div><div id="err-num" class="err-n"></div><label class="err-m" for="err-corte">BR sem romaneio conta pela hora do bipe. O PM começa às <input type="time" id="err-corte" class="form-control" style="width:auto;display:inline-block"></label><div class="err-2"><div class="fm-glass" id="err-ruas"></div><div class="fm-glass" id="err-aux"></div></div><div class="fm-glass" id="err-lista"></div>';
    $('err-form').onsubmit = function (e) { e.preventDefault(); var v = $('err-br').value; $('err-br').value = ''; bipa(v); };
    $('err-corte').onchange = function () { var v = this.value, d = fbdb(); if (!/^\d\d:\d\d$/.test(v) || !d) return; d.ref('giaFm/errosCfg/corte').set(v).catch(function () { S.aviso = 'O banco não deixou mudar a hora do PM.'; pinta(); }); };
    $('err-dia').onchange = function () { S.dia = this.value === hoje() ? '' : this.value; S.pend = []; S.ultimo = null; liga(); pinta(); };
  }
  function por(id, h) { var e = $(id); if (e && e.__h !== h) { e.innerHTML = h; e.__h = h; } }
  function ondeVai(x) {
    if (x && x.duvida) return '<div class="err-av">Este BR está no romaneio do AM e no do PM. De qual turno é o erro?</div><div class="err-tn">' + x.duvida.map(function (y) { return '<button type="button" data-err="turno" data-v="' + turnoDe(y.onda) + '">' + turnoDe(y.onda) + ' · ' + esc(y.gaiola) + '</button>'; }).join('') + '</div>';
    return x ? 'Gaiola certa <b style="font-size:22px">' + esc(x.gaiola) + '</b> · Rua ' + esc(ruaDe(x.gaiola) || '—') + ' · ' + esc(x.onda) + (x.outra ? '<br><span class="err-m">Também está na ' + esc(x.outra) + '</span>' : '') : ondasHoje().length ? 'Este BR não está no romaneio de hoje. Conta no <b>' + turnoHora(Date.now()) + '</b>, pela hora.' : 'O romaneio de hoje ainda não chegou neste aparelho. Pode gravar: a gaiola e a onda entram sozinhas depois.';
  }
  function pergunta() {
    var br = S.pend[0];
    if (!br) {
      var u = S.ultimo, r = u && registros()[u.br]; if (!r) return '';
      return '<div class="err-i" style="border:0;margin-top:8px"><div><b style="color:#4ade80">Gravado</b> · ' + esc(TIPOS[r.tipo].nome) + ' · ' + esc(r.br) + (r.gaiola ? ' · ' + esc(r.gaiola) : '') + '</div><button class="btn btn-secondary btn-sm" data-err="volta">Desfazer</button></div>';
    }
    var v = registros()[br], rom = romDe(br, v), b = function (t, g) { var x = TIPOS[t]; return '<button type="button"' + (g ? ' class="g"' : '') + ' style="border-color:' + x.cor + '" data-err="tipo" data-v="' + t + '">' + x.nome + (x.sub ? '<small>' + x.sub + '</small>' : '') + '</button>'; };
    return '<div style="margin-top:12px"><b style="font-size:18px">' + esc(br) + '</b>' + (S.pend.length > 1 ? ' <span class="err-m">+ ' + (S.pend.length - 1) + ' esperando</span>' : '') + '<div style="margin:4px 0">' + ondeVai(rom) + '</div>' +
      (v ? '<div class="err-av">Já gravado às ' + hhmm(v.at) + ' como ' + esc(TIPOS[v.tipo].nome) + '. Não conta de novo; tocar em outro motivo só troca.</div>' : '') +
      (rom && rom.duvida ? '' : '<div style="margin-top:10px;font-size:18px">Qual foi o erro?</div><div class="err-bts">' + b('SORT', 1) + b('ETIQ', 1) + b('XPT') + '</div>') + '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:10px" data-err="pula">' + (v ? 'Deixar como está' : 'Cancelar este bipe') + '</button></div>';
  }
  function quemRec(r) {
    if (!deEtiqueta(r)) return '';
    var c = r.rec, et = S.escala[turnoErro(r)] ? (S.escala[turnoErro(r)].etiq || []).filter(function (p) { return p && (p.nome || p.ops); }) : [];
    var t = c ? (c.nada ? 'SPX: nenhum recebimento deste BR no hub' : 'Bipado no recebimento por ' + (c.ops ? esc(c.nome || '—') + ' [' + esc(c.ops) + ']' : '—') + (c.t ? ' em ' + quando(c.t) : '') + (c.vz > 1 ? ' · recebido ' + c.vz + ' vezes, vale a última' : ''))
      : S.buscando[r.br] || S.busca.indexOf(r.br) >= 0 ? 'Procurando no SPX quem bipou no recebimento…' : 'Quem bipou no recebimento: —' + (S.falhou[r.br] ? ' (' + esc(S.falhou[r.br]) + ')' : '');
    return '<br>' + t + (et.length ? '<br>Etiquetador na escala: ' + esc(nomes(et)) : '');
  }
  function pinta() {
    var v = $(VIEW); if (!v || !v.classList.contains('active')) return;
    if (!pode()) { $('erros-root').innerHTML = '<div class="fm-glass">' + (outroHub() ? 'O seu login é de outro hub. Os erros de Campo Grande não aparecem nele.' : 'Acesso para líder, supervisor, analista, gestor e admin.') + '</div>'; return; }
    casca(); var R = resumo(), eHoje = S.bound === hoje(), nFila = Object.keys(S.fila).length, sem = '<div class="err-m" style="padding:8px 0">';
    if (doc.activeElement !== $('err-dia')) $('err-dia').value = S.bound || hoje();
    por('err-perg', pergunta());
    var av = [S.aviso, S.leituraNegada ? 'O banco não deixou ler os erros deste dia. Falta liberar giaFm/erros nas regras do Firebase.' : '',
      S.negado ? 'O banco recusou a gravação. ' + nFila + ' registro(s) guardados neste aparelho.' : nFila && (S.semRede || navigator.onLine === false) ? 'Sem internet. ' + nFila + ' registro(s) guardados neste aparelho; vão sozinhos quando a conexão voltar.' : ''].filter(Boolean);
    por('err-aviso', av.length ? '<div class="err-av">' + av.map(esc).join('<br>') + (S.negado ? ' <button class="btn btn-secondary btn-sm" data-err="reenvia">Tentar de novo</button>' : '') + '</div>' : '');
    var semLeitura = S.leituraNegada || !S.lido && !R.l.length;
    var card = function (f, nome, sub) { var n = resumo(f).n, v = function (x) { return semLeitura ? '—' : nf(x); }; return '<button type="button" data-err="filtro" data-v="' + f + '" aria-pressed="' + (S.f === f) + '"><b>' + nome + '</b> <span class="err-m">' + sub + '</span><span class="err-l">Sorting <b style="color:' + TIPOS.SORT.cor + '">' + v(n.SORT) + '</b></span><span class="err-l"><span>Etiqueta' + (n.XPT ? ' <span class="err-m">sendo ' + nf(n.XPT) + ' XPT</span>' : '') + '</span><b style="color:' + TIPOS.ETIQ.cor + '">' + v(n.ETIQ + n.XPT) + '</b></span>' + (n.hora.SORT + n.hora.ETIQ ? '<span class="err-m">' + nf(n.hora.SORT + n.hora.ETIQ) + ' pela hora</span>' : '') + '</button>'; };
    por('err-num', card('', 'Dia todo', '') + card('AM', 'AM', 'AM1 + AM2') + card('PM', 'PM', ''));
    if (doc.activeElement !== $('err-corte')) $('err-corte').value = S.corte;
    var qual = S.f ? ' · ' + FILTRO[S.f] : ''; por('err-s1', 'Slide de etiqueta' + qual); por('err-s2', 'Slide de sorting' + qual);
    por('err-ruas', '<div class="fm-gt">Sorting por rua' + qual + '</div>' + (R.ruas.length ? '<table class="err-t"><thead><tr><th>Rua</th><th>Dupla da escala</th><th class="d">Erros</th><th class="d">Por mil</th></tr></thead><tbody>' + R.ruas.map(function (x) {
      var g = Object.keys(x.g).sort(function (a, b) { return x.g[b] - x.g[a]; }).slice(0, 4).map(function (k) { return k + ' (' + x.g[k] + ')'; }).join(', '), dp = x.rua ? dupla(x.turno, x.rua) : [];
      return '<tr><td><b>' + (x.rua ? esc(x.rua) + '</b> ' + esc(x.turno) : 'Sem rua</b> ' + esc(x.turno)) + '</td><td>' + (dp.length ? esc(nomes(dp)) : '—') + '<div class="err-m">' + (x.rua ? 'Gaiolas certas: ' + esc(g) : 'BR fora do romaneio') + '</div></td><td class="d"><b>' + nf(x.n) + '</b></td><td class="d">' + mil(x.n, x.pac) + '</td></tr>'; }).join('') + '</tbody></table><div class="err-m" style="margin-top:6px">Mapeamento da rua onde o pacote deveria estar. Por mil = erros a cada mil pacotes da rua no romaneio.</div>' : sem + 'Nenhum erro de sorting gravado aqui.</div>'));
    var falta = lista().filter(function (r) { return precisaRec(r) && !S.buscando[r.br] && S.busca.indexOf(r.br) < 0; }).length;
    por('err-aux', '<div class="fm-gt">Etiqueta por auxiliar do recebimento' + qual + '</div>' + (R.aux.length ? '<table class="err-t"><thead><tr><th>Auxiliar</th><th class="d">Erros</th><th class="d">Sendo XPT</th><th class="d">Por mil</th></tr></thead><tbody>' + R.aux.map(function (x) { return '<tr><td>' + (x.ops ? '<b>' + esc(x.nome || '—') + '</b><div class="err-m">' + esc(x.ops) + '</div>' : '<b>—</b><div class="err-m">quem bipou ainda não foi identificado</div>') + '</td><td class="d"><b>' + nf(x.n) + '</b></td><td class="d">' + nf(x.xpt) + '</td><td class="d">' + mil(x.n, x.tot) + '</td></tr>'; }).join('') + '</tbody></table><div class="err-m" style="margin-top:6px">' + (S.f ? 'O por mil aparece em Dia todo: o recebimento de cada pessoa é contado no dia, não por onda.' : 'Por mil = erros a cada mil pacotes que a pessoa recebeu no dia.') + '</div>' : sem + 'Nenhum erro de etiqueta gravado aqui.</div>') +
      (falta ? '<button class="btn btn-secondary btn-sm" style="margin-top:8px" data-err="busca">Buscar no SPX quem bipou (' + falta + ')</button>' : ''));
    por('err-lista', '<div class="fm-gt">Gravados ' + (eHoje ? 'hoje' : 'em ' + diaBr(S.bound)) + qual + ' · ' + (semLeitura ? '—' : nf(R.l.length)) + '</div>' + (R.l.length ? R.l.slice(0, 80).map(function (r) {
      var dp = r.tipo === 'SORT' ? dupla(turnoErro(r), ruaDe(r.gaiola)) : [], c = S.confirma === r.br;
      return '<div class="err-i"><div><b>' + esc(r.br) + '</b> <span style="color:' + TIPOS[r.tipo].cor + ';font-weight:700">' + TIPOS[r.tipo].nome + '</span><div class="err-m">' + (r.gaiola ? 'Gaiola certa ' + esc(r.gaiola) + ' · ' + esc(r.onda) : 'Fora do romaneio · ' + turnoErro(r) + (r.tf === 'mao' ? ', escolhido à mão' : ' pela hora')) + (dp.length ? ' · ' + esc(nomes(dp)) : '') + quemRec(r) + '<br>Gravado às ' + hhmm(r.at) + ' por ' + esc(r.por || '—') + ((S.bound + '/' + r.br) in S.fila ? ' · esperando internet' : '') + '</div></div>' + (r.onda ? '' : '<button class="btn btn-secondary btn-sm" data-err="muda" data-v="' + esc(r.br) + '">Mudar para ' + (turnoErro(r) === 'AM' ? 'PM' : 'AM') + '</button>') + '<button class="btn btn-secondary btn-sm" data-err="apaga" data-v="' + esc(r.br) + '">' + (c ? 'Confirmar' : 'Desfazer') + '</button></div>'; }).join('') + (R.l.length > 80 ? '<div class="err-m">Mostrando os 80 últimos de ' + nf(R.l.length) + '. As contas usam todos.</div>' : '') : sem + 'Nada gravado aqui.</div>'));
  }

  /* ---------- slides em imagem, com nomes (decisão do Giovani): um de etiqueta (OPS e nome) e um de sorting (rua e dupla) ---------- */
  function desenha(qual) {
    var R = resumo(), et = qual === 'ETIQ', cor = TIPOS[qual].cor, todas = et ? R.aux : R.ruas, l = todas.slice(0, 20), A = 96, H = 555 + Math.max(1, l.length) * A + (todas.length > 20 ? 50 : 0), c = doc.createElement('canvas'); c.width = 1080; c.height = H;
    var x = c.getContext('2d'), T = function (t, px, py, tam, cr, al, peso, larg) { t = String(t); x.font = (peso || 400) + ' ' + tam + 'px system-ui, "Segoe UI", Roboto, Arial, sans-serif'; if (larg && x.measureText(t).width > larg) { while (t && x.measureText(t + '…').width > larg) t = t.slice(0, -1); t += '…'; } x.fillStyle = cr; x.textAlign = al || 'left'; x.fillText(t, px, py); };
    var dia = S.bound || hoje(), nHora = R.n.hora[et ? 'ETIQ' : 'SORT'], total = et ? R.n.ETIQ + R.n.XPT : R.n.SORT;
    x.fillStyle = '#111827'; x.fillRect(0, 0, 1080, H); x.fillStyle = cor; x.fillRect(0, 0, 1080, 12);
    T((et ? 'Erros de etiqueta' : 'Erros de sorting') + (S.f ? ' · ' + FILTRO[S.f] : ''), 60, 105, 58, '#fff', 'left', 700); T('LM Campo Grande · ' + diaBr(dia) + (dia === hoje() ? ' · até ' + hhmm(Date.now()) : ''), 60, 155, 30, '#cbd5e1');
    T(nf(total), 60, 280, 100, cor, 'left', 700); var w = x.measureText(nf(total)).width;
    T(total === 1 ? 'erro' : 'erros', 80 + w, 280, 36, '#fff'); if (et) T('sendo ' + nf(R.n.XPT) + ' de XPT', 80 + w, 236, 30, TIPOS.XPT.cor, 'left', 700);
    if (!S.f) { var parte = function (f) { var n = resumo(f).n; return nf(et ? n.ETIQ + n.XPT : n.SORT); }; T('AM ' + parte('AM') + '  ·  PM ' + parte('PM') , 1020, 280, 32, '#fff', 'right', 700); }
    var cab = function (t, px) { T(t, px, 350, 26, '#cbd5e1', 'right'); }; T(et ? 'Quem bipou no recebimento' : 'Rua e dupla da escala', 60, 350, 26, '#cbd5e1'); if (et) cab('XPT', 750); cab('erros', 880); if (!et || !S.f) cab('por mil', 1020);
    var max = l.reduce(function (a, r) { return Math.max(a, r.n); }, 1), y = 410;
    l.forEach(function (r) {
      if (et) { T(r.ops ? r.nome || '—' : 'Ainda não identificado', 60, y, 32, '#fff', 'left', 700, 440); T(r.ops, 520, y, 26, '#cbd5e1', 'left', 400, 150); T(nf(r.xpt), 750, y, 30, TIPOS.XPT.cor, 'right', 700); }
      else { var dp = r.rua ? dupla(r.turno, r.rua) : []; T(r.rua ? r.rua + ' ' + r.turno : 'Sem rua', 60, y, 32, '#fff', 'left', 700, 135); T(!r.rua ? r.turno + ' · fora do romaneio' : dp.length ? nomes(dp) : 'dupla não está na escala', 205, y, 28, dp.length ? '#fff' : '#94a3b8', 'left', 400, 580); }
      T(nf(r.n), 880, y, 36, '#fff', 'right', 700); if (!et || !S.f) T(mil(r.n, et ? r.tot : r.pac), 1020, y, 30, '#e2e8f0', 'right');
      x.fillStyle = '#1f2937'; x.fillRect(60, y + 18, 960, 12); x.fillStyle = cor; x.fillRect(60, y + 18, 960 * r.n / max, 12);
      if (et && r.xpt) { x.fillStyle = TIPOS.XPT.cor; x.fillRect(60 + 960 * (r.n - r.xpt) / max, y + 18, 960 * r.xpt / max, 12); } y += A;
    });
    if (!l.length) { T('Nenhum erro gravado.', 60, y, 30, '#cbd5e1'); y += A; }
    if (todas.length > 20) { T('e mais ' + (todas.length - 20), 60, y, 28, '#cbd5e1'); y += 50; }
    if (nHora) T('Inclui ' + nf(nHora) + ' fora do romaneio, com o turno pela hora do bipe.', 60, H - 80, 25, '#cbd5e1');
    T(et ? (S.f ? 'Turno = romaneio em que o BR está.' : 'Por mil = erros a cada mil pacotes que a pessoa recebeu no dia.') : 'Rua onde o pacote deveria estar. Por mil = erros a cada mil pacotes da rua.', 60, H - 40, 25, '#cbd5e1'); T('G.ia', 1020, H - 40, 28, '#fb923c', 'right', 700);
    return c;
  }
  function abreResumo(qual) {
    desenha(qual).toBlob(function (b) {
      if (!b) { S.aviso = 'Não consegui montar a imagem neste aparelho.'; pinta(); return; }
      var nome = (qual === 'ETIQ' ? 'erros-etiqueta-' : 'erros-sorting-') + (S.f ? S.f.toLowerCase() + '-' : '') + (S.bound || hoje()) + '.png', url = URL.createObjectURL(b), f = null, d = doc.createElement('div'), manda = false;
      try { f = new File([b], nome, { type: 'image/png' }); manda = !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (_) {}
      d.id = 'err-res'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Slide para o grupo');
      d.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">' + (manda ? '<button class="btn btn-primary" data-r="manda">Escolher o grupo e enviar</button>' : '') + '<a class="btn ' + (manda ? 'btn-secondary' : 'btn-primary') + '" download="' + nome + '" href="' + url + '">Baixar imagem</a><button class="btn btn-secondary" data-r="fecha">Fechar</button></div>' + (manda ? '' : '<div class="err-m">Neste aparelho, baixe a imagem e anexe no grupo.</div>') + '<img alt="Slide dos erros do dia" src="' + url + '">';
      d.onclick = function (e) { var k = e.target.getAttribute('data-r'); if (k === 'manda') navigator.share({ files: [f] }).catch(function () {}); if (k === 'fecha') { d.remove(); URL.revokeObjectURL(url); } };
      doc.body.appendChild(d);
    }, 'image/png');
  }

  doc.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-err]'); if (!b) return; var a = b.getAttribute('data-err'), v = b.getAttribute('data-v');
    if (a === 'tipo') responde(v);
    else if (a === 'turno') { S.esc[S.pend[0]] = v; pinta(); }
    else if (a === 'muda') mudaTurno(v);
    else if (a === 'filtro') { S.f = v; pinta(); }
    else if (a === 'pula') { delete S.esc[S.pend[0]]; S.pend.shift(); pinta(); foco(); }
    else if (a === 'volta') { if (S.ultimo) desfaz(S.ultimo.br, S.ultimo.antes); }
    else if (a === 'apaga') { if (S.confirma === v) desfaz(v); else { S.confirma = v; pinta(); } }
    else if (a === 'reenvia') { S.negado = false; envia(); pinta(); }
    else if (a === 'busca') { lista().filter(precisaRec).forEach(function (r) { procura(r.br); }); pinta(); }
    else if (a === 'resumo') abreResumo(v);
  });

  /* ---------- banco: só escuta com a tela aberta ---------- */
  function solta() { S.off.forEach(function (f) { f(); }); S.off = []; S.bound = ''; }
  function liga() {
    var d = fbdb(), dia = S.dia || hoje(); if (!pode() || S.bound === dia && S.off.length) return;
    solta(); S.recs = {}; S.escala = {}; S.lido = S.leituraNegada = false; S.romSig = ''; S.bound = dia; if (!d) return;
    var on = function (p, f, falha) { var r = d.ref(p), h = r.on('value', function (s) { f(s.val()); pinta(); }, falha || function () {}); S.off.push(function () { r.off('value', h); }); };
    on('giaFm/erros/' + dia, function (v) { S.recs = v || {}; S.lido = true; }, function () { S.leituraNegada = true; pinta(); });
    on('giaFm/escalas/' + dia, function (v) { S.escala = v || {}; });
    on('giaFm/errosCfg/corte', function (v) { if (/^\d\d:\d\d$/.test(v || '')) { S.corte = v; try { localStorage.setItem('GIA_ERROS_CORTE', v); } catch (_) {} } });
    on('.info/connected', function (v) { S.semRede = v === false; if (v) envia(); });
  }
  function aberta() { var v = $(VIEW); return !!(v && v.classList.contains('active')); }
  function inject() {
    if (!$(VIEW)) { var h = doc.querySelector('.content-scroll'); if (h) h.insertAdjacentHTML('beforeend', '<section id="' + VIEW + '" class="view-section"><div id="erros-root" data-gia-no-translate></div></section>'); }
    var anc = doc.querySelector('[data-esc-nav]') || doc.querySelector('.nav-item[onclick*="view-recebimento"]'), btn = doc.querySelector('[data-err-nav]');
    if (anc && !btn) { btn = doc.createElement('button'); btn.className = 'nav-item'; btn.setAttribute('data-err-nav', '1'); btn.setAttribute('onclick', "openView('" + VIEW + "','Torre de Controle / Erros de Sorting e Etiqueta',this)"); btn.textContent = 'Erros de Sorting e Etiqueta'; anc.parentNode.insertBefore(btn, anc.nextSibling); }
    if (btn) btn.style.display = pode() ? '' : 'none';
    if (typeof global.openView === 'function' && !global.openView.__err) {
      var p0 = global.openView, w = function (v) { var r = p0.apply(this, arguments); try { if (v === VIEW) { liga(); pinta(); foco(); } else if (S.off.length) solta(); } catch (er) { console.warn('[GIA-ERROS]', er); } return r; };
      w.__err = true; Object.keys(p0).forEach(function (k) { try { w[k] = p0[k]; } catch (_) {} }); global.openView = w;
    }
  }
  function tick() {
    try { inject(); if (Object.keys(S.fila).length) envia(); if (aberta()) { liga(); completaRomaneio(); pinta(); } } catch (er) { console.warn('[GIA-ERROS]', er); }
  }
  setInterval(tick, 5000); setTimeout(tick, 3000);
  global.addEventListener('online', function () { S.semRede = false; envia(); pinta(); }); global.addEventListener('offline', function () { S.semRede = true; pinta(); });
  global.GIA_ERROS = { state: S, bipa: bipa, resumo: resumo };
})(typeof window !== 'undefined' ? window : globalThis);
