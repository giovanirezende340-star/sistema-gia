/* G.ia — Robô analista do Inventário (pedido do Giovani, 31/12/2026).
 * Trabalha sozinho, por regras, sem IA e sem custo: lê o que a extensão já gravou, põe cada BR numa tarefa só, diz a causa provável e cobra até sair. No SPX quem age é a pessoa.
 * Abas do Inventário: robo (O que fazer) · robospx (SPX x G.ia) · robofecha (Passagem de turno, que é também o resumo das 09:00) · roboplan (gia-robo-planilha.js) · robodia e roborep (gia-robo-dia.js).
 * Lê, só com uma aba dele aberta:
 *   giaFm/lmPend/{ultima, conf, confMod, tratDia} · giaFm/lmNoPiso/rotas · giaFm/lmPisoLista/ultima      pequenos, a cada 2 min
 *   giaFm/lmPisoBR/ultima/piso         o que a última contagem bipou no piso (BR|tipo: 1 backlog, 2 outro hub, 4 já processado, 5 exceção, 6 liquidação)
 * Regra do Giovani (31/12/2026, "não tem isso no piso"): o número grande é só o que está no piso de verdade, pela contagem. O resto (voltou e ninguém recebeu, SPX diz no hub e a contagem não achou, tratativa sem pacote) fica à parte e nunca soma.
 *   giaFm/lmPendBR/ultima/<lista>      as listas de BRs, uma vez por varredura (formatos no topo de gia-inv-piso.js)
 *   giaFm/lmAud/<dia>/r, giaFm/lmAudBR/<dia>, giaFm/incorretos/<dia>      a causa: rota errada, faltou na mesa, não coube. Hoje ou, sem rota conferida, ontem
 * Fora das abas dele, escuta só a hora da varredura (um número) e avisa uma vez quando chega leitura nova.
 * Grava só quando a pessoa toca em Assumir ou Soltar: giaFm/roboInv/<tarefa> { ops, nome, at, n, varr } e giaFm/roboInvBR/<tarefa> (os BRs daquela hora, para provar o que saiu).
 * Causa que o SPX não mostra sai como "causa não provada", nunca como certeza. Sem leitura = "—". Nenhum dado de cliente. */
(function (global) {
  'use strict';
  if (global.GIA_ROBO) return;
  var doc = global.document, TZ = 'America/Campo_Grande', D = 86400000, MIN = 60000;
  var S = { at: 0, busy: false, lido: false, erro: '', P: null, L: {}, lAt: '', aud: null, audAt: 0, dono: {}, donoBR: {}, ab: null, max: 60, msg: '' };
  var redesenha = function () {};
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('pt-BR'); };
  var pl = function (n, um, mais) { return nf(n) + ' ' + (n === 1 ? um : mais); };
  var db = function () { try { return global.firebase && firebase.apps && firebase.apps.length && firebase.database ? firebase.database() : null; } catch (_) { return null; } };
  var eu = function () { try { return typeof currentUser !== 'undefined' && currentUser || {}; } catch (_) { return {}; } };
  var ms = function (v) { return typeof v === 'number' ? (v < 1e11 ? v * 1000 : v) : Date.parse(v || 0) || 0; };
  var dia = function (t) { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)); };
  var diaLM = function (t) { try { return global.giaDayKey(t); } catch (_) { return dia(t); } };        // o dia da operação é o da página (pode virar às 21:00)
  var dm = function (d) { return d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '—'; };
  var hm = function (v) { var t = ms(v); return t ? new Date(t).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—'; };
  var qd = function (v) { var t = ms(v); return t ? (dia(t) === dia(Date.now()) ? 'hoje às ' : dm(dia(t)) + ' às ') + hm(t) : '—'; };
  var idade = function (d) { var n = Math.round((Date.parse(dia(Date.now())) - Date.parse(d)) / D); return n > 0 ? n : 0; };
  var ha = function (n) { return n === 0 ? 'de hoje' : 'há ' + pl(n, 'dia', 'dias'); };
  var linhas = function (v) { return String(v && v.br || '').split(',').filter(Boolean).map(function (x) { return x.split('|'); }); };

  /* ---------- as regras ---------- */
  /* p: 1 ainda pode sair hoje · 2 tratar no dia · 3 só acompanhar. PARADO = dias a partir dos quais o robô cobra */
  var PARADO = 4;
  var T = {
    noshow: { p: 1, u: ['rota', 'rotas'], t: 'Escalar as rotas que não saíram', q: 'São rotas de outros dias, já separadas. O SPX não diz por que não saíram.' },
    etq: { p: 1, t: 'Roteirizar de novo: a rota certa já saiu', q: 'Foram bipados na rota errada, por etiqueta ou separação, e a rota certa saiu sem eles.' },
    perdeu: { p: 1, t: 'Colocar na próxima rota', q: '' },
    semrota: { p: 1, t: 'Roteirizar', q: 'Estão no piso e sem rota.' },
    mob: { p: 1, t: 'Mandar na próxima van do Mobile', q: 'Destino Mobile, no hub e sem rota.' },
    xpt: { p: 1, t: 'Pôr em TO para o próximo caminhão do XPT', q: 'Destino XPT, no hub e ainda fora de TO.' },
    volta: { p: 2, t: 'Achar e receber de volta', q: '' },
    nb: { p: 2, t: 'Procurar: a contagem não achou', q: '' },
    end: { p: 2, t: 'Corrigir o endereço', q: 'Voltaram por endereço não encontrado ou mudança.' },
    outro: { p: 2, t: 'Mandar para a estação certa', q: 'O destino deles no SPX é outro hub.' },
    exc: { p: 2, t: 'Levar para as tratativas', q: 'A contagem marcou como exceção e não há tratativa aberta no SPX.' },
    ava: { p: 2, t: 'Levar a avaria para as tratativas', q: 'Marcados com avaria no SPX e sem tratativa aberta.' },
    rev: { p: 2, t: 'Despachar a reversa', q: 'O SPX pede devolução ou volta ao SoC.' },
    liq: { p: 2, t: 'Separar para liquidação', q: 'O SPX pede processo de liquidação.' },
    ent: { p: 2, t: 'Conferir: o SPX diz entregue', q: 'Foram bipados no Parcel, mas no SPX já constam como entregues. Pode ser pacote duplicado.' },
    stf: { p: 2, t: 'Separar o STF (confisco)', q: 'A contagem marcou como confisco e não há tratativa aberta no SPX.' }
  };
  var TRAT = { liq: ['Tratar as liquidações', 'Novo TN, confirmação ou pacote duplicado.'], rota: ['Reetiquetar: a rota mudou', 'O SPX mudou o caminho do pacote.'], tic: ['Acompanhar os tickets', 'Já enviados ao SPX, esperando resposta.', 3], rev: ['Iniciar a reversa', 'O SPX pediu para devolver.'], stf: ['Mandar o confisco para a estação dele', 'Pacotes do STF.'],
    ava: ['Abrir ticket das avarias', 'Avaria registrada e ainda sem ticket.'], desc: ['Concluir os descartes', 'Avaria final ou fraude.'], end: ['Tratar os endereços pendentes', 'O SPX espera a correção do endereço.'], etq: ['Reimprimir as etiquetas avariadas', 'Etiqueta danificada.'], fora: ['Realocar os que estão fora da área', 'O SPX diz que o destino não é nosso.'], out: ['Conferir as outras tratativas', 'Motivo sem grupo no G.ia.'] };
  Object.keys(TRAT).forEach(function (k) { T['trat_' + k] = { p: TRAT[k][2] || 2, t: TRAT[k][0], q: TRAT[k][1] }; });
  /* a mesma tarefa para quem não está no piso: f_<tarefa>. "Voltou" e "não bipado" já são sempre de fora */
  T.volta.p = T.nb.p = 4; Object.keys(T).forEach(function (k) { if (k !== 'volta' && k !== 'nb' && k !== 'noshow') T['f_' + k] = { p: 4, t: T[k].t + ' (sem pacote no piso)', q: T[k].q + ' A contagem do piso não achou estes pacotes.' }; });
  var REM = { naocoube: 'não coube no veículo', duplicado: 'pacote duplicado', etiqueta: 'etiqueta avariada', avaria: 'avaria', endereco: 'problema no endereço', devolucao: 'devolução iniciada', rede: 'mudança na rede do SPX', faltante: 'a mesa não achou', insucesso: 'voltou da rota', piso: 'bipado de volta no piso', outro: 'motivo a conferir no SPX', sem: 'sem motivo no SPX' };
  var motivo = function (c) { var P = global.GIA_INV_PISO; return P && P.motivo ? P.motivo(c)[0].toLowerCase() : 'motivo ' + c + ' do SPX'; };
  var destino = function (d) { var p = String(d || '').split('-'), n = p.slice(1).join('-'); return p[0] === 'XPT' ? 'XPT ' + n : p[0] === 'MB' ? 'Mobile ' + n.charAt(0).toUpperCase() + n.slice(1) : p[0] === 'OUTRO' ? 'Outro hub' : p[0] === 'LM' ? 'Campo Grande' : ''; };

  /* ---------- leitura ---------- */
  var LISTAS = ['volta', 'endereco', 'naoBip', 'xpt', 'mobile', 'velhos', 'avaria', 'removidos', 'trat', 'backlog'];
  function carrega() {
    var d = db(); if (!d || S.busy || Date.now() - S.at < 2 * MIN) return; S.busy = true;
    var le = function (p) { return d.ref(p).once('value').then(function (s) { return s.val(); }); }, leve = function (p) { return le(p).catch(function () { return null; }); };
    Promise.all([le('giaFm/lmPend/ultima'), leve('giaFm/lmPend/conf'), leve('giaFm/lmPend/confMod'), leve('giaFm/lmPend/tratDia'), leve('giaFm/lmNoPiso/rotas'), leve('giaFm/lmPisoLista/ultima'), leve('giaFm/roboInv')]).then(function (r) { var idC = r[5] && r[5].id || '';
      S.P = r[0] && r[0].at && r[0].sit && r[0].listas ? r[0] : null; S.conf = r[1]; S.mod = r[2] || {}; S.qt = r[3] && r[3].dia ? r[3] : null; S.np = r[4]; S.ct = r[5]; S.dono = r[6] || {};
      var j = [];
      if (S.P && S.lAt !== S.P.at) j.push(Promise.all(LISTAS.map(function (k) { return leve('giaFm/lmPendBR/ultima/' + k); })).then(function (v) { LISTAS.forEach(function (k, i) { S.L[k] = v[i]; }); S.lAt = S.P.at; }));
      if (idC && S.psId !== idC) j.push(Promise.all(['piso', 'entregues', 'stf'].map(function (k) { return leve('giaFm/lmPisoBR/ultima/' + k); })).then(function (x) { var v = x[0], da = function (y) { return y && y.id === idC ? linhas(y).map(function (a) { return a[0]; }) : []; }; S.ent = da(x[1]); S.stf = da(x[2]); S.ps = v && v.br && !v.cortado && v.id === idC ? v : null; S.psId = S.ps ? idC : ''; A.k = ''; }));
      if (Date.now() - S.audAt > 10 * MIN) j.push(audit(le).then(function (v) { S.audAt = Date.now(); if (v) S.aud = v; }));
      Object.keys(S.dono).forEach(function (k) { var o = S.dono[k]; if (!T[k] || !o) return; if (!S.donoBR[k] || S.donoBR[k].at !== o.at) j.push(leve('giaFm/roboInvBR/' + k).then(function (b) { S.donoBR[k] = { at: o.at, br: String(b || '').split(',').filter(Boolean) }; })); });
      return Promise.all(j);
    }).then(function () { S.erro = ''; S.lido = true; S.at = Date.now(); S.busy = false; A.k = ''; redesenha(); })
      .catch(function (e) { S.busy = false; S.at = Date.now() - 90000; S.erro = /permission/i.test(String(e && (e.code || e.message))) ? 'Seu perfil não tem permissão para esta leitura.' : 'Sem conexão com o banco. Tentando de novo.'; redesenha(); });
  }
  /* conferência das mesas: o dia da operação ou, sem rota conferida, o anterior */
  function audit(le) {
    var um = function (d) { return le('giaFm/lmAud/' + d + '/r').then(function (r) { return r && Object.keys(r).some(function (a) { return r[a] && Number(r[a].s) === 4; }) ? { dia: d, r: r } : null; }); }, h = diaLM(Date.now());
    return um(h).then(function (v) { return v || um(diaLM(Date.now() - D)); }).then(function (v) { return v && Promise.all([le('giaFm/lmAudBR/' + v.dia).catch(function () { return null; }), le('giaFm/incorretos/' + v.dia).catch(function () { return null; })]).then(function (x) { v.b = x[0] || {}; v.inc = x[1] || {}; return v; }); }).catch(function () { return null; });
  }

  /* ---------- análise: cada BR numa tarefa só ---------- */
  var A = { k: '', v: null };
  function analisa() {
    var P = S.P; if (!P || S.lAt !== P.at) return null; var k = P.at + '|' + S.audAt + '|' + dia(Date.now()) + '|' + (S.psId || ''); if (A.k === k) return A.v;
    var m = new Map(), L = {}, falta = [], corte = [], o = { t: {}, ok: { rota: 0, to: 0, mesa: 0, saiu: 0, proc: 0 }, piso: null, fora: 0, br: new Map(), n: 0, at: P.at };
    LISTAS.forEach(function (x) { var v = S.L[x]; L[x] = linhas(v); if (v && v.cortado) corte.push(x); if (!v && P.listas[x] > 0) falta.push(x); });
    ['xpt', 'mobile', 'velhos', 'naoBip'].forEach(function (x) { L[x].forEach(function (a) { if (!m.has(a[0])) m.set(a[0], { d: a[1], x: a[2], s: a[3] }); }); });
    L.avaria.forEach(function (a) { m.set(a[0], { d: a[1], x: a[2], s: 'a' }); });
    var de = function (b, d, s) { var i = m.get(b); if (!i) m.set(b, i = { d: d, x: '', s: s }); return i; };
    L.volta.forEach(function (a) { var i = de(a[0], a[1], 'v'); i.s = 'v'; i.d = a[1] < i.d ? a[1] : i.d; i.mo = a[2]; i.vz = Number(a[3]) || 0; });
    L.endereco.forEach(function (a) { de(a[0], a[1], a[3]).end = a[2]; });
    L.removidos.forEach(function (a) { de(a[0], a[1], 'h').rem = a[2] || 'sem'; });
    L.naoBip.forEach(function (a) { m.get(a[0]).nb = 1; });
    L.backlog.forEach(function (a) { if (a[1] === 'rev' || a[1] === 'liq') { var i = de(a[0], S.ct && S.ct.dia || dia(ms(P.at)), 'h'); i.bk = a[1]; } });
    L.trat.forEach(function (a) { var i = de(a[0], Number(a[3]) ? dia(Number(a[3])) : dia(ms(P.at)), 'x'); i.tr = TRAT[a[1]] ? a[1] : 'out'; i.trm = a[2]; });
    /* a contagem do piso. O backlog dela diz onde cada um está agora; quem ainda não estava em lista nenhuma entra aqui */
    var PS = S.ps ? new Map() : null, onde = {}, fim = S.ct && S.ct.fim ? ms(S.ct.fim) : 0, cont = { n: 0, saiu: 0, ok: 0, depois: 0 };
    if (PS) {
      if (P.bk && S.ct && P.bk.id === S.ct.id) L.backlog.forEach(function (a) { onde[a[0]] = [a[1], Number(a[2]) || 0]; });
      linhas(S.ps).forEach(function (a) { var b = a[0], g = onde[b]; PS.set(b, a[1]); cont.n++; if (!m.has(b)) { var i = de(b, dia((fim || ms(P.at)) - (g ? g[1] : 0) * 3600000), g && g[0] === 'bom' ? 'h' : g && g[0] === 'rota' ? 'r' : g && g[0] === 'to' ? 't' : 'p'); i.novo = 1; } });
      (S.ent || []).forEach(function (b) { if (PS.has(b)) m.get(b).ent = 1; }); (S.stf || []).forEach(function (b) { if (PS.has(b)) m.get(b).stf = 1; });
    }
    /* causas pela conferência das mesas. Faltante que voltou para a rota depois (v) subiu: não é causa */
    var U = S.aud, gai = {}; if (U) {
      Object.keys(U.r).forEach(function (at) { var r = U.r[at] || {}; if (r.g) gai[String(r.g).toUpperCase()] = r; var b = U.b[at] || {}, vo = ',' + String(b.v || '') + ',';
        [['f', 'a mesa não achou'], ['c', 'não coube no veículo'], ['x', 'foi tirado da rota']].forEach(function (z) { String(b[z[0]] || '').split(',').forEach(function (y) { var br = y.split('|')[0].toUpperCase(), i = br && m.get(br); if (i && !(z[0] === 'f' && vo.indexOf(',' + br + ',') >= 0)) i.fic = [z[1], r.g || at]; }); }); });
      Object.keys(U.inc).forEach(function (c) { var v = U.inc[c], i = v && v.br && m.get(String(v.br).toUpperCase()); if (i) i.inc = [String(v.detectado || '?'), String(v.rotaCerta || '?')]; });
    }
    var poe = function (id, b, i, pq) { var no = !PS || i.no; if (!no && T[id].p !== 4) id = 'f_' + id; var t = o.t[id] || (o.t[id] = { id: id, br: [], pq: {}, velho: 0, parado: 0 }), n = idade(i.d); t.br.push([b, i.d, pq, i.x]); t.pq[pq] = (t.pq[pq] || 0) + 1; if (n > t.velho) t.velho = n; if (n >= PARADO) t.parado++; o.br.set(b, id); if (T[id].p === 4 && PS) o.fora++; else o.n++; };
    var fica = function (k, b, i) { o.ok[k]++; o.br.set(b, 'ok_' + k); if (PS && (PS.has(b) || i.no === 2)) cont[k === 'saiu' ? 'saiu' : 'ok']++; };
    m.forEach(function (i, b) {
      if (PS) { var c = PS.get(b); if (c && onde[b] && onde[b][0] === 'fora') return fica('saiu', b, i);
        /* no piso: a contagem bipou, ou o hub recebeu depois dela */
        i.no = c && i.s !== 'v' ? 1 : !c && i.s === 'h' && !i.nb && !i.tr && !i.bk ? 2 : 0; if (c && i.s === 'v') cont.saiu++; }
      if (i.ent && i.no === 1) return poe('ent', b, i, 'entregue no SPX');
      if (i.tr) return poe('trat_' + i.tr, b, i, i.trm || TRAT[i.tr][1]);
      if (i.stf) return poe('stf', b, i, 'confisco na contagem');
      if (i.s === 'a') return poe('ava', b, i, 'avaria no SPX');
      if (i.s === 'v') return poe('volta', b, i, motivo(i.mo) + (i.vz > 1 ? ', ' + i.vz + 'ª vez' : ''));
      if (i.s === 'd' || i.bk === 'rev') return poe('rev', b, i, i.s === 'd' ? 'devolução iniciada no SPX' : 'o SPX pede reversa');
      if (i.bk === 'liq') return poe('liq', b, i, 'o SPX pede liquidação');
      if (i.s === 'r') return fica('rota', b, i); if (i.s === 't') return fica('to', b, i); if (c === '4') return fica('proc', b, i);
      var por = i.inc ? 'bipado na rota ' + i.inc[0] + ', a certa era ' + i.inc[1] : i.fic ? i.fic[0] + ', rota ' + i.fic[1] : i.rem ? REM[i.rem] || REM.outro : '';
      if (i.nb) return poe('nb', b, i, por || 'causa não provada');
      if (i.inc) { var r = gai[i.inc[1].toUpperCase()]; if (r && !(r.sai || r.a >= 3)) return fica('mesa', b, i); if (r) return poe('etq', b, i, por); return poe('perdeu', b, i, 'bipado em rota errada, sem leitura da rota certa'); }
      if (c === '6') return poe('liq', b, i, 'a contagem marcou liquidação'); if (/^OUTRO/.test(i.x) || c === '2') return poe('outro', b, i, 'destino em outro hub');
      if (i.end) return poe('end', b, i, motivo(i.end));
      if (/^XPT/.test(i.x)) return poe('xpt', b, i, destino(i.x)); if (/^MB/.test(i.x)) return poe('mob', b, i, destino(i.x));
      if (por) return poe('perdeu', b, i, i.fic ? i.fic[0] : por);
      if (c === '5') return poe('exc', b, i, 'a contagem marcou exceção');
      poe('semrota', b, i, idade(i.d) < 2 && i.novo ? 'chegou há pouco, ainda sem rota' : 'causa não provada');
    });
    var rt = [].concat(S.np && S.np.l || []).filter(function (x) { return x && x.at && x.q > 0 && x.dia < diaLM(Date.now()); });
    if (rt.length) { var t = o.t.noshow = { id: 'noshow', br: [], pq: {}, velho: 0, parado: 0, pac: 0 }; rt.forEach(function (x) { var n = idade(x.dia), q = x.m ? 'com motorista no SPX' : 'sem motorista no SPX'; t.br.push([x.at, x.dia, (x.g ? 'gaiola ' + x.g + ', ' : '') + pl(x.q, 'pacote', 'pacotes') + ', ' + q, '']); t.pq[q] = (t.pq[q] || 0) + 1; t.pac += x.q; if (n > t.velho) t.velho = n; if (n >= PARADO) t.parado++; }); }
    /* recebidos sem rota que a extensão só conta, sem dizer o BR: chegaram hoje e ainda não têm motivo nem tratativa */
    var hs = 0; m.forEach(function (i) { if (i.s === 'h') hs++; }); o.semLista = P.sit.h != null && !corte.length && !falta.length ? Math.max(0, P.sit.h - hs) : null;
    o.l = Object.keys(o.t).map(function (x) { var y = o.t[x]; y.br.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0; }); return y; }).sort(function (a, b) { return T[a.id].p - T[b.id].p || b.parado - a.parado || b.br.length - a.br.length; });
    if (PS) { m.forEach(function (i) { if (i.no === 2) cont.depois++; }); cont.agora = cont.n - cont.saiu + cont.depois; o.piso = cont; o.ps = PS; }
    o.falta = falta; o.corte = corte; o.m = m; A = { k: k, v: o }; return o;
  }
  /* a causa em uma frase, com os números */
  function porque(t) {
    var l = Object.keys(t.pq).sort(function (a, b) { return t.pq[b] - t.pq[a]; }), top = l.slice(0, 3).map(function (k) { return k + ' (' + nf(t.pq[k]) + ')'; }).join(', ') + (l.length > 3 ? ' e outros' : '');
    if (t.id === 'volta') return 'Saíram, voltaram e ninguém bipou de volta. ' + (S.ps ? 'A contagem não achou: podem estar com o motorista.' : 'Podem estar no piso ou com o motorista.') + ' Motivos: ' + top + '.';
    if (t.id === 'nb') { var np = t.pq['causa não provada'] || 0; return 'O SPX diz que estão no hub, mas a contagem de ' + dm(S.P.cont && S.P.cont.dia) + ' não achou.' + (np ? ' ' + (np === t.br.length ? 'Causa não provada: podem ter saído sem bipe ou não ter sido bipados.' : nf(np) + ' sem causa provada.') : '') + (np < t.br.length ? ' Com pista: ' + nf(t.br.length - np) + '.' : ''); }
    if (t.id === 'perdeu') return 'Perderam a rota: ' + top + '.';
    if (t.id === 'noshow') return nf(t.pac) + ' pacotes. ' + top.charAt(0).toUpperCase() + top.slice(1) + '. O SPX não diz por que não saíram.';
    return T[t.id].q + (/^(xpt|mob|end|semrota)$/.test(t.id) ? ' ' + top.charAt(0).toUpperCase() + top.slice(1) + '.' : '');
  }
  /* quem assumiu: compara os BRs daquela hora com os de agora. Só vale com varredura feita depois */
  function andamento(id, t) {
    var o = S.dono[id], b = S.donoBR[id]; if (!o || !o.at) return null; var r = { o: o, nova: ms(S.P && S.P.at) > ms(o.at) && id !== 'noshow' || id === 'noshow' && ms(S.np && S.np.at) > ms(o.at) };
    if (!b || !b.br.length) return r; var ag = {}; (t ? t.br : []).forEach(function (x) { ag[x[0]] = 1; }); r.de = b.br.length; r.resta = b.br.filter(function (x) { return ag[x]; }).length; r.saiu = r.de - r.resta; r.cobra = r.nova && r.resta > 0 && Date.now() - ms(o.at) > 2 * 60 * MIN; return r;
  }
  function assume(id) {
    var d = db(), M = analisa(), t = M && M.t[id], u = eu(); if (!d || !t || S.grava) return; S.grava = 1; S.msg = '';
    var ops = String(u.id || u.username || '').slice(0, 30), brs = t.br.map(function (x) { return x[0]; }).join(',');
    d.ref('giaFm/roboInv/' + id).once('value').then(function (s) {
      var v = s.val(); if (v && v.ops && v.ops !== ops && (andamento(id, t) || {}).resta !== 0 && !podeSoltar(v)) { S.dono[id] = v; S.msg = esc(v.nome || v.ops) + ' já assumiu esta tarefa às ' + hm(v.at) + '.'; return null; }
      return d.ref('giaFm/roboInvBR/' + id).set(brs).then(function () { return d.ref('giaFm/roboInv/' + id).set({ ops: ops, nome: String(u.name || ops).slice(0, 60), at: firebase.database.ServerValue.TIMESTAMP, n: t.br.length, varr: S.P.at }); });
    }).then(relDono, falhou);
  }
  function solta(id) { var d = db(), v = S.dono[id]; if (!d || !v || S.grava || !podeSoltar(v)) return; S.grava = 1; S.msg = ''; d.ref('giaFm/roboInv/' + id).set(null).then(function () { return d.ref('giaFm/roboInvBR/' + id).set(null); }).then(relDono, falhou); }
  var podeSoltar = function (v) { var u = eu(); return v.ops === String(u.id || u.username || '').slice(0, 30) || /^(ADMIN|GESTOR)$/.test(u.role || ''); };
  function relDono() { S.grava = 0; S.at = 0; S.donoBR = {}; carrega(); }
  function falhou(e) { S.grava = 0; S.msg = /permission/i.test(String(e && (e.code || e.message))) ? 'O banco não aceitou. Seu acesso não permite assumir tarefa.' : 'Sem conexão. Tente de novo.'; redesenha(); }

  /* ---------- quantos em cada grupo (pedido do Giovani, 31/12/2026): no alto de O que fazer e no aviso do começo do dia, das 00:00 às 00:30 ---------- */
  var GRUPO = [['Liquidação', ['liq', 'trat_liq'], 'Separar para liquidação'], ['Reversa', ['rev', 'trat_rev'], 'Separar para devolução ou volta ao SoC'], ['Endereço errado', ['end', 'trat_end'], 'Separar para corrigir o endereço'], ['STF (confisco)', ['stf', 'trat_stf'], 'Separar o confisco'], ['Avaria', ['ava', 'trat_ava', 'trat_tic', 'trat_desc'], 'Levar para as tratativas'], ['Delivery (duplicado)', ['ent'], 'Conferir: o SPX diz entregue'], ['Outras tratativas', ['exc', 'trat_rota', 'trat_etq', 'trat_out'], 'Levar para as tratativas'], ['Sem rota e fora do planejamento', ['semrota', 'perdeu', 'etq'], 'Separar para a próxima roteirização'], ['Outro hub', ['outro', 'trat_fora'], 'Separar para mandar à estação certa']];
  function grupos(M) {
    var R = romaneio(), n = function (id, plan) { var t = M.t[id]; return !t ? 0 : plan && R.size ? t.br.filter(function (x) { return !R.has(x[0]); }).length : t.br.length; };
    return GRUPO.map(function (g, i) { var pl_ = g[0] === GRUPO[7][0], a = 0, b = 0; g[1].forEach(function (k) { a += n(k, pl_); b += n('f_' + k, pl_); });
      return { t: g[0], fazer: g[2], piso: a, sis: b, semLeitura: /^trat_/.test(g[1][g[1].length - 1]) && !S.L.trat, obs: pl_ && !R.size ? 'sem romaneio neste aparelho para comparar' : '' }; });
  }
  function linhasGrupo(M, tri) {
    return '<ul class="ip-fo">' + grupos(M).map(function (g) { var ob = [tri && g.piso ? g.fazer : '', g.semLeitura ? 'sem leitura das tratativas' : '', !g.semLeitura && g.sis ? 'mais ' + nf(g.sis) + ' só no sistema, fora do piso' : '', g.obs].filter(Boolean).join(' · '); return '<li><span>' + esc(g.t) + (ob ? '<small>' + ob + '</small>' : '') + '</span><b>' + (g.semLeitura && !g.piso ? '—' : nf(g.piso)) + '</b></li>'; }).join('') + '</ul>';
  }
  /* a hora de cada fonte: o hub é relido de hora em hora, as tratativas só na varredura */
  function horas(M) { var a = S.L.trat && S.L.trat.at; return (M.piso ? 'Contagem do piso: ' + dm(S.ct.dia) + ', ' + hm(S.ct.fim) + '. ' : 'Sem a lista da contagem do piso. ') + 'Hub: ' + qd(M.at) + '. Tratativas: ' + (a ? qd(a) : '—') + '.'; }

  /* ---------- telas ---------- */
  /* o anel e o que o robô sabe (gia-robo-mente.js). Falhou ou não carregou: a tela segue sem eles */
  var mente = function (f, x) { var G = global.GIA_ROBO_MENTE; try { return G ? G[f](x) : ''; } catch (_) { return ''; } };
  var aviso = function (t) { return '<div class="rb-av">' + t + '</div>'; };
  var bot = function (f, t, cor) { return '<button type="button" class="btn btn-' + (cor || 'secondary') + ' btn-sm" onclick="' + f + '">' + t + '</button>'; };
  function vazio() {
    if (S.erro) return aviso(esc(S.erro)); if (!S.lido || S.P && S.lAt !== S.P.at) return '<div class="fm-glass">Lendo a última varredura…</div>';
    return aviso('Ainda não há varredura lida. O robô começa sozinho quando a extensão ler o hub.');
  }
  var faixa = function () { var G = global.GIA_ROBO_DIA; try { return G ? G.faixa() : ''; } catch (_) { return ''; } };
  function topo(M) {
    var v = Date.now() - ms(M.at), h = faixa();
    if (!h && v > 4 * 60 * MIN) h += aviso('A última leitura do hub foi ' + qd(M.at) + '. O que mudou depois disso ainda não aparece aqui.');
    if (M.falta.length || M.corte.length) h += aviso((M.falta.length ? 'Listas que não vieram: ' + esc(M.falta.join(', ')) + '. ' : '') + (M.corte.length ? 'Listas cortadas em 6 mil BRs: ' + esc(M.corte.join(', ')) + '.' : '') + ' As tarefas que usam essas listas estão incompletas.');
    return h + (S.msg ? aviso(S.msg) : '');
  }
  /* O que fazer em cartões (pedido do Giovani, 31/12/2026: "clico no card, abre as informações", como na Produtividade). Cada tarefa mora num cartão só; os do piso somam o "para tratar".
   * [id, título, tarefas, bloco, mostra mesmo com zero] */
  var CATS = [['semrota', 'Sem rota', ['semrota', 'perdeu', 'etq'], 1], ['xpt', 'XPT', ['xpt'], 1], ['mob', 'Mobile', ['mob'], 1], ['liq', 'Liquidação', ['liq', 'trat_liq'], 1, 1], ['rev', 'Reversa', ['rev', 'trat_rev'], 1, 1], ['end', 'Endereço errado', ['end', 'trat_end'], 1, 1], ['stf', 'STF (confisco)', ['stf', 'trat_stf'], 1, 1], ['ent', 'Delivery (duplicado)', ['ent'], 1, 1], ['ava', 'Avaria', ['ava', 'trat_ava', 'trat_tic', 'trat_desc'], 1, 1], ['trat', 'Outras tratativas', ['exc', 'trat_rota', 'trat_etq', 'trat_out'], 1], ['hub', 'Outro hub', ['outro', 'trat_fora'], 1, 1],
    ['noshow', 'Rotas que não saíram', ['noshow'], 2], ['volta', 'Voltaram e ninguém recebeu', ['volta'], 2], ['nb', 'A contagem não achou', ['nb'], 2], ['sis', 'Tratativas sem pacote no piso', Object.keys(T).filter(function (k) { return /^f_/.test(k); }), 2]];
  var catDe = function (id) { var c = CATS.filter(function (x) { return x[2].indexOf(id) >= 0; })[0]; return c ? c[0] : ''; };
  function resumoCat(M, c) {
    var l = M.l.filter(function (t) { return c[2].indexOf(t.id) >= 0; }), r = { l: l, n: 0, parado: 0, velho: 0, assumidas: 0, cobra: false };
    l.forEach(function (t) { var a = andamento(t.id, t); r.n += t.br.length; r.parado += t.parado; if (t.velho > r.velho) r.velho = t.velho; if (a && a.resta !== 0) r.assumidas++; if (a && a.cobra) r.cobra = true; });
    r.semLeitura = !S.L.trat && !r.n && c[2].some(function (k) { return /^(f_)?trat_/.test(k); }); return r;
  }
  function cartaoCat(M, c) {
    var r = resumoCat(M, c), s = []; if (!r.n && !c[4]) return ''; if (r.semLeitura) return GIA_VIZ.cartao('robo:' + c[0], c[1], '—', 'Sem leitura das tratativas');
    if (r.l.length > 1) s.push(nf(r.l.length) + ' tarefas'); if (c[0] === 'noshow') s.push(nf(r.l[0].pac) + ' pacotes'); if (r.parado) s.push('<i class="rb-verm">' + pl(r.parado, 'parado', 'parados') + ' há ' + PARADO + ' dias ou mais</i>'); else if (r.n && r.velho) s.push('o mais antigo ' + ha(r.velho));
    if (r.cobra) s.push('<i class="rb-verm">cobrar: passou de 2 horas</i>'); else if (r.assumidas) s.push(r.assumidas === r.l.length ? 'assumido' : nf(r.assumidas) + ' de ' + nf(r.l.length) + ' assumidas');
    return GIA_VIZ.cartao('robo:' + c[0], c[1], nf(r.n), s.join(' · ') || (r.n ? 'Todos de hoje' : 'Nada para tratar'), r.cobra ? 'bad' : r.parado ? 'warn' : '');
  }
  /* "Sem tratativas no Parcel" (pedido do Giovani, 31/12/2026: o fechamento bipou e não fez a triagem). Os bipados da contagem que ainda estão no piso e não são de rota, por categoria.
   * É a mesma contagem dos cartões de baixo, vista pelo que foi bipado: nunca somar com eles. "sem" = não há tratativa aberta no SPX para o BR */
  var PARC = ['liq', 'rev', 'hub', 'ent', 'end', 'stf', 'ava', 'trat'];
  function parcel(M) {
    if (!M.ps) return null; var o = { n: 0, sem: 0, c: [] };
    PARC.forEach(function (id) {
      var c = CATS.filter(function (x) { return x[0] === id; })[0], l = []; M.l.forEach(function (t) { if (c[2].indexOf(t.id) >= 0) t.br.forEach(function (x) { if (M.ps.has(x[0])) l.push([x[0], x[1], x[2] + (S.L.trat ? M.m.get(x[0]).tr ? ', com tratativa aberta' : ', sem tratativa aberta' : ''), x[3], M.m.get(x[0]).tr ? 1 : 0]); }); });
      l.sort(function (a, b) { return a[4] - b[4] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0); }); var sem = l.filter(function (x) { return !x[4]; }).length; o.n += l.length; o.sem += sem; if (l.length || c[4]) o.c.push({ id: id, t: c[1], l: l, sem: sem });
    });
    return o;
  }
  /* a linha da contagem no SPX: esperados e quantos deles foram bipados */
  function contagem() { var P = global.GIA_INV_PISO, l = P && P.state && P.state.piso && P.state.piso.contagens || [], id = String(S.ct && S.ct.id || '').split('+')[0]; return id && [].concat(l).filter(function (t) { return t && String(t.id) === id && t.esp > 0; })[0] || null; }
  function cartoesParcel(M) {
    var X = parcel(M), t = contagem(); if (!X) return []; var falta = t && t.espLid != null ? t.esp - t.espLid : null;
    return [GIA_VIZ.cartao('robo:bip', 'Bipados no Parcel', nf(M.piso.n), t ? 'Esperado: ' + nf(t.esp) + (falta > 0 ? ' · <i class="rb-verm">' + pl(falta, 'esperado não foi bipado', 'esperados não foram bipados') + '</i>' : '') : 'Esperado: —', ''),
      GIA_VIZ.cartao('robo:parc', 'Sem tratativas no Parcel', nf(X.n), 'Bipados que não são de rota' + (S.L.trat ? ' · ' + nf(X.sem) + ' sem tratativa aberta no SPX' : ' · tratativas do SPX sem leitura'), X.n ? 'warn' : 'ok')];
  }
  function detalheParcel(M, id, hora) {
    var X = parcel(M), dc = 'contagem de ' + dm(S.ct && S.ct.dia) + ', ' + hm(S.ct && S.ct.fim) + ' · ' + hora; if (!X) return null; var li = function (l) { return '<div class="fm-glass rb-c"><ul class="ip-fo">' + l.map(function (x) { return '<li><span>' + x[0] + (x[2] ? '<small>' + x[2] + '</small>' : '') + '</span><b>' + nf(x[1]) + '</b></li>'; }).join('') + '</ul></div>'; };
    if (id === 'bip') { var t = contagem(), C = M.piso, ok = t && t.espLid != null;
      return { t: 'Bipados no Parcel', hora: dc, corpo: '<div class="gx-n"><b>' + nf(C.n) + '</b><span>bipados na contagem</span></div>' + li([['Esperado pelo SPX', t ? t.esp : null], ['Esperados que foram bipados', ok ? t.espLid : null, ok ? (Math.round(t.espLid / t.esp * 1000) / 10).toLocaleString('pt-BR') + '% do esperado' : ''], ['Esperados que faltaram bipar', ok ? t.esp - t.espLid : null, 'Pode ter saído para rota antes do bipe: não é perda'], ['Bipados que o SPX não esperava', ok ? Math.max(0, C.n - t.espLid) : null, 'Estavam no piso, fora da lista do SPX']]) + '<div class="ip-t"><span><b>Depois da contagem</b></span></div>' + li([['Já saíram do piso', C.saiu], ['Chegaram depois', C.depois], ['No piso agora', C.agora]]) }; }
    if (id === 'parc') return { t: 'Sem tratativas no Parcel', hora: dc, corpo: '<div class="gx-n"><b>' + nf(X.n) + '</b><span>de ' + nf(M.piso.n) + ' bipados precisam de triagem' + (S.L.trat ? ' · ' + nf(X.sem) + ' sem tratativa aberta no SPX' : '') + '</span></div><div class="ip-g">' + X.c.map(function (c) { return GIA_VIZ.cartao('robo:parc_' + c.id, c.t, nf(c.l.length), !c.l.length ? 'Nenhum bipado' : !S.L.trat ? 'Tratativas do SPX sem leitura' : c.sem ? '<i class="rb-verm">' + nf(c.sem) + ' sem tratativa aberta</i>' : 'Todos com tratativa aberta', c.sem ? 'warn' : ''); }).join('') + '</div><p class="rb-nota">São os mesmos pacotes dos cartões de baixo, só os que foram bipados na contagem. Não some os dois.</p>' };
    var c = X.c.filter(function (x) { return 'parc_' + x.id === id; })[0]; if (!c) return null; S.ab = { t: c.t, l: c.l, de: 'parc' };
    return { t: c.t, hora: dc, corpo: telaBR(M) };
  }
  var encam = function (M) { return [[M.ok.rota, 'já estão em rota'], [M.ok.to, 'já estão em TO'], [M.ok.mesa, 'a mesa da rota certa ainda vai buscar'], [M.ok.saiu, 'contados no piso, já saíram do hub'], [M.ok.proc, 'já processados quando foram bipados']].filter(function (x) { return x[0]; }); };
  var resolvidas = function (M) { return Object.keys(S.dono).map(function (k) { var a = T[k] && !M.t[k] && andamento(k, null); return a && a.nova && dia(ms(a.o.at)) === dia(Date.now()) ? [k, a] : null; }).filter(Boolean); };
  function telaFazer() {
    var M = analisa(); if (!M) return vazio() + (S.erro || S.lido && !(S.P && S.lAt !== S.P.at) ? '' : mente('carregando')); if (!global.GIA_VIZ) return '<div class="fm-glass">Carregando…</div>';
    var C = M.piso, nPar = M.l.reduce(function (s, t) { return s + (t.id === 'noshow' || T[t.id].p > 2 ? 0 : t.parado); }, 0), blc = function (t, d, l) { l = l.join(''); return l ? '<div class="ip-t"><span><b>' + t + '</b><small>' + d + '</small></span></div><div class="ip-g">' + l + '</div>' : ''; }, de = function (b) { return CATS.filter(function (c) { return c[3] === b; }).map(function (c) { return cartaoCat(M, c); }); };
    var ok = encam(M).reduce(function (s, x) { return s + x[0]; }, 0), rs = resolvidas(M);
    return topo(M) + (C ? '' : aviso('Sem a lista de BRs da contagem do piso. Não dá para separar o que está no piso do que não está.')) + '<div class="fm-glass rb-res"><div><b>' + nf(C ? C.agora : null) + '</b> pacotes no piso agora</div><div><b>' + nf(M.n) + '</b> para tratar' + (C ? ' no piso' : '') + '</div>' + (nPar ? '<div class="rb-verm"><b>' + nf(nPar) + '</b> parados há ' + PARADO + ' dias ou mais</div>' : '') + '<small>' + (C ? 'Contagem de ' + dm(S.ct.dia) + ', ' + hm(S.ct.fim) + ': ' + nf(C.n) + ' bipados' + (C.saiu ? ', menos ' + nf(C.saiu) + ' que saíram' : '') + (C.depois ? ', mais ' + nf(C.depois) + ' que chegaram depois' : '') + '. ' : '') + 'Hub lido ' + qd(M.at) + '.</small><div class="rb-bt">' + bot('GIA_ROBO.excel()', 'Baixar em Excel') + bot('GIA_ROBO.copiaTudo()', S.copiou === 'tudo' ? 'Copiado: cole no Google Sheets' : 'Copiar para o Google Sheets') + '</div></div>' +
      blc('Parcel Sweeper', 'A contagem do piso e o que ela trouxe sem triagem', cartoesParcel(M)) +
      blc(C ? 'No piso' : 'Para tratar', 'Toque no cartão para abrir as tarefas. Cada pacote está em um só.', de(1)) +
      blc('À parte', 'Não somam no piso', de(2).concat([ok ? GIA_VIZ.cartao('robo:ok', 'Já encaminhados', nf(ok), 'Não precisam de tarefa') : '', rs.length ? GIA_VIZ.cartao('robo:feito', 'Resolvidas hoje', nf(rs.length), rs.length === 1 ? 'tarefa' : 'tarefas', 'ok') : '']));
  }
  function cartaTarefa(t) {
    var d = T[t.id], a = andamento(t.id, t), u = d.u || ['BR', 'BRs'];
    return '<div class="fm-glass rb-c' + (a && a.cobra ? ' rb-cob' : '') + '"><div class="rb-l"><div class="rb-m"><strong>' + esc(d.t) + '</strong><p>' + esc(porque(t)) + '</p><small' + (t.parado ? ' class="rb-verm"' : '') + '>' + (t.velho ? 'O mais antigo está ' + ha(t.velho) + (t.parado ? ', ' + pl(t.parado, 'parado', 'parados') + ' há ' + PARADO + ' dias ou mais' : '') : 'Todos de hoje') + '</small></div><div class="rb-n"><b>' + nf(t.br.length) + '</b><small>' + (t.br.length === 1 ? u[0] : u[1]) + '</small></div></div>' +
      (a ? '<div class="rb-dono">' + quem(a) + '</div>' : '') + '<div class="rb-bt">' + bot("GIA_ROBO.abre('" + t.id + "')", d.u ? 'Ver as rotas' : 'Ver os BRs', 'primary') + (a && a.resta !== 0 ? (podeSoltar(a.o) ? bot("GIA_ROBO.solta('" + t.id + "')", 'Soltar') : '') : bot("GIA_ROBO.assume('" + t.id + "')", 'Assumir')) + '</div></div>';
  }
  /* o que abre no toque. Tela recém-aberta começa sempre nas tarefas, não na última lista de BRs */
  function detalhe(id) {
    var M = analisa(), b = doc.querySelector('#gx-tela .gx-corpo'); if (!M) return null; if (b && !b.innerHTML) { S.ab = null; S.msg = ''; S.max = 60; } var hora = 'hub lido ' + qd(M.at);
    if (id === 'bip' || /^parc/.test(id)) return detalheParcel(M, id, hora);
    if (id === 'ok') return { t: 'Já encaminhados', hora: hora, corpo: '<div class="fm-glass rb-c"><ul class="ip-fo">' + encam(M).map(function (x) { return '<li><span>' + x[1] + '</span><b>' + nf(x[0]) + '</b></li>'; }).join('') + '</ul><small>Em rota e em TO: só os que chegaram antes de hoje ou são de XPT e Mobile.</small></div>' + (M.semLista ? '<p class="rb-nota">Outros ' + nf(M.semLista) + ' foram recebidos hoje e estão sem rota. A leitura traz só a quantidade, sem os BRs.</p>' : '') };
    if (id === 'feito') return { t: 'Resolvidas hoje', hora: hora, corpo: resolvidas(M).map(function (x) { return '<div class="fm-glass rb-c rb-ok"><strong>' + esc(T[x[0]].t) + '</strong><div class="rb-dono">' + quem(x[1]) + '</div></div>'; }).join('') };
    var c = CATS.filter(function (x) { return x[0] === id; })[0]; if (!c) return null; var r = resumoCat(M, c), R = id === 'semrota' ? romaneio() : null, no = R && R.size ? r.l.reduce(function (s, t) { return s + t.br.filter(function (x) { return R.has(x[0]); }).length; }, 0) : 0;
    return { t: c[1], hora: hora, corpo: (S.msg ? aviso(S.msg) : '') + (S.ab && c[2].indexOf(S.ab.id) >= 0 ? telaBR(M) : '<div class="gx-n"><b>' + (r.semLeitura ? '—' : nf(r.n)) + '</b><span>' + (id === 'noshow' ? 'rotas' : 'BRs') + (c[3] === 1 && M.piso ? ' no piso' : ', à parte do piso') + (no ? ' · ' + nf(no) + ' estão no romaneio de hoje' : '') + '</span></div>' + (r.l.map(cartaTarefa).join('') || '<div class="fm-glass rb-c">' + (r.semLeitura ? 'Sem leitura das tratativas agora.' : 'Nada para tratar aqui agora.') + '</div>')) };
  }
  function quem(a) {
    var n = esc(a.o.nome || a.o.ops) + ' (' + esc(a.o.ops) + ') assumiu ' + qd(a.o.at);
    if (a.de == null) return n + '.'; if (!a.nova) return n + ', com ' + nf(a.de) + '. O robô confere na próxima leitura do hub.';
    return n + '. ' + (a.resta ? 'Saíram ' + nf(a.saiu) + ' de ' + nf(a.de) + ', faltam ' + nf(a.resta) + '.' + (a.cobra ? ' <b class="rb-verm">Passou de 2 horas: cobrar.</b>' : '') : 'Os ' + nf(a.de) + ' saíram desta tarefa.');
  }
  function telaBR(M) {
    var X = S.ab, t = X.id ? M.t[X.id] : null, l = X.id ? (t ? t.br : []) : X.l, P = global.GIA_INV_PISO, rota = X.id === 'noshow';
    return '<div class="fm-glass rb-c"><div class="rb-bt" style="margin:0 0 10px">' + (X.de ? '<button type="button" class="btn btn-secondary btn-sm" data-gx="robo:' + X.de + '">Voltar</button>' : bot('GIA_ROBO.fecha()', 'Voltar')) + bot('GIA_ROBO.copia()', S.copiou === 'br' ? 'Copiado' : 'Copiar ' + pl(l.length, rota ? 'rota' : 'BR', rota ? 'rotas' : 'BRs')) + '</div><strong>' + esc(X.id ? T[X.id].t : X.t) + '</strong>' +
      '<ul class="ip-fo rb-br">' + l.slice(0, S.max).map(function (x) { return '<li><span>' + (rota || !P || !P.br ? '<b>' + esc(x[0]) + '</b>' : P.br(x[0])) + '<small>' + esc([x[2], destino(x[3])].filter(Boolean).join(' · ')) + '</small></span><small class="' + (x[1] && idade(x[1]) >= PARADO ? 'rb-verm' : '') + '">' + (x[1] ? ha(idade(x[1])) : '') + '</small></li>'; }).join('') + '</ul>' + (l.length > S.max ? '<div class="rb-bt">' + bot('GIA_ROBO.mais()', 'Mostrar mais (de ' + nf(l.length) + ')') + '</div>' : '') + '</div>';
  }

  /* ---------- SPX x G.ia ---------- */
  var NOME = { receb: 'Recebido no dia', rotas: 'Rotas conferidas', pacotes: 'Pacotes conferidos', faltantes: 'Faltantes nas rotas', incorretos: 'Pacotes incorretos', carretas: 'Carretas descarregadas', carretasPac: 'Pacotes das carretas', xpt: 'Pacotes em TO de XPT', xptSaiu: 'XPT que já saiu', piso: 'Rotas que não saíram', backlog: 'Backlog bipado', hub: 'Pacotes no hub inteiro', trat: 'Tratativas abertas', tickets: 'Tickets de avaria abertos', liqSoc: 'Liquidação ao SoC em 7 dias', onhold: 'On hold a receber', tratDia: 'Registros de tratativa', semRota: 'Recebidos sem rota', noPiso: 'O que ficou no piso', tos: 'TOs para o SoC', tosPac: 'Pacotes em TO para o SoC', autoadd: 'Auto add do dia' };
  /* a leitura mais nova de cada número, entre a varredura completa e as de módulo */
  function itens() {
    var u = {}, F = []; [S.conf].concat(Object.keys(S.mod || {}).map(function (k) { return S.mod[k]; })).forEach(function (C) { if (!C || !C.itens) return; if (C.dia === dia(Date.now())) (C.furos || []).forEach(function (f) { if (f && f[1] > f[0]) F.push(f); }); [].concat(C.itens).forEach(function (i) { if (i && i.k && (!u[i.k] || ms(i.at) > ms(u[i.k].at))) { i.dia = C.dia; i.fu = (C.furos || []).filter(function (f) { return f && f[1] > f[0]; }); u[i.k] = i; } }); });
    return { l: Object.keys(u).map(function (k) { return u[k]; }), furos: F };
  }
  function motivoDif(i) {
    if (i.ok === 2) return 'A releitura ainda está andando.';
    if (i.ok !== 1 || i.d == null) { var m = String(i.m || ''); return 'Não deu para ler: ' + (/permiss|100301007/i.test(m) ? 'este login do SPX não abre esse dado.' : /retcode|HTTP|\/api\//i.test(m) ? 'o SPX recusou a consulta.' : esc(m || 'o SPX não respondeu') + '.') + ' O G.ia ficou com o número anterior.'; }
    if (i.a == null) return 'O G.ia ainda não tinha esse número. Entrou agora.'; if (i.a === i.d) return '';
    /* só a parada que terminou até 30 min antes da releitura explica: depois disso a leitura ao vivo já se corrigiu sozinha */
    var fu = i.fu.filter(function (f) { return f[0] <= ms(i.at) && ms(i.at) - f[1] <= 30 * MIN; }), min = fu.reduce(function (s, f) { return s + (f[1] - f[0]); }, 0) / MIN, pouco = i.a > 0 && Math.abs(i.d - i.a) <= Math.max(5, i.a * 0.03);
    return (min >= 1 ? 'Causa provável: a extensão ficou ' + pl(Math.round(min), 'minuto', 'minutos') + ' sem ler pouco antes (' + fu.slice(-3).map(function (f) { return hm(f[0]) + ' às ' + hm(f[1]); }).join(', ') + ').' : pouco ? 'Diferença pequena: deve ter mudado no SPX entre uma leitura e outra.' : 'Causa não provada. O número pode só ter mudado no SPX entre uma leitura e outra.') + ' Já corrigido.';
  }
  function telaSpx() {
    var M = analisa(); if (!M) return vazio(); if (S.ab) return telaBR(M); var I = itens(), dif = I.l.filter(function (i) { return i.ok !== 1 || i.a !== i.d; }), ig = I.l.length - dif.length, R = romaneio(), h = topo(M);
    /* BR por BR: duas fontes que deveriam dizer a mesma coisa */
    var nb = [], fora = [], rom = []; M.m.forEach(function (i, b) { if (i.nb) nb.push([b, i.d, R.has(b) ? 'no romaneio de hoje' : '', i.x]); if (i.s === 'h' && R.has(b)) rom.push([b, i.d, i.inc ? 'bipado na rota ' + i.inc[0] : i.fic ? i.fic[0] + ', rota ' + i.fic[1] : i.rem ? REM[i.rem] || REM.outro : 'causa não provada', i.x]); });
    linhas(S.L.backlog).forEach(function (a) { if (a[1] === 'fora') fora.push([a[0], '', R.has(a[0]) ? 'está no romaneio de hoje' : 'sem registro de como saiu', '']); });
    S.dif = { nb: ['O SPX diz que está no hub e a contagem não achou', nb], fora: ['A contagem bipou e o SPX já não mostra no hub', fora], rom: ['Está no romaneio de hoje e o SPX diz sem rota', rom] };
    var cR = fora.filter(function (x) { return /romaneio/.test(x[2]); }).length, sR = rom.filter(function (x) { return /não provada/.test(x[2]); }).length;
    var pq = { nb: 'Causa não provada: saiu sem bipe, está em outro lugar do hub ou a contagem pulou.', fora: (cR ? nf(cR) + ' estão no romaneio de hoje: devem ter saído em rota. ' : '') + (fora.length - cR ? nf(fora.length - cR) + ' sem registro de como saíram. ' : '') + 'A contagem é de ' + dm(S.ct && S.ct.dia) + ' e a leitura do SPX é ' + qd(M.at) + '.', rom: (rom.length - sR ? nf(rom.length - sR) + ' perderam a rota na conferência. ' : '') + (sR ? nf(sR) + ' sem causa provada.' : '') };
    h += '<div class="ip-t"><span><b>Pacote por pacote</b><small>Duas fontes que deviam dizer a mesma coisa</small></span></div>';
    var c = ['nb', 'fora', 'rom'].filter(function (k) { return S.dif[k][1].length; }).map(function (k) { return '<div class="fm-glass rb-c"><div class="rb-l"><div class="rb-m"><strong>' + S.dif[k][0] + '</strong><p>' + pq[k] + '</p></div><div class="rb-n"><b>' + nf(S.dif[k][1].length) + '</b><small>BRs</small></div></div><div class="rb-bt">' + bot("GIA_ROBO.dif('" + k + "')", 'Ver os BRs', 'primary') + '</div></div>'; }).join('');
    h += c || '<div class="fm-glass rb-c">Nenhuma diferença nas listas lidas.</div>'; if (!R.size) h += '<p class="rb-nota">Sem romaneio carregado hoje neste aparelho: a comparação com o romaneio fica de fora.</p>';
    h += '<div class="ip-t"><span><b>Número por número</b><small>' + (I.l.length ? pl(ig, 'igual', 'iguais') + ' nos dois · ' + pl(dif.length, 'diferente ou sem leitura', 'diferentes ou sem leitura') : '') + '</small></span></div>';
    h += !I.l.length ? '<div class="fm-glass rb-c">Sem comparação gravada. Ela vem junto com a varredura.</div>' : dif.length ? '<div class="fm-glass rb-c"><ul class="ip-fo">' + dif.map(function (i) { return '<li class="rb-df"><span>' + esc(NOME[i.k] || i.k) + '<small>' + motivoDif(i) + ' Lido ' + qd(i.at) + '.</small></span><span class="rb-ab"><small>G.ia tinha</small><b>' + nf(i.a) + '</b><small>SPX</small><b>' + nf(i.ok === 1 ? i.d : null) + '</b></span></li>'; }).join('') + '</ul></div>' : '<div class="fm-glass rb-c">Todos os números relidos estão iguais ao SPX.</div>';
    var fu = I.furos.length ? '<p class="rb-nota">Hoje a extensão ficou sem ler: ' + I.furos.slice(-6).map(function (f) { return hm(f[0]) + ' às ' + hm(f[1]); }).join(', ') + '.</p>' : '';
    return h + fu + mente('caminhos') + '<p class="rb-nota">Para comparar com um arquivo baixado do SPX, use a aba Planilhas.</p>';
  }
  /* romaneio que já está na memória da página: BR → onda, gaiola e AT. Montado só quando uma aba do robô precisa e quando o arquivo muda */
  var RM = { k: [], v: new Map() };
  function romaneio() {
    var t = {}, hj = diaLM(Date.now()); try { t = global.GIA_INV_ROM().turnos || {}; } catch (_) {}
    var W = ['AM1', 'AM2', 'PM'].map(function (o) { var x = t[o] || {}; return (global.GIA_ROM_REPETIDO || {})[o] || x.operationDay && x.operationDay !== hj ? null : x.pacotes || null; });
    if (RM.k.length && W.every(function (x, i) { return x === RM.k[i]; })) return RM.v; var v = new Map();
    W.forEach(function (l, i) { (l || []).forEach(function (p) { var b = String(p.spxTn || '').trim().toUpperCase(); if (b && !v.has(b)) v.set(b, [['AM1', 'AM2', 'PM'][i], p.cageOriginal || '', p.at || '']); }); }); RM = { k: W, v: v }; return v;
  }

  /* ---------- o que o robô sabe de um BR, e as listas para comparar com planilha ---------- */
  function sabe(b) {
    var M = analisa(), r = romaneio().get(b), i = M && M.m.get(b), id = M && M.br.get(b), l = [];
    if (id) l.push(T[id] ? T[id].t + ' (' + (i && i.d ? 'no hub ' + ha(idade(i.d)) : 'no hub') + ')' : id === 'ok_rota' ? 'Já está em rota' : id === 'ok_to' ? 'Já está em TO' : id === 'ok_saiu' ? 'Contado no piso, já saiu do hub' : id === 'ok_proc' ? 'Já processado na contagem' : 'A mesa da rota certa vai buscar'); if (r) l.push('Romaneio de hoje, ' + r[0] + (r[1] ? ', gaiola ' + r[1] : ''));
    return l.join('. ');
  }
  function conjuntos() {
    var M = analisa(), o = [], R = romaneio(), poe = function (id, n, l, corte) { if (l.length) o.push({ id: id, nome: n, br: l, corte: !!corte }); }, col = function (x) { return linhas(S.L[x]).map(function (a) { return a[0]; }); }, ct = function (x) { return S.L[x] && S.L[x].cortado; };
    if (R.size) poe('rom', 'Romaneio de hoje', Array.from(R.keys()));
    if (M) { [['volta', 'Voltaram e não foram recebidos'], ['velhos', 'No hub desde outro dia'], ['naoBip', 'Sem bipe na última contagem'], ['backlog', 'Backlog da última contagem'], ['trat', 'Tratativas abertas'], ['removidos', 'Removidos e ainda no hub'], ['xpt', 'XPT no hub'], ['mobile', 'Mobile no hub'], ['endereco', 'Endereço errado'], ['avaria', 'Avaria']].forEach(function (x) { poe(x[0], x[1], Array.from(new Set(col(x[0]))), ct(x[0])); });
      M.l.forEach(function (t) { if (t.id !== 'noshow' && !/^(f_)?trat/.test(t.id)) poe('t_' + t.id, 'Tarefa: ' + T[t.id].t, t.br.map(function (x) { return x[0]; })); }); }
    return o;
  }

  /* ---------- fechamento ---------- */
  function texto() {
    var M = analisa(); if (!M) return ''; var l = [], q = S.qt, pes = q && String(q.pes || '').split(',').filter(Boolean).map(function (x) { return x.split('|'); }) || [], som = function (i) { return pes.reduce(function (s, x) { return s + (Number(x[i]) || 0); }, 0); };
    l.push('*Passagem de turno, ' + dm(dia(Date.now())) + ' às ' + hm(Date.now()) + '*', ''); var Y = null; try { Y = global.GIA_ROBO_DIA.resumo(); } catch (_) {}
    if (Y && Y.vel.length) l.push('*Cuidado: leitura com problema*', Y.vel.join('\n'), '');
    var pr = M.l.filter(function (t) { return T[t.id].p === 1; }).slice(0, 3); if (pr.length) l.push('*Comece por aqui*', pr.map(function (t, i) { var a = S.dono[t.id]; return (i + 1) + '. ' + T[t.id].t + ': ' + pl(t.br.length, (T[t.id].u || ['BR'])[0], (T[t.id].u || ['', 'BRs'])[1]) + (a ? ', com ' + (a.nome || a.ops) : ', sem ninguém'); }).join('\n'), '');
    if (Y) l.push('*Operação do dia*', Y.op.join('\n'), '');
    l.push('*Feito no Inventário*');
    if (q && q.dia === dia(Date.now())) { l.push('Tratativas de hoje, até ' + hm(q.at) + ': ' + nf(som(2)) + ' recebidas, ' + nf(som(3)) + ' motivos lançados, ' + nf(som(4)) + ' resolvidos.'); pes.slice(0, 8).forEach(function (x) { l.push('- ' + (x[1] || '—') + ' (' + x[0] + '): ' + pl(Number(x[6]) || 0, 'BR', 'BRs')); }); if (pes.length > 8) l.push('- e mais ' + pl(pes.length - 8, 'pessoa', 'pessoas')); } else l.push('Quem tratou: — (sem leitura de hoje)');
    if (S.P.sairam != null) l.push('Saíram do hub desde a varredura anterior: ' + nf(S.P.sairam) + '.');
    Object.keys(S.dono).forEach(function (k) { var a = T[k] && andamento(k, M.t[k]); if (a && a.nova && a.de) l.push('- ' + T[k].t + ', com ' + (a.o.nome || a.o.ops) + ': saíram ' + nf(a.saiu) + ' de ' + nf(a.de) + '.'); });
    if (M.piso) l.push('No piso agora: ' + nf(M.piso.agora) + ' pacotes, ' + nf(M.n) + ' para tratar (contagem de ' + dm(S.ct.dia) + ': ' + nf(M.piso.n) + ').'); l.push('', '*Falta fazer também no piso* (leitura do hub ' + qd(M.at) + ')'); M.l.filter(function (t) { return T[t.id].p < 3 && pr.indexOf(t) < 0; }).forEach(function (t) { var u = T[t.id].u || ['BR', 'BRs']; l.push('- ' + T[t.id].t + ': ' + pl(t.br.length, u[0], u[1]) + (t.parado ? ', ' + nf(t.parado) + ' há ' + PARADO + ' dias ou mais' : '')); });
    if (M.semLista) l.push('- Recebidos hoje, ainda sem rota: ' + nf(M.semLista)); var fo = M.l.filter(function (t) { return T[t.id].p === 4; }); if (fo.length) l.push('', '*Fora do piso, à parte* (só no sistema)', fo.slice(0, 5).map(function (t) { return '- ' + T[t.id].t + ': ' + pl(t.br.length, 'BR', 'BRs'); }).join('\n') + (fo.length > 5 ? '\n- e mais ' + pl(fo.length - 5, 'tarefa', 'tarefas') : '')); var dif = itens().l.filter(function (i) { return i.ok !== 1; });
    if (dif.length) l.push('', '*Sem leitura no SPX*', dif.map(function (i) { return NOME[i.k] || i.k; }).join(', ') + '.');
    if (Y && Y.rep.length) l.push('', '*Vem se repetindo*', Y.rep.join('\n'));
    return l.join('\n');
  }
  function telaFecha() {
    var M = analisa(); if (!M) return vazio(); var t = texto();
    return topo(M) + '<div class="fm-glass rb-c"><div class="rb-bt" style="margin:0 0 12px">' + bot('GIA_ROBO.copiaTexto()', S.copiou === 'txt' ? 'Copiado: cole no grupo' : 'Copiar o resumo', 'primary') + bot("GIA_INV.sub('turno')", 'Abrir o Reporte de turno') + '</div><div class="rb-txt">' + esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>') + '</div></div><p class="rb-nota">O resumo se refaz a cada leitura. Os números oficiais do turno e a imagem continuam no Reporte de turno.</p>';
  }

  /* ---------- Excel e cópia ---------- */
  var seg = function (v) { v = String(v == null ? '' : v); return /^[=+\-@\t\r]/.test(v) ? "'" + v : v; };       // texto que começa com = ou + não pode virar fórmula na planilha
  var serial = function (d) { return Math.round(Date.parse(d) / D) + 25569; };
  function tabela() { var M = analisa(), l = []; if (M) M.l.forEach(function (t, n) { var a = S.dono[t.id]; t.br.forEach(function (x) { l.push([n + 1, T[t.id].t, x[0], x[1], x[2], destino(x[3]), a ? a.nome || a.ops : '']); }); }); return l; }
  var CAB = ['Ordem', 'O que fazer', 'BR ou rota', 'No hub desde', 'Dias', 'Causa provável', 'Destino', 'Quem assumiu'];
  function livro() {
    var X = global.XLSX, M = analisa(); if (!X || !M) return null; var W = X.utils.book_new(), l = tabela(), n = l.length + 1;
    var ws = X.utils.aoa_to_sheet([CAB].concat(l.map(function (x) { return [x[0], x[1], x[2], null, null, x[4], x[5], x[6]]; })));
    l.forEach(function (x, i) { var r = i + 2; if (!x[3]) return; ws['D' + r] = { t: 'n', v: serial(x[3]), z: 'dd/mm/yyyy' }; ws['E' + r] = { t: 'n', f: 'TODAY()-D' + r, v: idade(x[3]), z: '0' }; });
    ws['!autofilter'] = { ref: 'A1:H' + n }; ws['!cols'] = [7, 42, 20, 14, 7, 48, 18, 24].map(function (w) { return { wch: w }; });
    var rs = X.utils.aoa_to_sheet([['O que fazer', 'Quantidade', 'Parados há ' + PARADO + ' dias ou mais', 'O mais antigo, em dias']].concat(M.l.map(function (t) { return [T[t.id].t]; }), [[M.piso ? 'Total no piso' : 'Total']])), k = M.l.length, np = M.piso ? M.l.filter(function (t) { return T[t.id].p < 4; }).length : k;
    M.l.forEach(function (t, i) { var r = i + 2, A1 = "'O que fazer'!$B$2:$B$" + n, E = "'O que fazer'!$E$2:$E$" + n; rs['B' + r] = { t: 'n', f: 'COUNTIF(' + A1 + ',A' + r + ')', v: t.br.length }; rs['C' + r] = { t: 'n', f: 'COUNTIFS(' + A1 + ',A' + r + ',' + E + ',">=' + PARADO + '")', v: t.parado }; rs['D' + r] = { t: 'n', f: 'SUMPRODUCT(MAX((' + A1 + '=A' + r + ')*' + E + '))', v: t.velho }; });
    ['B', 'C'].forEach(function (c) { rs[c + (k + 2)] = { t: 'n', f: np ? 'SUM(' + c + '2:' + c + (np + 1) + ')' : '0', v: M.l.slice(0, np).reduce(function (s, t) { return s + (c === 'B' ? t.br.length : t.parado); }, 0) }; });
    rs['!ref'] = 'A1:D' + (k + 2); rs['!cols'] = [44, 12, 28, 22].map(function (w) { return { wch: w }; });
    var df = X.utils.aoa_to_sheet([['Número', 'G.ia tinha', 'SPX', 'Diferença', 'Por quê', 'Lido']].concat(itens().l.map(function (i) { return [NOME[i.k] || i.k, i.a == null ? '—' : i.a, i.ok === 1 ? i.d : '—', null, motivoDif(i).replace(/&[^;]+;/g, ' ') || 'Igual', qd(i.at)]; })));
    itens().l.forEach(function (i, x) { if (i.a != null && i.ok === 1) df['D' + (x + 2)] = { t: 'n', f: 'C' + (x + 2) + '-B' + (x + 2), v: i.d - i.a }; }); df['!cols'] = [32, 12, 12, 12, 80, 18].map(function (w) { return { wch: w }; });
    X.utils.book_append_sheet(W, rs, 'Resumo'); X.utils.book_append_sheet(W, ws, 'O que fazer'); X.utils.book_append_sheet(W, df, 'SPX x G.ia'); return W;
  }
  function copiar(t, m) { var ok = function () { S.copiou = m; redesenha(); setTimeout(function () { S.copiou = ''; redesenha(); }, 3000); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { S.msg = 'O navegador não deixou copiar.'; redesenha(); }); }

  /* ---------- aviso de leitura nova, em qualquer tela ---------- */
  var VISTO = 'giaRoboVisto', pode = function () { var u = eu(), F = global.GIA_FM, m = global.GIA_MODULOS; return !!(u.id || u.username) && !/^(OPERADOR|OPERADOR_CURSO|EXT|EXTERNO)$/.test(u.role || '') && !(F && F.podeVer && !F.podeVer('view-inventario')) && !(m && m.podeAba && !m.podeAba('view-inventario', 'robo')); };
  function escuta() {
    if (S.on) return; var d = db(); if (!d || !pode()) return; S.on = true;
    d.ref('giaFm/lmPend/ultima/at').on('value', function (s) {
      var at = s.val(), v = ''; if (!at || !pode()) return; try { v = global.localStorage.getItem(VISTO) || ''; } catch (_) {} if (S.P && S.P.at !== at) S.at = 0; if (v === at || Date.now() - ms(at) > 2 * 60 * MIN) return;
      Promise.all([d.ref('giaFm/lmPend/ultima').once('value'), d.ref('giaFm/roboInv').once('value')]).then(function (r) { mostra(at, r[0].val(), r[1].val() || {}); }).catch(function () {});
    }, function () { S.on = false; });
  }
  function mostra(at, P, dono) {
    if (!P || !P.sit || $('rb-inicio') || doc.querySelector('#view-inventario.active #rb-raiz')) return visto(at); tira(); var u = eu(), meu = Object.keys(dono).filter(function (k) { return T[k] && dono[k].ops === String(u.id || u.username || '').slice(0, 30) && ms(dono[k].at) < ms(at); });
    var velhos = Object.keys(P.desde || {}).reduce(function (s, d) { return s + (idade(d) >= PARADO ? Number(P.desde[d]) || 0 : 0); }, 0), b = toast('rb-aviso', '<b>Leitura nova do hub, ' + hm(at) + '</b><small>' + nf(P.sit.v) + ' voltaram da rota e ninguém recebeu.' + (velhos ? ' ' + nf(velhos) + ' estão parados há ' + PARADO + ' dias ou mais.' : '') + '</small>' + (meu.length ? '<small>Você assumiu: ' + esc(meu.map(function (k) { return T[k].t; }).join('; ')) + '. Veja o que falta.</small>' : '') + '<p>' + bot('GIA_ROBO.verAviso()', 'Ver o que fazer', 'primary') + bot('GIA_ROBO.okAviso()', 'Entendi') + '</p>'); b.__at = at;
  }
  /* começo do dia: das 00:00 às 00:30, uma vez por dia em cada aparelho. Lê as listas só nessa hora, cada PC num segundo diferente */
  var INI = 'giaRoboInicio', folga = Math.random() * 50000;
  function inicio() {
    var h = new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }), b = $('rb-inicio'), hj = dia(Date.now()), v = ''; if (h >= '00:30') { S.iniAt = 0; return; }
    try { v = global.localStorage.getItem(INI) || ''; } catch (_) {} if (b || v === hj || S.iniOk === hj || !pode()) return;
    if (!S.iniAt) { S.iniAt = 1; setTimeout(function () { S.iniAt = 2; inicio(); }, folga); return; } if (S.iniAt < 2) return;
    carrega(); var M = S.lido && analisa(); if (!M) { if (S.busy) setTimeout(inicio, 5000); return; }
    var velha = Date.now() - ms(M.at) > 2 * 60 * MIN;
    tira(); toast('rb-inicio', '<b>Triagem do começo do dia, ' + dm(hj) + '</b><small>' + nf(M.piso ? M.piso.agora : null) + ' pacotes no piso.</small><small><b>Auxiliares: façam agora a triagem destes pacotes.</b> A tarde não faz essa separação.</small>' + linhasGrupo(M, 1) + '<small>' + horas(M) + (velha ? ' <b class="rb-verm">A leitura do hub tem mais de 2 horas.</b>' : '') + '</small><p>' + bot('GIA_ROBO.verInicio()', 'Ver o que fazer', 'primary') + bot('GIA_ROBO.okInicio()', 'Entendi') + '</p>');
  }
  function toast(id, h) {
    var pai = $('aud-avisos'), b = doc.createElement('div'); if (!pai) { pai = doc.createElement('div'); pai.id = 'aud-avisos'; pai.setAttribute('data-gia-no-translate', ''); doc.body.appendChild(pai); }
    b.id = id; b.className = 'aud-toast'; b.style.order = '3'; b.setAttribute('role', 'status'); b.innerHTML = h; pai.appendChild(b); return b;
  }
  var $ = function (i) { return doc.getElementById(i); }, tira = function () { var b = $('rb-aviso'); if (b) b.remove(); }, visto = function (at) { try { global.localStorage.setItem(VISTO, at); } catch (_) {} };
  if (doc) { setTimeout(escuta, 12000); setInterval(escuta, 60000); setTimeout(inicio, 14000); setInterval(inicio, 60000);
    var st = doc.createElement('style'); st.textContent = '.rb-av{padding:10px 12px;border-radius:12px;margin-bottom:12px;background:rgba(245,158,11,.14);color:#fcd34d;font-size:14px;line-height:1.5}.rb-res{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;font-size:14px}.rb-res>div>b{font-size:24px;margin-right:4px}.rb-res small{color:var(--text-muted);font-size:12.5px}.rb-verm{color:#fca5a5!important;font-style:normal}.rb-c{margin-top:10px}.rb-cob{border-color:#ef4444!important}.rb-ok{border-color:#22c55e!important}.rb-l{display:flex;gap:14px;align-items:flex-start}.rb-l>i{font-style:normal;font-weight:800;color:#fb923c;font-size:20px;min-width:22px}.rb-m{flex:1;min-width:0}.rb-c strong{font-size:16px;line-height:1.35}.rb-m p{margin:4px 0;font-size:14px;line-height:1.5;color:#cbd5e1}.rb-m small{font-size:13px;color:var(--text-muted)}.rb-n{text-align:right}.rb-n b{display:block;font-size:28px;line-height:1.1}.rb-n small{font-size:12.5px;color:var(--text-muted)}.rb-bt{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.rb-dono{margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.1);font-size:14px;line-height:1.5}.rb-nota{font-size:13px;line-height:1.6;color:var(--text-muted);margin:12px 0 0}.rb-txt{white-space:pre-wrap;font-size:14.5px;line-height:1.6}.rb-br button{font-size:15px}.rb-df{align-items:flex-start!important}.rb-df>span:first-child{flex:1}.rb-ab{display:grid;grid-template-columns:auto auto;gap:2px 10px;text-align:right;align-items:baseline;white-space:nowrap}.rb-c .ip-fo small{line-height:1.5}'; doc.head.appendChild(st); }

  function telaExtra() { return global.GIA_ROBO_DIA ? global.GIA_ROBO_DIA.html(S.sub) : '<div class="fm-glass">Carregando…</div>'; }
  var TELA = { robo: telaFazer, robospx: telaSpx, roboplan: function () { return global.GIA_ROBO_PLAN ? global.GIA_ROBO_PLAN.html() : '<div class="fm-glass">Carregando…</div>'; }, robofecha: telaFecha, robodia: telaExtra, roborep: telaExtra };
  global.GIA_ROBO = {
    tem: function (id) { return !!TELA[id]; }, aoMudar: function (f) { redesenha = function () { f(); if (global.GIA_VIZ) global.GIA_VIZ.atualiza('robo'); }; },
    html: function (id) { if (S.sub !== id) { S.sub = id; S.ab = null; S.max = 60; } try { carrega(); } catch (_) { S.busy = false; } if (global.GIA_VIZ && !S.reg) { S.reg = 1; global.GIA_VIZ.registra('robo', function (id) { var d = detalhe(id); if (d && !S.ab) d.corpo += mente('saiba', id); return d; }); } return '<div id="rb-raiz">' + (S.ab && /^robo(dia|rep)$/.test(id) ? telaBR(analisa()) : TELA[id]()) + '</div>'; },
    abre: function (id) { if (!doc.getElementById('gx-tela')) global.GIA_VIZ.abre('robo:' + catDe(id)); S.ab = { id: id }; S.max = 60; redesenha(); }, cats: function () { var M = analisa(); return CATS.map(function (c) { return [c[0], resumoCat(M, c).n, c[3]]; }); }, parcel: function () { return parcel(analisa()); }, dif: function (k) { S.ab = { t: S.dif[k][0], l: S.dif[k][1] }; S.max = 60; redesenha(); }, fecha: function () { S.ab = null; redesenha(); }, mais: function () { S.max += 100; redesenha(); },
    assume: assume, solta: solta, copiar: copiar,
    copia: function () { var X = S.ab, M = analisa(); if (X && M) copiar((X.id ? (M.t[X.id] || { br: [] }).br : X.l).map(function (x) { return x[0]; }).join('\n'), 'br'); },
    copiaTudo: function () { copiar([CAB.join('\t')].concat(tabela().map(function (x) { return [x[0], x[1], x[2], x[3] ? x[3].split('-').reverse().join('/') : '', x[3] ? idade(x[3]) : '', x[4], x[5], x[6]].map(seg).join('\t'); })).join('\n'), 'tudo'); },
    copiaTexto: function () { copiar(texto(), 'txt'); }, excel: function () { var W = livro(); if (W) global.XLSX.writeFile(W, 'GIA_Inventario_' + dia(Date.now()) + '.xlsx'); else { S.msg = 'A biblioteca de Excel não carregou. Confira a internet e abra de novo.'; redesenha(); } },
    inicio: inicio, grupos: grupos, verInicio: function () { this.okInicio(); global.openView('view-inventario', 'Inventário', doc.querySelector('[data-inv-nav]')); global.GIA_INV.sub('robo'); }, okInicio: function () { S.iniOk = dia(Date.now()); try { global.localStorage.setItem(INI, S.iniOk); } catch (_) {} var b = $('rb-inicio'); if (b) b.remove(); },
    verAviso: function () { this.okAviso(); global.openView('view-inventario', 'Inventário', doc.querySelector('[data-inv-nav]')); global.GIA_INV.sub('robo'); }, okAviso: function () { var b = $('rb-aviso'); if (b) visto(b.__at); tira(); },
    redesenha: function () { redesenha(); }, tarefa: function (id) { return T[id]; }, pode: pode, toast: toast, lista: function (t, l) { S.ab = { t: t, l: l }; S.max = 60; redesenha(); },
    pronto: function () { return !!analisa(); }, sabe: sabe, conjuntos: conjuntos, varrida: function () { return S.P ? qd(S.P.at) : '—'; }, seg: seg, livro: livro, analisa: analisa, texto: texto, state: S
  };
})(typeof window !== 'undefined' ? window : globalThis);
